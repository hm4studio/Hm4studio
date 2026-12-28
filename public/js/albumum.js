'use strict';
// Çift › albüm kataloğu: favoriler (bu cihazda), seçilen rengin adı, kapak yazısı önizlemesi
(() => {
  const KEY = 'hm4-album-fav';
  const read = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } };
  const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* özel mod */ } };
  let favs = read();
  const chip = document.querySelector('[data-ak-favs]');
  const empty = document.querySelector('[data-ak-empty]');
  let only = false;
  function paint() {
    for (const b of document.querySelectorAll('[data-ak-heart]')) {
      const on = favs.has(b.dataset.akHeart);
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-on', on);
    }
    if (chip) { chip.hidden = favs.size === 0 && !only; chip.classList.toggle('is-on', only); }
    let shown = 0;
    for (const card of document.querySelectorAll('[data-ak-no]')) {
      const vis = !only || favs.has(card.dataset.akNo);
      card.hidden = !vis; if (vis) shown += 1;
    }
    if (empty) empty.hidden = !(only && shown === 0);
  }
  for (const b of document.querySelectorAll('[data-ak-heart]')) {
    b.addEventListener('click', () => { const k = b.dataset.akHeart; if (favs.has(k)) favs.delete(k); else favs.add(k); write(favs); paint(); });
  }
  chip?.addEventListener('click', () => { only = !only; paint(); });
  paint();

  const name = document.querySelector('[data-ak-renkad]');
  for (const r of document.querySelectorAll('.ak-sw input')) r.addEventListener('change', () => { if (name) name.textContent = r.value; });

  for (const inp of document.querySelectorAll('[data-ak-in]')) {
    const out = document.querySelector(`[data-ak-pv="${inp.dataset.akIn}"]`);
    inp.addEventListener('input', () => { if (out) out.textContent = inp.value; const d = inp.closest('[data-ak-form]')?.dataset; if (d) d[inp.dataset.akIn === 'isim' ? 'akIsim' : 'akTarih'] = inp.value; });
  }
})();

// "Masamda gör": seçilen renk ve boyla 3D albüm (kapak yazısını burada çizip sunucuya gönderiyoruz)
(() => {
  const form = document.querySelector('[data-ak-form]');
  if (!form) return;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const otherIos = ios && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  const standalone = navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  const btn = document.querySelector(`[data-ak-ar="${ios ? 'ios' : 'android'}"]`);
  if (!ios && !android) { const n = document.querySelector('[data-ak-arnote]'); if (n) n.hidden = false; return; }
  if (!btn) return;
  btn.hidden = false;
  const hint = document.querySelector('[data-ak-arhint]'); if (hint) hint.hidden = false;
  if (ios && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua)) { const sf = document.querySelector('[data-ak-arsafari]'); if (sf) sf.hidden = false; }
  const label = btn.querySelector('span');
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const val = (n) => (form.querySelector(`input[name="${n}"]:checked`) || {}).value || '';

  let SPEC = [];
  try { SPEC = JSON.parse(form.dataset.akTasarim || '[]'); } catch { SPEC = []; }
  let seq = 0;
  async function prepare() {
    const my = ++seq;
    const renk = val('renk'); const boy = val('boy');
    btn.setAttribute('aria-disabled', 'true'); btn.classList.add('is-busy'); if (label) label.textContent = 'Hazırlanıyor…';
    try {
      const sw = form.querySelector('input[name="renk"]:checked + img');
      const { parlak, kumas, kabartma } = await window.hm4Kapak.fabric(sw ? sw.src : '');
      const { yaldiz, foto } = await window.hm4Kapak.decal({ spec: SPEC, isim: form.dataset.akIsim, tarih: form.dataset.akTarih, foto: form.dataset.akFoto }, boy, parlak);
      const r = await fetch('/panel/albumum/ar', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ no: form.dataset.akForm, renk, boy, yaldiz, kumas, kabartma, foto }) });
      if (!r.ok) throw new Error('hata');
      const u = await r.json();
      if (my !== seq) return;
      if (ios) {
        btn.href = `${u.usdz}#allowsContentScaling=0`;
        // Ana ekrana eklenmiş uygulamada (PWA) iOS, AR görünümünde kapatma düğmesi göstermiyor:
        // orada dosyayı uygulama içi Safari penceresinde açıyoruz (kapatma düğmesi olan)
        if (standalone) { // Safari uygulamasında açılır (iOS 17+): orada AR'dan ✕ ile çıkılır
          btn.removeAttribute('rel'); btn.removeAttribute('target');
          btn.href = `x-safari-${location.origin}/ar/ac.html#${u.usdz.replace(/^.*\/([a-f0-9]{32})\.usdz$/, '$1')}`;
        } else if (otherIos) { btn.removeAttribute('rel'); btn.target = '_blank'; btn.rel = 'noopener'; }
      }
      else {
        const file = encodeURIComponent(location.origin + u.glb);
        const back = encodeURIComponent(location.href);
        btn.href = `intent://arvr.google.com/scene-viewer/1.2?file=${file}&mode=ar_preferred&resizable=false&title=${encodeURIComponent(form.dataset.akModel || 'Albüm')}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${back};end;`;
      }
      btn.removeAttribute('aria-disabled'); btn.classList.remove('is-busy'); if (label) label.textContent = 'Masamda gör';
    } catch {
      if (my === seq && label) { label.textContent = 'Masamda gör (tekrar dene)'; btn.classList.remove('is-busy'); btn.removeAttribute('aria-disabled'); btn.href = '#'; }
    }
  }
  btn.addEventListener('click', (e) => { if (btn.getAttribute('href') === '#') { e.preventDefault(); prepare(); } });
  for (const r of form.querySelectorAll('input[type=radio]')) r.addEventListener('change', prepare);
  prepare();
})();

