'use strict';
// Aile galerisi: misafir sayfası (/aile/:token) ve çiftin paylaşım ayarları (/panel/paylas)
const path = require('node:path');
const fs = require('node:fs');
const db = require('../db');
const media = require('../media');
const share = require('../share');
const views = require('../views/share');
const { getContent } = require('../content');
const { html, redirect, readForm, sendFile, HttpError, clientIp } = require('../http');
const { requireCouple, checkCsrf, setFlash, takeFlash } = require('./guards');

const TOKEN = /^[a-z0-9-]{4,48}$/;

function coverOf(couple, photos) {
  return photos.find((p) => p.id === couple.cover_photo_id) || photos.find((p) => p.w && p.h && p.w > p.h * 1.15) || photos[0] || null;
}

// Link geçerli mi; çift ve paylaşım bilgisiyle
function load(token) {
  if (!TOKEN.test(String(token || ''))) throw new HttpError(404, 'Bulunamadı');
  const s = db.shareByToken(token);
  const couple = s && db.getCouple(s.couple_id);
  if (!couple || couple.archived_at) throw new HttpError(404, 'Bulunamadı');
  return { s, couple };
}
// Misafir girişli ve paylaşım açık olmalı
function guest(req, token) {
  const x = load(token);
  if (!share.open(x.s) || !share.hasAccess(req, x.s)) throw new HttpError(404, 'Bulunamadı');
  return x;
}

