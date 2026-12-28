// Personel paneli: çift arama, takvimde tarihe gitme
(() => {
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  // Panel ekrandayken "çevrimiçi" haberi: dakikada bir ve öne gelince; arkaya gidince çevrimdışı
  const haber = (durum) => { if (csrf) fetch('/personel/acik', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'X-CSRF-Token': csrf, 'X-Durum': durum } }).catch(() => {}); };
  document.addEventListener('visibilitychange', () => haber(document.hidden ? 'kapali' : 'acik'));
  setTimeout(() => { if (!document.hidden) haber('acik'); }, 2500); // sayfa geçişinde önceki sayfanın "kapalı" haberini düzeltir
  setInterval(() => { if (!document.hidden) haber('acik'); }, 60e3);
  const f = document.querySelector('[data-filter]');
  if (f) f.addEventListener('input', () => {
    const q = f.value.toLocaleLowerCase('tr-TR').trim();
    document.querySelectorAll('[data-filter-list] > li').forEach((li) => { li.hidden = q && !li.dataset.name.includes(q); });
  });
  const d = document.querySelector('[data-jump]');
  if (d) d.addEventListener('change', () => { if (d.value) location.href = `/personel/takvim?ay=${d.value.slice(0, 7)}&g=${d.value}#gun`; });
})();

// Ekipman kontrolü: işaretler anında saklanır, hepsi işaretlenince onay açılır
(() => {
  const f = document.querySelector('[data-gear]');
  if (!f) return;
  const box = [...f.querySelectorAll('input[type=checkbox]')], ok = f.querySelector('[data-gear-ok]');
  const paint = () => { const n = box.filter((x) => x.checked).length; f.querySelector('[data-gear-n]').textContent = n; ok.disabled = n !== box.length; };
  let t = null;
  f.addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    paint(); clearTimeout(t);
    t = setTimeout(() => { fetch(f.action, { method: 'POST', credentials: 'same-origin', redirect: 'manual', keepalive: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(f)) }).catch(() => {}); }, 400);
  });
  f.addEventListener('submit', () => clearTimeout(t));
  paint();
})();
