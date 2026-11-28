window.initBusinessHours = function initBusinessHours() {
  const hoursDropdown = document.getElementById("hoursDropdown");
  const hoursToggleBtn = document.getElementById("hoursToggleBtn");
  const hoursStatusText = document.getElementById("hoursStatusText");
  const hoursMenuItems = document.querySelectorAll("#hoursMenu li");

  if (!hoursDropdown || !hoursToggleBtn || !hoursStatusText) return;

  function updateOfficeHours() {
    const now = new Date();
    const day = now.getDay(); // 0 = อาทิตย์, 1 = จันทร์, ..., 6 = เสาร์
    const totalMinutes = now.getHours() * 60 + now.getMinutes();

    const openMinutes = 8 * 60;   // 08:00 น.
    const closeMinutes = 16 * 60; // 16:00 น.

    const isWeekday = day >= 1 && day <= 5;
    const isOpenNow = isWeekday && totalMinutes >= openMinutes && totalMinutes < closeMinutes;

    if (isOpenNow) {
      hoursStatusText.textContent = "เปิดทำการวันนี้: 08.00 - 16.00 น.";
      hoursToggleBtn.classList.remove("is-closed");
      hoursToggleBtn.classList.add("is-open");
    } else if (isWeekday) {
      hoursStatusText.textContent = "ปิดทำการขณะนี้ (เปิด 08.00 - 16.00 น.)";
      hoursToggleBtn.classList.remove("is-open");
      hoursToggleBtn.classList.add("is-closed");
    } else {
      hoursStatusText.textContent = "เสาร์ - อาทิตย์: ปิดทำการ";
      hoursToggleBtn.classList.remove("is-open");
      hoursToggleBtn.classList.add("is-closed");
    }

    hoursMenuItems.forEach((item) => {
      const itemDay = Number(item.getAttribute("data-day"));
      item.classList.toggle("current-day", itemDay === day);
    });
  }

  updateOfficeHours();

  if (!window.__officeHoursInterval) {
    window.__officeHoursInterval = setInterval(updateOfficeHours, 60000);
  }

  if (hoursToggleBtn.dataset.bound === "true") return;
  hoursToggleBtn.dataset.bound = "true";

  hoursToggleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = hoursDropdown.classList.toggle("open");
    hoursToggleBtn.setAttribute("aria-expanded", String(isOpen));
  });

  document.addEventListener("click", (e) => {
    if (!hoursDropdown.contains(e.target)) {
      hoursDropdown.classList.remove("open");
      hoursToggleBtn.setAttribute("aria-expanded", "false");
    }
  });
};

async function loadComponent(selector, url) {
  const target = document.querySelector(selector);
  if (!target) return false;

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to load ${url}: ${response.status}`);
    }
    target.innerHTML = await response.text();
    return true;
  } catch (error) {
    console.error(`[Layout Error] ${error.message}`);
    return false;
  }
}

function highlightActiveNavLink() {
  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  const links = document.querySelectorAll(".nav-links a");

  links.forEach((link) => {
    const href = link.getAttribute("href") || "";
    const linkPage = href.split("#")[0];
    const hasHash = href.includes("#");

    if (linkPage === currentPage && !hasHash) {
      link.classList.add("active");
    } else {
      link.classList.remove("active");
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  await Promise.all([
    loadComponent("#siteHeader", "components/header.html"),
    loadComponent("#siteFooter", "components/footer.html"),
  ]);

  highlightActiveNavLink();

  if (typeof window.initBusinessHours === "function") {
    window.initBusinessHours();
  }

  document.dispatchEvent(new CustomEvent("srd:layoutReady"));
});