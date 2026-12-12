(function () {
  // ==========================================
  // ตั้งค่าการเชื่อมต่อ Elsevier Scopus API
  // ==========================================
  const SCOPUS_API_KEY = '6000648f4dca96aea4f7227f3ed61154'; // <-- วาง API Key จริงที่นี่
  const AFFILIATION_ID = '60022464'; // <-- รหัสหน่วยงาน (Affiliation ID)
  const PAGE_SIZE = 25; // จำนวนผลงานต่อหน้า
  const QUARTILE_ORDER = ['Q1', 'Q2', 'Q3', 'Q4', 'N/A'];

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

  const pageCache = new Map(); // pageNumber -> items array
  let totalScopusResults = 0;
  let currentPage = 1;
  let isFetching = false;

  let selectedDocType = 'all';
  let selectedYear = 'all';
  let selectedQuartile = 'all';
  let selectedSubject = 'all';
  let selectedAffiliation = 'all';

  function getCachedItemsFlat() {
    const pages = Array.from(pageCache.keys()).sort((a, b) => a - b);
    const merged = [];
    pages.forEach((p) => {
      const arr = pageCache.get(p) || [];
      merged.push(...arr);
    });
    return merged;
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

  function extractAllAuthors(item) {
    if (Array.isArray(item.author) && item.author.length > 0) {
      const names = item.author
        .map((a) => a['authname'] || a['ce:indexed-name'] || a['given-name'] || '')
        .map((s) => String(s).trim())
        .filter(Boolean);
      if (names.length > 0) {
        return Array.from(new Set(names));
      }
    }
    const creator = String(item['dc:creator'] || '').trim();
    return creator ? [creator] : ['ไม่ระบุผู้แต่ง'];
  }

  function extractAffiliations(item) {
    const list = [];
    if (Array.isArray(item.affiliation)) {
      item.affiliation.forEach((aff) => {
        const name = String(aff['affilname'] || '').trim();
        if (name) list.push(name);
      });
    }
    return list.length > 0 ? Array.from(new Set(list)) : ['ไม่ระบุหน่วยงาน'];
  }

  function extractSubjectAreas(item) {
    const rawSubj = item['subject-area'] || item['dc:subject'] || [];
    const list = [];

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
      const authorsList = extractAllAuthors(item);
      const affiliationsList = extractAffiliations(item);
      const subjectsList = extractSubjectAreas(item);
      const quartile = normalizeQuartile(
        item['prism:quartile'] || item['quartile'] || item['sjrQuartile']
      );

      const scopusLink =
        (Array.isArray(item.link)
          ? item.link.find((l) => l['@ref'] === 'scopus')?.['@href'] || item.link[0]?.['@href']
          : '') || '';

      return {
        id: item['dc:identifier'] || `pub-${startIndex}-${idx}`,
        title: item['dc:title'] || 'ไม่ระบุชื่อเรื่อง',
        authorsList,
        authorsText: authorsList.join('; '),
        affiliationsList,
        affiliationsText: affiliationsList.join(', '),
        subjectsList,
        subjectsText: subjectsList.join(', '),
        journal: item['prism:publicationName'] || 'ไม่ระบุชื่อวารสาร',
        docType,
        quartile,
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
    if (kpiLoadedCount) kpiLoadedCount.textContent = String(items.length);
    if (kpiTotalCitations) kpiTotalCitations.textContent = citationsSum.toLocaleString();
    if (kpiFiveYearTotal) kpiFiveYearTotal.textContent = String(fiveYearSum);

    kpiStrip.hidden = false;
  }

  function renderStackedFiveYearChart(baseItems) {
    if (!vizGrid || !yearChartEl || !vizRangeLabel || !clearYearChartBtn) return;

    const { startYear, currentYear, years } = getFiveYearRange();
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

    vizRangeLabel.textContent = `ช่วงปี ${startYear} – ${currentYear} (แท่งซ้อนตาม Quartile)`;
    clearYearChartBtn.hidden = selectedYear === 'all';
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
            title="ปี ${yr} รวม ${total} รายการ"
          >
            <span class="pub-bar-count">${total}</span>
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
              <strong>${cnt}</strong>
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
            <span class="pub-facet-count">(${count})</span>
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
      x.affiliationsList.forEach((a) => {
        affCounts.set(a, (affCounts.get(a) || 0) + 1);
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
      copy.sort((a, b) => String(a.year).localeCompare(String(b.year)));
    } else if (mode === 'citations') {
      copy.sort((a, b) => (b.citations || 0) - (a.citations || 0));
    } else if (mode === 'quartile') {
      copy.sort(
        (a, b) => QUARTILE_ORDER.indexOf(a.quartile) - QUARTILE_ORDER.indexOf(b.quartile)
      );
    } else {
      copy.sort((a, b) => String(b.year).localeCompare(String(a.year)));
    }
    return copy;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(str) {
    const trimmed = String(str).trim();
    if (/^https?:\/\//i.test(trimmed)) return escapeHtml(trimmed);
    return '#';
  }

  function hasActiveFilter() {
    return Boolean(
      (searchInput?.value || '').trim() ||
        selectedDocType !== 'all' ||
        selectedYear !== 'all' ||
        selectedQuartile !== 'all' ||
        selectedSubject !== 'all' ||
        selectedAffiliation !== 'all'
    );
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

    const filteredMode = hasActiveFilter();
    const grandTotal = filteredMode
      ? totalMatchingItems
      : Math.max(totalScopusResults || 0, totalMatchingItems);

    if (grandTotal <= 0) {
      paginationWrap.hidden = true;
      return;
    }

    const totalPages = Math.max(1, Math.ceil(grandTotal / PAGE_SIZE));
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
      grandTotal,
      (safePage - 1) * PAGE_SIZE + displayedInPageCount
    );

    if (filteredMode) {
      paginationSummary.innerHTML = `แสดงผลงานที่ <strong>${startItem.toLocaleString()}–${endItem.toLocaleString()}</strong> จากผลกรองทั้งหมด <strong>${grandTotal.toLocaleString()}</strong> ผลงาน (หน้า ${safePage}/${totalPages})`;
    } else {
      paginationSummary.innerHTML = `กำลังแสดงถึงผลงานที่ <strong>${endItem.toLocaleString()}</strong> จากทั้งหมด <strong>${grandTotal.toLocaleString()}</strong> ผลงาน (หน้า ${safePage}/${totalPages})`;
    }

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

  function renderList(items) {
    if (!listEl || !totalCountEl) return;

    totalCountEl.textContent = String(items.length);

    if (!items.length) {
      listEl.innerHTML = `
        <div class="pub-empty-inline">
          ไม่พบผลงานวิจัยตีพิมพ์ที่ตรงกับเงื่อนไขที่เลือก
        </div>
      `;
      return;
    }

    const offset = hasActiveFilter() ? 0 : (currentPage - 1) * PAGE_SIZE;

    listEl.innerHTML = items
      .map((pub, idx) => {
        const itemNumber = offset + idx + 1;
        const journalVolIssue = [
          pub.volume ? `Vol. ${pub.volume}` : '',
          pub.issue ? `Issue ${pub.issue}` : '',
          pub.pages ? `pp. ${pub.pages}` : ''
        ]
          .filter(Boolean)
          .join(', ');

        const journalDisplay = journalVolIssue
          ? `${pub.journal} (${journalVolIssue})`
          : pub.journal;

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
                <span class="pub-compact-cit">Citations: <strong>${pub.citations}</strong></span>
                <a href="${detailHref}" target="_blank" rel="noopener noreferrer" class="pub-compact-link">Details</a>
              </div>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Title</span>
              <strong class="pub-compact-title">${escapeHtml(pub.title)}</strong>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Authors</span>
              <span class="pub-compact-val">${escapeHtml(pub.authorsText)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Affiliations</span>
              <span class="pub-compact-val">${escapeHtml(pub.affiliationsText)}</span>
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
              <span class="pub-compact-label">Quartile</span>
              <span class="pub-compact-val">${escapeHtml(pub.quartile)}</span>
            </div>

            <div class="pub-compact-row">
              <span class="pub-compact-label">Subject Area</span>
              <span class="pub-compact-val">${escapeHtml(pub.subjectsText)}</span>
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
  }

  function applyFilters() {
    const allCached = getCachedItemsFlat();
    const q = (searchInput?.value || '').trim().toLowerCase();

    const byKeyword = allCached.filter((item) => {
      if (!q) return true;
      const hay = `${item.title} ${item.authorsText} ${item.affiliationsText} ${item.journal} ${item.subjectsText} ${item.year} ${item.docType} ${item.quartile} ${item.doi}`.toLowerCase();
      return hay.includes(q);
    });

    renderAllSidebarFacets(byKeyword);
    renderSubjectBreakdown(byKeyword);

    const filtered = byKeyword.filter((item) => {
      if (selectedDocType !== 'all' && item.docType !== selectedDocType) return false;
      if (selectedYear !== 'all' && item.year !== selectedYear) return false;
      if (selectedQuartile !== 'all' && item.quartile !== selectedQuartile) return false;
      if (selectedSubject !== 'all' && !item.subjectsList.includes(selectedSubject)) return false;
      if (selectedAffiliation !== 'all' && !item.affiliationsList.includes(selectedAffiliation)) {
        return false;
      }
      return true;
    });

    const chartBase = byKeyword.filter((item) => {
      if (selectedDocType !== 'all' && item.docType !== selectedDocType) return false;
      if (selectedQuartile !== 'all' && item.quartile !== selectedQuartile) return false;
      if (selectedSubject !== 'all' && !item.subjectsList.includes(selectedSubject)) return false;
      if (selectedAffiliation !== 'all' && !item.affiliationsList.includes(selectedAffiliation)) {
        return false;
      }
      return true;
    });

    renderStackedFiveYearChart(chartBase);

    const sortedFiltered = sortItems(filtered);
    const filteredMode = hasActiveFilter();

    if (filteredMode) {
      const totalPages = Math.max(1, Math.ceil(sortedFiltered.length / PAGE_SIZE));
      currentPage = Math.min(Math.max(1, currentPage), totalPages);
      const startIdx = (currentPage - 1) * PAGE_SIZE;
      const pageSlice = sortedFiltered.slice(startIdx, startIdx + PAGE_SIZE);
      renderList(pageSlice);
      renderPagination(sortedFiltered.length, pageSlice.length);
    } else {
      const currentPageItems = pageCache.get(currentPage) || [];
      const sortedPage = sortItems(currentPageItems);
      renderList(sortedPage);
      renderPagination(sortedPage.length, sortedPage.length);
    }
  }

  async function fetchScopusPage(pageNumber, isInitial) {
    if (isFetching) return;
    isFetching = true;
    currentPage = pageNumber;

    const startIndex = (pageNumber - 1) * PAGE_SIZE;

    if (isInitial && statusBox) {
      statusBox.hidden = false;
      statusBox.textContent = 'กำลังโหลดข้อมูลผลงานวิจัยตีพิมพ์...';
    } else if (paginationBar) {
      paginationBar.querySelectorAll('button').forEach((b) => {
        b.disabled = true;
      });
    }

    try {
      const endpoint = new URL('https://api.elsevier.com/content/search/scopus');
      endpoint.searchParams.set('query', `AF-ID(${AFFILIATION_ID})`);
      endpoint.searchParams.set('sort', '-coverDate');
      endpoint.searchParams.set('count', String(PAGE_SIZE));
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

      const data = await res.json();
      totalScopusResults = Number(data?.['search-results']?.['opensearch:totalResults'] ?? 0);
      const pageItems = normalizeScopusEntries(data, startIndex);

      pageCache.set(pageNumber, pageItems);

      if (statusBox) statusBox.hidden = true;
      if (layoutGrid) layoutGrid.hidden = false;

      const flatCached = getCachedItemsFlat();
      if (sourceNoteEl) {
        sourceNoteEl.textContent = `• หน้า ${pageNumber} (แคชแล้ว ${flatCached.length.toLocaleString()} จาก ${totalScopusResults.toLocaleString()} รายการใน Scopus)`;
      }

      updateSummaryKpis(flatCached);
    } catch (err) {
      if (isInitial) {
        if (statusBox) {
          statusBox.hidden = false;
          statusBox.textContent = `ไม่สามารถดึงข้อมูลจาก Elsevier Scopus API ได้ (${err.message}) กรุณาตรวจสอบ API Key หรือสิทธิ์การเรียกใช้งาน`;
        }
        if (layoutGrid) layoutGrid.hidden = true;
      } else if (paginationSummary) {
        paginationSummary.textContent = `ไม่สามารถโหลดหน้า ${pageNumber} ได้ (${err.message}) กรุณาลองใหม่อีกครั้ง`;
      }
    } finally {
      isFetching = false;
      applyFilters();
    }
  }

  function goToPage(pageNumber) {
    currentPage = pageNumber;
    if (pageCache.has(pageNumber) || hasActiveFilter()) {
      applyFilters();
      document.querySelector('.pub-results-toolbar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    fetchScopusPage(pageNumber, false);
    document.querySelector('.pub-results-toolbar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function init() {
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

    fetchScopusPage(1, true);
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