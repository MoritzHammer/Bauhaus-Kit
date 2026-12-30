import { api } from '/kit/js/api.js';
import { $, html, render } from '/kit/js/dom.js';
import { pending, QUEUED, sendOrKeep } from '/kit/js/outbox.js';
import { emptyState } from '/kit/js/shapes.js';
import { mountStars, starsText } from '/kit/js/stars.js';
import { haptic, onLongPress, openActions } from '/kit/js/touch.js';
import { openModal, toast } from '/kit/js/ui.js';

const day = (iso) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export async function entriesView({ root, query, signal }) {
  let entries = null;
  const load = async () => {
    entries = await api.get('/api/entries', { signal });
    draw();
  };
  const draw = () => {
    if (!entries) return;
    const waiting = pending('/api/entries');
    render(root, html`
      <div class="narrow"><div class="page-head"><h1 class="section-title">Einträge</h1><span class="meta-label">${entries.length} gesamt</span></div>
      ${entries.length + waiting.length ? html`<ul class="list">${waiting.map((w) => html`
        <li class="list-row"><span class="grow list-row-title">${w.label}</span><span class="badge badge--mark">Wartet</span></li>`)}${entries.map((e) => html`
        <li><button type="button" class="list-row pressable" data-id="${e.id}" title="Eintrag bearbeiten">
          <span class="grow entry-main"><span class="list-row-title">${e.title}</span><span class="meta-label">${day(e.created_at)}</span></span>
          ${starsText(e.rating)}
        </button></li>`)}</ul>` : emptyState({ title: 'Noch keine Einträge', text: 'Mit „+ Eintrag“ legst du den ersten an.' })}</div>`);
    $('.list', root)?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-id]');
      if (btn) openEntry({ entry: byId(btn), onSaved: load });
    });
  };
  const byId = (btn) => entries.find((x) => x.id === Number(btn.dataset.id));
  onLongPress(root, (btn) => {
    const entry = byId(btn);
    openActions({ title: entry.title, items: [
      { label: 'Bearbeiten', run: () => openEntry({ entry, onSaved: load }) },
      { label: 'Löschen', danger: true, run: async () => { await removeEntry(entry, load); await load(); } },
    ] });
  }, { signal });
  // Gesendetes steht jetzt in der Liste vom Server, Wartendes davor.
  addEventListener('kit:outbox', () => { draw(); load().catch(() => { /* offline bleibt die Liste stehen */ }); }, { signal });
  await load();
  // Aus der Suche: gleich den Eintrag öffnen.
  if (query.has('eintrag')) {
    history.replaceState(history.state, '', '#/');
    $(`[data-id="${Number(query.get('eintrag'))}"]`, root)?.click();
  }
}

async function removeEntry(entry, onSaved) {
  await api.del(`/api/entries/${entry.id}`);
  toast('Eintrag gelöscht.', { actionLabel: 'Rückgängig', onAction: async () => { await api.post(`/api/entries/${entry.id}/restore`); await onSaved(); } });
}

export function openEntry({ entry = null, onSaved }) {
  let rating = entry?.rating ?? null;
  const modal = openModal({
    title: entry ? 'Eintrag bearbeiten' : 'Neuer Eintrag',
    size: 'small',
    focus: '#entry-title',
    body: html`
      <form class="stack">
        <div class="field"><label for="entry-title">Titel</label><input class="input" id="entry-title" required maxlength="200" autocomplete="off" value="${entry?.title}"></div>
        <div data-stars></div>
        <div class="form-actions">
          ${entry ? html`<button type="button" class="btn btn--danger" data-delete>Löschen</button>` : ''}
          <button class="btn btn--primary">Speichern</button>
        </div>
      </form>`,
  });
  mountStars($('[data-stars]', modal.el), { value: rating, onChange: (v) => { rating = v; } });

  const save = async (work) => {
    const buttons = modal.el.querySelectorAll('.form-actions button');
    for (const b of buttons) b.disabled = true;
    try {
      const answer = await work();
      modal.close();
      haptic('success');
      if (answer !== QUEUED) await onSaved();
    } catch (err) {
      for (const b of buttons) b.disabled = false;
      if (err.name !== 'AbortError') toast(err.message, { kind: 'error' });
    }
  };
  $('form', modal.el).addEventListener('submit', (e) => {
    e.preventDefault();
    const body = { title: $('#entry-title', modal.el).value, rating };
    save(() => (entry ? sendOrKeep('PUT', `/api/entries/${entry.id}`, body, { label: body.title }) : sendOrKeep('POST', '/api/entries', body, { label: body.title })));
  });
  $('[data-delete]', modal.el)?.addEventListener('click', () => save(() => removeEntry(entry, onSaved)));
}
