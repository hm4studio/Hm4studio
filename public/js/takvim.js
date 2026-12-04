'use strict';
// Takvim: isme dokununca çiftin kartına gitmeden özet pencere · Ön randevu formu: "Takvimde … görünecek" önizlemesi
(() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ── Özet pencere ──
  let pop = null; let anchor = null;
  function close() { if (pop) { pop.remove(); pop = null; } if (anchor) { anchor.classList.remove('is-pv'); anchor = null; } }
  function place(a) {
    if (!pop) return;
    if (window.matchMedia('(max-width: 760px)').matches) { pop.classList.add('pv--sheet'); return; }
    pop.classList.remove('pv--sheet');
    const r = a.getBoundingClientRect();
    const w = pop.offsetWidth; const hgt = pop.offsetHeight;
    let left = Math.max(12, Math.min(r.left + window.scrollX - 24, window.scrollX + document.documentElement.clientWidth - w - 12));
    let top = r.bottom + window.scrollY + 10;
    if (r.bottom + hgt + 20 > window.innerHeight && r.top - hgt - 10 > 0) top = r.top + window.scrollY - hgt - 10;
    pop.style.left = `${left}px`; pop.style.top = `${top}px`;
  }
  function row(dl, k, v) { if (!v) return; dl.append(el('dt', '', k), el('dd', '', v)); }
  function btn(label, href, primary, ext) {
    const b = el('a', `btn ${primary ? 'btn--primary' : 'btn--outline'} btn--sm`, label); b.href = href;
    if (ext) { b.target = '_blank'; b.rel = 'noopener'; }
    return b;
  }
  async function open(a) {
    close();
    anchor = a; a.classList.add('is-pv');
    pop = el('div', 'pv'); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Randevu özeti');
    pop.appendChild(el('p', 'muted', 'Yükleniyor…'));
    document.body.appendChild(pop); place(a);
    let d;
    try {
      const r = await fetch(`/admin/takvim/ozet?${a.dataset.pv}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error();
      d = await r.json();
    } catch { if (pop) { pop.textContent = ''; pop.appendChild(el('p', 'muted', 'Özet alınamadı.')); } return; }
    if (!pop || anchor !== a) return;
    pop.textContent = '';
    const head = el('div', 'pv__head');
    head.appendChild(el('h3', 'pv__name', d.name));
    const x = el('button', 'pv__x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Kapat'); x.addEventListener('click', close);
    head.appendChild(x);
    pop.appendChild(head);
    pop.appendChild(el('span', `pv__tag pv__tag--${d.kind}`, d.kind === 'on' ? `Ön randevu · kesin değil · ${d.type}` : `Kesin randevu · ${d.type}`));
    const dl = el('dl', 'pv__dl');
    if (d.kind === 'on') {
      row(dl, 'Tahmini', d.when); row(dl, 'Fiyat', d.price); row(dl, 'Kapora', d.deposit); row(dl, 'Telefon', d.phoneText); row(dl, 'Not', d.note);
    } else {
      row(dl, 'Tarih', d.when); row(dl, 'Yer', d.place); row(dl, 'Paket', d.pkg); row(dl, 'Ekip', d.team); row(dl, 'Ödeme', d.pay); row(dl, 'Telefon', d.phoneText);
    }
    pop.appendChild(dl);
    if (d.kind === 'on') pop.appendChild(el('p', 'pv__warn', 'Bu gün dolu sayılmaz; aynı güne başka randevu ekleyebilirsiniz.'));
    const ft = el('div', 'pv__ft');
    if (d.kind === 'on') {
      ft.append(btn('Kesinleştir', `/admin/randevu/yeni?on=${d.id}`, true), btn('Düzenle', `/admin/on-randevu/${d.id}`));
    } else {
      if (d.date) ft.append(btn('Bu güne randevu ekle', `/admin/randevu/yeni?tarih=${d.date}`, true));
    }
    if (d.phone) ft.append(btn('WhatsApp', `https://wa.me/${d.phone}`, false, true));
    if (d.kind === 'e') ft.append(btn('Çiftin kartı ›', `/admin/ciftler/${d.coupleId}`));
    pop.appendChild(ft);
    place(a);
    x.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-pv]');
    if (a) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // yeni sekmede açmak isteyene dokunma
      e.preventDefault();
      if (anchor === a) close(); else open(a);
      return;
    }
    if (pop && !pop.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.addEventListener('resize', () => { if (anchor) place(anchor); });

  // ── Ön randevu formu: tarih önizlemesi ──
  const txt = document.querySelector('[data-pre-text]');
  const prev = document.querySelector('[data-pre-prev]');
  if (txt && prev) {
    const dt = document.querySelector('[data-pre-date]');
    let t = 0; let seq = 0;
    const check = async () => {
      const q = txt.value.trim(); const dv = dt ? dt.value : '';
      if (!q && !dv) { prev.hidden = true; return; }
      const my = ++seq;
      try {
        const r = await fetch(`/admin/on-randevu/tarih?t=${encodeURIComponent(q)}&d=${encodeURIComponent(dv)}`, { credentials: 'same-origin' });
        const d = await r.json();
        if (my !== seq) return;
        prev.hidden = false;
        prev.className = `pre-prev ${d.date ? 'is-ok' : 'is-bad'}`;
        prev.textContent = d.date ? (d.exact ? `Takvimde ${d.label} gününde kırmızı “Ön” olarak görünecek.` : `Gün belli değil: takvimde ${d.label} ayının üstünde görünecek.`)
          : 'Bu tarih anlaşılamadı; takvimde görünmez. Ör. “5 Temmuz”, “5.7.2027” ya da “Temmuz gibi” yazın veya alttan tarih seçin.';
      } catch { prev.hidden = true; }
    };
    const later = () => { clearTimeout(t); t = setTimeout(check, 300); };
    txt.addEventListener('input', later);
    if (dt) dt.addEventListener('change', check);
    check();
  }
})();
