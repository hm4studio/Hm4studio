'use strict';
// Kapora hatırlatmasını çifte iletme: paneline düşer, bildirimi açıksa telefonuna gider, değilse WhatsApp mesajı hazır açılır.
// Yalnız kapora sözüne bağlı hatırlatmalar iletilir; stüdyonun kendi notları çifte hiçbir zaman gitmez.
const db = require('./db');
const { today, daysBetween } = require('./jobs');

const dayText = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
const tutar = (c) => `${Number(c.deposit_promise).toLocaleString('tr-TR')} ₺`;
const active = (c) => Boolean(c && c.deposit_promise > 0 && c.deposit_promise_on);
const ofReminder = (r) => { const c = r.couple_id ? db.getCouple(r.couple_id) : null; return active(c) && c.deposit_reminder_id === r.id ? c : null; };

// "yarın (31 Aralık Perşembe)" · geçtiyse "31 Aralık Perşembe idi"
function gun(c) {
  const n = daysBetween(today(), c.deposit_promise_on), d = dayText(c.deposit_promise_on);
  return n === 0 ? `bugün (${d})` : n === 1 ? `yarın (${d})` : n < 0 ? `${d} idi` : d;
}
function title(c) {
  const n = daysBetween(today(), c.deposit_promise_on);
  return n === 0 ? 'Kapora ödemeniz bugün' : n === 1 ? 'Kapora ödemeniz yarın' : n < 0 ? 'Kapora ödemenizin günü geçti' : 'Kapora ödemeniz yaklaşıyor';
}
const line = (c) => `${tutar(c)} · ${dayText(c.deposit_promise_on)}`;
function waHref(c) {
  const wa = require('./whatsapp');
  return c.phone ? wa.waLink(c.phone, wa.templateText('kaporaGun', { ad: c.name, tutar: tutar(c), gun: gun(c) })) : '';
}
const hasPush = (c) => db.listPushSubs('couple', c.id).length > 0;

function send(c) {
  db.setDepositAsk(c.id);
  if (c.deposit_promise_on <= today()) db.markNotified(`kapora:${c.id}:${c.deposit_promise_on.replace(/-/g, '')}`); // "Mesajlar" listesinde ikinci kez çıkmasın
  if (!hasPush(c)) return false;
  require('./push').toCouple(c.id, { title: title(c), body: `${line(c)}. Ödemeyi yaptığınızda bize yazmanız yeterli.`, url: '/panel', tag: 'kapora' }).catch(() => {});
  return true;
}

module.exports = { active, ofReminder, title, line, waHref, hasPush, send };
