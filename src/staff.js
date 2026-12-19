'use strict';
// Personel hakedişi: "Çekim yapıldı" onayı verilen her görev için kişinin ücreti (etkinliğe özel ücret ya da çekim türü ücreti).
// Bakiye = onaylı hakediş − yapılan ödemeler. Çekim günü geçmiş ama onaylanmamış görevler "onay bekleyen",
// gelecektekiler "planlanan" olarak ayrıca gösterilir; rapor ikisini de gider tahmini olarak sayar.
const db = require('./db');
const { today } = require('./jobs');

const typeOf = (t, types) => (types.includes(t) ? t : 'Diğer');

/** Bir görevin ücreti: etkinliğe özel ücret > kişinin o tür ücreti > kişinin "Diğer" ücreti > 0 */
function feeOf(a, rates, types) {
  if (a.fee !== null && a.fee !== undefined) return a.fee;
  const r = rates[a.member_id] || {};
  const t = typeOf(a.event_type, types);
  return r[t] ?? r['Diğer'] ?? 0;
}

function ratesByMember() {
  const out = {};
  for (const r of db.allRates()) (out[r.member_id] ||= {})[r.event_type] = r.amount;
  return out;
}

/** Bir kişinin hesabı: hakediş satırları, ödemeler, toplamlar */
function account(memberId, types) {
  const t = today();
  const rates = ratesByMember();
  const rows = [
    ...db.staffAssignments(memberId).map((a) => ({ ...a, amount: feeOf(a, rates, types), custom: a.fee !== null && a.fee !== undefined, rate: (rates[memberId] || {})[typeOf(a.event_type, types)] ?? (rates[memberId] || {})['Diğer'] ?? 0, done: Boolean(a.done_at), waiting: !a.done_at && a.event_date < t })),
    ...db.archivedAssignments(memberId).map((a) => ({ ...a, custom: false, rate: a.amount, done: true })),
  ];
  const payments = db.staffPayments(memberId);
  const earned = rows.filter((r) => r.done).reduce((s, r) => s + r.amount, 0);
  const planned = rows.filter((r) => !r.done && !r.waiting).reduce((s, r) => s + r.amount, 0);
  const waiting = rows.filter((r) => r.waiting).reduce((s, r) => s + r.amount, 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  // Kalan borç hangi çekimlerden: ödemeler en eski çekimden başlayarak düşülür, ödenmemiş kalanlar listelenir
  let pool = paid;
  const owed = [];
  for (const r of rows.filter((x) => x.done && x.amount > 0).sort((a, b) => a.event_date.localeCompare(b.event_date))) {
    const used = Math.min(pool, r.amount);
    pool -= used;
    if (r.amount - used > 0) owed.push({ ...r, left: r.amount - used, partial: used > 0 });
  }
  return { rows, payments, earned, planned, waiting, paid, owed, balance: earned - paid, missingRate: rows.some((r) => !r.amount && !r.custom) };
}

/** Herkes için özet + rapor verisi (yıl) */
function overview(types, year) {
  const t = today();
  const rates = ratesByMember();
  const team = db.listTeam();
  const all = [
    ...db.staffAssignments().map((a) => ({ ...a, amount: feeOf(a, rates, types), done: Boolean(a.done_at), waiting: !a.done_at && a.event_date < t })),
    ...db.archivedAssignments().map((a) => ({ ...a, done: true })),
  ];
  const names = new Map(team.map((m) => [m.id, m.name]));
  const pays = db.staffPayments();
  const y = String(year);
  const people = team.map((m) => {
    const mine = all.filter((a) => a.member_id === m.id);
    const earned = mine.filter((a) => a.done).reduce((s, a) => s + a.amount, 0);
    const paid = pays.filter((p) => p.member_id === m.id).reduce((s, p) => s + p.amount, 0);
    const yearRows = mine.filter((a) => a.done && a.event_date.startsWith(y));
    return { id: m.id, name: m.name, role: m.role, active: m.active, earned, paid, balance: earned - paid,
      yearAmount: yearRows.reduce((s, a) => s + a.amount, 0), yearCount: yearRows.length,
      noRates: !Object.keys(rates[m.id] || {}).length };
  });
  const yearRows = all.filter((a) => a.done && a.event_date.startsWith(y));
  const yearOpen = all.filter((a) => !a.done && a.event_date.startsWith(y));
  const sumIn = (list, key) => list.filter((a) => a.event_date.startsWith(key)).reduce((s, a) => s + a.amount, 0);
  const months = Array.from({ length: 12 }, (_, i) => sumIn(yearRows, `${y}-${String(i + 1).padStart(2, '0')}`));
  const plannedMonths = Array.from({ length: 12 }, (_, i) => sumIn(yearOpen, `${y}-${String(i + 1).padStart(2, '0')}`));
  // Onay bekleyen çekimler (bütün yıllar): etkinlik başına ekip ve tutar
  const pend = new Map();
  for (const a of all.filter((x) => x.waiting)) {
    const g = pend.get(a.event_id) || { event_id: a.event_id, event_date: a.event_date, event_type: a.event_type, couple_id: a.couple_id, couple_name: a.couple_name, members: [], total: 0 };
    g.members.push({ id: a.member_id, name: names.get(a.member_id) || 'Personel', amount: a.amount });
    g.total += a.amount;
    pend.set(a.event_id, g);
  }
  const pending = [...pend.values()].sort((a, b) => a.event_date.localeCompare(b.event_date));
  const byType = new Map();
  for (const a of yearRows) {
    const k = typeOf(a.event_type, types);
    const cur = byType.get(k) || { amount: 0, events: new Set() };
    cur.amount += a.amount; cur.events.add(a.event_id);
    byType.set(k, cur);
  }
  const shoots = new Set(yearRows.map((a) => a.event_id)).size;
  const total = yearRows.reduce((s, a) => s + a.amount, 0);
  return {
    people, months, plannedMonths, total, shoots, pending,
    plannedTotal: yearOpen.reduce((s, a) => s + a.amount, 0),
    waitingTotal: pending.reduce((s, g) => s + g.total, 0),
    byType: [...byType.entries()].map(([type, v]) => ({ type, amount: v.amount, count: v.events.size })).sort((a, b) => b.amount - a.amount),
    due: people.filter((p) => p.balance > 0).reduce((s, p) => s + p.balance, 0),
    paidYear: pays.filter((p) => p.paid_on.startsWith(y)).reduce((s, p) => s + p.amount, 0),
  };
}

/** Çift silinmeden önce: çekim günü geçmiş görevlerin tutarı arşive yazılır (ödeme geçmişi bozulmasın) */
function archiveCouple(coupleId, types) {
  const rates = ratesByMember();
  for (const a of db.staffAssignments().filter((x) => x.couple_id === coupleId && x.done_at)) {
    const amount = feeOf(a, rates, types);
    if (amount > 0) db.archiveAssignment({ ...a, amount });
  }
}

module.exports = { account, overview, feeOf, typeOf, archiveCouple };
