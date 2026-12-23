import '@fontsource/cinzel-decorative/latin-900.css';
import '@fontsource/noto-sans-runic/runic-400.css';
import '@fontsource-variable/familjen-grotesk/wght.css';
import './style.css';
import { stopAt } from './path.ts';
import type { Stage } from './scene/stage.ts';

const $ = <T extends Element>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;
const $$ = <T extends Element>(s: string, root: ParentNode = document) => [...root.querySelectorAll<T>(s)];

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(pointer: coarse), (max-width: 760px)').matches;
const root = document.documentElement;
const stops = $$<HTMLElement>('[data-stop]');
const rail = $$<HTMLAnchorElement>('.rail a');
const ship = $<HTMLElement>('.rail-ship');
const tags = $$<HTMLAnchorElement>('.tag');

// --- scroll → stop ---------------------------------------------------------------------------
let centers: number[] = [];
function measure() {
  const max = root.scrollHeight - innerHeight;
  centers = stops.map((s) => {
    const r = s.getBoundingClientRect();
    return Math.min(max, Math.max(0, r.top + scrollY + r.height / 2 - innerHeight / 2));
  });
}
let stage: Stage | undefined;
let current = -1;
function onScroll() {
  const s = stopAt(centers, scrollY);
  stage?.setStop(s);
  const near = Math.round(s);
  if (near !== current) {
    current = near;
    root.dataset.at = stops[near].id;
    rail.forEach((a, i) => (i === near ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  }
}
function goTo(id: string) {
  const i = stops.findIndex((s) => s.id === id);
  if (i < 0) return;
  scrollTo({ top: centers[i], behavior: calm ? 'auto' : 'smooth' });
}
addEventListener('scroll', onScroll, { passive: true });
new ResizeObserver(() => {
  measure();
  onScroll();
}).observe(document.body);
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!a) return;
  const id = a.hash.slice(1);
  if (!stops.some((s) => s.id === id)) return;
  e.preventDefault();
  history.replaceState(null, '', a.hash);
  goTo(id);
});

// --- screenshots -----------------------------------------------------------------------------
const viewer = $<HTMLDialogElement>('#viewer');
const big = $<HTMLImageElement>('img', viewer);
for (const b of $$<HTMLButtonElement>('.shots button')) {
  b.addEventListener('click', () => {
    const img = $<HTMLImageElement>('img', b);
    big.src = img.src;
    big.alt = img.alt;
    viewer.showModal();
  });
}
viewer.addEventListener('click', () => viewer.close());

// --- contact ---------------------------------------------------------------------------------
const form = $<HTMLFormElement>('#contact-form');
const note = $<HTMLElement>('#form-note');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const send = $<HTMLButtonElement>('button', form);
  send.disabled = true;
  note.textContent = 'Sending…';
  try {
    const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    form.reset();
    note.textContent = 'Message sent. We will answer by email.';
  } catch (err) {
    console.error('contact form', err);
    note.textContent = 'The message did not go through. Please write to business@farman.ro.';
  } finally {
    send.disabled = false;
  }
});

// --- the scene -------------------------------------------------------------------------------
async function launch() {
  measure();
  onScroll();
  try {
    const [{ createStage }] = await Promise.all([
      import('./scene/stage.ts'),
      document.fonts.load('900 100px "Cinzel Decorative"', 'ARKHEON'),
      document.fonts.load('400 100px "Noto Sans Runic"', 'ᚨᚱᚲᚺᛖᛟᚾ'),
      document.fonts.load('700 100px "Familjen Grotesk Variable"', 'ROVINIETĂ?'),
    ]);
    stage = createStage($<HTMLCanvasElement>('#space'), { calm, small });
  } catch (err) {
    // no WebGL: the page still works as text, icons and screenshots
    console.error('scene', err);
    root.classList.add('flat');
    return;
  }
  root.classList.add('live');
  stage.jump(stopAt(centers, scrollY));
  const widths = tags.map((t) => t.offsetWidth);
  stage.onFrame((s, labels) => {
    ship.style.setProperty('--at', String(s / (stops.length - 1)));
    // names lean away from the core, stay on screen, and give way when two would overlap
    const placed: { x: number; y: number; w: number }[] = [];
    tags.forEach((t, i) => {
      const l = labels[i];
      let on = l.visible;
      if (on) {
        const w = widths[i];
        const left = i > 0 && l.x < labels[0].x;
        const x = Math.min(innerWidth - w - 6, Math.max(6, left ? l.x - w - 14 : l.x + 14));
        const y = i > 0 && l.y < labels[0].y ? l.y - 34 : l.y + 8;
        on = !placed.some((p) => Math.abs(p.y - y) < 26 && x < p.x + p.w && p.x < x + w);
        if (on) placed.push({ x, y, w });
        t.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
      t.classList.toggle('on', on);
    });
  });
  const wake = $<HTMLButtonElement>('#wake');
  wake.addEventListener('click', () => stage!.awaken());
  wake.addEventListener('pointerenter', () => !calm && stage!.glitch(0.7));
  if (import.meta.env.DEV) Object.assign(window, { stage });
}
void launch();
