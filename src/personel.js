'use strict';
// Personel paneli: tek dokunuşla giriş linki, ayrı oturum çerezi (yönetici/çift oturumundan bağımsız) ve yetkiler.
// Bu panelde fiyat, kapora, çift ödemesi ve alacak bilgisi HİÇBİR yetkiyle gösterilmez.
const crypto = require('node:crypto');
const config = require('./config');
const db = require('./db');
const { HttpError } = require('./http');

const PERMS = [
  ['all', 'Tüm randevular ve doluluk takvimi', 'Kapalıysa yalnızca kendi çekimlerini görür'],
  ['couples', 'Çift kartları', 'Etkinlikler ve iş durumu; para bilgisi yok'],
  ['phone', 'Çiftin telefon numarası', ''],
  ['venue', 'Mekân ve konum', ''],
  ['plan', 'Çekim günü planı', ''],
  ['crew', 'Ekipteki diğer kişiler', ''],
  ['earnings', 'Kendi hakedişi ve aldığı ödemeler', ''],
  ['confirm', '“Çekimi yaptım” düğmesi', 'Onay yine sizde kalır'],
  ['prebook', 'Ön kayıt alabilsin', 'Fiyat girmeden'],
];
const TEMPLATES = {
  cekim: { label: 'Çekim ekibi', perms: ['venue', 'plan', 'crew', 'earnings', 'confirm'] },
  ofis: { label: 'Ofis çalışanı', perms: ['all', 'couples', 'phone', 'venue', 'plan', 'crew', 'prebook'] },
};
const DUTIES = ['Fotoğraf', 'Video', 'Flaş', 'Drone'];

function permsOf(member) {
  let list = null;
  try { list = JSON.parse(member.perms || 'null'); } catch { list = null; }
  if (!Array.isArray(list)) list = (TEMPLATES[member.access_role] || TEMPLATES.cekim).perms;
  return Object.fromEntries(PERMS.map(([k]) => [k, list.includes(k)]));
}

const newToken = () => crypto.randomBytes(18).toString('base64url');
const link = (member) => `${config.siteUrl}/personel/giris/${member.access_token}`;
// Üyenin giriş linki yoksa oluşturur
function ensure(member) {
  if (member.access_token) return member;
  db.setStaffAccess(member.id, newToken(), member.access_role || 'cekim', member.perms || null);
  return db.getMember(member.id);
}

const COOKIE = 'hm4e';
const hash = (sid) => crypto.createHmac('sha256', config.sessionSecret).update(`staff|${sid}`).digest('hex');
function sidOf(req) {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)hm4e=([A-Za-z0-9_-]+)/);
  return m ? m[1] : '';
}
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.isProd ? '; Secure' : ''}`;

function start(res, member) {
  const sid = crypto.randomBytes(32).toString('base64url');
  const age = 180 * 24 * 3600;
  db.addStaffSession(hash(sid), member.id, crypto.randomBytes(18).toString('base64url'), Date.now() + age * 1000);
  res.setHeader('Set-Cookie', cookie(sid, age));
}
function end(req, res) {
  const sid = sidOf(req);
  if (sid) db.dropStaffSession(hash(sid));
  res.setHeader('Set-Cookie', cookie('', 0));
}
// Oturumdaki personel (yetkileri ve csrf ile) ya da null
function session(req) {
  const sid = sidOf(req);
  const s = sid && db.getStaffSession(hash(sid));
  if (!s) return null;
  const m = db.getMember(s.member_id);
  return m ? { ...m, csrf: s.csrf, can: permsOf(m) } : null;
}
function checkCsrf(me, token) {
  const a = Buffer.from(String(token || ''));
  const b = Buffer.from(me.csrf);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(403, 'Oturum doğrulanamadı. Sayfayı yenileyip tekrar deneyin.');
}

// Flash bellek listesi: çiftin randevuda aldığı hizmetlerden kendiliğinden oluşur
function flashItems(coupleId) {
  const { partsOf } = require('./isler');
  const { formatDate } = require('./views/panel');
  const out = [];
  for (const e of db.listEvents(coupleId)) {
    for (const name of partsOf(e.package)) {
      if (/alb[uü]m|drone/i.test(name)) continue;
      out.push({ key: `${e.id}|${name}`, label: `${e.event_type || 'Etkinlik'} · ${name}`, sub: e.event_date ? formatDate(e.event_date) : '', done: false });
    }
  }
  if (!out.length) out.push({ key: 'foto', label: 'Fotoğraflar', sub: '', done: false }, { key: 'video', label: 'Videolar', sub: '', done: false });
  return out;
}
const itemsOf = (job) => { try { return JSON.parse(job.items) || []; } catch { return []; } };

function push(memberId, title, body, url = '/personel') {
  try { require('./push').notify('staff', memberId, { title, body, url }); } catch { /* bildirim yoksa sorun değil */ }
}

// Çevrimiçi: panel ekranda açıkken dakikada bir haber gelir; 2,5 dakika haber gelmezse çevrimdışı sayılır (yalnızca bellekte tutulur)
const alive = new Map();
const setOnline = (id, on = true) => { if (on) alive.set(id, Date.now()); else alive.delete(id); };
const isOnline = (id) => Date.now() - (alive.get(id) || 0) < 150e3;

module.exports = { setOnline, isOnline, PERMS, TEMPLATES, DUTIES, permsOf, newToken, link, ensure, start, end, session, checkCsrf, flashItems, itemsOf, push };
