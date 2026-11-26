window.initBusinessHours = function initBusinessHours() {
  const hoursDropdown = document.getElementById('hoursDropdown');
  const hoursToggleBtn = document.getElementById('hoursToggleBtn');
  const hoursStatusText = document.getElementById('hoursStatusText');
  const hoursMenuItems = document.querySelectorAll('#hoursMenu li');

  if (!hoursDropdown || !hoursToggleBtn || !hoursStatusText) return;

  function updateOfficeHours() {
    const now = new Date();
    const day = now.getDay(); // 0 = อาทิตย์, 1 = จันทร์, ..., 6 = เสาร์
    const totalMinutes = now.getHours() * 60 + now.getMinutes();

    const openMinutes = 8 * 60;  // 08:00 น.
    const closeMinutes = 16 * 60; // 16:00 น.

    const isWeekday = day >= 1 && day <= 5;
    const isOpenNow = isWeekday && totalMinutes >= openMinutes && totalMinutes < closeMinutes;

    if (isOpenNow) {
      hoursStatusText.textContent = 'เปิดทำการวันนี้: 08.00 - 16.00 น.';
      hoursToggleBtn.classList.remove('is-closed');
      hoursToggleBtn.classList.add('is-open');
    } else if (isWeekday) {
      hoursStatusText.textContent = 'ปิดทำการขณะนี้ (เปิด 08.00 - 16.00 น.)';
      hoursToggleBtn.classList.remove('is-open');
      hoursToggleBtn.classList.add('is-closed');
    } else {
      hoursStatusText.textContent = 'เสาร์ - อาทิตย์: ปิดทำการ';
      hoursToggleBtn.classList.remove('is-open');
      hoursToggleBtn.classList.add('is-closed');
    }

    // ไฮไลต์วันปัจจุบันในเมนู Dropdown
    hoursMenuItems.forEach((item) => {
      const itemDay = Number(item.getAttribute('data-day'));
      item.classList.toggle('current-day', itemDay === day);
    });
  }

  updateOfficeHours();

  if (!window.__officeHoursInterval) {
    window.__officeHoursInterval = setInterval(updateOfficeHours, 60000);
  }

  if (hoursToggleBtn.dataset.bound === 'true') return;
  hoursToggleBtn.dataset.bound = 'true';

  hoursToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = hoursDropdown.classList.toggle('open');
    hoursToggleBtn.setAttribute('aria-expanded', String(isOpen));
  });

  document.addEventListener('click', (e) => {
    if (!hoursDropdown.contains(e.target)) {
      hoursDropdown.classList.remove('open');
      hoursToggleBtn.setAttribute('aria-expanded', 'false');
    }
  });
};

document.addEventListener('DOMContentLoaded', () => {
  // เผื่อกรณีหน้าไหนไม่ได้ใช้ layout.js แทรก header ทีหลัง
  if (typeof window.initBusinessHours === 'function') {
    window.initBusinessHours();
  }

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

  if (!monthYearEl || !daysContainer) return;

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
});