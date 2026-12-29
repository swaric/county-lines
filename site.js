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

const radio = document.querySelector("#radio audio");
const tuner = document.querySelector(".tuner");
const listen = tuner.querySelector(".listen");
const seek = tuner.querySelector("input");
const clock = tuner.querySelector("#elapsed");
const bulletins = [...document.querySelectorAll(".bulletin")];
const radioError = document.querySelector(".radio-error");

function updateRadio() {
  const active = !radio.paused && !radio.ended;
  const seconds = Math.min(32, radio.currentTime);
  tuner.classList.toggle("on-air", active);
  listen.setAttribute("aria-label", (active ? "Pause" : "Play") + " Midnight Traffic");
  clock.textContent = "0:" + String(Math.floor(seconds)).padStart(2, "0");
  seek.value = seconds;
  seek.setAttribute("aria-valuetext", Math.floor(seconds) + " of 32 seconds");
  tuner.style.setProperty("--played", (seconds / 32 * 100) + "%");
  for (const [index, item] of bulletins.entries()) {
    const next = bulletins[index + 1];
    if (active && seconds >= Number(item.dataset.at) && (!next || seconds < Number(next.dataset.at))) {
      item.setAttribute("aria-current", "time");
    } else item.removeAttribute("aria-current");
  }
}

function playRadio(at) {
  radioError.hidden = true;
  if (at !== undefined) radio.currentTime = at;
  radio.play().catch(error => {
    if (error.name !== "AbortError") radioError.hidden = false;
  });
}
listen.addEventListener("click", () => radio.paused ? playRadio() : radio.pause());
seek.addEventListener("input", () => {
  radio.currentTime = Number(seek.value);
  updateRadio();
});
for (const item of bulletins) {
  item.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    playRadio(Number(item.dataset.at));
  });
}
for (const event of ["timeupdate", "play", "pause", "ended", "seeked"]) {
  radio.addEventListener(event, updateRadio);
}
radio.addEventListener("error", () => { radioError.hidden = false; });
video.addEventListener("play", () => radio.pause());
radio.addEventListener("play", () => video.pause());
radio.controls = false;
tuner.hidden = false;
updateRadio();
