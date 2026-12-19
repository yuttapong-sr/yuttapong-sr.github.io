(function () {
  // ==========================================
  // 1. ตั้งค่า Elsevier Scopus API
  // ==========================================
  const SCOPUS_API_KEY = '6000648f4dca96aea4f7227f3ed61154';
  const AFFILIATION_ID = '60022464';
  const PAGE_SIZE = 25;
  const FETCH_BATCH_SIZE = 200; // ดึงรอบละ 200 รายการ (Scopus Search API รองรับสูงสุดต่อคำขอ)
  const FETCH_CONCURRENCY = 3;
  const ABSTRACT_CONCURRENCY = 5;
  const QUARTILE_ORDER = ['Q1', 'Q2', 'Q3', 'Q4', 'N/A'];

  // ==========================================
  // 2. ตั้งค่า Supabase (ตาราง journal_metrics)
  // ==========================================
  const SUPABASE_URL = 'https://uonzmezbgaachbrmmmmo.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_f4QI0kyUhncWTsUHeH6t1Q_0d8hQ5qB';

  const params = new URLSearchParams(window.location.search);
  const level = (params.get('level') || 'international').toLowerCase();

  const breadcrumbCurrent = document.getElementById('pubBreadcrumbCurrent');
  const eyebrowEl = document.getElementById('pubEyebrow');
  const titleEl = document.getElementById('pubPageTitle');
  const subtitleEl = document.getElementById('pubPageSubtitle');

  const kpiStrip = document.getElementById('pubKpiStrip');
  const kpiTotalScopus = document.getElementById('kpiTotalScopus');
  const kpiLoadedCount = document.getElementById('kpiLoadedCount');
  const kpiTotalCitations = document.getElementById('kpiTotalCitations');
  const kpiFiveYearTotal = document.getElementById('kpiFiveYearTotal');

  const vizGrid = document.getElementById('pubVizGrid');
  const vizRangeLabel = document.getElementById('pubVizRangeLabel');
  const clearYearChartBtn = document.getElementById('pubClearYearChartBtn');
  const clearSubjectBtn = document.getElementById('pubClearSubjectBtn');
  const yearChartEl = document.getElementById('pubYearChart');
  const subjectBreakdownEl = document.getElementById('pubSubjectBreakdown');
  const subjectTreemapEl = document.getElementById('pubSubjectTreemap');

  const searchInput = document.getElementById('pubSearchInput');
  const statusBox = document.getElementById('pubStatusBox');
  const layoutGrid = document.getElementById('pubLayoutGrid');

  const docTypeFacetsEl = document.getElementById('pubDocTypeFacets');
  const yearFacetsEl = document.getElementById('pubYearFacets');
  const quartileFacetsEl = document.getElementById('pubQuartileFacets');
  const subjectFacetsEl = document.getElementById('pubSubjectFacets');
  const affiliationFacetsEl = document.getElementById('pubAffiliationFacets');

  const resetAllBtn = document.getElementById('pubResetAllBtn');
  const totalCountEl = document.getElementById('pubTotalCount');
  const sourceNoteEl = document.getElementById('pubSourceNote');
  const sortSelect = document.getElementById('pubSortSelect');
  const listEl = document.getElementById('pubList');
  const paginationWrap = document.getElementById('pubPaginationWrap');
  const paginationBar = document.getElementById('pubPaginationBar');
  const paginationSummary = document.getElementById('pubPaginationSummary');

  if (level === 'national') {
    const label = 'ผลงานวิจัยตีพิมพ์ระดับชาติ';
    document.title = `${label} | งานบริหารยุทธศาสตร์การวิจัยและบริหารความเสี่ยง`;
    if (breadcrumbCurrent) breadcrumbCurrent.textContent = label;
    if (eyebrowEl) eyebrowEl.textContent = 'NATIONAL PUBLICATIONS';
    if (titleEl) titleEl.textContent = label;
    if (subtitleEl) subtitleEl.textContent = 'รวบรวมข้อมูลผลงานวิจัยตีพิมพ์ในวารสารระดับชาติของหน่วยงาน';
  }

  const metricsByIssn = new Map();
  const metricsByTitle = new Map();

  const abstractDetailCache = new Map();
  const enrichedPageKeys = new Set();

  let allPublications = [];
  let totalScopusResults = 0;
  let currentPage = 1;
  let isFetching = false;
  let isEnriching = false;

  let selectedDocType = 'all';
  let selectedYear = 'all';
  let selectedQuartile = 'all';
  let selectedSubject = 'all';
  let selectedAffiliation = 'all';

  function cleanIssn(raw) {
    return String(raw || '')
      .replace(/[^0-9a-zA-Z]/g, '')
      .trim()
      .toUpperCase();
  }

  function formatIssnDisplay(rawIssn, rawEIssn, fallbackClean) {
    const normalizeDash = (val) => {
      const clean = cleanIssn(val);
      if (!clean) return '';
      if (clean.length === 8) {
        return `${clean.slice(0, 4)}-${clean.slice(4)}`;
      }
      return String(val).trim();
    };

    const pIssn = normalizeDash(rawIssn);
    const eIssn = normalizeDash(rawEIssn);
    const parts = [];

    if (pIssn) parts.push(pIssn);
    if (eIssn && eIssn !== pIssn) parts.push(`eISSN: ${eIssn}`);

    if (parts.length > 0) return parts.join(' • ');
    return normalizeDash(fallbackClean) || '-';
  }

  function cleanTitle(raw) {
    return String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  function parseMetricSubjects(rawText) {
    if (!rawText) return [];
    return String(rawText)
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s && !/^\d+(\.\d+)?$/.test(s));
  }

  function parseDateMs(rawDate) {
    if (!rawDate) return NaN;
    const s = String(rawDate).trim();
    const normalized = /^\d{4}$/.test(s)
      ? `${s}-01-01`
      : /^\d{4}-\d{2}$/.test(s)
      ? `${s}-01`
      : s;
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : NaN;
  }

  async function loadJournalMetricsFromSupabase() {
    if (!SUPABASE_ANON_KEY || SUPABASE_ANON_KEY === 'YOUR_SUPABASE_ANON_KEY') {
      console.warn('ยังไม่ได้ระบุ SUPABASE_ANON_KEY ระบบจะแสดง Quartile เป็น N/A ชั่วคราว');
      return;
    }

    try {
      const endpoint = `${SUPABASE_URL}/rest/v1/journal_metrics?select=*&limit=5000`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`
        }
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const rows = await res.json();
      metricsByIssn.clear();
      metricsByTitle.clear();

      rows.forEach((row) => {
        const issnKey = cleanIssn(row.ISSN_clean || row.ISSN);
        const titleKey = cleanTitle(row['Source title']);

        if (issnKey) {
          if (!metricsByIssn.has(issnKey)) metricsByIssn.set(issnKey, []);
          metricsByIssn.get(issnKey).push(row);
        }
        if (titleKey) {
          if (!metricsByTitle.has(titleKey)) metricsByTitle.set(titleKey, []);
          metricsByTitle.get(titleKey).push(row);
        }
      });

      const sortByMetricRecencyDesc = (a, b) => {
        const tA = parseDateMs(a.metric_updated_at);
        const tB = parseDateMs(b.metric_updated_at);
        if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
          return tB - tA;
        }
        return Number(b['Metric Year'] || 0) - Number(a['Metric Year'] || 0);
      };

      metricsByIssn.forEach((arr) => arr.sort(sortByMetricRecencyDesc));
      metricsByTitle.forEach((arr) => arr.sort(sortByMetricRecencyDesc));
    } catch (err) {
      console.error('โหลดตาราง journal_metrics จาก Supabase ไม่สำเร็จ:', err);
    }
  }

  function pickBestMetricRow(candidates, coverDateStr, pubYearStr) {
    if (!Array.isArray(candidates) || candidates.length === 0) return null;

    const sorted = candidates.slice().sort((a, b) => {
      const tA = parseDateMs(a.metric_updated_at);
      const tB = parseDateMs(b.metric_updated_at);
      if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
        return tB - tA;
      }
      return Number(b['Metric Year'] || 0) - Number(a['Metric Year'] || 0);
    });

    const pubMs = parseDateMs(coverDateStr || pubYearStr);
    const hasEffectiveDates = sorted.some((r) => Number.isFinite(parseDateMs(r.metric_updated_at)));
    if (hasEffectiveDates && Number.isFinite(pubMs)) {
      const matchedByEffectiveDate = sorted.find((r) => {
        const effMs = parseDateMs(r.metric_updated_at);
        return Number.isFinite(effMs) && pubMs >= effMs;
      });
      if (matchedByEffectiveDate) return matchedByEffectiveDate;
      return sorted[sorted.length - 1];
    }

    const pubYear = Number(pubYearStr);
    const currentYear = new Date().getFullYear();
    if (!Number.isFinite(pubYear) || pubYear >= currentYear) {
      return sorted[0];
    }

    const exactYear = sorted.find((r) => Number(r['Metric Year']) === pubYear);
    if (exactYear) return exactYear;

    const notAfterYear = sorted.find((r) => Number(r['Metric Year'] || 0) <= pubYear);
    return notAfterYear || sorted[0];
  }

  function findMetricForScopusItem(item, coverDateStr, pubYearStr) {
    const issn1 = cleanIssn(item['prism:issn']);
    const issn2 = cleanIssn(item['prism:eIssn']);
    const titleKey = cleanTitle(item['prism:publicationName']);

    const list =
      (issn1 && metricsByIssn.get(issn1)) ||
      (issn2 && metricsByIssn.get(issn2)) ||
      (titleKey && metricsByTitle.get(titleKey)) ||
      null;

    return pickBestMetricRow(list, coverDateStr, pubYearStr);
  }

  function mapDocType(item) {
    const subDesc = String(item['subtypeDescription'] || '').trim();
    if (subDesc) return subDesc;

    const code = String(item['subtype'] || '').trim().toLowerCase();
    const map = {
      ar: 'Article',
      re: 'Review',
      cp: 'Conference Paper',
      le: 'Letter',
      no: 'Note',
      ed: 'Editorial',
      sh: 'Short Survey',
      ch: 'Book Chapter',
      bk: 'Book',
      er: 'Erratum'
    };
    return map[code] || item['prism:aggregationType'] || 'Other';
  }

  function stripAuthorId(nameStr) {
    return String(nameStr || '')
      .replace(/\s*\(\d+\)\s*$/g, '')
      .trim();
  }

  function formatAuthorNameOnly(authorObj) {
    if (!authorObj || typeof authorObj !== 'object') return '';
    const given = String(authorObj['given-name'] || authorObj['ce:given-name'] || '').trim();
    const surname = String(authorObj['surname'] || authorObj['ce:surname'] || '').trim();

    let baseName = '';
    if (surname && given) {
      baseName = `${surname}, ${given}`;
    } else if (surname) {
      baseName = surname;
    } else {
      baseName = stripAuthorId(authorObj['authname'] || authorObj['ce:indexed-name'] || '') || given;
    }

    return stripAuthorId(baseName);
  }

  function asArray(val) {
    if (Array.isArray(val)) return val;
    if (val !== undefined && val !== null) return [val];
    return [];
  }

  function extractTextNode(val) {
    if (typeof val === 'string' || typeof val === 'number') return String(val).trim();
    if (val && typeof val === 'object') {
      return String(val['$'] || val['name'] || val['ce:text'] || '').trim();
    }
    return '';
  }

  function collectStringsFromNode(node, outArr) {
    if (!node) return;
    if (typeof node === 'string' || typeof node === 'number') {
      const s = String(node).trim();
      if (s && !outArr.includes(s)) outArr.push(s);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item) => collectStringsFromNode(item, outArr));
      return;
    }
    if (typeof node === 'object') {
      if (node['$'] !== undefined) collectStringsFromNode(node['$'], outArr);
      if (node['ce:text'] !== undefined) collectStringsFromNode(node['ce:text'], outArr);
      if (node['name'] !== undefined) collectStringsFromNode(node['name'], outArr);
      Object.entries(node).forEach(([k, v]) => {
        if (k.startsWith('@') || k === '$' || k === 'ce:text' || k === 'name') return;
        collectStringsFromNode(v, outArr);
      });
    }
  }

  function pushSplitOrgParts(targetArr, rawText) {
    if (!rawText) return;
    String(rawText)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((part) => {
        if (!targetArr.includes(part)) targetArr.push(part);
      });
  }

  function isCraAffiliation(afid, affilName) {
    const cleanId = String(afid || '').trim();
    const cleanName = String(affilName || '').trim().toLowerCase();
    if (cleanId && cleanId === AFFILIATION_ID) return true;
    return (
      cleanName.includes('chulabhorn royal academy') ||
      cleanName.includes('ราชวิทยาลัยจุฬาภรณ์')
    );
  }

  function indexToAlphaLabel(index) {
    let n = index;
    let label = '';
    do {
      label = String.fromCharCode(97 + (n % 26)) + label;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return label;
  }

  function formatAffiliationEntry(affObj) {
    if (!affObj) return '';
    if (typeof affObj === 'string') {
      return isCraAffiliation('', affObj) ? affObj.trim() : '';
    }
    if (typeof affObj !== 'object') return '';

    const afid = String(affObj['afid'] || affObj['@id'] || affObj['@afid'] || '').trim();
    const rawCollected = [];

    if (affObj['organization'] !== undefined) {
      collectStringsFromNode(affObj['organization'], rawCollected);
    }
    if (affObj['org'] !== undefined) {
      collectStringsFromNode(affObj['org'], rawCollected);
    }
    if (affObj['affilname'] !== undefined) {
      collectStringsFromNode(affObj['affilname'], rawCollected);
    }
    if (affObj['@name'] !== undefined) {
      collectStringsFromNode(affObj['@name'], rawCollected);
    }

    const orgParts = [];
    rawCollected.forEach((txt) => pushSplitOrgParts(orgParts, txt));

    const joinedOrgText = orgParts.join(', ');
    if (!isCraAffiliation(afid, joinedOrgText)) {
      return '';
    }

    const cleanOrgParts = orgParts.filter((p) => !/^\d{5}$/.test(p));
    const trimmedOrgParts = cleanOrgParts.length > 2 ? cleanOrgParts.slice(-2) : cleanOrgParts;

    const city = String(
      affObj['affiliation-city'] || affObj['city'] || affObj['city-group'] || ''
    ).trim();
    const country = String(
      affObj['affiliation-country'] ||
        (typeof affObj['country'] === 'string'
          ? affObj['country']
          : extractTextNode(affObj['country'])) ||
        ''
    ).trim();

    const parts = [...trimmedOrgParts, city, country].filter(Boolean);
    return Array.from(new Set(parts)).join(', ');
  }

  function formatFacetAffiliationLabel(rawAff) {
    const aff = String(rawAff || '').trim();
    if (!aff || aff === 'External Co-Researchers') return '';
    if (aff === 'ไม่ระบุหน่วยงาน') return aff;

    const locationOnlyRegex =
      /^(lak\s*si|หลักสี่|chatuchak|จตุจักร|pathum\s*wan|ปทุมวัน|bang\s*khen|บางเขน|don\s*mueang|ดอนเมือง|bangkok|กรุงเทพมหานคร|thailand|ประเทศไทย|\d{5})$/i;

    const unitKeywordRegex =
      /(faculty|school|college|institute|center|centre|hub|hospital|bureau|division|academy|คณะ|วิทยาลัย|สถาบัน|ศูนย์|โรงพยาบาล|สำนัก|กอง|ฝ่าย|ราชวิทยาลัย)/i;

    const parts = aff
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .filter((p) => !locationOnlyRegex.test(p));

    if (parts.length === 0) return aff;

    const bareCraRegex = /^(chulabhorn royal academy|ราชวิทยาลัยจุฬาภรณ์)$/i;
    const withoutBareCra = parts.filter((p) => !bareCraRegex.test(p));

    const matchedUnit = withoutBareCra.find((p) => unitKeywordRegex.test(p));
    if (matchedUnit) return matchedUnit;

    if (withoutBareCra.length > 0) return withoutBareCra[0];
    return parts[0];
  }

  function getFacetAffiliationsForItem(item) {
    const rawList = Array.isArray(item.affiliationsList) ? item.affiliationsList : [];
    const mapped = rawList
      .filter((aff) => aff && aff !== 'External Co-Researchers')
      .map((aff) => formatFacetAffiliationLabel(aff))
      .filter(Boolean);
    return Array.from(new Set(mapped));
  }

  function getAuthorAfids(authorObj) {
    if (!authorObj || typeof authorObj !== 'object') return [];
    const rawAfids = asArray(authorObj['afid'] || authorObj['affiliation']);

    const ids = [];
    rawAfids.forEach((entry) => {
      if (typeof entry === 'string' || typeof entry === 'number') {
        const val = String(entry).trim();
        if (val) ids.push(val);
      } else if (entry && typeof entry === 'object') {
        const val = String(
          entry['$'] || entry['@id'] || entry['@afid'] || entry['afid'] || ''
        ).trim();
        if (val) ids.push(val);
      }
    });
    return Array.from(new Set(ids));
  }

  function isSpecificCraUnit(aff) {
    if (!aff || aff === 'External Co-Researchers' || aff === 'ไม่ระบุหน่วยงาน') return false;
    if (!isCraAffiliation('', aff)) return false;
    const lower = aff.toLowerCase();
    return (
      lower.includes('faculty') ||
      lower.includes('school') ||
      lower.includes('college') ||
      lower.includes('institute') ||
      lower.includes('center') ||
      lower.includes('centre') ||
      lower.includes('hub') ||
      lower.includes('hospital') ||
      lower.includes('คณะ') ||
      lower.includes('วิทยาลัย') ||
      lower.includes('สถาบัน') ||
      lower.includes('ศูนย์') ||
      lower.includes('โรงพยาบาล')
    );
  }

  function deduplicateRedundantCraAffiliations(affList) {
    const unique = Array.from(new Set(affList.filter(Boolean)));
    const hasSpecificCraUnit = unique.some((aff) => isSpecificCraUnit(aff));

    if (!hasSpecificCraUnit) return unique;

    const bareCraRegex =
      /^(chulabhorn royal academy|ราชวิทยาลัยจุฬาภรณ์)(,\s*bangkok)?(,\s*thailand)?$/i;

    return unique.filter((aff) => {
      if (aff === 'External Co-Researchers' || aff === 'ไม่ระบุหน่วยงาน') return true;
      if (!isCraAffiliation('', aff)) return true;
      return !bareCraRegex.test(aff.trim());
    });
  }

  function orderAffiliationsCraFirst(affList) {
    const cleaned = deduplicateRedundantCraAffiliations(affList);
    const craItems = cleaned.filter((x) => x !== 'External Co-Researchers');
    const extItems = cleaned.filter((x) => x === 'External Co-Researchers');
    return [...craItems, ...extItems];
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildAuthorsAndAffiliationsFromLists(rawAuthors, rawAffiliations, fallbackCreator) {
    const afidToTexts = new Map();
    const allAffList = [];

    if (Array.isArray(rawAffiliations)) {
      rawAffiliations.forEach((aff) => {
        const afid = String(aff?.['afid'] || aff?.['@id'] || aff?.['@afid'] || '').trim();
        const affText = formatAffiliationEntry(aff);
        if (affText) {
          allAffList.push(affText);
          if (afid) {
            if (!afidToTexts.has(afid)) afidToTexts.set(afid, []);
            const arr = afidToTexts.get(afid);
            if (!arr.includes(affText)) {
              arr.push(affText);
            }
            afidToTexts.set(afid, deduplicateRedundantCraAffiliations(arr));
          }
        }
      });
    }

    const authorEntries = [];
    const collectedFromAuthors = [];

    if (Array.isArray(rawAuthors) && rawAuthors.length > 0) {
      rawAuthors.forEach((a) => {
        const nameOnly = formatAuthorNameOnly(a);
        if (!nameOnly) return;

        let affs = [];
        if (Array.isArray(a._directAffilTexts) && a._directAffilTexts.length > 0) {
          affs = Array.from(new Set(a._directAffilTexts.filter(Boolean)));
        } else {
          const authorAfids = getAuthorAfids(a);
          affs = Array.from(
            new Set(authorAfids.flatMap((id) => afidToTexts.get(id) || []).filter(Boolean))
          );
        }

        const cleanedPoolPreview = deduplicateRedundantCraAffiliations(allAffList);
        if (affs.length === 0 && cleanedPoolPreview.length === 1) {
          affs = [cleanedPoolPreview[0]];
        }

        affs.forEach((t) => collectedFromAuthors.push(t));
        authorEntries.push({ name: nameOnly, affs });
      });
    }

    const mergedAffPool = [...allAffList, ...collectedFromAuthors];
    const orderedAffiliations =
      mergedAffPool.length > 0
        ? orderAffiliationsCraFirst(mergedAffPool)
        : ['ไม่ระบุหน่วยงาน'];

    const orderedSet = new Set(orderedAffiliations);
    const fallbackCraTarget = orderedAffiliations.find(
      (x) => x !== 'External Co-Researchers' && x !== 'ไม่ระบุหน่วยงาน'
    );

    const affToLetter = new Map();
    orderedAffiliations.forEach((affText, idx) => {
      if (affText !== 'ไม่ระบุหน่วยงาน') {
        affToLetter.set(affText, indexToAlphaLabel(idx));
      }
    });

    if (authorEntries.length === 0) {
      const creator = stripAuthorId(fallbackCreator || '') || 'ไม่ระบุผู้แต่ง';
      const fallbackAffs = orderedAffiliations.filter((x) => x !== 'ไม่ระบุหน่วยงาน');
      authorEntries.push({ name: creator, affs: fallbackAffs });
    }

    const mergedAuthorsMap = new Map();
    authorEntries.forEach(({ name, affs }) => {
      if (!mergedAuthorsMap.has(name)) {
        mergedAuthorsMap.set(name, new Set());
      }
      const set = mergedAuthorsMap.get(name);
      affs.forEach((rawAff) => {
        if (orderedSet.has(rawAff)) {
          set.add(rawAff);
        } else if (isCraAffiliation('', rawAff) && fallbackCraTarget) {
          set.add(fallbackCraTarget);
        }
      });
    });

    const uniqueFullNames = [];
    const authorsPlainParts = [];
    const authorsHtmlParts = [];

    mergedAuthorsMap.forEach((affSet, name) => {
      uniqueFullNames.push(name);
      const letters = Array.from(affSet)
        .map((a) => affToLetter.get(a))
        .filter(Boolean)
        .sort((x, y) => x.length - y.length || x.localeCompare(y));

      const uniqueLetters = Array.from(new Set(letters));
      if (uniqueLetters.length > 0) {
        const supText = uniqueLetters.join(',');
        const dataKeys = uniqueLetters.join(',');
        authorsPlainParts.push(`${name} (${supText})`);
        authorsHtmlParts.push(
          `<span class="pub-link-token pub-link-author" tabindex="0" data-aff-keys="${escapeHtml(dataKeys)}">${escapeHtml(name)}<sup>${escapeHtml(supText)}</sup></span>`
        );
      } else {
        authorsPlainParts.push(name);
        authorsHtmlParts.push(escapeHtml(name));
      }
    });

    const affPlainParts = orderedAffiliations.map((affText) => {
      const letter = affToLetter.get(affText);
      return letter ? `${affText} (${letter})` : affText;
    });

    const affHtmlParts = orderedAffiliations.map((affText) => {
      const letter = affToLetter.get(affText);
      if (!letter) return escapeHtml(affText);
      return `<span class="pub-link-token pub-link-affil" tabindex="0" data-aff-keys="${escapeHtml(letter)}">${escapeHtml(affText)}<sup>${escapeHtml(letter)}</sup></span>`;
    });

    return {
      authorsList: uniqueFullNames,
      authorsText: authorsPlainParts.join('; '),
      authorsHtml: authorsHtmlParts.join('; '),
      authorsWithAffilList: orderedAffiliations,
      authorsWithAffilText: affPlainParts.join('; '),
      authorsWithAffilHtml: affHtmlParts.join('; '),
      affiliationsList: orderedAffiliations,
      affiliationsText: orderedAffiliations.join('; ')
    };
  }

  function extractCraAuthorsFromLists(rawAuthors, rawAffiliations, fallbackCreator) {
    const craAfids = new Set();
    let hasCraInRecord = false;

    if (Array.isArray(rawAffiliations)) {
      rawAffiliations.forEach((aff) => {
        const afid = String(aff?.['afid'] || aff?.['@id'] || aff?.['@afid'] || '').trim();
        const text = formatAffiliationEntry(aff);
        if (isCraAffiliation(afid, text)) {
          hasCraInRecord = true;
          if (afid) craAfids.add(afid);
        }
      });
    }

    const matchedAuthors = [];
    if (Array.isArray(rawAuthors) && rawAuthors.length > 0) {
      rawAuthors.forEach((authorObj) => {
        const authorName = formatAuthorNameOnly(authorObj);
        if (!authorName) return;

        const directCra = Array.isArray(authorObj._directAffilTexts)
          ? authorObj._directAffilTexts.some((t) => isCraAffiliation('', t))
          : false;
        const authorAfids = getAuthorAfids(authorObj);
        const authorHasCra = directCra || authorAfids.some((id) => craAfids.has(id));

        if (authorHasCra) {
          matchedAuthors.push(authorName);
        }
      });
    }

    const uniqueMatched = Array.from(new Set(matchedAuthors));
    if (uniqueMatched.length > 0) {
      return uniqueMatched;
    }

    if (hasCraInRecord) {
      const fallbackAuthors = Array.isArray(rawAuthors)
        ? rawAuthors.map(formatAuthorNameOnly).filter(Boolean)
        : [];
      if (fallbackAuthors.length > 0) {
        return Array.from(new Set(fallbackAuthors));
      }
      const creator = stripAuthorId(fallbackCreator || '');
      if (creator) return [creator];
    }

    return [];
  }

  function getAbstractLookupKey(item) {
    const dcId = String(item?.['dc:identifier'] || '').trim();
    if (dcId) {
      const scopusId = dcId.replace(/^SCOPUS_ID:/i, '').trim();
      if (scopusId) return `scopus_id/${encodeURIComponent(scopusId)}`;
    }
    const eid = String(item?.['eid'] || '').trim();
    if (eid) return `eid/${encodeURIComponent(eid)}`;
    return '';
  }

  function normalizeAbstractResponse(absJson) {
    const root = absJson?.['abstracts-retrieval-response'];
    if (!root) return null;

    const rawAffs = [];
    const authorGroups = asArray(root.item?.bibrecord?.head?.['author-group']);
    const authorMap = new Map();

    const bestAffByKey = new Map();
    const registerAffCandidate = (aff) => {
      if (!aff || typeof aff !== 'object') return;
      const formatted = formatAffiliationEntry(aff);
      if (!formatted) return;
      const id = String(aff?.['@afid'] || aff?.['@id'] || aff?.['afid'] || '').trim();
      const key = id || formatted.toLowerCase();
      const existing = bestAffByKey.get(key);
      if (!existing) {
        bestAffByKey.set(key, { aff, formatted });
        return;
      }
      const prevIsSpecific = isSpecificCraUnit(existing.formatted);
      const currIsSpecific = isSpecificCraUnit(formatted);
      if (!prevIsSpecific && currIsSpecific) {
        bestAffByKey.set(key, { aff, formatted });
      } else if (prevIsSpecific === currIsSpecific && formatted.length > existing.formatted.length) {
        bestAffByKey.set(key, { aff, formatted });
      }
    };

    authorGroups.forEach((group) => {
      if (!group || typeof group !== 'object') return;
      const groupAffs = asArray(group.affiliation);
      const groupAffTexts = [];

      groupAffs.forEach((aff) => {
        if (!aff || typeof aff !== 'object') return;
        registerAffCandidate(aff);
        const formatted = formatAffiliationEntry(aff);
        if (formatted) groupAffTexts.push(formatted);
      });

      asArray(group.author).forEach((a) => {
        if (!a || typeof a !== 'object') return;
        const prefs = a['preferred-name'] || {};
        const auid = String(a['@auid'] || a['authid'] || '').trim();
        const given = prefs['ce:given-name'] || a['ce:given-name'] || a['given-name'] || '';
        const surname = prefs['ce:surname'] || a['ce:surname'] || a['surname'] || '';
        const indexed = prefs['ce:indexed-name'] || a['ce:indexed-name'] || a['authname'] || '';
        const key = auid || `${surname}|${given}|${indexed}`;

        if (!authorMap.has(key)) {
          authorMap.set(key, {
            authid: auid,
            'given-name': given,
            surname,
            initials: prefs['ce:initials'] || a['ce:initials'] || a['initials'] || '',
            authname: indexed,
            afid: [],
            _directAffilTexts: []
          });
        }

        const existing = authorMap.get(key);
        groupAffs.forEach((aff) => {
          const id = String(aff?.['@afid'] || aff?.['@id'] || aff?.['afid'] || '').trim();
          if (id && !existing.afid.includes(id)) existing.afid.push(id);
        });
        groupAffTexts.forEach((txt) => {
          if (!existing._directAffilTexts.includes(txt)) {
            existing._directAffilTexts.push(txt);
          }
        });
      });
    });

    asArray(root.affiliation).forEach((aff) => {
      registerAffCandidate(aff);
    });

    bestAffByKey.forEach(({ aff }) => rawAffs.push(aff));

    let rawAuthors = Array.from(authorMap.values());
    if (rawAuthors.length === 0) {
      rawAuthors = asArray(root.authors?.author).map((a) => {
        const prefs = a['preferred-name'] || {};
        const affArr = asArray(a['affiliation']);
        return {
          authid: a['@auid'] || a['authid'] || '',
          'given-name': prefs['ce:given-name'] || a['given-name'] || '',
          surname: prefs['ce:surname'] || a['surname'] || '',
          initials: prefs['ce:initials'] || a['initials'] || '',
          authname: prefs['ce:indexed-name'] || a['authname'] || '',
          afid: affArr.map((x) => x?.['@id'] || x?.['@afid'] || x?.['afid']).filter(Boolean)
        };
      });
    }

    const creator = root.coredata?.['dc:creator'] || '';
    const detail = buildAuthorsAndAffiliationsFromLists(rawAuthors, rawAffs, creator);
    const craAuthorsList = extractCraAuthorsFromLists(rawAuthors, rawAffs, creator);

    return {
      ...detail,
      craAuthorsList,
      craAuthorsText: craAuthorsList.join('; ')
    };
  }

  let warnedAbstractAuth = false;

  async function fetchAbstractDetail(lookupKey) {
    if (!lookupKey) return null;
    if (abstractDetailCache.has(lookupKey)) {
      return abstractDetailCache.get(lookupKey);
    }

    try {
      const url = new URL(`https://api.elsevier.com/content/abstract/${lookupKey}`);
      url.searchParams.set('view', 'FULL');

      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-ELS-APIKey': SCOPUS_API_KEY
        }
      });

      if (!res.ok) {
        if ((res.status === 401 || res.status === 403) && !warnedAbstractAuth) {
          warnedAbstractAuth = true;
          console.warn(
            `Abstract Retrieval API ตอบกลับ HTTP ${res.status} — API Key นี้ยังไม่มีสิทธิ์ดึงข้อมูลระดับคณะจากเครือข่ายปัจจุบัน`
          );
        }
        abstractDetailCache.set(lookupKey, null);
        return null;
      }

      const json = await res.json();
      const parsed = normalizeAbstractResponse(json);
      abstractDetailCache.set(lookupKey, parsed || null);
      return parsed;
    } catch (_) {
      abstractDetailCache.set(lookupKey, null);
      return null;
    }
  }

  async function enrichItemsWithAbstractDetails(items, cacheKey) {
    if (!Array.isArray(items) || items.length === 0 || isEnriching) return false;
    if (cacheKey && enrichedPageKeys.has(cacheKey)) return false;

    isEnriching = true;
    if (cacheKey) enrichedPageKeys.add(cacheKey);

    const queue = items.slice();
    let anyUpdated = false;

    const workers = Array.from(
      { length: Math.min(ABSTRACT_CONCURRENCY, queue.length) },
      async () => {
        while (queue.length > 0) {
          const pub = queue.shift();
          if (!pub || !pub.abstractKey) continue;

          const absDetail = await fetchAbstractDetail(pub.abstractKey);
          if (absDetail && absDetail.authorsWithAffilText) {
            pub.authorsList = absDetail.authorsList;
            pub.authorsText = absDetail.authorsText;
            pub.authorsHtml = absDetail.authorsHtml;
            pub.authorsWithAffilList = absDetail.authorsWithAffilList;
            pub.authorsWithAffilText = absDetail.authorsWithAffilText;
            pub.authorsWithAffilHtml = absDetail.authorsWithAffilHtml;
            pub.affiliationsList = absDetail.affiliationsList;
            pub.affiliationsText = absDetail.affiliationsText;
            pub.craAuthorsList = absDetail.craAuthorsList;
            pub.craAuthorsText = absDetail.craAuthorsText;
            anyUpdated = true;
          }
        }
      }
    );

    try {
      await Promise.all(workers);
    } finally {
      isEnriching = false;
    }
    return anyUpdated;
  }

  function extractArticleAndPageStart(item) {
    const artNo = String(item['article-number'] || '').trim() || '-';

    let pageStart = '-';
    const pageRange = String(item['prism:pageRange'] || '').trim();
    const startingPage = String(item['prism:startingPage'] || '').trim();

    if (startingPage) {
      pageStart = startingPage;
    } else if (pageRange) {
      const firstPart = pageRange.split(/[-–—]/)[0]?.trim();
      if (firstPart) pageStart = firstPart;
    }

    return { artNo, pageStart };
  }

  function extractSubjectAreas(item, metricRow) {
    const list = [];

    const rawSubj = item['subject-area'] || item['dc:subject'] || [];
    if (Array.isArray(rawSubj)) {
      rawSubj.forEach((s) => {
        if (typeof s === 'string') {
          s.split(',').forEach((part) => {
            const clean = part.trim();
            if (clean) list.push(clean);
          });
        } else if (s && typeof s === 'object') {
          const val = String(s['$'] || s['@abbrev'] || s['name'] || '').trim();
          if (val) list.push(val);
        }
      });
    } else if (typeof rawSubj === 'string' && rawSubj.trim()) {
      rawSubj.split(',').forEach((part) => {
        const clean = part.trim();
        if (clean) list.push(clean);
      });
    }

    if (metricRow && metricRow['Subject Area']) {
      parseMetricSubjects(metricRow['Subject Area']).forEach((s) => list.push(s));
    }

    return list.length > 0 ? Array.from(new Set(list)) : ['Unspecified'];
  }

  function normalizeQuartile(rawQ) {
    const q = String(rawQ || '').trim().toUpperCase();
    if (q === 'Q1' || q === '1') return 'Q1';
    if (q === 'Q2' || q === '2') return 'Q2';
    if (q === 'Q3' || q === '3') return 'Q3';
    if (q === 'Q4' || q === '4') return 'Q4';
    return 'N/A';
  }

  function normalizeScopusEntries(rawData, startIndex) {
    const entries = rawData?.['search-results']?.entry || [];
    if (entries.length === 1 && entries[0].error) {
      return [];
    }

    return entries.map((item, idx) => {
      const coverDate = item['prism:coverDate'] || '';
      const year = coverDate ? coverDate.slice(0, 4) : '-';
      const docType = mapDocType(item);

      const authorDetail = buildAuthorsAndAffiliationsFromLists(
        item.author,
        item.affiliation,
        item['dc:creator']
      );
      const craAuthorsList = extractCraAuthorsFromLists(
        item.author,
        item.affiliation,
        item['dc:creator']
      );

      const { artNo, pageStart } = extractArticleAndPageStart(item);
      const metricRow = findMetricForScopusItem(item, coverDate, year);
      const subjectsList = extractSubjectAreas(item, metricRow);
      const issnDisplay = formatIssnDisplay(
        item['prism:issn'],
        item['prism:eIssn'],
        metricRow?.['ISSN_clean'] || metricRow?.['ISSN'] || ''
      );

      const rawQuartile =
        metricRow?.['Scopus Quartile'] ||
        item['prism:quartile'] ||
        item['quartile'] ||
        item['sjrQuartile'];
      const quartile = normalizeQuartile(rawQuartile);

      const scopusLink =
        (Array.isArray(item.link)
          ? item.link.find((l) => l['@ref'] === 'scopus')?.['@href'] || item.link[0]?.['@href']
          : '') || '';

      const abstractKey = getAbstractLookupKey(item);
      const cachedAbs = abstractKey ? abstractDetailCache.get(abstractKey) : null;

      return {
        id: item['dc:identifier'] || `pub-${startIndex}-${idx}`,
        abstractKey,
        title: item['dc:title'] || 'ไม่ระบุชื่อเรื่อง',
        authorsList: cachedAbs?.authorsList || authorDetail.authorsList,
        authorsText: cachedAbs?.authorsText || authorDetail.authorsText,
        authorsHtml: cachedAbs?.authorsHtml || authorDetail.authorsHtml,
        authorsWithAffilList:
          cachedAbs?.authorsWithAffilList || authorDetail.authorsWithAffilList,
        authorsWithAffilText:
          cachedAbs?.authorsWithAffilText || authorDetail.authorsWithAffilText,
        authorsWithAffilHtml:
          cachedAbs?.authorsWithAffilHtml || authorDetail.authorsWithAffilHtml,
        craAuthorsList: cachedAbs?.craAuthorsList || craAuthorsList,
        craAuthorsText: cachedAbs?.craAuthorsText || craAuthorsList.join('; '),
        affiliationsList: cachedAbs?.affiliationsList || authorDetail.affiliationsList,
        affiliationsText: cachedAbs?.affiliationsText || authorDetail.affiliationsText,
        subjectsList,
        subjectsText: subjectsList.join(', '),
        journal: item['prism:publicationName'] || 'ไม่ระบุชื่อวารสาร',
        issnDisplay,
        artNo,
        pageStart,
        docType,
        quartile,
        citeScore: metricRow?.['CiteScore'] ?? null,
        citeScorePercentile: metricRow?.['CiteScore Percentile'] ?? null,
        volume: item['prism:volume'] || '',
        issue: item['prism:issueIdentifier'] || '',
        pages: item['prism:pageRange'] || '',
        coverDate,
        year,
        citations: Number(item['citedby-count'] ?? 0),
        doi: item['prism:doi'] || '',
        url: scopusLink
      };
    });
  }

  function getFiveYearRange() {
    const currentYear = new Date().getFullYear();
    const startYear = currentYear - 4;
    const years = [];
    for (let y = startYear; y <= currentYear; y += 1) {
      years.push(String(y));
    }
    return { startYear, currentYear, years };
  }

  function updateSummaryKpis(items) {
    if (!kpiStrip) return;
    const { years } = getFiveYearRange();
    const yearSet = new Set(years);

    const citationsSum = items.reduce((acc, x) => acc + (Number(x.citations) || 0), 0);
    const fiveYearSum = items.filter((x) => yearSet.has(x.year)).length;

    if (kpiTotalScopus) {
      kpiTotalScopus.textContent = Number(totalScopusResults || items.length).toLocaleString();
    }
    if (kpiLoadedCount) kpiLoadedCount.textContent = items.length.toLocaleString();
    if (kpiTotalCitations) kpiTotalCitations.textContent = citationsSum.toLocaleString();
    if (kpiFiveYearTotal) kpiFiveYearTotal.textContent = fiveYearSum.toLocaleString();

    kpiStrip.hidden = false;
  }

  function renderStackedFiveYearChart(baseItems) {
    if (!vizGrid || !yearChartEl) return;

    const { years } = getFiveYearRange();
    const matrix = {};
    years.forEach((yr) => {
      matrix[yr] = { Q1: 0, Q2: 0, Q3: 0, Q4: 0, 'N/A': 0 };
    });

    baseItems.forEach((item) => {
      if (Object.prototype.hasOwnProperty.call(matrix, item.year)) {
        const q = QUARTILE_ORDER.includes(item.quartile) ? item.quartile : 'N/A';
        matrix[item.year][q] += 1;
      }
    });

    const totalsByYear = years.map((yr) =>
      QUARTILE_ORDER.reduce((sum, q) => sum + matrix[yr][q], 0)
    );
    const maxTotal = Math.max(1, ...totalsByYear);

    if (vizRangeLabel) {
      vizRangeLabel.textContent = '';
      vizRangeLabel.hidden = true;
    }
    if (clearYearChartBtn) {
      clearYearChartBtn.hidden = selectedYear === 'all';
    }
    vizGrid.hidden = false;

    yearChartEl.innerHTML = years
      .map((yr) => {
        const qMap = matrix[yr];
        const total = QUARTILE_ORDER.reduce((sum, q) => sum + qMap[q], 0);
        const stackHeightPct = total > 0 ? Math.max(12, Math.round((total / maxTotal) * 100)) : 0;
        const isSelected = selectedYear === yr;

        const segmentsHtml = QUARTILE_ORDER.map((q) => {
          const cnt = qMap[q];
          if (!cnt || total === 0) return '';
          const sharePct = (cnt / total) * 100;
          return `<span class="pub-stack-seg pub-stack-seg--${q.toLowerCase().replace('/', '')}" style="height: ${sharePct}%;" title="${q}: ${cnt}"></span>`;
        }).join('');

        return `
          <button
            type="button"
            class="pub-bar-col ${isSelected ? 'is-selected' : ''}"
            data-year="${yr}"
            title="ปี ${yr} รวม ${total.toLocaleString()} รายการ"
          >
            <span class="pub-bar-count">${total.toLocaleString()}</span>
            <span class="pub-bar-track">
              <span class="pub-stacked-column" style="height: ${stackHeightPct}%;">
                ${segmentsHtml}
              </span>
            </span>
            <span class="pub-bar-year">${yr}</span>
          </button>
        `;
      })
      .join('');

    yearChartEl.querySelectorAll('.pub-bar-col').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clicked = btn.getAttribute('data-year') || 'all';
        selectedYear = selectedYear === clicked ? 'all' : clicked;
        currentPage = 1;
        applyFilters();
      });
    });
  }

  function renderSubjectBreakdown(items) {
    if (!subjectBreakdownEl || !clearSubjectBtn) return;
    clearSubjectBtn.hidden = selectedSubject === 'all';

    const countMap = new Map();
    items.forEach((item) => {
      item.subjectsList.forEach((subj) => {
        countMap.set(subj, (countMap.get(subj) || 0) + 1);
      });
    });

    const sorted = Array.from(countMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    if (!sorted.length) {
      subjectBreakdownEl.innerHTML = `<p class="pub-muted-note">ไม่มีข้อมูลสาขาวิชา</p>`;
      return;
    }

    const maxCnt = Math.max(1, sorted[0][1]);

    subjectBreakdownEl.innerHTML = sorted
      .map(([subj, cnt]) => {
        const pct = Math.round((cnt / maxCnt) * 100);
        const active = selectedSubject === subj;
        return `
          <button
            type="button"
            class="pub-ratio-row ${active ? 'is-active' : ''}"
            data-subject="${escapeHtml(subj)}"
          >
            <div class="pub-ratio-head">
              <span class="pub-ratio-label" title="${escapeHtml(subj)}">${escapeHtml(subj)}</span>
              <strong>${cnt.toLocaleString()}</strong>
            </div>
            <div class="pub-ratio-track">
              <span class="pub-ratio-fill pub-ratio-fill--navy" style="width: ${pct}%;"></span>
            </div>
          </button>
        `;
      })
      .join('');

    subjectBreakdownEl.querySelectorAll('.pub-ratio-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clicked = btn.getAttribute('data-subject') || 'all';
        selectedSubject = selectedSubject === clicked ? 'all' : clicked;
        currentPage = 1;
        applyFilters();
      });
    });
  }

  function renderSubjectTreemap(items) {
    if (!subjectTreemapEl) return;

    const countMap = new Map();
    items.forEach((item) => {
      item.subjectsList.forEach((subj) => {
        countMap.set(subj, (countMap.get(subj) || 0) + 1);
      });
    });

    const topSubjects = Array.from(countMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);

    if (!topSubjects.length) {
      subjectTreemapEl.innerHTML = `<p class="pub-muted-note">ไม่มีข้อมูลสาขาวิชา</p>`;
      return;
    }

    const totalWeight = topSubjects.reduce((sum, [, cnt]) => sum + cnt, 0);
    const palette = [
      '#1E3A8A',
      '#223D7E',
      '#2B4C9E',
      '#355BB8',
      '#2563EB',
      '#0284C7',
      '#0EA5E9',
      '#38BDF8',
      '#64748B',
      '#94A3B8'
    ];

    subjectTreemapEl.innerHTML = topSubjects
      .map(([subj, cnt], idx) => {
        const sharePct = (cnt / Math.max(1, totalWeight)) * 100;
        const flexBasisPct = Math.max(18, Math.min(48, Math.round(sharePct * 1.15)));
        const growVal = Math.max(1, cnt);
        const bgColor = palette[idx % palette.length];
        const isLightBg = idx >= 7;
        const activeClass = selectedSubject === subj ? 'is-active' : '';

        return `
          <button
            type="button"
            class="pub-treemap-tile ${activeClass}"
            data-subject="${escapeHtml(subj)}"
            style="flex: ${growVal} 1 ${flexBasisPct}%; background-color: ${bgColor}; ${isLightBg ? 'color: #0F172A; border-color: rgba(34, 61, 126, 0.2);' : ''}"
            title="${escapeHtml(subj)} (${cnt.toLocaleString()} รายการ)"
          >
            <span class="pub-treemap-name">${escapeHtml(subj)}</span>
            <span class="pub-treemap-count" ${isLightBg ? 'style="background: rgba(34, 61, 126, 0.12); color: #0F172A;"' : ''}>${cnt.toLocaleString()}</span>
          </button>
        `;
      })
      .join('');

    subjectTreemapEl.querySelectorAll('.pub-treemap-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        const clicked = tile.getAttribute('data-subject') || 'all';
        selectedSubject = selectedSubject === clicked ? 'all' : clicked;
        currentPage = 1;
        applyFilters();
      });
    });
  }

  function renderFacetList(containerEl, items, currentValue, onSelect) {
    if (!containerEl) return;

    containerEl.innerHTML = items
      .map(({ value, label, count }) => {
        const isActive = currentValue === value;
        return `
          <button
            type="button"
            class="pub-facet-btn ${isActive ? 'is-active' : ''}"
            data-value="${escapeHtml(value)}"
          >
            <span class="pub-facet-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
            <span class="pub-facet-count">(${count.toLocaleString()})</span>
          </button>
        `;
      })
      .join('');

    containerEl.querySelectorAll('.pub-facet-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-value') || 'all';
        onSelect(val);
      });
    });
  }

  function renderAllSidebarFacets(keywordFilteredItems) {
    const docCounts = new Map();
    keywordFilteredItems.forEach((x) => {
      docCounts.set(x.docType, (docCounts.get(x.docType) || 0) + 1);
    });
    const docOptions = [
      { value: 'all', label: 'All Types', count: keywordFilteredItems.length },
      ...Array.from(docCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => ({ value: k, label: k, count: v }))
    ];
    renderFacetList(docTypeFacetsEl, docOptions, selectedDocType, (val) => {
      selectedDocType = val;
      currentPage = 1;
      applyFilters();
    });

    const yearCounts = new Map();
    keywordFilteredItems.forEach((x) => {
      if (x.year && x.year !== '-') {
        yearCounts.set(x.year, (yearCounts.get(x.year) || 0) + 1);
      }
    });
    const yearOptions = [
      { value: 'all', label: 'All Years', count: keywordFilteredItems.length },
      ...Array.from(yearCounts.entries())
        .sort((a, b) => String(b[0]).localeCompare(String(a[0])))
        .map(([k, v]) => ({ value: k, label: k, count: v }))
    ];
    renderFacetList(yearFacetsEl, yearOptions, selectedYear, (val) => {
      selectedYear = val;
      currentPage = 1;
      applyFilters();
    });

    const qCounts = Object.fromEntries(QUARTILE_ORDER.map((q) => [q, 0]));
    keywordFilteredItems.forEach((x) => {
      const q = QUARTILE_ORDER.includes(x.quartile) ? x.quartile : 'N/A';
      qCounts[q] += 1;
    });
    const qOptions = [
      { value: 'all', label: 'All Quartiles', count: keywordFilteredItems.length },
      ...QUARTILE_ORDER.map((q) => ({ value: q, label: q, count: qCounts[q] }))
    ];
    renderFacetList(quartileFacetsEl, qOptions, selectedQuartile, (val) => {
      selectedQuartile = val;
      currentPage = 1;
      applyFilters();
    });

    const subjCounts = new Map();
    keywordFilteredItems.forEach((x) => {
      x.subjectsList.forEach((s) => {
        subjCounts.set(s, (subjCounts.get(s) || 0) + 1);
      });
    });
    const subjOptions = [
      { value: 'all', label: 'All Subject Areas', count: keywordFilteredItems.length },
      ...Array.from(subjCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => ({ value: k, label: k, count: v }))
    ];
    renderFacetList(subjectFacetsEl, subjOptions, selectedSubject, (val) => {
      selectedSubject = val;
      currentPage = 1;
      applyFilters();
    });

    const affCounts = new Map();
    keywordFilteredItems.forEach((x) => {
      getFacetAffiliationsForItem(x).forEach((facetLabel) => {
        affCounts.set(facetLabel, (affCounts.get(facetLabel) || 0) + 1);
      });
    });
    const affOptions = [
      { value: 'all', label: 'All Affiliations', count: keywordFilteredItems.length },
      ...Array.from(affCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => ({ value: k, label: k, count: v }))
    ];
    renderFacetList(affiliationFacetsEl, affOptions, selectedAffiliation, (val) => {
      selectedAffiliation = val;
      currentPage = 1;
      applyFilters();
    });
  }

  function sortItems(items) {
    const mode = sortSelect?.value || 'newest';
    const copy = items.slice();

    if (mode === 'oldest') {
      copy.sort((a, b) => String(a.coverDate || a.year).localeCompare(String(b.coverDate || b.year)));
    } else if (mode === 'citations') {
      copy.sort((a, b) => (b.citations || 0) - (a.citations || 0));
    } else if (mode === 'quartile') {
      copy.sort(
        (a, b) => QUARTILE_ORDER.indexOf(a.quartile) - QUARTILE_ORDER.indexOf(b.quartile)
      );
    } else {
      copy.sort((a, b) => String(b.coverDate || b.year).localeCompare(String(a.coverDate || a.year)));
    }
    return copy;
  }

  function escapeAttr(str) {
    const trimmed = String(str).trim();
    if (/^https?:\/\//i.test(trimmed)) return escapeHtml(trimmed);
    return '#';
  }

  function buildPageSequence(curr, totalPages) {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages = new Set([1, totalPages, curr - 1, curr, curr + 1]);
    if (curr <= 3) {
      pages.add(2);
      pages.add(3);
      pages.add(4);
    }
    if (curr >= totalPages - 2) {
      pages.add(totalPages - 1);
      pages.add(totalPages - 2);
      pages.add(totalPages - 3);
    }

    const sorted = Array.from(pages)
      .filter((p) => p >= 1 && p <= totalPages)
      .sort((a, b) => a - b);

    const result = [];
    for (let i = 0; i < sorted.length; i += 1) {
      if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
        result.push('...');
      }
      result.push(sorted[i]);
    }
    return result;
  }

  function renderPagination(totalMatchingItems, displayedInPageCount) {
    if (!paginationWrap || !paginationBar || !paginationSummary) return;

    if (totalMatchingItems <= 0) {
      paginationWrap.hidden = true;
      return;
    }

    const totalPages = Math.max(1, Math.ceil(totalMatchingItems / PAGE_SIZE));
    const safePage = Math.min(Math.max(1, currentPage), totalPages);
    const seq = buildPageSequence(safePage, totalPages);

    const prevDisabled = safePage <= 1 || isFetching;
    const nextDisabled = safePage >= totalPages || isFetching;

    const pageButtonsHtml = seq
      .map((token) => {
        if (token === '...') {
          return `<span class="pub-page-ellipsis" aria-hidden="true">...</span>`;
        }
        const activeClass = token === safePage ? 'is-active' : '';
        return `
          <button
            type="button"
            class="pub-page-btn ${activeClass}"
            data-page="${token}"
            ${isFetching ? 'disabled' : ''}
            aria-label="หน้า ${token}"
            ${token === safePage ? 'aria-current="page"' : ''}
          >${token}</button>
        `;
      })
      .join('');

    paginationBar.innerHTML = `
      <button type="button" class="pub-page-nav" data-page="1" ${prevDisabled ? 'disabled' : ''} title="หน้าแรก">&laquo;</button>
      <button type="button" class="pub-page-nav" data-page="${safePage - 1}" ${prevDisabled ? 'disabled' : ''}>&lsaquo; ก่อนหน้า</button>
      <div class="pub-page-numbers">${pageButtonsHtml}</div>
      <button type="button" class="pub-page-nav" data-page="${safePage + 1}" ${nextDisabled ? 'disabled' : ''}>ถัดไป &rsaquo;</button>
      <button type="button" class="pub-page-nav" data-page="${totalPages}" ${nextDisabled ? 'disabled' : ''} title="หน้าสุดท้าย">&raquo;</button>
    `;

    const startItem = (safePage - 1) * PAGE_SIZE + 1;
    const endItem = Math.min(
      totalMatchingItems,
      (safePage - 1) * PAGE_SIZE + displayedInPageCount
    );

    paginationSummary.innerHTML = `กำลังแสดงผลงานที่ <strong>${startItem.toLocaleString()}–${endItem.toLocaleString()}</strong> จากทั้งหมด <strong>${totalMatchingItems.toLocaleString()}</strong> ผลงาน (หน้า ${safePage}/${totalPages})`;

    paginationWrap.hidden = false;

    paginationBar.querySelectorAll('button[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetPage = Number(btn.getAttribute('data-page'));
        if (!targetPage || targetPage === safePage || targetPage < 1 || targetPage > totalPages) {
          return;
        }
        goToPage(targetPage);
      });
    });
  }

  function bindAuthorAffiliationHover(containerEl) {
    if (!containerEl) return;

    containerEl.querySelectorAll('.pub-compact-card').forEach((card) => {
      const tokens = Array.from(card.querySelectorAll('.pub-link-token[data-aff-keys]'));
      if (!tokens.length) return;

      let pinnedSource = null;

      const clearHighlights = () => {
        tokens.forEach((t) => t.classList.remove('is-linked-hover'));
      };

      const applyHighlight = (activeKeysStr, sourceEl) => {
        const activeKeys = new Set(
          String(activeKeysStr || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
        );
        clearHighlights();
        if (activeKeys.size === 0) return;

        tokens.forEach((t) => {
          if (t === sourceEl) {
            t.classList.add('is-linked-hover');
            return;
          }
          const tKeys = String(t.getAttribute('data-aff-keys') || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean);
          if (tKeys.some((k) => activeKeys.has(k))) {
            t.classList.add('is-linked-hover');
          }
        });
      };

      tokens.forEach((tok) => {
        tok.addEventListener('mouseenter', () => {
          applyHighlight(tok.getAttribute('data-aff-keys'), tok);
        });

        tok.addEventListener('mouseleave', () => {
          if (pinnedSource) {
            applyHighlight(pinnedSource.getAttribute('data-aff-keys'), pinnedSource);
          } else {
            clearHighlights();
          }
        });

        tok.addEventListener('focusin', () => {
          applyHighlight(tok.getAttribute('data-aff-keys'), tok);
        });

        tok.addEventListener('focusout', () => {
          if (pinnedSource) {
            applyHighlight(pinnedSource.getAttribute('data-aff-keys'), pinnedSource);
          } else {
            clearHighlights();
          }
        });

        tok.addEventListener('click', (e) => {
          e.stopPropagation();
          if (pinnedSource === tok) {
            pinnedSource = null;
            clearHighlights();
          } else {
            pinnedSource = tok;
            applyHighlight(tok.getAttribute('data-aff-keys'), tok);
          }
        });
      });

      card.addEventListener('mouseleave', () => {
        if (!pinnedSource) clearHighlights();
      });
    });
  }

  function renderList(items, totalMatchingCount) {
    if (!listEl) return;
    if (totalCountEl) totalCountEl.textContent = Number(totalMatchingCount || 0).toLocaleString();

    if (!items.length) {
      listEl.innerHTML = `
        <div class="pub-empty-inline">
          ไม่พบผลงานวิจัยตีพิมพ์ที่ตรงกับเงื่อนไขที่เลือก
        </div>
      `;
      return;
    }

    const offset = (currentPage - 1) * PAGE_SIZE;

    listEl.innerHTML = items
      .map((pub, idx) => {
        const itemNumber = offset + idx + 1;
        const journalMetaParts = [
          pub.volume ? `Vol. ${pub.volume}` : '',
          pub.issue ? `Issue ${pub.issue}` : '',
          pub.pages ? `pp. ${pub.pages}` : '',
          pub.artNo && pub.artNo !== '-' ? `Art. No. ${pub.artNo}` : '',
          pub.pageStart && pub.pageStart !== '-' ? `Page start ${pub.pageStart}` : ''
        ].filter(Boolean);

        const journalDisplay = journalMetaParts.length
          ? `${pub.journal} (${journalMetaParts.join(', ')})`
          : pub.journal;

        const quartileDisplay =
          pub.quartile !== 'N/A' && pub.citeScore !== null
            ? `${pub.quartile} (CiteScore: ${pub.citeScore}${pub.citeScorePercentile !== null ? `, ${pub.citeScorePercentile}%` : ''})`
            : pub.quartile;

        const detailHref = pub.url
          ? escapeAttr(pub.url)
          : pub.doi
          ? `https://doi.org/${encodeURIComponent(pub.doi)}`
          : '#';

        return `
          <article class="pub-compact-card">
            <div class="pub-compact-top">
              <span class="pub-compact-index">ผลงานที่ ${itemNumber.toLocaleString()}</span>
              <div class="pub-compact-actions">
                <span class="pub-compact-cit">Citations: <strong>${pub.citations.toLocaleString()}</strong></span>
                <a href="${detailHref}" target="_blank" rel="noopener noreferrer" class="pub-compact-link">Details</a>
              </div>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Title</span>
              <strong class="pub-compact-title">${escapeHtml(pub.title)}</strong>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Authors</span>
              <span class="pub-compact-val">${pub.authorsHtml || escapeHtml(pub.authorsText)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Affiliations</span>
              <span class="pub-compact-val">${pub.authorsWithAffilHtml || escapeHtml(pub.authorsWithAffilText)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Year</span>
              <span class="pub-compact-val">${escapeHtml(pub.year)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Journal</span>
              <span class="pub-compact-val">${escapeHtml(journalDisplay)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">ISSN</span>
              <span class="pub-compact-val pub-issn-val">${escapeHtml(pub.issnDisplay)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Quartile</span>
              <span class="pub-compact-val">${escapeHtml(quartileDisplay)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Type / DOI</span>
              <span class="pub-compact-val">
                ${escapeHtml(pub.docType)}${pub.doi ? ` • ${escapeHtml(pub.doi)}` : ''}
              </span>
            </div>
          </article>
        `;
      })
      .join('');

    bindAuthorAffiliationHover(listEl);
  }

  function applyFilters() {
    const q = (searchInput?.value || '').trim().toLowerCase();

    const byKeyword = allPublications.filter((item) => {
      if (!q) return true;
      const hay = `${item.title} ${item.authorsText} ${item.authorsWithAffilText} ${item.craAuthorsText} ${item.affiliationsText} ${item.journal} ${item.issnDisplay} ${item.artNo} ${item.pageStart} ${item.subjectsText} ${item.year} ${item.docType} ${item.quartile} ${item.doi}`.toLowerCase();
      return hay.includes(q);
    });

    renderAllSidebarFacets(byKeyword);
    renderSubjectBreakdown(byKeyword);
    renderSubjectTreemap(byKeyword);

    const filtered = byKeyword.filter((item) => {
      if (selectedDocType !== 'all' && item.docType !== selectedDocType) return false;
      if (selectedYear !== 'all' && item.year !== selectedYear) return false;
      if (selectedQuartile !== 'all' && item.quartile !== selectedQuartile) return false;
      if (selectedSubject !== 'all' && !item.subjectsList.includes(selectedSubject)) return false;
      if (
        selectedAffiliation !== 'all' &&
        !getFacetAffiliationsForItem(item).includes(selectedAffiliation)
      ) {
        return false;
      }
      return true;
    });

    const chartBase = byKeyword.filter((item) => {
      if (selectedDocType !== 'all' && item.docType !== selectedDocType) return false;
      if (selectedQuartile !== 'all' && item.quartile !== selectedQuartile) return false;
      if (selectedSubject !== 'all' && !item.subjectsList.includes(selectedSubject)) return false;
      if (
        selectedAffiliation !== 'all' &&
        !getFacetAffiliationsForItem(item).includes(selectedAffiliation)
      ) {
        return false;
      }
      return true;
    });

    renderStackedFiveYearChart(chartBase);

    const sortedFiltered = sortItems(filtered);
    const totalPages = Math.max(1, Math.ceil(sortedFiltered.length / PAGE_SIZE));
    currentPage = Math.min(Math.max(1, currentPage), totalPages);

    const startIdx = (currentPage - 1) * PAGE_SIZE;
    const pageSlice = sortedFiltered.slice(startIdx, startIdx + PAGE_SIZE);

    renderList(pageSlice, sortedFiltered.length);
    renderPagination(sortedFiltered.length, pageSlice.length);

    const pageCacheKey = `page-${currentPage}-${pageSlice.map((x) => x.id).join(',')}`;
    if (pageSlice.length > 0 && !enrichedPageKeys.has(pageCacheKey)) {
      enrichItemsWithAbstractDetails(pageSlice, pageCacheKey).then((updated) => {
        if (updated) applyFilters();
      });
    }
  }

  async function fetchScopusBatch(startIndex, count) {
    const endpoint = new URL('https://api.elsevier.com/content/search/scopus');
    endpoint.searchParams.set('query', `AF-ID(${AFFILIATION_ID})`);
    endpoint.searchParams.set('sort', '-coverDate');
    endpoint.searchParams.set('count', String(count));
    endpoint.searchParams.set('start', String(startIndex));

    const res = await fetch(endpoint.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-ELS-APIKey': SCOPUS_API_KEY
      }
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    return res.json();
  }

  async function fetchAllScopusPublications() {
    if (isFetching) return;
    isFetching = true;

    if (statusBox) {
      statusBox.hidden = false;
      statusBox.textContent = 'กำลังโหลดข้อมูลผลงานวิจัยตีพิมพ์...';
    }
    if (layoutGrid) layoutGrid.hidden = true;

    try {
      const firstData = await fetchScopusBatch(0, FETCH_BATCH_SIZE);
      totalScopusResults = Number(firstData?.['search-results']?.['opensearch:totalResults'] ?? 0);

      const merged = [];
      const seenIds = new Set();

      const appendNormalized = (rawData, startIdx) => {
        const items = normalizeScopusEntries(rawData, startIdx);
        items.forEach((item) => {
          const key = item.id || `${item.title}-${item.year}`;
          if (!seenIds.has(key)) {
            seenIds.add(key);
            merged.push(item);
          }
        });
      };

      appendNormalized(firstData, 0);

      const remainingStarts = [];
      for (let start = FETCH_BATCH_SIZE; start < totalScopusResults; start += FETCH_BATCH_SIZE) {
        remainingStarts.push(start);
      }

      if (statusBox && totalScopusResults > 0) {
        statusBox.textContent = `กำลังโหลดข้อมูลผลงานวิจัยตีพิมพ์... (${merged.length.toLocaleString()} / ${totalScopusResults.toLocaleString()} รายการ)`;
      }

      let cursor = 0;
      const workers = Array.from(
        { length: Math.min(FETCH_CONCURRENCY, remainingStarts.length) },
        async () => {
          while (cursor < remainingStarts.length) {
            const start = remainingStarts[cursor];
            cursor += 1;
            const batchData = await fetchScopusBatch(start, FETCH_BATCH_SIZE);
            appendNormalized(batchData, start);
            if (statusBox) {
              statusBox.textContent = `กำลังโหลดข้อมูลผลงานวิจัยตีพิมพ์... (${merged.length.toLocaleString()} / ${totalScopusResults.toLocaleString()} รายการ)`;
            }
          }
        }
      );

      await Promise.all(workers);

      allPublications = merged;
      if (!totalScopusResults) totalScopusResults = allPublications.length;

      if (statusBox) statusBox.hidden = true;
      if (layoutGrid) layoutGrid.hidden = false;
      if (sourceNoteEl) {
        sourceNoteEl.textContent = '';
        sourceNoteEl.hidden = true;
      }

      updateSummaryKpis(allPublications);
    } catch (err) {
      if (statusBox) {
        statusBox.hidden = false;
        statusBox.textContent = `ไม่สามารถดึงข้อมูลจาก Elsevier Scopus API ได้ (${err.message}) กรุณาตรวจสอบ API Key หรือสิทธิ์การเรียกใช้งาน`;
      }
      if (layoutGrid) layoutGrid.hidden = true;
    } finally {
      isFetching = false;
      applyFilters();
    }
  }

  function goToPage(pageNumber) {
    currentPage = pageNumber;
    applyFilters();
    document.querySelector('.pub-results-toolbar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function init() {
    if (level !== 'international') {
      if (statusBox) {
        statusBox.hidden = false;
        statusBox.textContent = 'ข้อมูลผลงานวิจัยตีพิมพ์ระดับชาติอยู่ระหว่างจัดเตรียมแหล่งข้อมูล';
      }
      if (layoutGrid) layoutGrid.hidden = true;
      return;
    }

    if (!SCOPUS_API_KEY || SCOPUS_API_KEY === 'YOUR_ELSEVIER_API_KEY') {
      if (statusBox) {
        statusBox.hidden = false;
        statusBox.textContent = 'กรุณาระบุ SCOPUS_API_KEY ในไฟล์ js/publications.js ก่อนเริ่มดึงข้อมูล';
      }
      if (layoutGrid) layoutGrid.hidden = true;
      return;
    }

    await loadJournalMetricsFromSupabase();
    await fetchAllScopusPublications();
  }

  searchInput?.addEventListener('input', () => {
    currentPage = 1;
    applyFilters();
  });

  sortSelect?.addEventListener('change', applyFilters);

  clearYearChartBtn?.addEventListener('click', () => {
    selectedYear = 'all';
    currentPage = 1;
    applyFilters();
  });

  clearSubjectBtn?.addEventListener('click', () => {
    selectedSubject = 'all';
    currentPage = 1;
    applyFilters();
  });

  resetAllBtn?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    selectedDocType = 'all';
    selectedYear = 'all';
    selectedQuartile = 'all';
    selectedSubject = 'all';
    selectedAffiliation = 'all';
    if (sortSelect) sortSelect.value = 'newest';
    currentPage = 1;
    applyFilters();
  });

  init();
})();