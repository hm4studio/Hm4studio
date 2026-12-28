'use strict';
// Çekimden önce ekipman kontrolü: göreve göre liste, personelin onayı ya da eksik bildirimi
const db = require('./db');
const { addDays, today } = require('./jobs');

const DAYS = 2; // çekimden kaç gün önce açılır
const DEFAULTS = {
  Fotoğraf: ['Fotoğraf makinesi', 'Yedek gövde', 'Lensler', 'Dolu piller ve yedekleri', 'Şarj aleti', 'Boş ve biçimlendirilmiş hafıza kartları', 'Flaş ve pilleri', 'Lens temizlik bezi'],
  Video: ['Kamera', 'Lensler', 'Gimbal ve şarjı', 'Dolu piller ve yedekleri', 'Boş ve biçimlendirilmiş hafıza kartları', 'Mikrofon ve pilleri', 'Tripod', 'Video ışığı'],
  Flaş: ['Flaşlar', 'Tetikleyici', 'Dolu piller ve yedekleri', 'Işık ayağı', 'Softbox / şemsiye'],
  Drone: ['Drone', 'Kumanda (şarjlı)', 'Dolu uçuş pilleri', 'Yedek pervane', 'Hafıza kartı', 'Uçuş izni kontrol edildi'],
};
function lists() {
  let s = {}; try { s = JSON.parse(db.getSetting('ekipman_listeleri') || '{}') || {}; } catch { s = {}; }
  return Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, Array.isArray(s[k]) && s[k].length ? s[k] : DEFAULTS[k]]));
}
const clean = (text) => [...new Set(String(text || '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean))].slice(0, 30);
const save = (o) => db.setSetting('ekipman_listeleri', JSON.stringify(Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, clean(o[k])]))));
// Görev seçilmemişse personelin rolüne göre
function kindOf(duty, role) {
  if (DEFAULTS[duty]) return duty;
  const r = String(role || '').toLocaleLowerCase('tr-TR');
  return /drone/.test(r) ? 'Drone' : /video|kamera/.test(r) ? 'Video' : /flaş|ışık|asistan/.test(r) ? 'Flaş' : 'Fotoğraf';
}
const itemsFor = (duty, role) => lists()[kindOf(duty, role)];
const checked = (row) => { try { return JSON.parse(row.gear_json || '[]') || []; } catch { return []; } };
const open = (date) => Boolean(date) && date >= today() && date <= addDays(today(), DAYS);
// { key: ok | eksik | yarim | yok, n, total }
function state(row, role) {
  const items = itemsFor(row.duty, role), n = checked(row).filter((x) => items.includes(x)).length;
  return { key: row.gear_missing ? 'eksik' : row.gear_at ? 'ok' : n ? 'yarim' : 'yok', n, total: items.length, items };
}
const at = (v) => (v ? new Date(`${v.replace(' ', 'T')}Z`).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// Hatırlatma: çekimden önceki akşam 19:00'da personele; çekim günü hâlâ onay yoksa stüdyoya
function tick(hm) {
  const P = require('./personel'), t = today(), tm = addDays(t, 1);
  for (const r of db.gearRows(t, tm)) {
    if (!r.access_token || r.gear_at || r.gear_missing) continue;
    const id = `${r.event_id}-${r.member_id}`, what = `${r.couple_name} · ${r.event_type || 'Etkinlik'}`;
    if (r.event_date === tm && hm >= '19:00' && !db.wasNotified(`ekipman:${id}`)) {
      db.markNotified(`ekipman:${id}`);
      P.push(r.member_id, 'Yarınki çekim için ekipmanını kontrol et', what, `/personel/cekim/${r.event_id}/ekipman`);
    }
    // başlangıçtan 2 saat önce (saat yoksa 10:00)
    const lim = /^\d\d:\d\d$/.test(r.start_time || '') ? `${String(Math.max(8, Number(r.start_time.slice(0, 2)) - 2)).padStart(2, '0')}:${r.start_time.slice(3)}` : '10:00';
    if (r.event_date === t && hm >= lim && !db.wasNotified(`ekipmanyok:${id}`)) {
      db.markNotified(`ekipmanyok:${id}`);
      require('./push').toAdmin({ title: `${r.member_name} ekipmanını onaylamadı`, body: `Bugün ${r.start_time || ''} ${what}`.replace(/\s+/g, ' '), url: '/admin/ekip#ekipman' }).catch(() => {});
    }
  }
}
module.exports = { lists, save, kindOf, itemsFor, checked, open, state, at, tick, DAYS };
