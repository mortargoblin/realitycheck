'use strict';

const KEY = 'realitycheck.v1';
const CUES_KEY = 'realitycheck.cues.v1';
const MAX_CUES = 5;
const SUGGESTED_CUES = [
  'walk through a doorway',
  'wash my hands',
  'unlock my phone',
  'check the time',
  'see my reflection',
  'switch on a light',
  'get a drink',
  'sit down',
];
const TARGET = 15;
const HISTORY_DAYS = 28;
const RADIUS = 96;

const $ = (id) => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Noon avoids daylight-saving edges when stepping between days.
function daysAgo(n) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12);
}

function dayKey(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    return Object.fromEntries(Object.entries(raw ?? {}).filter(([key, count]) =>
      /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isSafeInteger(count) && count > 0));
  } catch {
    return {};
  }
}

function loadCues() {
  try {
    const raw = JSON.parse(localStorage.getItem(CUES_KEY));
    if (!Array.isArray(raw)) return [];
    const cues = raw.filter((cue) => typeof cue === 'string').map(cleanCue).filter(Boolean);
    return [...new Set(cues)].slice(0, MAX_CUES);
  } catch {
    return [];
  }
}

// Cues complete the sentence "When I ...", so drop a repeated opening and end punctuation.
function cleanCue(text) {
  return text.trim().replace(/\s+/g, ' ').replace(/^when i\s+/i, '').replace(/[\s.,;!]+$/, '').slice(0, 60);
}

// Moves to the next cue each calendar day.
function cueFor(date, cues) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  return cues[day % cues.length];
}

function changeToday(delta) {
  const data = load();
  const key = dayKey(daysAgo(0));
  const before = data[key] ?? 0;
  data[key] = Math.max(0, before + delta);
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    $('error').textContent = '';
  } catch {
    $('error').textContent = 'That change could not be saved. Check that your browser allows site data.';
    return;
  }
  render();
  if (before < TARGET && data[key] >= TARGET) pulse();
}

function streakLength(data) {
  const reached = (n) => (data[dayKey(daysAgo(n))] ?? 0) >= TARGET;
  const start = reached(0) ? 0 : 1;
  let n = start;
  while (reached(n)) n++;
  return n - start;
}

// Outer edge is the right half of the disc; the inner edge is half an ellipse.
function moonPath(fraction) {
  if (fraction <= 0) return '';
  const rx = Math.abs(1 - 2 * fraction) * RADIUS;
  const sweep = fraction > 0.5 ? 1 : 0;
  return `M0 ${-RADIUS}A${RADIUS} ${RADIUS} 0 0 1 0 ${RADIUS}` +
    `A${rx} ${RADIUS} 0 0 ${sweep} 0 ${-RADIUS}Z`;
}

const phase = (count) => Math.min(count / TARGET, 1);

let shown = 0;
let frame = 0;

function drawMoon(fraction) {
  shown = fraction;
  $('lit-path').setAttribute('d', moonPath(fraction));
  $('clip-path').setAttribute('d', moonPath(fraction));
}

