/* HM4 Studio — çiftin "Belki" listesi: ayırma, iki kareyi karşılaştırma. Yalnızca stüdyonun açtığı çiftte yüklenir. */
(function () {
  'use strict';
  const root = document.querySelector('[data-belki-root]');
  const api = window.hm4Panel;
  if (!root || !api) return;
  const inView = root.dataset.belkiRoot === 'belki';
  const gallery = document.querySelector('[data-gallery]');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return '1'; } }, set(k) { try { localStorage.setItem(k, '1'); } catch { /* gizli sekme */ } } };

  // ── İlk girişte tek cümlelik açıklama ──
  if (gallery && !store.get('hm4-belki-bilgi')) {
    const tip = document.createElement('div');
    tip.className = 'btip';
    tip.innerHTML = '<p><b>Kalp:</b> albüme girsin.<br><b>Yer imi:</b> sonra karar vereceğim.</p><button type="button" class="btn btn--primary btn--sm">Anladım</button>';
    gallery.before(tip);
    tip.querySelector('button').addEventListener('click', () => { store.set('hm4-belki-bilgi'); tip.remove(); });
  }

  const paint = (btn, on) => {
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Belki listesinden çıkar' : 'Belki listesine ekle');
    document.dispatchEvent(new CustomEvent('hm4:fav')); // büyük görünümdeki düğme de güncellensin
  };
  async function setMaybe(btn, on) {
    if (btn.classList.contains('is-busy')) return false;
    btn.classList.add('is-busy');
    paint(btn, on);
    try {
      const res = await fetch('/panel/belki', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': api.csrf }, body: JSON.stringify({ photoId: Number(btn.dataset.belki), on }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Kaydedilemedi, tekrar deneyin.');
      api.maybeCount(data.count);
      return true;
    } catch (err) {
      paint(btn, !on);
      api.toast(err.message);
      return false;
    } finally { btn.classList.remove('is-busy'); }
  }
  const reloadIfEmpty = () => { if (inView && gallery && !gallery.querySelector('[data-tile]') && !document.querySelector('.cmp')) location.reload(); };
  const drop = (tile) => { tile.remove(); tidy(); };
  const tidy = () => { if (!inView || !gallery) return; picks = picks.filter((t) => t.isConnected); draw(); reloadIfEmpty(); };
  document.addEventListener('hm4:fav', () => setTimeout(tidy, 0)); // kalbe basılan kare listeden düşer

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-belki]');
    if (!btn) return;
    const on = btn.getAttribute('aria-pressed') !== 'true';
    const ok = await setMaybe(btn, on);
    if (!ok) return;
    if (on) api.toast('Belki listenize eklendi');
    else if (inView && !document.querySelector('.lb.is-open')) drop(btn.closest('[data-tile]'));
  });

  // ── Belki sekmesi: iki kareye dokun, karşılaştır ──
  let picks = [], bar = null, skip = false;
  function draw() {
    if (!inView || !gallery) return;
    gallery.querySelectorAll('[data-tile]').forEach((t) => {
      const n = picks.indexOf(t);
      t.classList.toggle('is-pick', n >= 0);
      let b = t.querySelector('.tile__num');
      if (n < 0) { b?.remove(); return; }
      if (!b) { b = document.createElement('span'); b.className = 'tile__num'; t.appendChild(b); }
      b.textContent = n + 1;
    });
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'cbar'; bar.hidden = true;
      bar.innerHTML = '<span aria-live="polite"></span><button type="button" class="btn btn--primary btn--sm"></button>';
      document.body.appendChild(bar);
      bar.querySelector('button').addEventListener('click', () => {
        if (picks.length === 2) return compare(picks[0], picks[1]);
        const a = picks[0]?.querySelector('a[data-lb]');
        if (a) { skip = true; a.click(); skip = false; }
      });
    }
    bar.hidden = !picks.length;
    document.body.classList.toggle('has-cbar', !bar.hidden);
    bar.querySelector('span').textContent = picks.length === 2 ? '2 kare seçildi' : 'Bir kare daha seçin';
    bar.querySelector('button').textContent = picks.length === 2 ? 'Karşılaştır' : 'Büyüt';
  }
  if (inView && gallery) {
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-lb]');
      if (!a || skip || !gallery.contains(a)) return;
      e.preventDefault(); e.stopPropagation();
      const t = a.closest('[data-tile]');
      picks = picks.includes(t) ? picks.filter((x) => x !== t) : [...picks, t].slice(-2);
      draw();
    }, true);
  }

  // ── Karşılaştırma: iki kare birlikte yakınlaşır ve kayar ──
  function compare(ta, tb) {
    const pair = [ta, tb];
    const last = document.activeElement;
    const box = document.createElement('div');
    box.className = 'cmp';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'İki kareyi karşılaştır');
    box.innerHTML = `<div class="cmp__head"><h2>Karşılaştır</h2><button type="button" class="cmp__x" aria-label="Kapat">×</button></div>
      <div class="cmp__grid">${[0, 1].map((i) => `<div class="cmp__col" data-i="${i}"><div class="cmp__stage"><img alt="${i + 1}. kare" draggable="false"></div>
        <button type="button" class="cmp__yes">Albüme al</button><button type="button" class="cmp__no">Çıkar</button></div>`).join('')}</div>
      <p class="cmp__hint" aria-live="polite">Büyütmek için iki parmakla açın ya da çift dokunun</p>`;
    const imgs = [...box.querySelectorAll('img')];
    const hint = box.querySelector('.cmp__hint');
    pair.forEach((t, i) => {
      const full = t.querySelector('a[data-lb]').href, th = t.querySelector('img');
      imgs[i].src = th.getAttribute('src') || th.dataset.src || full;
      const big = new Image(); big.onload = () => { imgs[i].src = full; }; big.src = full;
    });
    let z = 1, x = 0, y = 0;
    const put = () => {
      const s = imgs[0].parentElement, mx = s.clientWidth * (z - 1) / 2, my = s.clientHeight * (z - 1) / 2;
      x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
      imgs.forEach((im) => { im.style.transform = `translate(${x}px, ${y}px) scale(${z})`; });
    };
    const pts = new Map(); let d0 = 0, z0 = 1, tap = 0, moved = false;
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const grid = box.querySelector('.cmp__grid');
    grid.addEventListener('pointerdown', (e) => {
      const st = e.target.closest('.cmp__stage'); if (!st) return;
      st.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) moved = false;
      if (pts.size === 2) { d0 = dist(); z0 = z; moved = true; }
    });
    grid.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      if (pts.size === 1 && !moved && Math.hypot(dx, dy) < 6) return;
      moved = true; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) z = Math.max(1, Math.min(5, z0 * dist() / (d0 || 1)));
      else if (z > 1) { x += dx; y += dy; }
      put();
    });
    const up = (e) => {
      if (!pts.delete(e.pointerId) || pts.size || moved || e.type === 'pointercancel') return;
      if (Date.now() - tap < 300) { z = z > 1 ? 1 : 2.5; if (z === 1) { x = 0; y = 0; } put(); tap = 0; } else tap = Date.now();
    };
    grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', up);

    const left = new Set([0, 1]);
    let open = true;
    const shut = (fromPop) => { if (!open) return; open = false; box.remove(); document.documentElement.classList.remove('cmp-open'); document.removeEventListener('keydown', key); window.removeEventListener('popstate', pop); if (!fromPop) history.back(); last?.focus?.(); setTimeout(reloadIfEmpty, 150); };
    const pop = () => shut(true);
    const key = (e) => {
      if (document.querySelector('.kask')) return;
      if (e.key === 'Escape') return shut();
      if (e.key !== 'Tab') return;
      const f = [...box.querySelectorAll('button:not([disabled])')], i = f.indexOf(document.activeElement);
      e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    };
    box.addEventListener('click', async (e) => {
      if (e.target.closest('.cmp__x')) return shut();
      const col = e.target.closest('.cmp__col'), yes = e.target.closest('.cmp__yes'), no = e.target.closest('.cmp__no');
      if (!col || (!yes && !no)) return;
      const i = Number(col.dataset.i), t = pair[i];
      const ok = yes ? (await api.fav(t.querySelector('[data-fav]'), true))?.on : await setMaybe(t.querySelector('[data-belki]'), false);
      if (!ok) { hint.textContent = document.querySelector('.toast')?.textContent || 'Kaydedilemedi, tekrar deneyin.'; return; }
      left.delete(i);
      col.classList.add(yes ? 'is-in' : 'is-out');
      col.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      if (yes) yes.textContent = 'Albüme alındı'; else no.textContent = 'Çıkarıldı';
      hint.textContent = yes ? 'Albüme alındı. Diğer kare Belki listenizde.' : 'Belki listesinden çıkarıldı. Fotoğraf silinmedi.';
      drop(t);
      if (!left.size) setTimeout(() => shut(), 900);
    });
    document.addEventListener('keydown', key);
    history.pushState({ cmp: 1 }, '');
    window.addEventListener('popstate', pop);
    document.documentElement.classList.add('cmp-open');
    document.body.appendChild(box);
    box.querySelector('.cmp__x').focus();
  }
})();
