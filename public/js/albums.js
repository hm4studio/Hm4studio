'use strict';
// Albümler ekranı: arama, durum süzgeci, sıralama ve "Yeni albüm" penceresi
(function () {
  const root = document.querySelector('[data-albums]');
  if (!root) return;
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const grid = root.querySelector('[data-grid]');
  const cards = grid ? [...grid.querySelectorAll('.al-card')] : [];
  cards.forEach((c) => { const i = c.querySelector('[data-pct]'); if (i) i.style.width = `${i.dataset.pct}%`; });
  let filter = '';
  const q = root.querySelector('[data-q]');
  function apply() {
    const term = (q.value || '').trim().toLocaleLowerCase('tr-TR');
    let shown = 0;
    cards.forEach((c) => {
      const st = c.dataset.st;
      const okF = filter === '' ? st !== 'tamam' : filter === 'proje' ? c.dataset.kind === 'proje' : st === filter;
      const ok = okF && (!term || c.dataset.q.includes(term));
      c.hidden = !ok; if (ok) shown++;
    });
    const e = root.querySelector('[data-empty]'); if (e) e.hidden = shown > 0 || !cards.length;
  }
  root.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    root.querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    apply();
  }));
  q.addEventListener('input', apply);
  const sort = root.querySelector('[data-sort]');
  sort.addEventListener('change', () => {
    const by = sort.value;
    cards.sort((a, b) => (by === 'name' ? a.dataset.title.localeCompare(b.dataset.title, 'tr') : String(b.dataset.at).localeCompare(String(a.dataset.at))));
    cards.forEach((c) => grid.appendChild(c));
  });
  apply();

  // Bağımsız projeyi listeden sil
  grid && grid.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (!window.confirm(`“${b.dataset.dname}” projesi ve yüklenen fotoğraf kopyaları silinsin mi? Bu geri alınamaz.`)) return;
    b.disabled = true;
    try {
      const r = await fetch(`/admin/projeler/${b.dataset.del}/sil`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `csrf=${encodeURIComponent(csrf)}`, redirect: 'manual' });
      if (!(r.ok || r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400))) throw new Error();
      const card = b.closest('.al-card'); const i = cards.indexOf(card); if (i >= 0) cards.splice(i, 1);
      card.remove(); apply();
    } catch { b.disabled = false; window.alert('Proje silinemedi. Sayfayı yenileyip tekrar deneyin.'); }
  });

  // Yeni albüm
  const dlg = document.querySelector('[data-dlg]');
  const err = dlg.querySelector('[data-err]');
  const name = dlg.querySelector('[data-name]');
  document.querySelector('[data-new]').addEventListener('click', () => { err.hidden = true; dlg.showModal(); name.focus(); });
  dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const create = dlg.querySelector('[data-create]');
  async function go() {
    const n = name.value.trim();
    if (!n) { err.textContent = 'Projeye bir ad verin.'; err.hidden = false; name.focus(); return; }
    create.disabled = true;
    try {
      const r = await fetch('/admin/projeler', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ name: n, size: dlg.querySelector('[data-size]').value }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.url) throw new Error(d.error || 'Proje oluşturulamadı.');
      window.location.href = d.url;
    } catch (e) { err.textContent = e.message || 'Proje oluşturulamadı.'; err.hidden = false; create.disabled = false; }
  }
  create.addEventListener('click', go);
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
}());
