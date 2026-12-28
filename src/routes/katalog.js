'use strict';
// Albüm kataloğu: admin (model/renk/ebat yönetimi) ve çift (model seçimi) tarafı
const katalog = require('../katalog');
const db = require('../db');
const demo = require('../demo');
const activity = require('../activity');
const { getContent } = require('../content');
const { html, json, redirect, readForm, readBody, HttpError } = require('../http');
const { requireAdmin, requireCouple, checkCsrf, setFlash, takeFlash } = require('./guards');
const views = require('../views/katalog');
const ar = require('../ar');

const back = (no, hash = '') => `/admin/albumler/${Number(no)}${hash}`;
async function formGuard(req, res) {
  if (!requireAdmin(req, res)) return null;
  const form = await readForm(req);
  checkCsrf(req, form.csrf);
  return form;
}
async function imageBody(req) {
  const buf = await readBody(req, 6 * 1024 * 1024);
  let b;
  try { b = JSON.parse(buf.toString('utf8')); } catch { throw new HttpError(400, 'Geçersiz istek.'); }
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.image || ''));
  return { ...b, buf: m ? Buffer.from(m[1], 'base64') : null };
}

// Çiftin albüm seçimi (couples.album_choice JSON) — tasarım başlayınca ya da sipariş onaya gidince kilitlenir
const { choiceOf, locked: lockedFor, askable } = require('../model');
// Kapak fotoğrafı için çiftin bir fotoğrafı: albüm kapağı → kapak fotoğrafı → ilk favori → ilk fotoğraf; yoksa portfolyodan
function coverPhoto(c) {
  const id = c.album_cover_id || c.cover_photo_id || db.firstCouplePhotoId(c.id);
  if (id) return `/m/${id}/display`;
  const p = db.listPortfolio()[0];
  return p ? `/media/portfolio/${p.file_key}-display.jpg` : '';
}
const dateTr = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? String(iso).slice(0, 10).split('-').reverse().join('.') : '');

