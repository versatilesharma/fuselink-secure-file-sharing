// X-ray, sound and night mode switches. Loaded first, so the page never flashes
// the wrong colours. Each choice is remembered in this browser.

(() => {
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage is off */ } };
  const root = document.documentElement;
  root.dataset.theme = read("fuselink-theme") === "night" ? "night" : "day";
  root.dataset.xray = read("fuselink-xray") === "on" ? "on" : "off";
  root.dataset.sound = read("fuselink-sound") === "off" ? "off" : "on";

  const ICONS = {
    xray: '<path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/><path d="M4 8.5V4h4.5M15.5 4H20v4.5M20 15.5V20h-4.5M8.5 20H4v-4.5"/>',
    theme: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>',
    sound: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5Z"/><path class="wave" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="mute" d="m16 9.5 5 5m0-5-5 5"/>',
  };

  function addSwitch(nav, key, label, on, off) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "switch";
    button.dataset.key = key;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[key]}</svg>`;
    const show = () => button.setAttribute("aria-pressed", root.dataset[key] === on);
    button.addEventListener("click", () => {
      root.dataset[key] = root.dataset[key] === on ? off : on;
      write(`fuselink-${key}`, root.dataset[key]);
      show();
      dispatchEvent(new Event("fuselink-settings"));
    });
    show();
    nav.append(button);
  }

  addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".nav");
    let nav = header.querySelector("nav");
    if (!nav) { nav = document.createElement("nav"); header.append(nav); }
    if (document.querySelector("script[type=module]")) addSwitch(nav, "xray", "X-ray mode", "on", "off");
    addSwitch(nav, "sound", "Sound effects", "on", "off");
    addSwitch(nav, "theme", "Night mode", "night", "day");
  });
})();
