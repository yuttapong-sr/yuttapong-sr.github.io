const SANITY_PROJECT_ID = 'sttqd5ve';
const SANITY_DATASET = 'production';
const SANITY_API_VERSION = '2024-01-01';

function escapeHtml(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeImageUrl(url, params = '') {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('sanity.io')) {
      return `${parsed.toString()}${params}`;
    }
  } catch (_) {
    return '';
  }
  return '';
}

function formatThaiDateFull(isoDate) {
  if (!isoDate) return '';
  const months = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
}

function renderPortableText(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';

  return blocks
    .map((block) => {
      if (block._type === 'block') {
        const text = (block.children || [])
          .map((child) => {
            let str = escapeHtml(child.text || '');
            if (Array.isArray(child.marks)) {
              if (child.marks.includes('strong')) str = `<strong>${str}</strong>`;
              if (child.marks.includes('em')) str = `<em>${str}</em>`;
            }
            return str;
          })
          .join('');

        if (!text.trim()) return '';
        if (block.style === 'h2') return `<h2>${text}</h2>`;
        if (block.style === 'h3') return `<h3>${text}</h3>`;
        return `<p>${text}</p>`;
      }

      if (block._type === 'image' && block.imageUrl) {
        const imgUrl = safeImageUrl(block.imageUrl, '?w=900&auto=format');
        if (!imgUrl) return '';
        return `<img src="${imgUrl}" alt="${escapeHtml(block.alt || 'ภาพประกอบข่าว')}" loading="lazy">`;
      }

      return '';
    })
    .join('');
}

function renderGallerySection(gallery, title) {
  if (!Array.isArray(gallery) || gallery.length === 0) return '';

  const itemsHtml = gallery
    .map((entry, idx) => {
      const url = typeof entry === 'string' ? entry : entry?.url;
      const caption = typeof entry === 'string' ? '' : entry?.caption;
      const imgUrl = safeImageUrl(url, '?w=600&auto=format');
      if (!imgUrl) return '';

      const altText = caption
        ? `${escapeHtml(title)} - ${escapeHtml(caption)}`
        : `${escapeHtml(title)} - ภาพที่ ${idx + 1}`;
      const captionHtml = caption
        ? `<figcaption class="news-gallery-caption">${escapeHtml(caption)}</figcaption>`
        : '';

      return `
        <figure class="news-gallery-item">
          <img src="${imgUrl}" alt="${altText}" loading="lazy">
          ${captionHtml}
        </figure>
      `;
    })
    .filter(Boolean)
    .join('');

  if (!itemsHtml) return '';

  return `
    <section class="news-gallery-section" aria-label="ภาพบรรยากาศเพิ่มเติม">
      <h2 class="news-gallery-title">ภาพบรรยากาศเพิ่มเติม</h2>
      <div class="news-gallery-grid">
        ${itemsHtml}
      </div>
    </section>
  `;
}

async function loadNewsDetail() {
  const container = document.getElementById('newsDetailContainer');
  if (!container) return;

  const params = new URLSearchParams(window.location.search);
  const newsId = params.get('id');

  if (!newsId) {
    container.innerHTML = `
      <a href="index.html" class="news-back-link">&lsaquo; กลับสู่หน้าหลัก SRD Portal</a>
      <p>ไม่พบรหัสข่าวที่ต้องการเปิดอ่าน</p>
    `;
    return;
  }

  const query = `
    *[_type == "news" && _id == $id][0]{
      _id,
      title,
      category,
      summary,
      publishStart,
      "imageUrl": mainImage.asset->url,
      body[]{
        ...,
        "imageUrl": asset->url
      },
      gallery[]{
        caption,
        "url": asset->url
      }
    }
  `;

  const endpoint = `https://${SANITY_PROJECT_ID}.apicdn.sanity.io/v${SANITY_API_VERSION}/data/query/${SANITY_DATASET}?query=${encodeURIComponent(query)}&%24id=${encodeURIComponent(JSON.stringify(newsId))}`;

  try {
    const res = await fetch(endpoint);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    const item = data.result;

    if (!item) {
      container.innerHTML = `
        <a href="index.html" class="news-back-link">&lsaquo; กลับสู่หน้าหลัก SRD Portal</a>
        <p>ไม่พบข้อมูลข่าวสารนี้ หรือข่าวอาจถูกนำออกแล้ว</p>
      `;
      return;
    }

    document.title = `${item.title} | SRD Portal`;

    const dateText = formatThaiDateFull(item.publishStart);
    const categoryHtml = item.category
      ? `<span class="news-category-badge">${escapeHtml(item.category)}</span>`
      : '';

    const coverSafeUrl = safeImageUrl(item.imageUrl, '?w=1000&auto=format');
    const coverHtml = coverSafeUrl
      ? `<img src="${coverSafeUrl}" alt="${escapeHtml(item.title)}" class="news-detail-cover">`
      : '';

    const bodyHtml =
      renderPortableText(item.body) ||
      `<p>${escapeHtml(item.summary || 'ยังไม่มีรายละเอียดเนื้อหาเพิ่มเติม')}</p>`;

    const galleryHtml = renderGallerySection(item.gallery, item.title);

    container.innerHTML = `
      <a href="index.html" class="news-back-link">&lsaquo; กลับสู่หน้าหลัก SRD Portal</a>
      <div class="news-meta-bar">
        ${categoryHtml}
        <span>${dateText}</span>
      </div>
      <h1 class="news-detail-title">${escapeHtml(item.title)}</h1>
      ${coverHtml}
      <div class="news-detail-body">${bodyHtml}</div>
      ${galleryHtml}
    `;
  } catch (err) {
    console.error('โหลดรายละเอียดข่าวไม่สำเร็จ:', err);
    container.innerHTML = `
      <a href="index.html" class="news-back-link">&lsaquo; กลับสู่หน้าหลัก SRD Portal</a>
      <p>เกิดข้อผิดพลาดในการโหลดข้อมูลข่าวจากระบบ</p>
    `;
  }
}

document.addEventListener('DOMContentLoaded', loadNewsDetail);