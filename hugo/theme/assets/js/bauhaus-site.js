import { initTheme } from "/kit/js/theme.js?v={{ .version }}";

initTheme();

// Menü am Handy: Knopf öffnet und schließt, Escape und Klick auf einen Link schließen.
const btn = document.getElementById('menu-btn');
const menu = document.getElementById('mobile-menu');
if (btn && menu) {
  const set = (open) => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  btn.addEventListener('click', () => set(menu.hidden));
  menu.addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { set(false); btn.focus(); } });
}

// Anker-Navigation: Der Abschnitt im Blick bekommt aria-current="location".
// Menüeinträge mit params.section zeigen auf das Element mit dieser id.
const links = [...document.querySelectorAll('a[data-section]')];
const targets = links.map((a) => document.getElementById(a.dataset.section)).filter(Boolean);
if (targets.length) {
  let queued = false;
  const update = () => {
    queued = false;
    const line = window.innerHeight * 0.35;
    const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const current = atEnd ? targets[targets.length - 1] : [...targets].reverse().find((t) => t.getBoundingClientRect().top <= line);
    for (const a of links) {
      if (current && a.dataset.section === current.id) a.setAttribute('aria-current', 'location');
      else if (a.getAttribute('aria-current') === 'location') a.removeAttribute('aria-current');
    }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  update();
}

// Lesefortschritt (params.scrollProgress): schmaler roter Balken oben und der Anteil in Prozent unten rechts.
if (document.querySelector('meta[name="bauhaus:scroll-progress"]')) {
  const bar = document.createElement('div');
  bar.className = 'scroll-progress';
  bar.setAttribute('aria-hidden', 'true');
  const pct = document.createElement('div');
  pct.className = 'scroll-pct';
  pct.setAttribute('aria-hidden', 'true');
  pct.hidden = true;
  document.body.append(bar, pct);
  let pending = false;
  const paint = () => {
    pending = false;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.setProperty('--p', String(p));
    pct.textContent = `${Math.round(p * 100)} %`;
    pct.hidden = window.scrollY < 8 || max <= 0;
  };
  const queue = () => { if (!pending) { pending = true; requestAnimationFrame(paint); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  paint();
}
