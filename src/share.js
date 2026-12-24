'use strict';
// Aile galerisi: çift, düzenlenmiş fotoğraflarını ve videolarını şifreli bir linkle ailesine açar.
// Misafir yalnızca bu sayfayı görür; panel, ödeme, seçim görünmez. İndirme, çiftin indirme iznine bağlıdır.
const crypto = require('node:crypto');
const db = require('./db');
const config = require('./config');

const slug = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const newToken = (c) => `${slug(c.name) || 'galeri'}-${crypto.randomBytes(5).toString('base64url').replace(/[-_]/g, 'x').slice(0, 6).toLowerCase()}`;
const newPin = () => String(crypto.randomInt(1000, 10000));

function ensure(couple) {
  let s = db.getShare(couple.id);
  if (!s) { db.createShare(couple.id, newToken(couple), newPin()); s = db.getShare(couple.id); }
  return s;
}
function renew(couple) { db.renewShare(couple.id, newToken(couple), newPin()); return db.getShare(couple.id); }

// Misafir çerezi: linke özel, şifre değişince geçersizleşir
const COOKIE = 'hm4g';
const sig = (s) => crypto.createHmac('sha256', config.sessionSecret).update(`${s.token}|${s.pin}`).digest('base64url').slice(0, 32);
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* yok */ } } }
  return out;
}
function hasAccess(req, s) {
  const v = cookies(req)[COOKIE] || '';
  return v.split(',').includes(sig(s));
}
function grant(req, res, s) {
  const have = (cookies(req)[COOKIE] || '').split(',').filter(Boolean).slice(-4);
  const val = [...new Set([...have, sig(s)])].join(',');
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(val)}; Path=/aile; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 90}${config.isProd ? '; Secure' : ''}`);
}

// Şifre denemesi sınırı: link + IP başına 15 dakikada 8 yanlış
const tries = new Map();
function tooMany(key) {
  const now = Date.now();
  const t = (tries.get(key) || []).filter((x) => now - x < 15 * 60e3);
  tries.set(key, t);
  return t.length >= 8;
}
const fail = (key) => { tries.set(key, [...(tries.get(key) || []), Date.now()]); if (tries.size > 5000) tries.clear(); };

// Paylaşımın açık olduğu, misafirin görebileceği bir link mi
function open(s) { return s && s.active && !s.blocked; }

// Paylaşılabilir içerik var mı (çiftin ana sayfasındaki kart için)
function content(couple, s) {
  const photos = s.photos ? db.listPhotos(couple.id, 'duzenli') : [];
  const videos = s.videos ? db.listVideos(couple.id).filter((v) => v.file_key) : [];
  return { photos, videos };
}
const canDl = (couple, s) => Boolean(s.allow_dl) && require('./access').canDownload(couple);
const url = (s) => `${config.siteUrl}/aile/${s.token}`;

module.exports = { ensure, renew, hasAccess, grant, tooMany, fail, open, content, canDl, url };
