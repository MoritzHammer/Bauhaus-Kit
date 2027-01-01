// Jahresrückblick unter dem Regal. Braucht /kit/css/charts.css.
// review: { months: [12 Zahlen], favorite: id }. Den Umfang je Monat liefert der Server, der Rest ergibt sich aus den Werken.
import { columnChart } from './charts.js';
import { html } from './dom.js';
import { posterShapes } from './shapes.js';

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const nf = new Intl.NumberFormat('de-DE');

/** Wer am häufigsten vorkommt. Einmal reicht nicht, dann gäbe es nur Gleichstand. */
function mostNamed(items) {
  const count = new Map();
  for (const item of items) for (const name of new Set((item.by || '').split(', ').filter(Boolean))) count.set(name, (count.get(name) || 0) + 1);
  const [name, n] = [...count].reduce((best, entry) => (entry[1] > best[1] ? entry : best), ['', 1]);
  return name ? { name, n, item: items.find((i) => (i.by || '').split(', ').includes(name)) } : null;
}

const fact = (label, item, title, note) => html`<li class="review-fact">
  <div class="poster review-cover">${item.cover ? html`<img src="${item.cover}" alt="" loading="lazy" decoding="async">` : posterShapes(item.title)}</div>
  <div><p class="meta-label">${label}</p><p class="review-title">${title}</p><p class="meta-label">${note}</p></div></li>`;

export function shelfReview({ review, items, unit = 'Seiten', nouns = ['Buch', 'Bücher'], look }) {
  const dvd = look === 'dvd';
  const sized = items.filter((i) => i.size > 0);
  const biggest = sized.length ? sized.reduce((best, i) => (i.size > best.size ? i : best)) : null;
  const most = mostNamed(items);
  const chosen = items.find((i) => i.id === review.favorite);
  const best = items.reduce((top, i) => ((i.rating || 0) > (top?.rating || 0) ? i : top), null);
  const favorite = chosen ?? best;
  return html`<section class="shelf-review stack" aria-label="Jahresrückblick">
    <h2 class="shelf-title">Jahresrückblick</h2>
    <div class="review-grid">
      ${review.months?.some((n) => n > 0) ? columnChart({ title: `${unit} pro Monat`, data: review.months.map((value, i) => ({ label: MONTHS[i], value })) }) : ''}
      <ul class="review-facts">
        ${favorite ? fact(chosen ? 'Favorit' : 'Am besten bewertet', favorite, favorite.title, [favorite.by, favorite.rating ? `${(favorite.rating / 2).toLocaleString('de-DE')} ★` : ''].filter(Boolean).join(' · ')) : ''}
        ${biggest ? fact(dvd ? 'Am längsten' : 'Dickstes Buch', biggest, biggest.title, `${nf.format(biggest.size)} ${unit}`) : ''}
        ${most ? fact(dvd ? 'Am häufigsten von' : 'Am meisten gelesen von', most.item, most.name, `${nf.format(most.n)} ${nouns[1]}`) : ''}
      </ul>
    </div>
  </section>`;
}
