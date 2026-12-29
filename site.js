"use strict";
const dialog = document.querySelector("dialog");
const video = dialog.querySelector("video");
let lastTrigger;
for (const trigger of document.querySelectorAll("[data-play]")) {
  trigger.addEventListener("click", event => {
    if (!dialog.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    lastTrigger = trigger;
    dialog.showModal();
    video.play().catch(() => { /* The native controls remain available. */ });
  });
}
dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
});
dialog.addEventListener("close", () => {
  video.pause();
  video.currentTime = 0;
  lastTrigger?.focus({preventScroll:true});
});
const pins = [...document.querySelectorAll(".pin")];
function selectCity(button) {
  for (const pin of pins) {
    const active = pin === button;
    pin.setAttribute("aria-pressed", String(active));
    document.getElementById(pin.getAttribute("aria-controls")).hidden = !active;
  }
}
for (const pin of pins) pin.addEventListener("click", () => selectCity(pin));
selectCity(pins[0]);
document.querySelector(".world").classList.add("ready");