function register(router) {
  router.get('/aile/:token', (req, res, { params }) => {
    const { s, couple } = load(params.token);
    const c = getContent();
    const events = db.listEvents(couple.id);
    const { photos, videos } = share.content(couple, s);
    const cover = coverOf(couple, photos.length ? photos : db.listPhotos(couple.id, 'duzenli'));
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (!share.open(s)) return html(res, views.pinPage(c, { couple, cover, events, token: s.token, closed: true }));
    if (!share.hasAccess(req, s)) return html(res, views.pinPage(c, { couple, cover, events, token: s.token }));
    // Aynı misafir yarım saatte bir sayılır
    const k = `${s.token}|${clientIp(req)}`;
    if (!seen.has(k) || Date.now() - seen.get(k) > 30 * 60e3) { db.shareViewed(couple.id); seen.set(k, Date.now()); if (seen.size > 5000) seen.clear(); }
    html(res, views.galleryPage(c, { couple, cover, events, token: s.token, photos, videos, canDl: share.canDl(couple, s) }));
  });
  const seen = new Map();

  router.post('/aile/:token', async (req, res, { params }) => {
    const { s, couple } = load(params.token);
    const form = await readForm(req);
    if (!share.open(s)) return redirect(res, `/aile/${s.token}`);
    const key = `${s.token}|${clientIp(req)}`;
    const c = getContent();
    const events = db.listEvents(couple.id);
    const cover = coverOf(couple, db.listPhotos(couple.id, 'duzenli'));
    if (share.tooMany(key)) return html(res, views.pinPage(c, { couple, cover, events, token: s.token, error: 'Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin.' }), 429);
    if (String(form.pin || '').trim() !== s.pin) {
      share.fail(key);
      return html(res, views.pinPage(c, { couple, cover, events, token: s.token, error: 'Şifre hatalı. Tekrar deneyin.' }), 403);
    }
    share.grant(req, res, s);
    redirect(res, `/aile/${s.token}`);
  });

  // Kapak (şifre ekranında da görünür; yalnızca kapak karesi)
  router.get('/aile/:token/k', (req, res, { params }) => {
    const { s, couple } = load(params.token);
    if (!share.open(s)) throw new HttpError(404, 'Bulunamadı');
    const p = coverOf(couple, db.listPhotos(couple.id, 'duzenli'));
    if (!p || !sendFile(req, res, media.coupleDir(couple.id, p.file_key), 'display.jpg', { cache: 'private, max-age=3600' })) throw new HttpError(404, 'Bulunamadı');
  });

  router.get('/aile/:token/m/:id/:variant', (req, res, { params, query }) => {
    const { s, couple } = guest(req, params.token);
    if (!s.photos) throw new HttpError(404, 'Bulunamadı');
    const p = db.getPhoto(Number(params.id) || 0);
    if (!p || p.couple_id !== couple.id || p.kind !== 'duzenli') throw new HttpError(404, 'Bulunamadı');
    const dl = Boolean(query.get('indir'));
    if (dl && !share.canDl(couple, s)) throw new HttpError(404, 'Bulunamadı');
    const dir = media.coupleDir(couple.id, p.file_key);
    let file = params.variant === 'thumb' ? 'thumb.jpg' : params.variant === 'display' ? 'display.jpg' : null;
    if (!file) throw new HttpError(404, 'Bulunamadı');
    if (dl && p.original_ext && fs.existsSync(path.join(dir, `original.${p.original_ext}`))) file = `original.${p.original_ext}`;
    const download = dl ? `${(p.original_name || `foto-${p.id}`).replace(/\.[^.]+$/, '')}${path.extname(file)}` : undefined;
    if (!sendFile(req, res, dir, file, { cache: dl ? 'private, no-cache' : 'private, max-age=604800', download })) throw new HttpError(404, 'Bulunamadı');
  });

  router.get('/aile/:token/v/:id', (req, res, { params, query }) => {
    const { s, couple } = guest(req, params.token);
    const v = db.getVideo(Number(params.id) || 0);
    if (!s.videos || !v || v.couple_id !== couple.id || !v.file_key) throw new HttpError(404, 'Bulunamadı');
    const dl = Boolean(query.get('indir'));
    if (dl && !share.canDl(couple, s)) throw new HttpError(404, 'Bulunamadı');
    const name = dl ? `${(v.title || v.kind || 'video').replace(/[\\/:*?"<>|]+/g, '-')}.${v.ext}` : undefined;
    if (!sendFile(req, res, media.videoDir(couple.id), `${v.file_key}.${v.ext}`, { cache: 'private, max-age=3600', download: name })) throw new HttpError(404, 'Bulunamadı');
  });

  router.get('/aile/:token/indir', async (req, res, { params }) => {
    const { s, couple } = guest(req, params.token);
    if (!s.photos || !share.canDl(couple, s)) throw new HttpError(404, 'Bulunamadı');
    const entries = media.couplePhotoEntries(couple.id, db.listPhotos(couple.id, 'duzenli'));
    if (!entries.length) throw new HttpError(404, 'İndirilecek fotoğraf yok');
    const name = `${couple.name} - Fotoğraflar.zip`.replace(/[\\/:*?"<>|]+/g, '-');
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="fotograflar.zip"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store' });
    await require('../zip').streamZip(res, entries).catch(() => res.destroy());
  });

  // ── Çift: paylaşım ayarları ──
  router.get('/panel/paylas', (req, res) => {
    if (!requireCouple(req, res)) return;
    const couple = db.getCouple(req.session.userId);
    const s = share.ensure(couple);
    const counts = { photos: db.listPhotos(couple.id, 'duzenli').length, videos: db.listVideos(couple.id).filter((v) => v.file_key).length };
    html(res, views.couplePage(getContent(), { couple, share: s, url: share.url(s), counts, nodl: !require('../access').canDownload(couple), csrf: req.session.csrf, flash: takeFlash(req) }));
  });

  router.post('/panel/paylas', async (req, res) => {
    if (!requireCouple(req, res)) return;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    const couple = db.getCouple(req.session.userId);
    const s = share.ensure(couple);
    if (s.blocked) throw new HttpError(403, 'Paylaşım kapalı');
    const nodl = !require('../access').canDownload(couple);
    db.updateShare(couple.id, { active: form.active === '1', photos: form.photos === '1', videos: form.videos === '1', allowDl: nodl ? s.allow_dl : form.allowDl === '1' });
    setFlash(req, { message: form.active === '1' ? 'Paylaşım ayarları kaydedildi.' : 'Paylaşım kapatıldı; link şu an çalışmaz.', type: 'success' });
    redirect(res, '/panel/paylas');
  });

  router.post('/panel/paylas/yenile', async (req, res) => {
    if (!requireCouple(req, res)) return;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    const couple = db.getCouple(req.session.userId);
    const s = share.ensure(couple);
    if (s.blocked) throw new HttpError(403, 'Paylaşım kapalı');
    share.renew(couple);
    setFlash(req, { message: 'Yeni link ve şifre oluşturuldu. Eski link artık çalışmaz.', type: 'success' });
    redirect(res, '/panel/paylas');
  });
}

module.exports = { register };
