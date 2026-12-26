'use strict';
// Seçimi duran çiftler: Bugün ekranında kaç gündür durduğu ve hazır WhatsApp hatırlatması.
// "Hatırlat" ya da "1 hafta sustur" çifti 7 gün listeden kaldırır (notifications tablosundaki günlük anahtarla).
const db = require('./db');
const wa = require('./whatsapp');
const events = require('./events');
const { today, daysBetween, addDays } = require('./jobs');

const IDLE_DAYS = 7;   // seçime başladı ya da doldurdu ama bitirmedi
const START_DAYS = 10; // fotoğraflar yüklendi, hiç başlamadı
const SNOOZE_DAYS = 7;

const keyFor = (id, day) => `secimdurdu:${id}:${day.replace(/-/g, '')}`;
const snoozed = (id, t) => Array.from({ length: SNOOZE_DAYS }, (_, i) => addDays(t, -i)).some((d) => db.wasNotified(keyFor(id, d)));
const snooze = (id) => db.markNotified(keyFor(id, today()));
const day = (iso) => (iso ? String(iso).slice(0, 10) : '');

function stalled(couples, lastStage) {
  const t = today();
  const out = [];
  for (const k of couples) {
    if (k.album_locked || k.archived_at || k.album_design_state || k.stage >= lastStage) continue;
    const { uploaded, faved } = db.selectionDates(k.id);
    if (!uploaded || db.pendingSwaps(k.id).length) continue; // kare değişimi bekleyenin kendi mesajı var
    const limit = k.album_limit || 35, n = k.fav_count;
    // Sonradan yeni fotoğraf yüklendiyse süre o günden sayılır
    const since = [day(uploaded), day(faved)].sort().pop();
    const idle = daysBetween(since, t);
    if (idle < (n ? IDLE_DAYS : START_DAYS) || snoozed(k.id, t)) continue;
    const kind = !n ? 'secimBaslamadi' : n >= limit ? 'secimBitirmedi' : 'secimDurdu';
    const text = wa.templateText(kind, { ad: k.name, secilen: String(n), kalan: String(Math.max(0, limit - n)), sinir: String(limit), link: wa.panelLink() });
    out.push({
      k, n, limit, idle, kind, key: keyFor(k.id, t), pct: Math.min(100, Math.round(n / limit * 100)),
      text: kind === 'secimBaslamadi' ? `Hiç başlamadı · fotoğraflar ${idle} gün önce yüklendi` : kind === 'secimBitirmedi' ? `${n} / ${limit} kare · ${idle} gündür “tamamladım” demedi` : `${n} / ${limit} kare · ${idle} gündür seçim yapmadı`,
      href: events.canMessage(k) ? wa.waLink(k.phone, text) : '',
    });
  }
  return out.sort((a, b) => b.idle - a.idle);
}

module.exports = { stalled, snooze };
