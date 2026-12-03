'use strict';
// Admin › albüm modeli düzenleme: renk/ebat aç-kapa, fotoğraf ve renk dokusu yükleme, silme onayı
(() => {
  const root = document.querySelector('[data-kt]');
  if (!root) return;
  const no = root.dataset.kt;
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';

  // Onay kutuları ana formdaki gizli alanları açar/kapatır (Kaydet ile birlikte gider)
  for (const cb of root.querySelectorAll('[data-kt-tog]')) {
    cb.addEventListener('change', () => {
      const hid = [...root.querySelectorAll('[data-kt-on]')].find((x) => x.dataset.ktOn === cb.dataset.ktTog);
      if (hid) hid.disabled = !cb.checked;
    });
  }
  for (const f of root.querySelectorAll('[data-kt-confirm]')) {
    f.addEventListener('submit', (e) => { if (!window.confirm(f.dataset.ktConfirm)) e.preventDefault(); });
  }

  // Görseli tarayıcıda küçült: model fotoğrafı 1000px kenar, renk dokusu 512px kare
  function shrink(file, square) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const max = square ? 512 : (file.galeri ? 1600 : 1000);
        let sx = 0; let sy = 0; let sw = img.naturalWidth; let sh = img.naturalHeight;
        if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = s; sh = s; }
        const k = Math.min(1, max / Math.max(sw, sh));
        const cv = document.createElement('canvas');
        cv.width = square ? 512 : Math.round(sw * k); cv.height = square ? 512 : Math.round(sh * k);
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        const px = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let r = 0; let g = 0; let b = 0; let n = 0;
        for (let i = 0; i < px.length; i += 64) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n += 1; }
        const hex = `#${[r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('')}`;
        URL.revokeObjectURL(img.src);
        resolve({ image: cv.toDataURL('image/jpeg', 0.86), hex });
      };
      img.onerror = () => reject(new Error('Görsel açılamadı.'));
      img.src = URL.createObjectURL(file);
    });
  }

  for (const inp of root.querySelectorAll('[data-kt-up]')) {
    inp.addEventListener('change', async () => {
      const file = inp.files && inp.files[0];
      if (!file) return;
      const tur = inp.dataset.ktUp;
      const ad = tur === 'renk' ? (document.getElementById('kt-newcolor')?.value || '').trim() : '';
      if (tur === 'renk' && !ad) { window.alert('Önce renk adını yazın.'); inp.value = ''; return; }
      const btn = inp.closest('label');
      btn?.classList.add('is-busy');
      try {
        const { image, hex } = await shrink(file, tur === 'renk');
        const r = await fetch(`/admin/albumler/${no}/gorsel`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ tur, ad, hex, image }) });
        if (!r.ok) { const t = await r.text(); throw new Error((/<p[^>]*>([^<]+)/.exec(t) || [])[1] || 'Yüklenemedi.'); }
        location.hash = tur === 'renk' ? 'renkler' : '';
        location.reload();
      } catch (err) {
        window.alert(err.message || 'Yüklenemedi.');
      } finally { btn?.classList.remove('is-busy'); inp.value = ''; }
    });
  }
  // Galeri: çoklu yükleme, sil, sırala (oklar), ad ve renk
  const gal = root.querySelector('[data-kt-gal]');
  if (gal) {
    const msg = gal.querySelector('[data-kt-gal-msg]');
    const say = (t) => { msg.textContent = t; msg.hidden = !t; };
    const post = async (body) => {
      const r = await fetch(`/admin/albumler/${no}/galeri`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(body) });
      if (!r.ok) { const t = await r.text(); throw new Error((/<p[^>]*>([^<]+)/.exec(t) || [])[1] || 'Kaydedilemedi.'); }
    };
    const up = gal.querySelector('[data-kt-gal-up]');
    if (up) up.addEventListener('change', async () => {
      const files = [...(up.files || [])];
      if (!files.length) return;
      const lbl = up.closest('label'); lbl.classList.add('is-busy');
      let ok = 0; const bad = [];
      for (let i = 0; i < files.length; i++) {
        say(`Yükleniyor: ${i + 1} / ${files.length}…`);
        try {
          files[i].galeri = true;
          const { image } = await shrink(files[i], false);
          const r = await fetch(`/admin/albumler/${no}/gorsel`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ tur: 'galeri', image }) });
          if (!r.ok) { const t = await r.text(); throw new Error((/<p[^>]*>([^<]+)/.exec(t) || [])[1] || 'Yüklenemedi.'); }
          ok++;
        } catch (err) { bad.push(`${files[i].name}: ${err.message}`); if (/en fazla/.test(err.message)) break; }
      }
      up.value = '';
      if (bad.length) { lbl.classList.remove('is-busy'); say(`${ok} fotoğraf eklendi. Eklenemeyen: ${bad.join(' · ')}`); if (ok) setTimeout(() => location.reload(), 2500); return; }
      location.hash = 'galeri'; location.reload();
    });
    const urls = () => [...gal.querySelectorAll('.kt-gi')].map((x) => x.dataset.url);
    gal.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-g]');
      if (!b) return;
      const it = b.closest('.kt-gi'); const url = it.dataset.url;
      try {
        if (b.dataset.g === 'sil') {
          if (!window.confirm('Bu fotoğraf galeriden silinsin mi?')) return;
          it.classList.add('is-busy'); await post({ islem: 'sil', url }); location.reload(); return;
        }
        const list = urls(); const i = list.indexOf(url); const j = i + (b.dataset.g === 'sol' ? -1 : 1);
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        it.classList.add('is-busy'); await post({ islem: 'sira', urls: list }); location.reload();
      } catch (err) { it.classList.remove('is-busy'); say(err.message); }
    });
    const saveMeta = async (it) => {
      try {
        await post({ islem: 'bilgi', url: it.dataset.url, ad: it.querySelector('[data-g="ad"]').value, renk: it.querySelector('[data-g="renk"]')?.value || '' });
        say('Kaydedildi.'); setTimeout(() => say(''), 1500);
      } catch (err) { say(err.message); }
    };
    gal.addEventListener('change', (e) => { const f = e.target.closest('[data-g="ad"], [data-g="renk"]'); if (f) saveMeta(f.closest('.kt-gi')); });
    gal.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-g="ad"]')) { e.preventDefault(); e.target.blur(); } });
  }
})();
