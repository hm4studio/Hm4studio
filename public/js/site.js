/* HM4 Studio — ortak arayüz: mobil menü, kapak üstü menü, kategori süzgeci,
   büyük görüntüleme (lightbox), onay pencereleri, durum çubuğu. */
(function () {
  'use strict';

  const ICONS = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chat: '<path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-6.5L6 19.5V16H7a2.5 2.5 0 0 1-2.5-2.5z"/>',
    book: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5c-3.5-.5-6.5 0-8.5 1.5z"/><path d="M12 6.5v13"/>',
    download: '<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
    left: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    right: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    bookmark: '<path d="M6.5 4.5h11V20L12 15.8 6.5 20z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
  };
  // ── Kaydırınca belirme ve söz bandında derinlik ──
  (function reveal() {
    const els = [...document.querySelectorAll('.rv, .mask, .flow')];
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (els.length && 'IntersectionObserver' in window && !reduce) {
      // Ekranda zaten görünenler yanıp sönmesin: önce "in", sonra js sınıfı
      const vh = window.innerHeight;
      els.forEach((el) => { const r = el.getBoundingClientRect(); if (r.top < vh * 0.92 && r.bottom > 0) el.classList.add('in'); });
      document.documentElement.classList.add('js');
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
      els.filter((el) => !el.classList.contains('in')).forEach((el) => io.observe(el));
    }
    const par = document.querySelector('[data-parallax]');
    if (par && !reduce) {
      let ticking = false;
      const move = () => {
        const r = par.parentElement.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight) par.style.transform = `translateY(${((r.top + r.height / 2 - window.innerHeight / 2) * -0.12).toFixed(1)}px)`;
        ticking = false;
      };
      window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(move); } }, { passive: true });
      move();
    }
  })();

  const svg = (n) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

  // ── Mobil menü ──
  const toggle = document.querySelector('[data-nav-toggle]');
  const nav = document.querySelector('[data-nav]');
  if (toggle && nav) {
    const header = toggle.closest('.site-header');
    const setOpen = (open) => {
      // Menü, üstteki bantlardan bağımsız olarak başlığın hemen altından başlasın; kapatma düğmesi hep görünsün
      if (open && header) nav.style.setProperty('--nav-top', `${Math.max(0, header.getBoundingClientRect().bottom)}px`);
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.querySelector('.sr-only').textContent = open ? 'Menüyü kapat' : 'Menüyü aç';
      document.body.classList.toggle('nav-open', open);
    };
    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { setOpen(false); toggle.focus(); } });
    window.matchMedia('(min-width: 900px)').addEventListener('change', () => setOpen(false));
  }

  // ── Kapak üzerindeki şeffaf menü, kaydırınca dolar ──
  const plainHeader = document.querySelector('.site-header:not(.site-header--overlay)');
  if (plainHeader) {
    const upd = () => plainHeader.classList.toggle('is-scrolled', window.scrollY > 8);
    upd();
    window.addEventListener('scroll', upd, { passive: true });
  }
  const header = document.querySelector('.site-header--overlay');
  if (header) {
    const update = () => header.classList.toggle('is-solid', window.scrollY > window.innerHeight * 0.6);
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  // ── Durum çubuğu ──
  document.querySelectorAll('[data-pct]').forEach((el) => {
    requestAnimationFrame(() => { el.style.width = `${Number(el.dataset.pct) || 0}%`; });
  });

  // ── Onay isteyen formlar (silme vb.) ──
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-confirm]');
    if (!form) return;
    if (form.hasAttribute('data-pass')) { // silme: admin şifresiyle onay
      if (form.querySelector('input[name="adminSifre"]')) return;
      e.preventDefault(); askPass(form); return;
    }
    if (!window.confirm(form.dataset.confirm)) e.preventDefault();
  });
  function askPass(form) {
    const d = document.createElement('dialog');
    d.className = 'passdlg';
    d.innerHTML = '<form method="dialog" class="passdlg__f"><h2>Silmeyi onaylayın</h2><p class="passdlg__m"></p><label class="passdlg__l">Admin şifreniz<input type="password" autocomplete="current-password" required></label><div class="passdlg__b"><button type="button" class="btn btn--text" value="iptal">Vazgeç</button><button type="submit" class="btn btn--danger">Sil</button></div></form>';
    d.querySelector('.passdlg__m').textContent = form.dataset.confirm;
    document.body.appendChild(d);
    const inp = d.querySelector('input');
    d.querySelector('[value="iptal"]').addEventListener('click', () => d.close());
    d.addEventListener('close', () => d.remove());
    d.querySelector('form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!inp.value) return;
      const h = Object.assign(document.createElement('input'), { type: 'hidden', name: 'adminSifre', value: inp.value });
      form.appendChild(h); d.close();
      form.requestSubmit ? form.requestSubmit() : form.submit();
    });
    d.showModal(); inp.focus();
  }

  // ── Portfolyo etiketleri: sayfa yenilenmeden süzer, adres çubuğu etiket bağlantısını gösterir ──
  const tagNav = document.querySelector('[data-pf-tags]');
  if (tagNav) {
    const grid = document.querySelector('[data-pf-grid]');
    const title = document.querySelector('.page-hero .page-title');
    const lead = document.querySelector('.page-hero .page-lead');
    const ask = document.querySelector('[data-pf-ask]');
    const brand = tagNav.dataset.base;
    const allTitle = 'Portfolyo';
    const allLead = tagNav.dataset.lead;
    const esc = (t) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    const keepActiveInView = (a) => {
      const track = tagNav.querySelector('.pf-tags__track');
      const x = a.offsetLeft - (track.clientWidth - a.clientWidth) / 2;
      track.scrollTo({ left: Math.max(0, x), behavior: 'smooth' });
    };
    const show = (a, push) => {
      const tag = a.dataset.tag;
      tagNav.querySelectorAll('.pf-tag').forEach((x) => {
        const on = x === a;
        x.classList.toggle('is-active', on);
        if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
      });
      grid?.classList.add('is-switching');
      setTimeout(() => {
        let n = 0;
        document.querySelectorAll('.gallery__item').forEach((li) => {
          const hit = !tag || (li.dataset.tags || '').split('|').includes(tag);
          li.hidden = !hit;
          if (hit) n += 1;
        });
        if (title) title.innerHTML = tag ? `${esc(tag)}<span class="pf-hero-sub"> · Portfolyo</span>` : allTitle;
        if (lead) lead.textContent = tag ? `${n} fotoğraf. Diğer mekan ve tarzlara aşağıdan göz atabilirsiniz.` : (allLead || lead.textContent);
        if (ask) {
          ask.hidden = !tag;
          ask.querySelector('[data-pf-ask-text]').textContent = tag ? `${tag} gibi bir çekim mi düşünüyorsunuz?` : '';
          const link = ask.querySelector('[data-pf-ask-link]');
          link.href = `https://wa.me/${link.dataset.wa}?text=${encodeURIComponent(`Merhaba, ${tag} çekimleriniz hakkında bilgi almak istiyorum.`)}`;
        }
        document.title = tag ? `${tag} fotoğrafları — ${brand}` : `Portfolyo — ${brand}`;
        grid?.classList.remove('is-switching');
      }, 180);
      if (push) history.pushState({ pfTag: tag }, '', a.getAttribute('href'));
      keepActiveInView(a);
    };
    // İlk açılışta seçili etiket görünür alana kaydırılır
    const cur = tagNav.querySelector('.pf-tag.is-active');
    if (cur) requestAnimationFrame(() => keepActiveInView(cur));
    tagNav.addEventListener('click', (e) => {
      const a = e.target.closest('.pf-tag');
      if (!a || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      if (!a.classList.contains('is-active')) show(a, true);
    });
    window.addEventListener('popstate', () => {
      const path = location.pathname.replace(/\/$/, '') || '/portfolyo';
      const a = [...tagNav.querySelectorAll('.pf-tag')].find((x) => x.getAttribute('href') === path);
      if (a) show(a, false);
    });
  }

  // ── Galeri: fotoğraflar kendi oranında dizilir ──
  document.querySelectorAll('[data-gallery]').forEach((g) => {
    g.querySelectorAll('[data-tile]').forEach((li) => {
      const set = (r) => { if (r > 0.2 && r < 5) li.style.setProperty('--r', r.toFixed(3)); };
      if (li.dataset.r) set(Number(li.dataset.r));
      else {
        const img = li.querySelector('img');
        const fit = () => img.naturalWidth && set(img.naturalWidth / img.naturalHeight);
        if (img?.complete) fit(); else img?.addEventListener('load', fit, { once: true });
      }
    });
    if (!g.hasAttribute('data-wall')) g.classList.add('is-flow');
  });

  // ── Bellek koruması: çok fotoğraflı galeride ekrandan uzaklaşan küçük resimler bırakılır ──
  // (Telefonda yüzlerce fotoğraf kaydırınca Safari'nin bellek dolup sayfayı yeniden yüklemesini ve ısınmayı önler.)
  if ('IntersectionObserver' in window) {
    document.querySelectorAll('[data-gallery]').forEach((g) => {
      const imgs = [...g.querySelectorAll('.tile__img img')];
      if (imgs.length < 40) return;
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          const img = e.target;
          if (e.isIntersecting) { if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; } }
          else if (img.getAttribute('src')) { img.dataset.src = img.getAttribute('src'); img.removeAttribute('src'); } // yarım kalan yükleme de iptal olur
        }
      }, { rootMargin: '700px 0px' });
      imgs.forEach((img, i) => { if (i > 24 && img.getAttribute('src')) { img.dataset.src = img.getAttribute('src'); img.removeAttribute('src'); } io.observe(img); });
    });
  }

  // ── Büyük görüntüleme (lightbox) ──
  // Yalnızca X düğmesi, Esc ya da telefonun geri tuşu kapatır; kaydırırken yanlışlıkla kapanmaz.
  let lb, imgEl, countEl, favBtn, items = [], index = 0, lastFocus = null, pushed = false;
  let zoom = 1, panX = 0, panY = 0;

  function buildLightbox() {
    lb = document.createElement('div');
    lb.className = 'lb';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'Fotoğraf görüntüleyici');
    lb.innerHTML = `
      <div class="lb__stage"><img class="lb__img" alt="" draggable="false"></div>
      <button type="button" class="lb__btn lb__close" aria-label="Kapat">${svg('close')}</button>
      <button type="button" class="lb__btn lb__prev" aria-label="Önceki">${svg('left')}</button>
      <button type="button" class="lb__btn lb__next" aria-label="Sonraki">${svg('right')}</button>
      <div class="lb__bar"><span class="lb__count"></span><button type="button" class="lb__btn lb__fav lb__note" hidden>${svg('chat')}<span>Not</span></button><a class="lb__btn lb__dl" hidden aria-label="Bu fotoğrafı indir">${svg('download')}</a><button type="button" class="lb__btn lb__fav lb__acov" aria-pressed="false" hidden>${svg('book')}<span>Kapak yap</span></button><button type="button" class="lb__btn lb__fav lb__maybe" aria-pressed="false" hidden>${svg('bookmark')}<span>Belki</span></button><button type="button" class="lb__btn lb__fav lb__favh" aria-pressed="false" hidden>${svg('heart')}<span class="lb__fav-text"></span></button></div>`;
    document.body.appendChild(lb);
    imgEl = lb.querySelector('.lb__img');
    countEl = lb.querySelector('.lb__count');
    favBtn = lb.querySelector('.lb__favh');
    lb.querySelector('.lb__close').addEventListener('click', () => close());
    lb.querySelector('.lb__prev').addEventListener('click', () => show(index - 1));
    lb.querySelector('.lb__next').addEventListener('click', () => show(index + 1));
    imgEl.addEventListener('load', () => imgEl.classList.remove('is-loading'));
    favBtn.addEventListener('click', () => { const t = tileFavFor(items[index]); if (t) t.click(); });
    lb.querySelector('.lb__note').addEventListener('click', () => openNote(items[index]?.closest('[data-tile]')));
    lb.querySelector('.lb__maybe').addEventListener('click', () => items[index]?.closest('[data-tile]')?.querySelector('[data-belki]')?.click());
    const covBtn = lb.querySelector('.lb__acov');
    covBtn?.addEventListener('click', () => { const t = items[index]?.closest('[data-tile]')?.querySelector('[data-acov]'); if (t) t.click(); });
    document.addEventListener('hm4:fav', () => setTimeout(syncFav, 60));
    document.addEventListener('hm4:fav', syncFav);

    // Parmakla kaydırma: fotoğraf parmağı izler; yeterince kaydırılınca sonrakine geçer, yoksa yerine döner.
    // Yakınlaştırılmışken parmak fotoğrafı gezdirir. İki parmakla ya da çift dokunuşla yakınlaştırılır.
    const pts = new Map();
    let sx = 0, sy = 0, st = 0, moved = false, pinch0 = 0, zoom0 = 1, lastTap = 0, basePan = [0, 0], tapTimer = 0;
    const stage = lb.querySelector('.lb__stage');
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { sx = e.clientX; sy = e.clientY; st = Date.now(); moved = false; basePan = [panX, panY]; lb.classList.add('is-dragging'); }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom0 = zoom; }
    });
    stage.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch0) {
        const [a, b] = [...pts.values()];
        zoom = Math.min(4, Math.max(1, zoom0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch0));
        if (zoom === 1) { panX = 0; panY = 0; }
        moved = true; apply(); return;
      }
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
      if (zoom > 1) { panX = basePan[0] + dx; panY = basePan[1] + dy; apply(); }
      else apply(dx);
    });
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size) { const [p] = [...pts.values()]; sx = p[0]; sy = p[1]; basePan = [panX, panY]; pinch0 = 0; return; }
      lb.classList.remove('is-dragging');
      const dx = e.clientX - sx, dy = e.clientY - sy, dt = Date.now() - st;
      if (!moved) { // dokunuş: çift dokunuşta yakınlaştır / uzaklaştır
        if (Date.now() - lastTap < 300) { clearTimeout(tapTimer); zoom = zoom > 1 ? 1 : 2.5; panX = 0; panY = 0; anim(); lastTap = 0; }
        else { lastTap = Date.now(); clearTimeout(tapTimer); tapTimer = setTimeout(() => lb.classList.toggle('is-clean'), 290); } // tek dokunuş: düğmeleri gizle/göster
        return;
      }
      if (zoom > 1) return;
      const fast = Math.abs(dx) > 25 && dt < 250;
      if (Math.abs(dx) > Math.abs(dy) && (Math.abs(dx) > window.innerWidth * 0.18 || fast)) slide(dx < 0 ? 1 : -1);
      else anim();
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('wheel', (e) => { e.preventDefault(); }, { passive: false });

    document.addEventListener('keydown', (e) => {
      if (!lb.classList.contains('is-open')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') show(index + 1);
      else if (e.key === 'ArrowLeft') show(index - 1);
      else if (e.key === 'Tab') {
        const focusables = [...lb.querySelectorAll('button:not([hidden])')];
        const i = focusables.indexOf(document.activeElement);
        e.preventDefault();
        focusables[(i + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
      }
    });
    // Telefonun geri tuşu sayfadan çıkmak yerine görüntüleyiciyi kapatır
    window.addEventListener('popstate', () => { if (lb.classList.contains('is-open')) { pushed = false; close(true); } });
  }

  function apply(dx = 0) { imgEl.style.transform = `translate(${dx + panX}px, ${panY}px) scale(${zoom})`; }
  function anim() { imgEl.classList.add('is-anim'); apply(); setTimeout(() => imgEl.classList.remove('is-anim'), 260); }
  function slide(dir) {
    imgEl.classList.add('is-anim');
    imgEl.style.transform = `translate(${-dir * window.innerWidth}px, 0)`;
    imgEl.style.opacity = '0';
    setTimeout(() => {
      imgEl.classList.remove('is-anim');
      show(index + dir, dir);
    }, 180);
  }

  function tileFavFor(link) {
    const tile = link && link.closest('[data-tile]');
    return tile ? tile.querySelector('[data-fav]') : null;
  }

  function syncFav() {
    if (!lb || !lb.classList.contains('is-open')) return;
    const tileFav = tileFavFor(items[index]);
    favBtn.hidden = !tileFav || tileFav.disabled;
    const tileCov = items[index]?.closest('[data-tile]')?.querySelector('[data-acov]');
    const covBtn = lb.querySelector('.lb__acov');
    if (covBtn) {
      covBtn.hidden = !tileCov || tileCov.disabled;
      const con = tileCov?.getAttribute('aria-pressed') === 'true';
      covBtn.classList.toggle('is-on', Boolean(con));
      covBtn.setAttribute('aria-pressed', String(Boolean(con)));
      covBtn.querySelector('span').textContent = con ? 'Albüm kapağı' : 'Kapak yap';
    }
    const tile = items[index]?.closest('[data-tile]');
    const mb = tile?.querySelector('[data-belki]'), mbBtn = lb.querySelector('.lb__maybe');
    mbBtn.hidden = !mb || tileFav?.getAttribute('aria-pressed') === 'true'; // albümdeki karede Belki gereksiz
    mbBtn.setAttribute('aria-pressed', mb?.getAttribute('aria-pressed') || 'false');
    const noteBtn = lb.querySelector('.lb__note');
    if (noteBtn) {
      const has = Boolean(tile?.dataset.note || tile?.dataset.noteTag);
      // Çift: seçili karede not yazar. Stüdyo: çiftin bıraktığı notu okur.
      const can = tile?.dataset.noteEp ? tileFav?.getAttribute('aria-pressed') === 'true' : has;
      noteBtn.hidden = !can;
      noteBtn.classList.toggle('is-on', has);
      noteBtn.querySelector('span').textContent = !tile?.dataset.noteEp ? 'Çiftin notu' : has ? 'Notunuz' : 'Not';
    }
    if (tileFav) {
      const on = tileFav.getAttribute('aria-pressed') === 'true';
      const n = document.querySelector('[data-album-count]')?.textContent;
      const limit = document.querySelector('[data-album]')?.dataset.limit;
      favBtn.setAttribute('aria-pressed', String(on));
      favBtn.setAttribute('aria-label', on ? 'Albümden çıkar' : 'Albüme ekle');
      favBtn.querySelector('.lb__fav-text').textContent = `${on ? 'Albümde' : 'Albüme ekle'}${n && limit ? ` · ${n}/${limit}` : ''}`;
    }
  }

  // Albüm karesine düzenleme notu: alttan açılan pencere
  const TAGS = ['Rötuş', 'Arka planı temizle', 'Işık / renk', 'Siyah-beyaz', 'Kırpma'];
  let sheet = null, sheetTile = null;
  function openNote(tile) {
    if (!tile) return;
    const readOnly = !tile.dataset.noteEp;
    sheetTile = tile;
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.className = 'nsheet';
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');
      sheet.setAttribute('aria-labelledby', 'nsheet-t');
      sheet.innerHTML = `<div class="nsheet__in"><span class="nsheet__grab" aria-hidden="true"></span>
        <h2 id="nsheet-t">Bu fotoğraf için notunuz</h2><p>Düzenlemede dikkat etmemizi istediğiniz bir şey varsa yazın.</p>
        <div class="nsheet__chips" role="radiogroup" aria-label="Düzenleme türü">${TAGS.map((t) => `<button type="button" role="radio" aria-checked="false" data-t="${t}">${t}</button>`).join('')}</div>
        <label class="sr-only" for="nsheet-n">Not</label><textarea id="nsheet-n" maxlength="400" rows="3" placeholder="ör. Arkadaki kişiyi silebilir misiniz?"></textarea>
        <p class="nsheet__err" role="alert" hidden></p>
        <div class="nsheet__row"><button type="button" class="nsheet__del" hidden>Notu sil</button><span></span><button type="button" class="nsheet__c">Vazgeç</button><button type="button" class="nsheet__s">Notu kaydet</button></div></div>`;
      document.body.appendChild(sheet);
      sheet.addEventListener('click', (e) => {
        if (e.target === sheet || e.target.closest('.nsheet__c')) return closeNote();
        const chip = e.target.closest('[data-t]');
        if (chip) { const was = chip.getAttribute('aria-checked') === 'true'; sheet.querySelectorAll('[data-t]').forEach((c) => c.setAttribute('aria-checked', 'false')); chip.setAttribute('aria-checked', String(!was)); return; }
        if (e.target.closest('.nsheet__s')) return saveNote(false);
        if (e.target.closest('.nsheet__del')) return saveNote(true);
      });
      sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeNote(); } });
    }
    const tag = tile.dataset.noteTag || '';
    sheet.querySelectorAll('[data-t]').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.t === tag)));
    sheet.querySelector('textarea').value = tile.dataset.note || '';
    sheet.querySelector('.nsheet__del').hidden = !(tile.dataset.note || tag);
    sheet.querySelector('.nsheet__err').hidden = true;
    sheet.classList.toggle('is-read', readOnly);
    sheet.querySelector('textarea').readOnly = readOnly;
    sheet.querySelector('h2').textContent = readOnly ? `Çiftin notu${tag ? ` · ${tag}` : ''}` : 'Bu fotoğraf için notunuz';
    sheet.querySelector('.nsheet__c').textContent = readOnly ? 'Kapat' : 'Vazgeç';
    sheet.classList.add('is-open');
    setTimeout(() => sheet.querySelector(readOnly ? '.nsheet__c' : 'textarea').focus(), 50);
  }
  function closeNote() { if (sheet) sheet.classList.remove('is-open'); const b = lb?.querySelector('.lb__note'); if (b && !b.hidden) b.focus(); }
  async function saveNote(clear) {
    const tile = sheetTile;
    const tag = clear ? '' : (sheet.querySelector('[data-t][aria-checked="true"]')?.dataset.t || '');
    const note = clear ? '' : sheet.querySelector('textarea').value.trim();
    const err = sheet.querySelector('.nsheet__err');
    const btn = sheet.querySelector('.nsheet__s'); btn.disabled = true;
    try {
      const r = await fetch(tile.dataset.noteEp, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content || '' }, body: JSON.stringify({ photoId: Number(tile.dataset.photoId), tag, note }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Not kaydedilemedi, tekrar deneyin.');
      tile.dataset.note = d.note || ''; tile.dataset.noteTag = d.tag || '';
      tile.classList.toggle('has-note', Boolean(d.note || d.tag));
      closeNote(); syncFav();
    } catch (e) { err.textContent = e.message; err.hidden = false; } finally { btn.disabled = false; }
  }

  // Büyük hali inene kadar ızgaradaki küçük hali aynı boyda gösterilir
  function showImage(a) {
    const full = a.getAttribute('href');
    const small = a.querySelector('img');
    const thumb = small?.getAttribute('src') || small?.dataset.src;
    const loader = new Image();
    loader.src = full;
    imgEl.style.width = imgEl.style.height = '';
    if (!thumb || loader.complete) { imgEl.onload = null; imgEl.src = full; return; }
    imgEl.onload = () => {
      const w = imgEl.naturalWidth, h = imgEl.naturalHeight;
      if (!w || imgEl.getAttribute('src') !== thumb) return;
      const k = Math.min(window.innerWidth / w, window.innerHeight / h);
      imgEl.style.width = `${Math.round(w * k)}px`;
      imgEl.style.height = `${Math.round(h * k)}px`;
    };
    imgEl.src = thumb;
    loader.onload = () => {
      if (items[index] !== a || !imgEl.getAttribute('src')) return;
      imgEl.onload = null;
      imgEl.style.width = imgEl.style.height = '';
      imgEl.src = full;
    };
  }

  function show(i, from = 0) {
    if (!items.length) return;
    index = (i + items.length) % items.length;
    const a = items[index];
    zoom = 1; panX = 0; panY = 0;
    imgEl.classList.add('is-loading');
    imgEl.style.opacity = '';
    // Yeni fotoğraf kaydırma yönünden gelir
    imgEl.style.transform = from ? `translate(${from * window.innerWidth * 0.3}px, 0)` : '';
    showImage(a);
    imgEl.alt = a.dataset.caption || a.querySelector('img')?.alt || '';
    if (from) requestAnimationFrame(() => anim());
    countEl.textContent = `${index + 1} / ${items.length}`;
    const dl = lb.querySelector('.lb__dl');
    if (a.dataset.dl) { dl.href = a.dataset.dl; dl.hidden = false; } else dl.hidden = true;
    syncFav();
    // Öncekini ve sonrakini önceden yükle
    for (const d of [1, -1]) { const n = items[(index + d + items.length) % items.length]; if (n) { const pre = new Image(); pre.src = n.getAttribute('href'); } }
  }

  function open(link) {
    if (!lb) buildLightbox();
    const gallery = link.closest('[data-gallery]') || document;
    items = [...gallery.querySelectorAll('[data-lb]')].filter((a) => !a.closest('[hidden]'));
    lastFocus = document.activeElement;
    lb.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    try { history.pushState({ lb: 1 }, ''); pushed = true; } catch { pushed = false; }
    show(items.indexOf(link));
    lb.querySelector('.lb__close').focus();
  }

  function close(fromHistory) {
    lb.classList.remove('is-open');
    imgEl.removeAttribute('src');
    imgEl.style.transform = '';
    document.body.style.overflow = '';
    if (pushed && !fromHistory) { pushed = false; history.back(); }
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-lb]');
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open(link);
  });

  // ── Talep formu: seçilen tarihin doluluğu ──
  const dateIn = document.querySelector('[data-availability]');
  const note = document.querySelector('[data-avail-note]');
  if (dateIn && note) {
    const msg = {
      free: 'Bu tarih şu an boş görünüyor. Formu gönderin, hemen teyit edelim.',
      some: 'Bu tarihte başka bir çekimimiz var ama hâlâ yerimiz olabilir. Formu gönderin, kontrol edelim.',
      full: 'Bu tarih dolu görünüyor. Yine de yazın; ekibimiz sizinle alternatifleri konuşsun.',
      past: 'Geçmiş bir tarih seçtiniz.',
    };
    const check = async () => {
      if (!dateIn.value) { note.hidden = true; return; }
      try {
        const r = await fetch(`/talep/uygunluk?tarih=${encodeURIComponent(dateIn.value)}`, { headers: { Accept: 'application/json' } });
        const d = await r.json();
        if (!d.ok) { note.hidden = true; return; }
        note.textContent = msg[d.state] || '';
        note.className = `avail avail--${d.state}`;
        note.hidden = !note.textContent;
      } catch { note.hidden = true; }
    };
    dateIn.addEventListener('change', check);
    if (dateIn.value) check();
  }
})();
