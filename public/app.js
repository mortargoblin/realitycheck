'use strict';

const KEY = 'realitycheck.v1';
// Each completes "When I ...". Keep the length off multiples of 7 so cues don't stick to a weekday.
const CUES = [
  'walk into a room',
  'look at my phone',
  'talk to someone',
  'read a sign or a message',
  'notice something odd',
  'look at my hands',
  'step outside',
  'check the time',
  'feel a strong emotion',
  'see my reflection',
  'go up or down stairs',
  'see a familiar face',
  'look for something',
  'switch on a light',
  'arrive somewhere',
  'hear my name',
  'open a door',
  'feel rushed',
  'type a message',
  'see an animal',
  'sit down',
  'think of someone from my past',
  'look out of a window',
  'hear an unexpected sound',
  'pick something up',
  'walk down a corridor',
  'laugh',
  'look up at the sky',
  'get dressed',
  'forget what I was doing',
  'see a stranger',
  'get into a vehicle',
  'eat something',
  'feel confused',
  'look at a photo',
  'enter a shop',
  'hear music',
  'drop or spill something',
  'wait for someone',
  'see water',
  'feel nervous',
  'use the bathroom',
  'lose track of time',
  'look in a bag or a pocket',
  'walk somewhere familiar',
  'get up from a chair',
  'see a crowd',
  'remember something suddenly',
  'turn a corner',
  'have trouble with a device',
  'feel embarrassed',
  'look down at my feet',
  'hear someone laugh',
  'cross a street',
  'find something I had lost',
  'see something broken',
  'lie down',
  'try to remember a name',
  'stand in a doorway',
  'feel surprised',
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

// Moves to the next cue each calendar day.
function cueFor(date) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  return CUES[day % CUES.length];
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
  $('cue').textContent = `When I ${cueFor(today)}, I do a reality check.`;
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
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) render();
});
window.addEventListener('storage', render);
setInterval(refreshIfNewDay, 15000);

render();
