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