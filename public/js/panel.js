/* HM4 Studio — favori seçimi (çift paneli ve admin panelinde ortak). */
(function () {
  'use strict';
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const countEl = document.querySelector('[data-fav-count]');
  const album = document.querySelector('[data-album]');

  // Kısa bilgi mesajı (alert yerine)
  let toastEl, toastTimer;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast'; toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }

  function updateAlbum(count) {
    if (!album) return;
    const limit = Number(album.dataset.limit) || 1;
    document.querySelectorAll('[data-album-count]').forEach((c) => { c.textContent = count; });
    const fill = album.querySelector('.album-bar__fill'); if (fill) fill.style.width = Math.min(100, Math.round(count / limit * 100)) + '%';
    const bar = album.querySelector('[role="progressbar"]'); if (bar) bar.setAttribute('aria-valuenow', count);
    const lock = album.querySelector('[data-album-lock]'); if (lock) lock.disabled = count === 0;
    const done = document.querySelector('[data-selpill-done]'); if (done) done.hidden = count < limit;
  }
  // Galeri görünürken altta sabit seçim sayacı
  const pill = document.querySelector('[data-selpill]');
  const gallery = document.querySelector('[data-gallery]');
  if (pill && gallery && 'IntersectionObserver' in window) {
    new IntersectionObserver((entries) => { pill.hidden = !entries[0].isIntersecting; }, { rootMargin: '0px 0px -30% 0px' }).observe(gallery);
  }
  const onlyMaybeView = new URLSearchParams(location.search).get('g') === 'belki';
  // Belki sayısı: sekme ve "Seçimi tamamladım" sorusu
  function maybeCount(n) {
    document.querySelectorAll('[data-belki-count]').forEach((c) => { c.textContent = n; });
    document.querySelectorAll('[data-send-form]').forEach((f) => {
      const base = f.dataset.confirm.split('\n\n').pop();
      f.dataset.confirm = n ? `Belki listenizde ${n} kare var, bakmak isterseniz Vazgeç'e dokunun.\n\n${base}` : base;
    });
  }
  const onlyFavView = new URLSearchParams(location.search).get('g') === 'fav';

  function askKeep(src) {
    const box = document.createElement('div');
    box.className = 'kask';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML = `<div class="kask__card"><img alt="">
      <h3>Bu kare biraz bulanık görünüyor</h3>
      <p>Albüm baskısında net çıkmayabilir. İsterseniz başka bir kare seçebilirsiniz.</p>
      <button type="button" class="btn btn--primary btn--block" data-k="no">Başka kare seçeyim</button>
      <button type="button" class="btn btn--outline btn--block" data-k="yes">Yine de bunu seç</button></div>`;
    box.querySelector('img').src = src;
    document.body.appendChild(box);
    box.querySelector('[data-k="no"]').focus();
    return new Promise((ok) => {
      box.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const k = ev.target.closest('[data-k]');
        if (!k && ev.target !== box) return;
        box.remove();
        ok(k?.dataset.k === 'yes');
      });
    });
  }
  async function postFav(btn, body) {
    const res = await fetch(btn.dataset.fav, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ photoId: Number(btn.dataset.photo), ...body }),
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'İşlem başarısız');
    return data;
  }
  function paintFav(btn, on) {
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Albümden çıkar' : 'Albüme ekle');
    btn.closest('[data-tile]')?.classList.toggle('is-fav', on);
    document.dispatchEvent(new CustomEvent('hm4:fav'));
  }
  async function toggleFav(btn, on) {
    if (btn.classList.contains('is-busy')) return null;
    btn.classList.add('is-busy');
    paintFav(btn, on); // kalp hemen dolar; sunucu kabul etmezse geri alınır
    try {
      const data = await postFav(btn, { on });
      paintFav(btn, data.on);
      const tile = btn.closest('[data-tile]');
      if (tile && !data.on) { tile.classList.remove('has-note'); tile.dataset.note = ''; tile.dataset.noteTag = ''; }
      if (countEl) countEl.textContent = data.count;
      updateAlbum(data.count);
      if (data.maybe !== undefined) {
        maybeCount(data.maybe);
        const mb = tile?.querySelector('[data-belki]'); if (mb && data.on) mb.setAttribute('aria-pressed', 'false');
        if (onlyMaybeView && data.on && !document.querySelector('.lb.is-open')) tile?.remove();
      }
      // Favoriler görünümündeyken çıkarılan fotoğrafı gizle (lightbox kapalıysa)
      if (onlyFavView && !data.on && !document.querySelector('.lb.is-open')) tile?.remove();
      document.dispatchEvent(new CustomEvent('hm4:fav'));
      return data;
    } catch (err) {
      paintFav(btn, !on);
      toast(err.message);
      return null;
    } finally {
      btn.classList.remove('is-busy');
    }
  }
  // Bulanık görünen karede nazik uyarı (engellemez). Arka planda bakılır; sorular sırayla gelir.
  let askQueue = Promise.resolve();
  function checkBlur(btn, locked) {
    const src = btn.dataset.check;
    const found = window.hm4Kontrol.check(src).catch(() => []);
    askQueue = askQueue.then(async () => {
      const warn = await found;
      if (!warn.length || btn.getAttribute('aria-pressed') !== 'true') return;
      // Seçim kilitliyse sormadan yalnızca fotoğrafçıya işaretlenir
      if (locked || await askKeep(src)) await postFav(btn, { warnOnly: true, warn });
      else await toggleFav(btn, false);
    }).catch(() => {});
  }
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-fav]');
    if (!btn) return;
    await pick(btn, btn.getAttribute('aria-pressed') !== 'true');
  });
  async function pick(btn, on) {
    const data = await toggleFav(btn, on);
    if (data?.on && btn.dataset.check && window.hm4Kontrol) checkBlur(btn, data.locked);
    return data;
  }
  window.hm4Panel = { csrf, toast, maybeCount, fav: pick }; // belki.js kullanır

  // Albüm kapağı: tek fotoğraf; seçilince diğerlerinden kalkar
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-acov]');
    if (!btn || btn.disabled || btn.classList.contains('is-busy')) return;
    btn.classList.add('is-busy');
    try {
      const res = await fetch(btn.dataset.acov, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ photoId: Number(btn.dataset.photo) }),
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'İşlem başarısız');
      document.querySelectorAll('[data-acov]').forEach((b) => {
        const on = data.on && Number(b.dataset.photo) === data.coverId;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', on ? 'Albüm kapağından çıkar' : 'Albüm kapağı yap');
        b.closest('[data-tile]')?.classList.toggle('is-acover', on);
      });
      const st = document.querySelector('[data-acov-state]');
      if (st) {
        st.classList.toggle('is-on', data.on);
        const im = st.querySelector('.album-bar__covimg');
        if (im) im.innerHTML = data.on ? `<img src="${data.thumb}" alt="">` : '';
        const t = st.querySelector('[data-acov-text]'); if (t) t.textContent = data.on ? 'seçildi' : 'kitap simgesiyle seçin';
      }
      toast(data.on ? 'Albüm kapağı seçildi.' : 'Albüm kapağı kaldırıldı.');
      document.dispatchEvent(new CustomEvent('hm4:fav'));
    } catch (err) {
      toast(err.message);
    } finally {
      btn.classList.remove('is-busy');
    }
  });

  document.querySelectorAll('[data-fav]').forEach((b) => {
    b.setAttribute('aria-label', b.getAttribute('aria-pressed') === 'true' ? 'Albümden çıkar' : 'Albüme ekle');
  });
})();
