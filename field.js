(() => {
  "use strict";

  const lab = document.querySelector("[data-specimen-lab]");
  if (!lab) return;

  const tabList = lab.querySelector('[role="tablist"]');
  const tabs = Array.from(lab.querySelectorAll('[role="tab"]'));
  const panels = Array.from(lab.querySelectorAll('[role="tabpanel"]'));

  if (!tabList || !tabs.length || !panels.length) return;

  const activate = (species, moveFocus = false) => {
    tabs.forEach((tab) => {
      const selected = tab.dataset.species === species;
      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && moveFocus) tab.focus();
    });

    panels.forEach((panel) => {
      panel.hidden = panel.dataset.panel !== species;
    });
  };

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => activate(tab.dataset.species));
  });

  tabList.addEventListener("keydown", (event) => {
    const currentIndex = tabs.indexOf(document.activeElement);
    if (currentIndex === -1) return;

    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;

    event.preventDefault();
    activate(tabs[nextIndex].dataset.species, true);
  });

  const initial = window.location.hash.replace("#", "");
  if (tabs.some((tab) => tab.dataset.species === initial)) {
    activate(initial);
  }
})();
