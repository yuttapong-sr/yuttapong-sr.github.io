document.addEventListener('DOMContentLoaded', () => {
  // เผื่อกรณีหน้าไหนไม่ได้ใช้ layout.js แทรก header ทีหลัง
  if (typeof window.initBusinessHours === 'function') {
    window.initBusinessHours();
  }

  // ==========================================
  // 0.5 SCROLL HEADER BEHAVIOR (ซ่อนแถบสีน้ำเงินเมื่อเลื่อนลง และให้แถบเมนูชิดขอบบนสุด)
  // ==========================================
  function handleHeaderScroll() {
    const topBarEl = document.querySelector('.top-bar');
    const navbarEl = document.querySelector('.navbar');
    if (!navbarEl) return;

    if (window.scrollY > 40) {
      topBarEl?.classList.add('is-hidden-on-scroll');
      navbarEl.classList.add('is-scrolled');
      document.body.classList.add('has-fixed-navbar');
    } else {
      topBarEl?.classList.remove('is-hidden-on-scroll');
      navbarEl.classList.remove('is-scrolled');
      document.body.classList.remove('has-fixed-navbar');
    }
  }

  handleHeaderScroll();
  document.addEventListener('srd:layoutReady', handleHeaderScroll);
  window.addEventListener('scroll', handleHeaderScroll, { passive: true });

  // ==========================================
  // 1. HERO SLIDER (เลื่อนแบบแมนนวลด้วยปุ่ม < > ไม่มีตัวเลขกำกับ)
  // ==========================================
  const heroImages = [
    'assets/slide-1.jpg'
    // เพิ่ม path รูปภาพใหม่ต่อท้ายตรงนี้ได้เรื่อย ๆ เช่น 'assets/slide-2.jpg'
  ];

  const slidesTrack = document.getElementById('heroSlides');
  const heroPrevBtn = document.getElementById('heroPrev');
  const heroNextBtn = document.getElementById('heroNext');

  if (slidesTrack && heroImages.length > 0) {
    let activeIndex = 0;

    function renderHeroSlides() {
      slidesTrack.innerHTML = '';

      heroImages.forEach((imgSrc, index) => {
        const slide = document.createElement('div');
        slide.className = `hero-slide ${index === 0 ? 'active' : ''}`;
        slide.style.backgroundImage = `url('${imgSrc}')`;
        slidesTrack.appendChild(slide);
      });
    }

    function goToSlide(index) {
      const total = heroImages.length;
      activeIndex = (index + total) % total;

      const allSlides = slidesTrack.querySelectorAll('.hero-slide');
      allSlides.forEach((slide, i) => {
        slide.classList.toggle('active', i === activeIndex);
      });
    }

    renderHeroSlides();

    heroNextBtn?.addEventListener('click', () => {
      goToSlide(activeIndex + 1);
    });

    heroPrevBtn?.addEventListener('click', () => {
      goToSlide(activeIndex - 1);
    });
  }

  // ==========================================
  // 2. INTERACTIVE CALENDAR (ปฏิทินรายเดือน พ.ศ.)
  // ==========================================
  const monthYearEl = document.getElementById('calendarMonthYear');
  const daysContainer = document.getElementById('calendarDays');
  const prevBtn = document.getElementById('prevMonth');
  const nextBtn = document.getElementById('nextMonth');

  if (monthYearEl && daysContainer) {
    const thaiMonths = [
      'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
      'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];

    // กำหนดวันที่มีกิจกรรม (รูปแบบ YYYY-MM-DD) เพื่อแสดงจุดสีส้มบนปฏิทิน
    const eventDates = [
      '2026-11-25',
      '2026-12-04',
      '2026-12-18'
    ];

    const currentDate = new Date();
    let currentMonth = currentDate.getMonth();
    let currentYear = currentDate.getFullYear();

    function renderCalendar(month, year) {
      daysContainer.innerHTML = '';
      monthYearEl.textContent = `${thaiMonths[month]} ${year + 543}`;

      const firstDay = new Date(year, month, 1).getDay();
      const totalDays = new Date(year, month + 1, 0).getDate();
      const today = new Date();

      // ช่องว่างก่อนวันที่ 1 ของเดือน
      for (let i = 0; i < firstDay; i++) {
        const emptyCell = document.createElement('div');
        emptyCell.className = 'cal-day empty';
        daysContainer.appendChild(emptyCell);
      }

      // สร้างวันที่ 1 ถึงวันสุดท้ายของเดือน
      for (let day = 1; day <= totalDays; day++) {
        const dayCell = document.createElement('div');
        dayCell.className = 'cal-day';
        dayCell.textContent = day;

        // เช็กว่าเป็นวันปัจจุบันหรือไม่
        if (
          day === today.getDate() &&
          month === today.getMonth() &&
          year === today.getFullYear()
        ) {
          dayCell.classList.add('today');
        }

        // เช็กว่าตรงกับวันที่มีกิจกรรมหรือไม่
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (eventDates.includes(dateStr)) {
          dayCell.classList.add('has-event');
          dayCell.title = 'มีกำหนดการกิจกรรม';
        }

        daysContainer.appendChild(dayCell);
      }
    }

    prevBtn?.addEventListener('click', () => {
      currentMonth--;
      if (currentMonth < 0) {
        currentMonth = 11;
        currentYear--;
      }
      renderCalendar(currentMonth, currentYear);
    });

    nextBtn?.addEventListener('click', () => {
      currentMonth++;
      if (currentMonth > 11) {
        currentMonth = 0;
        currentYear++;
      }
      renderCalendar(currentMonth, currentYear);
    });

    renderCalendar(currentMonth, currentYear);
  }
});

function initNavDropdowns() {
    const dropdowns = document.querySelectorAll('.nav-dropdown');
    if (!dropdowns.length) return;

    function closeAllDropdowns(exceptEl = null) {
      dropdowns.forEach((item) => {
        if (item !== exceptEl) {
          item.classList.remove('open');
          item.querySelector('.nav-dropdown-toggle')?.setAttribute('aria-expanded', 'false');
        }
      });
    }

    dropdowns.forEach((dropdown) => {
      const toggle = dropdown.querySelector('.nav-dropdown-toggle');

      if (dropdown.dataset.hoverBound !== 'true') {
        dropdown.dataset.hoverBound = 'true';

        // ชี้เมนูใด -> ปิดเมนูอื่นทันที และเปิดเมนูปัจจุบัน
        dropdown.addEventListener('mouseenter', () => {
          closeAllDropdowns(dropdown);
          dropdown.classList.add('open');
          toggle?.setAttribute('aria-expanded', 'true');
        });

        // นำเมาส์ออกจากเมนูนั้น -> ปิด dropdown ทันที
        dropdown.addEventListener('mouseleave', () => {
          dropdown.classList.remove('open');
          toggle?.setAttribute('aria-expanded', 'false');
        });

        // กดลิงก์ย่อยด้านใน -> ปิดเมนูทันที
        dropdown.querySelectorAll('.dropdown-menu a').forEach((link) => {
          link.addEventListener('click', () => {
            closeAllDropdowns();
          });
        });
      }

      if (toggle && toggle.dataset.clickBound !== 'true') {
        toggle.dataset.clickBound = 'true';
        toggle.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const isOpen = dropdown.classList.contains('open');
          closeAllDropdowns(isOpen ? null : dropdown);
          dropdown.classList.toggle('open', !isOpen);
          toggle.setAttribute('aria-expanded', String(!isOpen));
        });
      }
    });

    if (!document.body.dataset.navOutsideBound) {
      document.body.dataset.navOutsideBound = 'true';
      document.addEventListener('click', () => closeAllDropdowns());
    }
  }

  initNavDropdowns();
  document.addEventListener('srd:layoutReady', initNavDropdowns);

