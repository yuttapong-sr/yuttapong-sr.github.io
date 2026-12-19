(function () {
  // ใช้ค่าเดียวกับระบบข่าว (initSanityNews) ในโปรเจกต์ของคุณ
  const SANITY_PROJECT_ID = 'sttqd5ve';
  const SANITY_DATASET = 'production';
  const SANITY_API_VERSION = '2024-01-01';

  const CATEGORY_META = {
    act: { label: 'พ.ร.บ.', badgeClass: 'reg-badge--law' },
    'by-law': { label: 'ข้อบังคับ', badgeClass: 'reg-badge--regulation' },
    regulation: { label: 'ระเบียบ', badgeClass: 'reg-badge--regulation' },
    order: { label: 'คำสั่ง', badgeClass: 'reg-badge--order' },
    announcement: { label: 'ประกาศ', badgeClass: 'reg-badge--order' },
    guideline: { label: 'หลักเกณฑ์/แนวปฏิบัติ', badgeClass: 'reg-badge--guideline' }
  };

  const listEl = document.querySelector('.reg-list');
  const searchInput = document.querySelector('.reg-search-box input');
  const filterTabs = document.querySelectorAll('.reg-tab');
  const resultCountEl = document.querySelector('.reg-result-meta strong');
  const emptyStateEl = document.querySelector('.reg-empty-state');
  const resetBtn = document.getElementById('regResetBtn');

  let allDocs = [];
  let activeCategory = 'all';

  function formatFileSize(bytes) {
    if (!bytes || isNaN(bytes)) return '';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatThaiDate(dateStr) {
    if (!dateStr) return '';
    const parts = String(dateStr).split('-').map(Number);
    if (parts.length === 3 && parts.every((n) => !isNaN(n))) {
      const [year, month, day] = parts;
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC'
      });
    }
    const fallback = new Date(dateStr);
    if (isNaN(fallback.getTime())) return '';
    return fallback.toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function fetchRegulations() {
    const query = `*[_type == "regulation" && isActive == true] | order(year desc, publishedAt desc) {
      _id,
      title,
      category,
      year,
      version,
      effectiveDate,
      "files": files[]{
        fileType,
        "url": asset.asset->url,
        "size": asset.asset->size,
        "originalFilename": asset.asset->originalFilename
      }
    }`;

    const url = `https://${SANITY_PROJECT_ID}.api.sanity.io/v${SANITY_API_VERSION}/data/query/${SANITY_DATASET}?query=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.result || [];
  }

  function render() {
    if (!listEl) return;
    const keyword = (searchInput?.value || '').trim().toLowerCase();

    const filtered = allDocs.filter((doc) => {
      if (activeCategory !== 'all' && doc.category !== activeCategory) return false;
      if (!keyword) return true;
      const effectiveThai = formatThaiDate(doc.effectiveDate);
      const hay = `${doc.title} ${doc.year} ${doc.version || ''} ${doc.effectiveDate || ''} ${effectiveThai}`.toLowerCase();
      return hay.includes(keyword);
    });

    if (resultCountEl) resultCountEl.textContent = String(filtered.length);
    if (emptyStateEl) emptyStateEl.hidden = filtered.length > 0;

    listEl.innerHTML = filtered
      .map((doc) => {
        const meta = CATEGORY_META[doc.category] || {
          label: 'เอกสาร',
          badgeClass: 'reg-badge--law'
        };

        const filesHtml = (doc.files || [])
          .filter((f) => f && f.url)
          .map((f) => {
            const type = (f.fileType || 'pdf').toUpperCase();
            const sizeText = formatFileSize(f.size);
            const btnLabel = type === 'pdf' ? 'เปิดดูเอกสาร' : 'ดาวน์โหลด';
            const downloadAttr = type === 'pdf' ? '' : `download="${escapeHtml(f.originalFilename || '')}"`;

            return `
              <a
                href="${escapeHtml(f.url)}"
                target="_blank"
                rel="noopener noreferrer"
                ${downloadAttr}
                class="reg-btn-download"
              >
                <span class="file-badge file-badge--${escapeHtml(type)}">${escapeHtml(type)}</span>
                <span>${escapeHtml(btnLabel)}</span>
                ${sizeText ? `<small>(${escapeHtml(sizeText)})</small>` : ''}
              </a>
            `;
          })
          .join('');

        const effectiveFormatted = formatThaiDate(doc.effectiveDate);
        const effectiveHtml = effectiveFormatted
          ? `<p class="reg-effective-date">มีผลบังคับใช้เมื่อวันที่ ${escapeHtml(effectiveFormatted)}</p>`
          : '';

        return `
          <article class="reg-item" data-category="${escapeHtml(doc.category)}">
            <div class="reg-item-main">
              <div class="reg-item-badges">
                <span class="reg-badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>
                <span class="reg-year">พ.ศ. ${escapeHtml(doc.year)}</span>
                ${doc.version ? `<span class="reg-year">• ${escapeHtml(doc.version)}</span>` : ''}
              </div>
              <h3>${escapeHtml(doc.title)}</h3>
              ${effectiveHtml}
            </div>
            <div class="reg-item-actions">${filesHtml}</div>
          </article>
        `;
      })
      .join('');
  }

  async function init() {
    try {
      allDocs = await fetchRegulations();
      render();
    } catch (err) {
      console.error('โหลดเอกสารจาก Sanity ไม่สำเร็จ:', err);
      if (listEl) {
        listEl.innerHTML = `<p style="text-align:center;color:#64748B;padding:24px;">ไม่สามารถโหลดรายการเอกสารได้ในขณะนี้</p>`;
      }
    }
  }

  filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      filterTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      activeCategory = tab.getAttribute('data-category') || 'all';
      render();
    });
  });

  resetBtn?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    activeCategory = 'all';
    filterTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.getAttribute('data-category') === 'all');
    });
    render();
  });

  searchInput?.addEventListener('input', render);
  init();
})();