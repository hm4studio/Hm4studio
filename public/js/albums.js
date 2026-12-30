'use strict';
// Albümler ekranı: arama, durum süzgeci, sıralama ve "Yeni albüm" penceresi
(function () {
  const root = document.querySelector('[data-albums]');
  if (!root) return;
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const grid = root.querySelector('[data-grid]');
  const cards = grid ? [...grid.querySelectorAll('.al-card')] : [];
  cards.forEach((c) => { const i = c.querySelector('[data-pct]'); if (i) i.style.width = `${i.dataset.pct}%`; });
  const TAB = ['is', 'baski', 'bitti'];
  const EMPTY = { is: 'Üzerinde çalışılan albüm yok.', baski: 'Onaylanan ya da baskıda albüm yok.', bitti: 'Teslim edilen albüm yok. “Onaylanan” sekmesinde “Teslim edildi”ye basınca buraya geçer.' };
  let filter = '', tab = TAB.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'is';
  const q = root.querySelector('[data-q]');
  function apply() {
    const term = (q.value || '').trim().toLocaleLowerCase('tr-TR');
    let shown = 0;
    cards.forEach((c) => {
      const okF = term ? true : c.dataset.tab === tab && (!filter || (filter === 'proje' ? c.dataset.kind === 'proje' : c.dataset.st === filter));
      const ok = okF && (!term || c.dataset.q.includes(term));
      c.hidden = !ok; if (ok) shown++;
    });
    root.querySelectorAll('[data-tab-btn]').forEach((b) => b.setAttribute('aria-pressed', String(!term && b.dataset.tabBtn === tab)));
    root.querySelectorAll('[data-in]').forEach((b) => { b.hidden = Boolean(term) || b.dataset.in !== tab; if (b.dataset.f) b.setAttribute('aria-pressed', String(b.dataset.f === filter)); });
    const e = root.querySelector('[data-empty]'); if (e) { e.hidden = shown > 0; e.textContent = term ? 'Bu adla albüm yok.' : EMPTY[tab]; }
  }
  root.querySelectorAll('[data-tab-btn]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tabBtn; filter = ''; q.value = ''; history.replaceState(null, '', `#${tab}`); apply(); }));
  root.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { filter = filter === b.dataset.f ? '' : b.dataset.f; apply(); }));
  q.addEventListener('input', apply);
  const sort = root.querySelector('[data-sort]');
  sort.addEventListener('change', () => {
    const by = sort.value;
    cards.sort((a, b) => (by === 'name' ? a.dataset.title.localeCompare(b.dataset.title, 'tr') : String(b.dataset.at).localeCompare(String(a.dataset.at))));
    cards.forEach((c) => grid.appendChild(c));
  });
  apply();

  // Taşınan albümün nereye gittiğini söyle
  try {
    const m = JSON.parse(sessionStorage.getItem('al-moved') || 'null'), box = root.querySelector('[data-moved]');
    sessionStorage.removeItem('al-moved');
    if (m && box) {
      const done = m[1] === '1', go = document.createElement('button');
      box.textContent = `${m[0]} “${done ? 'Teslim edilen' : 'Onaylanan'}” bölümüne taşındı. `;
      go.type = 'button'; go.textContent = 'Oraya git'; go.addEventListener('click', () => { box.hidden = true; root.querySelector(`[data-tab-btn="${done ? 'bitti' : 'baski'}"]`).click(); });
      box.appendChild(go); box.hidden = false;
    }
  } catch { /* önemsiz */ }

  // Teslim edildi / geri al / temizle
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || 'İşlem yapılamadı. Sayfayı yenileyip tekrar deneyin.');
    return d;
  }
  const go2 = (t) => { history.replaceState(null, '', `#${t}`); window.location.reload(); };
  const cd = document.querySelector('[data-cdlg]'), cq = (n) => cd.querySelector(`[data-c-${n}]`);
  const gb = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB` : `${Math.round(n / 1024 ** 2)} MB`);
  let ids = [];
  async function openClean(list) {
    ids = list; cq('err').hidden = true; cq('warn').hidden = true; cq('pass').value = ''; cq('go').disabled = true;
    cq('light').textContent = cq('all').textContent = ''; cq('who').textContent = 'Dosya boyutları hesaplanıyor…'; cd.showModal();
    try {
      const d = await post('/admin/album/alan', { ids });
      const sum = (k) => d.list.reduce((t, x) => t + x[k], 0);
      cq('who').textContent = d.list.length === 1 ? d.list[0].name : `${d.list.length} albüm: ${d.list.map((x) => x.name).join(', ')}`;
      cq('light').textContent = `${gb(sum('light'))} açılır`; cq('all').textContent = `${gb(sum('all'))} açılır`;
      const no = d.list.filter((x) => x.edited && !x.downloaded).map((x) => x.name);
      if (no.length) { cq('warn').textContent = `Düzenlenmiş fotoğraflarını henüz toplu indirmeyenler: ${no.join(', ')}.`; cq('warn').hidden = false; }
      cq('go').disabled = false;
    } catch (e) { cq('who').textContent = ''; cq('err').textContent = e.message; cq('err').hidden = false; }
  }
  cq('close').addEventListener('click', () => cd.close());
  cq('go').addEventListener('click', async () => {
    const ne = cd.querySelector('[name=ne]:checked').value;
    cq('go').disabled = true; cq('err').hidden = true;
    try { await post('/admin/album/temizle', { ids, ne, sifre: cq('pass').value }); go2('bitti'); }
    catch (e) { cq('err').textContent = e.message; cq('err').hidden = false; cq('go').disabled = false; }
  });
  root.querySelector('[data-clean-all]')?.addEventListener('click', () => openClean(cards.filter((c) => c.dataset.tab === 'bitti').map((c) => Number(c.dataset.id))));
  grid && grid.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-done],[data-clean]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = Number(b.closest('.al-card').dataset.id);
    if (b.hasAttribute('data-clean')) { openClean([id]); return; }
    b.disabled = true;
    try { await post('/admin/album/teslim', { ids: [id], on: b.dataset.done === '1' }); try { sessionStorage.setItem('al-moved', JSON.stringify([b.closest('.al-card').dataset.title, b.dataset.done])); } catch { /* bilgi satırı olmadan devam */ } go2(tab); } catch (err2) { b.disabled = false; window.alert(err2.message); }
  });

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
