(() => {
  "use strict";

  const header = document.querySelector("[data-site-header]");
  const toggle = document.querySelector("[data-menu-toggle]");
  const nav = document.querySelector("[data-nav]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const closeMenu = () => {
    if (!header || !toggle) return;
    header.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open menu");
  };

  if (header && toggle && nav) {
    toggle.addEventListener("click", () => {
      const isOpen = header.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(isOpen));
      toggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
    });

    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) closeMenu();
    });

    document.addEventListener("click", (event) => {
      if (!header.contains(event.target)) closeMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenu();
    });

    const desktop = window.matchMedia("(min-width: 761px)");
    const handleLayoutChange = (event) => {
      if (event.matches) closeMenu();
    };

    if (typeof desktop.addEventListener === "function") {
      desktop.addEventListener("change", handleLayoutChange);
    }
  }

  document.querySelectorAll("[data-year]").forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });

  const revealItems = Array.from(document.querySelectorAll("[data-reveal]"));

  if (revealItems.length && "IntersectionObserver" in window && !reducedMotion) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -7% 0px" }
    );

    revealItems.forEach((item) => {
      item.classList.add("will-reveal");
      observer.observe(item);
    });
  } else {
    revealItems.forEach((item) => item.classList.add("is-revealed"));
  }

  const postcard = document.querySelector("[data-tilt]");
  const visual = postcard ? postcard.closest(".hero__visual") : null;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  if (postcard && visual && finePointer && !reducedMotion) {
    let frame = 0;

    visual.addEventListener("pointermove", (event) => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        const rect = postcard.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;
        const rotateY = (x - 0.5) * 7;
        const rotateX = (0.5 - y) * 6 + 1.4;
        postcard.style.setProperty("--tilt-x", `${rotateX.toFixed(2)}deg`);
        postcard.style.setProperty("--tilt-y", `${rotateY.toFixed(2)}deg`);
        frame = 0;
      });
    });

    visual.addEventListener("pointerleave", () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      postcard.style.setProperty("--tilt-x", "1.4deg");
      postcard.style.setProperty("--tilt-y", "0deg");
    });
  }
})();