// Seçimi kaydeder ve siparişe işler (çift kendisi ya da stüdyo onun adına). Hata varsa yönlendirir, false döner.
function saveChoice(req, res, couple, form, base) {
  const studio = base !== '/panel/albumum';
  const item = katalog.forCouples().find((x) => x.no === Number(form.no));
  const renk = item && item.renkler.find((r) => r.ad === form.renk);
  const boy = item && item.ebatlar.find((e) => e.kod === form.boy);
  if (!item || !renk || !boy) { setFlash(req, { message: 'Seçim geçersiz, tekrar deneyin.', type: 'error' }); redirect(res, base); return false; }
  const isim = String(form.isim || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const tarih = String(form.tarih || '').replace(/[^\d./-]/g, '').slice(0, 12);
  const not = String(form.not || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!isim) { setFlash(req, { message: 'Kapakta yazacak isimleri yazın.', type: 'error' }); redirect(res, `${base}/${item.no}/onay?renk=${encodeURIComponent(renk.ad)}&boy=${encodeURIComponent(boy.kod)}`); return false; }
  const prev = choiceOf(couple);
  const choice = { no: item.no, model: item.ad, renk: renk.ad, kod: boy.kod, boy: boy.ad, isim, tarih, not, fark: item.fark, at: new Date().toISOString(), ...(studio ? { by: 'studyo' } : {}) };
  db.setAlbumChoice(couple.id, JSON.stringify(choice));
  // Siparişe işlenir (sipariş henüz çifte gönderilmediyse)
  const o = db.getOrder(couple.id);
  if (!o || !['onay', 'onaylandi'].includes(o.state)) {
    const kapak = `Kapak yazısı: ${isim}${tarih ? ` · ${tarih}` : ''}`;
    const keep = String(o?.note || '').split('\n').filter((l) => !/^Kapak yazısı:|^Çiftin notu:/.test(l));
    db.saveOrder(couple.id, { model: item.ad, renk: renk.ad, boyut: boy.ad, note: [kapak, ...(not ? [`Çiftin notu: ${not}`] : []), ...keep].join('\n').slice(0, 1000) });
  }
  if (!studio) {
    const text = `${item.ad} · ${renk.ad} · ${boy.ad}${item.fark ? ` · ${item.fark > 0 ? '+' : ''}${item.fark.toLocaleString('tr-TR')} ₺` : ''}\nKapak: ${isim}${tarih ? ` · ${tarih}` : ''}${not ? `\nNot: ${not}` : ''}`;
    activity.notify('album', { coupleId: couple.id, title: `${couple.name} albüm modelini ${prev ? 'değiştirdi' : 'seçti'}`, text, url: `/admin/ciftler/${couple.id}/siparis`, action: ['Siparişi aç', `/admin/ciftler/${couple.id}/siparis`], tag: `album-secim-${couple.id}` });
  }
  return true;
}
const namesOf = (couple, ch) => (ch && ch.isim) || String(couple.name || '').replace(/\s+(ve|&|-)\s+/i, ' & ');

function register(router) {
  // ───────── Stüdyo çift adına seçer ─────────
  const forCouple = (req, res, id) => {
    if (!requireAdmin(req, res)) return null;
    const couple = db.getCouple(Number(id) || 0);
    if (!couple) throw new HttpError(404, 'Çift bulunamadı');
    if (lockedFor(couple)) { setFlash(req, { message: 'Albüm seçimi kilitli: sipariş çiftte ya da seçim tasarıma alındı.', type: 'error' }); redirect(res, `/admin/ciftler/${couple.id}/siparis`); return null; }
    return { couple, base: `/admin/ciftler/${couple.id}/album-sec`, admin: true, sec: true, csrf: req.session.csrf, flash: takeFlash(req), demoAdmin: demo.isDemoAdmin(req) };
  };
  router.get('/admin/ciftler/:id/album-sec', (req, res, { params, query }) => {
    const x = forCouple(req, res, params.id); if (!x) return;
    const items = katalog.forCouples(); const mz = query.get('m') || '';
    html(res, views.coupleList(getContent(), { ...x, items, malzeme: items.some((m) => m.malzeme.includes(mz)) ? mz : '', choice: choiceOf(x.couple), locked: false }));
  });
  router.get('/admin/ciftler/:id/album-sec/:no', (req, res, { params, query }) => {
    const x = forCouple(req, res, params.id); if (!x) return;
    const item = katalog.forCouples().find((m) => m.no === Number(params.no));
    if (!item) return redirect(res, x.base);
    const ch = choiceOf(x.couple); const mine = ch && ch.no === item.no;
    html(res, views.coupleDetail(getContent(), { ...x, item, pick: { renk: query.get('renk') || (mine ? ch.renk : ''), boy: query.get('boy') || (mine ? ch.kod : '') }, names: namesOf(x.couple, ch), date: ch ? ch.tarih : dateTr(x.couple.event_date), note: (ch && ch.not) || '', photo: coverPhoto(x.couple), locked: false }));
  });
  router.get('/admin/ciftler/:id/album-sec/:no/onay', (req, res, { params, query }) => {
    const x = forCouple(req, res, params.id); if (!x) return;
    const item = katalog.forCouples().find((m) => m.no === Number(params.no));
    const renk = item && item.renkler.find((r) => r.ad === query.get('renk'));
    const boy = item && item.ebatlar.find((e) => e.kod === query.get('boy'));
    if (!item || !renk || !boy) return redirect(res, item ? `${x.base}/${item.no}` : x.base);
    const ch = choiceOf(x.couple);
    html(res, views.coupleConfirm(getContent(), { ...x, item, renk, boy, names: namesOf(x.couple, ch), date: (ch && ch.tarih) || dateTr(x.couple.event_date), note: (ch && ch.not) || '' }));
  });
  router.post('/admin/ciftler/:id/album-sec/onay', async (req, res, { params }) => {
    const x = forCouple(req, res, params.id); if (!x) return;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    if (!saveChoice(req, res, x.couple, form, x.base)) return;
    setFlash(req, { message: `${x.couple.name} için albüm modeli kaydedildi ve siparişe işlendi. Paket ve sayfa sayısını seçip gönderebilirsiniz.`, type: 'success' });
    redirect(res, `/admin/ciftler/${x.couple.id}/siparis`);
  });
  // "Bildirim gönder": çiftin paneline düşer, telefon bildirimi açıksa telefonuna da gider
  router.post('/admin/ciftler/:id/album-iste', async (req, res, { params }) => {
    if (!requireAdmin(req, res)) return;
    const wantsJson = String(req.headers.accept || '').includes('application/json');
    const form = wantsJson ? {} : await readForm(req);
    checkCsrf(req, wantsJson ? undefined : form.csrf);
    const couple = db.getCouple(Number(params.id) || 0);
    if (!couple) throw new HttpError(404, 'Çift bulunamadı');
    if (!askable(couple)) throw new HttpError(409, 'Bu çiftin albüm seçimi beklenmiyor.');
    db.setModelAsk(couple.id);
    if (wantsJson) return json(res, { ok: true });
    const push = require('../push');
    const has = db.listPushSubs('couple', couple.id).length > 0;
    if (has) push.toCouple(couple.id, { title: 'Albüm modeliniz henüz seçilmedi', body: 'Dokunun, beğendiğiniz albümü seçin.', url: '/panel/albumum', tag: 'album-model' }).catch(() => {});
    setFlash(req, { message: has ? `${couple.name} çiftinin paneline ve telefonuna bildirim gönderildi.` : `${couple.name} çiftinin paneline düştü. Telefon bildirimi kapalı, panelini açınca görür.`, type: 'success' });
    redirect(res, form.back === 'siparisler' ? '/admin/siparisler' : `/admin/ciftler/${couple.id}`);
  });

  // ───────── Admin ─────────
  router.get('/admin/albumler', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const all = katalog.malzemeler();
    const m = query.get('malzeme') || '';
    const durum = query.get('durum') || '';
    html(res, views.listPage(getContent(), { items: katalog.list(), malzeme: all.includes(m) ? m : '', durum: ['aktif', 'pasif'].includes(durum) ? durum : '', malzemeler: all, csrf: req.session.csrf, flash: takeFlash(req), demoAdmin: demo.isDemoAdmin(req) }));
  });
  router.post('/admin/albumler', async (req, res) => {
    const form = await formGuard(req, res);
    if (!form) return;
    const m = katalog.create(form.ad);
    setFlash(req, { message: 'Model eklendi. Fotoğrafını, renklerini ve ebatlarını ekleyin; hazır olunca aktif yapın.', type: 'success' });
    redirect(res, back(m.no));
  });
  router.get('/admin/albumler/:no', (req, res, { params }) => {
    if (!requireAdmin(req, res)) return;
    const item = katalog.get(params.no);
    if (!item) throw new HttpError(404, 'Model bulunamadı');
    html(res, views.editPage(getContent(), { item, known: katalog.knownColors(), csrf: req.session.csrf, flash: takeFlash(req), demoAdmin: demo.isDemoAdmin(req) }));
  });
  router.post('/admin/albumler/:no', async (req, res, { params }) => {
    const form = await formGuard(req, res);
    if (!form) return;
    const no = params.no;
    if (form.hizli === '1') {
      katalog.setActive(no, form.aktif === '1');
      return redirect(res, `/admin/albumler${form.geri ? `?${String(form.geri).replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ=&% ]/g, '')}` : ''}#m${Number(no)}`);
    }
    if (!katalog.get(no)) throw new HttpError(404, 'Model bulunamadı');
    const islem = form.islem || 'kaydet';
    if (islem === 'kaydet') {
      const m = katalog.save(no, { ad: form.ad, aktif: form.aktif === '1', fark: form.fark, not: form.not, kapak: form.kapak, renkler: form.renk || [], ebatlar: form.ebat || [] });
      const warn = m.aktif && (!m.foto || !m.renkler.some((r) => r.aktif) || !m.ebatlar.some((e) => e.aktif));
      setFlash(req, warn ? { message: 'Kaydedildi. Not: fotoğrafı, açık rengi ya da ebatı olmayan model çiftlere görünmez.', type: 'info' } : { message: 'Kaydedildi.', type: 'success' });
      return redirect(res, back(no));
    }
    if (islem === 'ebat-ekle') {
      const r = katalog.addSize(no, form.kod);
      setFlash(req, r.error ? { message: r.error, type: 'error' } : { message: 'Ebat eklendi.', type: 'success' });
      return redirect(res, back(no, '#ebatlar'));
    }
    if (islem === 'ebat-sil') { katalog.removeSize(no, form.kod); setFlash(req, { message: 'Ebat kaldırıldı.', type: 'success' }); return redirect(res, back(no, '#ebatlar')); }
    if (islem === 'renk-sil') { katalog.removeColor(no, form.renk_ad); setFlash(req, { message: 'Renk kaldırıldı.', type: 'success' }); return redirect(res, back(no, '#renkler')); }
    if (islem === 'renk-ekle') {
      const r = katalog.addColor(no, { ad: form.renk_ad });
      setFlash(req, r.error ? { message: r.error, type: 'error' } : { message: 'Renk eklendi.', type: 'success' });
      return redirect(res, back(no, '#renkler'));
    }
    if (islem === 'sil') { katalog.remove(no); setFlash(req, { message: 'Model katalogdan silindi.', type: 'success' }); return redirect(res, '/admin/albumler'); }
    throw new HttpError(400, 'Bilinmeyen işlem');
  });
  // Fotoğraf ve renk dokusu yükleme (tarayıcı küçültüp JPEG olarak gönderir)
  router.post('/admin/albumler/:no/gorsel', async (req, res, { params }) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    const b = await imageBody(req);
    if (!b.buf) throw new HttpError(400, 'Görsel okunamadı.');
    try {
      if (b.tur === 'foto') { if (!katalog.setPhoto(params.no, b.buf)) throw new HttpError(404, 'Model bulunamadı'); }
      else if (b.tur === 'galeri') { const r = katalog.addGallery(params.no, b.buf); if (r.error) throw new HttpError(400, r.error); return json(res, { ok: true, url: r.url }); }
      else if (b.tur === 'renk') { const r = katalog.addColor(params.no, { ad: b.ad, hex: b.hex, buf: b.buf }); if (r.error) throw new HttpError(400, r.error); }
      else throw new HttpError(400, 'Bilinmeyen tür');
    } catch (err) { if (err instanceof HttpError) throw err; throw new HttpError(400, err.message); }
    setFlash(req, { message: b.tur === 'foto' ? 'Fotoğraf güncellendi.' : 'Renk eklendi.', type: 'success' });
    json(res, { ok: true });
  });

  // Galeri düzenleme: sil, sırala, ad/renk ver (JSON)
  router.post('/admin/albumler/:no/galeri', async (req, res, { params }) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    let b;
    try { b = JSON.parse((await readBody(req, 64 * 1024)).toString('utf8')); } catch { throw new HttpError(400, 'Geçersiz istek.'); }
    const m = katalog.editGallery(params.no, b || {});
    if (!m) throw new HttpError(400, 'Galeri güncellenemedi; sayfayı yenileyip tekrar deneyin.');
    json(res, { ok: true });
  });

  // ───────── Çift ─────────
  router.get('/panel/albumum', (req, res, { query }) => {
    if (!requireCouple(req, res)) return;
    const couple = db.getCouple(req.session.userId);
    const items = katalog.forCouples();
    const mz = query.get('m') || '';
    html(res, views.coupleList(getContent(), { couple, items, malzeme: items.some((x) => x.malzeme.includes(mz)) ? mz : '', choice: choiceOf(couple), locked: lockedFor(couple), change: query.get('degistir') === '1', csrf: req.session.csrf, flash: takeFlash(req) }));
  });
  router.get('/panel/albumum/:no', (req, res, { params, query }) => {
    if (!requireCouple(req, res)) return;
    const couple = db.getCouple(req.session.userId);
    const item = katalog.forCouples().find((x) => x.no === Number(params.no));
    if (!item) return redirect(res, '/panel/albumum');
    const ch = choiceOf(couple);
    const pick = { renk: query.get('renk') || (ch && ch.no === item.no ? ch.renk : ''), boy: query.get('boy') || (ch && ch.no === item.no ? ch.kod : '') };
    const names = (ch && ch.isim) || String(couple.name || '').replace(/\s+(ve|&|-)\s+/i, ' & ');
    const date = ch ? ch.tarih : dateTr(couple.event_date);
    html(res, views.coupleDetail(getContent(), { couple, item, pick, names, date, note: (ch && ch.not) || '', photo: coverPhoto(couple), locked: lockedFor(couple), csrf: req.session.csrf, flash: takeFlash(req) }));
  });
  // "Masamda gör": seçilen renk + boy + kapak yazısıyla 3D dosya (kapak yazısı PNG'sini tarayıcı çizer)
  // Admin: çiftin seçtiği albümü (renk, boy, kapak yazısıyla) önizle ve "Masamda gör"
  router.get('/admin/album/onizle', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const couple = db.getCouple(Number(query.get('cift')) || 0);
    if (!couple) throw new HttpError(404, 'Çift bulunamadı');
    const ch = choiceOf(couple);
    const item = ch && katalog.list().find((x) => x.no === ch.no);
    if (!item) { setFlash(req, { message: 'Çift henüz katalogdan model seçmedi.', type: 'info' }); return redirect(res, `/admin/album?cift=${couple.id}`); }
    const pick = { renk: ch.renk, boy: ch.kod };
    const names = ch.isim || String(couple.name || '').replace(/\s+(ve|&|-)\s+/i, ' & ');
    html(res, views.coupleDetail(getContent(), { couple, item, pick, names, date: ch.tarih || '', photo: coverPhoto(couple), locked: true, admin: true, csrf: req.session.csrf, flash: takeFlash(req), demoAdmin: demo.isDemoAdmin(req) }));
  });
  router.post('/panel/albumum/ar', async (req, res) => {
    if (req.session?.kind !== 'couple' && req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    let b;
    try { b = JSON.parse((await readBody(req, 6 * 1024 * 1024)).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'Geçersiz istek.'); }
    const item = katalog.list().find((x) => x.no === Number(b.no));
    const renk = item && item.renkler.find((r) => r.ad === b.renk);
    const boy = item && item.ebatlar.find((e) => e.kod === b.boy);
    if (!renk || !boy) throw new HttpError(400, 'Seçim geçersiz.');
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.yaldiz || ''));
    const f = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.foto || ''));
    try {
      const jpg = (v) => { const x = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || '')); return x ? Buffer.from(x[1], 'base64') : null; };
      json(res, ar.build({ doku: renk.doku, kumas: jpg(b.kumas), kabartma: jpg(b.kabartma), boy: boy.ad, yaldiz: m ? Buffer.from(m[1], 'base64') : null, foto: f ? Buffer.from(f[1], 'base64') : null }));
    } catch (err) { throw new HttpError(400, err.message); }
  });
  router.get('/panel/albumum/:no/onay', (req, res, { params, query }) => {
    if (!requireCouple(req, res)) return;
    const couple = db.getCouple(req.session.userId);
    if (lockedFor(couple)) return redirect(res, '/panel/albumum');
    const item = katalog.forCouples().find((x) => x.no === Number(params.no));
    const renk = item && item.renkler.find((r) => r.ad === query.get('renk'));
    const boy = item && item.ebatlar.find((e) => e.kod === query.get('boy'));
    if (!item || !renk || !boy) { setFlash(req, { message: 'Renk ve boy seçin.', type: 'error' }); return redirect(res, item ? `/panel/albumum/${item.no}` : '/panel/albumum'); }
    const ch = choiceOf(couple);
    const names = (ch && ch.isim) || String(couple.name || '').replace(/\s+(ve|&|-)\s+/i, ' & ');
    const date = (ch && ch.tarih) || dateTr(couple.event_date);
    html(res, views.coupleConfirm(getContent(), { couple, item, renk, boy, names, date, note: (ch && ch.not) || '', csrf: req.session.csrf, flash: takeFlash(req) }));
  });
  router.post('/panel/albumum/onay', async (req, res) => {
    if (!requireCouple(req, res)) return;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    const couple = db.getCouple(req.session.userId);
    if (lockedFor(couple)) { setFlash(req, { message: 'Albümünüz tasarıma alındı; seçim değişikliği için stüdyoya yazın.', type: 'error' }); return redirect(res, '/panel/albumum'); }
    if (!saveChoice(req, res, couple, form, '/panel/albumum')) return;
    redirect(res, '/panel/albumum');
  });
}
// 3D albümün kapağı: çiftin seçtiği model ve kumaş; seçilmediyse sade örnek kapak
function coverFor(couple) {
  const ch = choiceOf(couple); const item = ch && katalog.list().find((x) => x.no === ch.no);
  const renk = item && (item.renkler.find((r) => r.ad === ch.renk) || item.renkler[0]);
  const isim = namesOf(couple, ch); const tarih = ch ? ch.tarih || '' : dateTr(couple.event_date);
  if (!renk) return { ornek: true, isim, tarih, boy: '30x60', doku: '/images/katalog/doku-vip-kadife-antrasit-gri.jpg', spec: [{ t: 'yazi', p: [0.5, 0.48], f: 'script', m: 'altin', s: 0.1, w: 0.8 }] };
  return { isim, tarih, boy: ch.kod, doku: renk.doku, spec: item.tasarim, foto: coverPhoto(couple) || '' };
}
module.exports = { register, choiceOf, coverFor };