function sweepTo(target) {
  cancelAnimationFrame(frame);
  if (reducedMotion.matches || shown === target) return drawMoon(target);
  const from = shown;
  let start;
  const step = (time) => {
    start ??= time;
    const t = Math.min((time - start) / 450, 1);
    drawMoon(t === 1 ? target : from + (target - from) * (1 - (1 - t) ** 3));
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

function pulse() {
  const moon = $('moon');
  moon.classList.remove('pulse');
  void moon.offsetWidth; // Restarts the animation.
  moon.classList.add('pulse');
}

function renderHistory(data) {
  const dates = Array.from({ length: HISTORY_DAYS }, (_, i) => daysAgo(HISTORY_DAYS - 1 - i));
  $('weekdays').replaceChildren(...dates.slice(0, 7).map((date) => {
    const label = document.createElement('span');
    label.textContent = date.toLocaleDateString('en', { weekday: 'narrow' });
    return label;
  }));
  $('days').replaceChildren(...dates.map((date, i) => {
    const count = data[dayKey(date)] ?? 0;
    const item = document.createElement('li');
    const label = `${date.toLocaleDateString('en', { day: 'numeric', month: 'long' })}: ${count} of ${TARGET}`;
    item.classList.toggle('full', count >= TARGET);
    item.classList.toggle('now', i === HISTORY_DAYS - 1);
    item.innerHTML = `<svg viewBox="-100 -100 200 200" role="img" aria-label="${label}">` +
      `<circle class="unlit" r="${RADIUS}"/><path class="lit" d="${moonPath(phase(count))}"/></svg>`;
    return item;
  }));
}

function renderCue(today) {
  const cues = loadCues();
  $('cue').textContent = cues.length
    ? `When I ${cueFor(today, cues)}, I do a reality check.`
    : 'Link your checks to moments in your day.';
  $('edit-cues').textContent = cues.length ? 'Edit' : 'Choose';
  $('edit-cues').setAttribute('aria-label', cues.length ? 'Edit cues' : 'Choose cues');
}

const cueBoxes = () => [...$('cue-options').querySelectorAll('input')];
const chosenCues = () => cueBoxes().filter((box) => box.checked).map((box) => box.value);

function limitCues() {
  const count = chosenCues().length;
  for (const box of cueBoxes()) box.disabled = !box.checked && count >= MAX_CUES;
  $('cue-message').textContent = `${count} of ${MAX_CUES} chosen`;
}

function addCueOption(cue, checked) {
  const label = document.createElement('label');
  const box = document.createElement('input');
  const text = document.createElement('span');
  box.type = 'checkbox';
  box.value = cue;
  box.checked = checked;
  text.textContent = cue;
  label.append(box, text);
  $('cue-options').append(label);
}

function openCues() {
  const cues = loadCues();
  $('cue-options').replaceChildren();
  for (const cue of new Set([...SUGGESTED_CUES, ...cues])) addCueOption(cue, cues.includes(cue));
  $('custom-cue').value = '';
  limitCues();
  $('cue-dialog').showModal();
  $('cue-dialog').scrollTop = 0;
}

// Returns false if the typed cue could not be added.
function addCustomCue() {
  const cue = cleanCue($('custom-cue').value);
  if (cue) {
    const existing = cueBoxes().find((box) => box.value.toLowerCase() === cue.toLowerCase());
    if (!existing?.checked && chosenCues().length >= MAX_CUES) {
      $('cue-message').textContent = `You can have up to ${MAX_CUES}. Untick one to add this.`;
      return false;
    }
    if (existing) existing.checked = true;
    else addCueOption(cue, true);
  }
  $('custom-cue').value = '';
  limitCues();
  return true;
}

function saveCues(event) {
  event.preventDefault();
  if (!addCustomCue()) return;
  try {
    localStorage.setItem(CUES_KEY, JSON.stringify(chosenCues()));
  } catch {
    $('cue-message').textContent = 'Your cues could not be saved. Check that your browser allows site data.';
    return;
  }
  $('cue-dialog').close();
  render();
}

let renderedDay = '';

function render() {
  const data = load();
  const today = daysAgo(0);
  renderedDay = dayKey(today);
  const count = data[renderedDay] ?? 0;
  const streak = streakLength(data);

  $('date').textContent = today.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'long' });
  $('streak').textContent = streak ? `${streak}-day streak` : 'No streak yet';
  $('streak').classList.toggle('active', streak > 0);
  $('count').textContent = count;
  $('remaining').textContent = count === 0 ? 'Tap the moon after each check'
    : count < TARGET ? `${TARGET - count} to go` : 'Target reached';
  $('undo').disabled = count === 0;
  $('moon').classList.toggle('full', count >= TARGET);
  renderCue(today);
  sweepTo(phase(count));
  renderHistory(data);
}

function refreshIfNewDay() {
  if (dayKey(daysAgo(0)) !== renderedDay) render();
}

$('moon').addEventListener('click', () => changeToday(1));
$('undo').addEventListener('click', () => {
  // After midnight, show the new day instead of changing it.
  if (dayKey(daysAgo(0)) !== renderedDay) return render();
  changeToday(-1);
});
$('edit-cues').addEventListener('click', openCues);
$('cancel-cues').addEventListener('click', () => $('cue-dialog').close());
$('add-cue').addEventListener('click', addCustomCue);
$('custom-cue').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  addCustomCue();
});
$('cue-options').addEventListener('change', limitCues);
$('cue-form').addEventListener('submit', saveCues);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) render();
});
window.addEventListener('storage', render);
setInterval(refreshIfNewDay, 15000);

render();
