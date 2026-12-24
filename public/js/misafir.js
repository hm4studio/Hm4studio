// Aile galerisi: arka plan kapağı, fotoğraf büyütme (kaydırma, indirme), çift sayfasında kopyalama
(() => {
  document.querySelectorAll('[data-bg]').forEach((el) => { el.style.backgroundImage = `url("${el.getAttribute('data-bg')}")`; });

  const pin = document.getElementById('gpin');
  if (pin) pin.addEventListener('input', () => { pin.value = pin.value.replace(/\D/g, '').slice(0, 4); if (pin.value.length === 4) pin.form.requestSubmit(); });

  document.querySelectorAll('[data-shr-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.getAttribute('data-shr-copy')); const t = b.lastChild.textContent; b.lastChild.textContent = 'Kopyalandı'; setTimeout(() => { b.lastChild.textContent = t; }, 1800); } catch { /* kopyalanamadı */ }
  }));

  const grid = document.querySelector('[data-gst-grid]');
  const lb = document.querySelector('[data-gst-lb]');
  if (!grid || !lb) return;
  const links = [...grid.querySelectorAll('a[data-i]')];
  const img = lb.querySelector('[data-gst-img]');
  const n = lb.querySelector('[data-gst-n]');
  const dl = lb.querySelector('[data-gst-dl]');
  let cur = 0;
  const show = (i) => {
    cur = (i + links.length) % links.length;
    const a = links[cur];
    img.src = a.href;
    n.textContent = `${cur + 1} / ${links.length}`;
    if (dl) dl.href = `${a.href.split('?')[0]}?indir=1`;
    const nx = links[(cur + 1) % links.length]; if (nx) { const p = new Image(); p.src = nx.href; }
  };
  const open = (i) => { show(i); lb.hidden = false; document.body.style.overflow = 'hidden'; };
  const close = () => { lb.hidden = true; img.removeAttribute('src'); document.body.style.overflow = ''; };
  grid.addEventListener('click', (e) => { const a = e.target.closest('a[data-i]'); if (!a) return; e.preventDefault(); open(Number(a.dataset.i)); });
  lb.querySelector('[data-gst-close]').addEventListener('click', close);
  lb.querySelector('[data-gst-prev]').addEventListener('click', () => show(cur - 1));
  lb.querySelector('[data-gst-next]').addEventListener('click', () => show(cur + 1));
  document.addEventListener('keydown', (e) => { if (lb.hidden) return; if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') show(cur - 1); if (e.key === 'ArrowRight') show(cur + 1); });
  let x0 = null;
  lb.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', (e) => { if (x0 === null) return; const d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 50) show(cur + (d < 0 ? 1 : -1)); x0 = null; });
  img.addEventListener('contextmenu', (e) => { if (!dl) e.preventDefault(); });
})();