// Model galerisi: kaydırma (parmakla), oklar, küçük resimler, tam ekran; renk seçilince o renge bağlı fotoğrafa geçer
(() => {
  const gal = document.querySelector('[data-ak-gal]');
  if (!gal) return;
  const track = gal.querySelector('[data-ak-track]');
  const slides = [...track.children];
  const n = slides.length;
  const thumbs = [...gal.querySelectorAll('[data-ak-i]')];
  const dots = [...gal.querySelectorAll('.ak-gal__dots i')];
  const cnt = gal.querySelector('[data-ak-cnt]');
  const cap = gal.querySelector('[data-ak-cap]');
  let cur = 0;
  function show(i, smooth = true) {
    cur = (i + n) % n;
    track.scrollTo({ left: cur * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    mark();
  }
  function mark() {
    thumbs.forEach((t, k) => { if (k === cur) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    dots.forEach((d, k) => d.classList.toggle('on', k === cur));
    if (cnt) cnt.textContent = `${cur + 1} / ${n}`;
    const c = slides[cur].dataset.cap;
    cap.hidden = !c; cap.textContent = c || '';
  }
  // Parmakla kaydırınca hangi fotoğrafta olduğumuzu izle
  let t = 0;
  track.addEventListener('scroll', () => {
    clearTimeout(t);
    t = setTimeout(() => { const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); if (i !== cur) { cur = i; mark(); } }, 60);
  }, { passive: true });
  gal.querySelectorAll('[data-ak-go]').forEach((b) => b.addEventListener('click', () => show(cur + Number(b.dataset.akGo))));
  thumbs.forEach((b) => b.addEventListener('click', () => show(Number(b.dataset.akI))));
  window.addEventListener('resize', () => show(cur, false));
  gal.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(cur - 1); if (e.key === 'ArrowRight') show(cur + 1); });

  // Renk seçilince o renge bağlı ilk fotoğraf
  for (const r of document.querySelectorAll('.ak-sw input')) {
    r.addEventListener('change', () => { const i = slides.findIndex((s) => s.dataset.renk === r.value); if (i >= 0) show(i); });
  }
  const checked = document.querySelector('.ak-sw input:checked');
  if (checked) { const i = slides.findIndex((s) => s.dataset.renk === checked.value); if (i > 0) requestAnimationFrame(() => show(i, false)); }
  mark();

  // Tam ekran görünüm
  const fullBtn = gal.querySelector('[data-ak-full]');
  fullBtn.addEventListener('click', () => {
    const dlg = document.createElement('dialog');
    dlg.className = 'ak-lb';
    const img = document.createElement('img');
    const close = document.createElement('button'); close.type = 'button'; close.className = 'ak-lb__x'; close.setAttribute('aria-label', 'Kapat'); close.textContent = '✕';
    const prev = document.createElement('button'); prev.type = 'button'; prev.className = 'ak-lb__nav ak-lb__nav--l'; prev.setAttribute('aria-label', 'Önceki'); prev.textContent = '‹';
    const next = document.createElement('button'); next.type = 'button'; next.className = 'ak-lb__nav ak-lb__nav--r'; next.setAttribute('aria-label', 'Sonraki'); next.textContent = '›';
    const lc = document.createElement('span'); lc.className = 'ak-lb__cnt';
    const set = (i) => { cur = (i + n) % n; const s = slides[cur].querySelector('img'); img.src = s.currentSrc || s.src; img.alt = s.alt; lc.textContent = `${slides[cur].dataset.cap ? `${slides[cur].dataset.cap} · ` : ''}${cur + 1} / ${n}`; };
    prev.addEventListener('click', () => set(cur - 1)); next.addEventListener('click', () => set(cur + 1));
    close.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') set(cur - 1); if (e.key === 'ArrowRight') set(cur + 1); });
    let x0 = null;
    dlg.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    dlg.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) set(cur + (dx < 0 ? 1 : -1)); x0 = null; });
    dlg.append(img, close, lc);
    if (n > 1) dlg.append(prev, next);
    dlg.addEventListener('close', () => { dlg.remove(); show(cur, false); });
    document.body.appendChild(dlg);
    set(cur);
    dlg.showModal();
  });
})();