// ==========================================
// ดึงข้อมูลข่าวสารและประกาศจาก Sanity CMS
// ==========================================
function escapeNewsHtml(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmptyNewsState(container, titleText, descText) {
  if (!container) return;
  container.innerHTML = `
    <div class="news-empty-state" style="grid-column: 1 / -1; background: var(--white); border: 1px solid var(--border-color); border-left: 4px solid var(--primary-navy); border-radius: 10px; padding: 32px 24px; text-align: center;">
      <p style="font-size: 1rem; font-weight: 600; color: var(--primary-navy); margin-bottom: 6px;">${escapeNewsHtml(titleText)}</p>
      <p style="font-size: 0.9rem; color: var(--text-muted); margin: 0;">${escapeNewsHtml(descText)}</p>
    </div>
  `;
}

async function initSanityNews() {
  const PROJECT_ID = 'sttqd5ve';
  const DATASET = 'production';
  const API_VERSION = '2024-01-01';

  const featuredContainer = document.querySelector('#featured-news .featured-cards-grid');
  const latestContainer = document.querySelector('#updates .news-list');

  const query = encodeURIComponent(`
    *[_type == "news" 
      && isPublished == true 
      && (!defined(publishStart) || publishStart <= now()) 
      && (!defined(publishEnd) || publishEnd >= now())
    ] | order(publishStart desc) {
      _id,
      title,
      displayZone,
      category,
      summary,
      publishStart,
      "imageUrl": mainImage.asset->url
    }
  `);

  const url = `https://${PROJECT_ID}.apicdn.sanity.io/v${API_VERSION}/data/query/${DATASET}?query=${query}`;

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    const allNews = data.result || [];

    // 1. โซน "ความเคลื่อนไหวและกิจกรรม" (การ์ดภาพ 4 คอลัมน์)
    const featuredItems = allNews.filter((item) => item.displayZone === 'featured').slice(0, 4);
    if (featuredContainer) {
      if (featuredItems.length > 0) {
        featuredContainer.innerHTML = featuredItems
          .map((item) => {
            const dateText = formatThaiDateShort(item.publishStart);
            const imgSrc = item.imageUrl ? `${item.imageUrl}?w=640&auto=format` : 'assets/news-1.jpg';
            return `
              <article class="feat-card">
                <div class="feat-thumb">
                  <img src="${imgSrc}" alt="${escapeNewsHtml(item.title)}">
                </div>
                <div class="feat-body">
                  <h3>${escapeNewsHtml(item.title)}</h3>
                </div>
                <div class="feat-footer">
                  <span class="feat-meta">${dateText}</span>
                  <a href="news-detail.html?id=${encodeURIComponent(item._id)}" class="feat-btn">อ่านต่อ &rsaquo;</a>
                </div>
              </article>
            `;
          })
          .join('');
      } else {
        renderEmptyNewsState(
          featuredContainer,
          'ยังไม่มีความเคลื่อนไหวและกิจกรรมที่เปิดเผยแพร่ในช่วงเวลานี้',
          'ระบบจะแสดงข่าวสารและกิจกรรมของหน่วยงานโดยอัตโนมัติเมื่อมีการเผยแพร่รายการใหม่'
        );
      }
    }

    // 2. โซน "ข่าวสารและประกาศล่าสุด" (รายการด้านล่าง)
    const latestItems = allNews.filter((item) => item.displayZone === 'latest').slice(0, 5);
    if (latestContainer) {
      if (latestItems.length > 0) {
        latestContainer.innerHTML = latestItems
          .map((item) => {
            const dateText = formatThaiDateMonth(item.publishStart);
            return `
              <article class="news-card">
                <span class="news-date">${dateText}</span>
                <h4><a href="news-detail.html?id=${encodeURIComponent(item._id)}" style="color: inherit; text-decoration: none;">${escapeNewsHtml(item.title)}</a></h4>
                <p>${escapeNewsHtml(item.summary || '')}</p>
              </article>
            `;
          })
          .join('');
      } else {
        renderEmptyNewsState(
          latestContainer,
          'ยังไม่มีข่าวสารและประกาศล่าสุดในช่วงเวลานี้',
          'สามารถตรวจสอบแบบฟอร์มและเอกสารสำคัญได้จากรายการด้านข้าง'
        );
      }
    }
  } catch (error) {
    console.error('เกิดข้อผิดพลาดในการโหลดข่าวจาก Sanity:', error);
    renderEmptyNewsState(
      featuredContainer,
      'ไม่สามารถโหลดข้อมูลข่าวสารได้ชั่วคราว',
      'กรุณาลองรีเฟรชหน้าเว็บใหม่อีกครั้ง หรือติดต่อผู้ดูแลระบบ'
    );
    renderEmptyNewsState(
      latestContainer,
      'ไม่สามารถโหลดรายการประกาศได้ชั่วคราว',
      'กรุณาลองรีเฟรชหน้าเว็บใหม่อีกครั้ง'
    );
  }
}

// ฟังก์ชันแปลงวันที่เป็นรูปแบบ 28/11/2569
function formatThaiDateShort(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear() + 543;
  return `${day}/${month}/${year}`;
}

// ฟังก์ชันแปลงวันที่เป็นรูปแบบ 28 พ.ย. 2569
function formatThaiDateMonth(isoString) {
  if (!isoString) return '';
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const d = new Date(isoString);
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSanityNews);
} else {
  initSanityNews();
}