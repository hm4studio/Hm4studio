'use strict';
// İş takibi: randevuda her etkinliğe işaretlenen paket/hizmetler ("Fotoğraf + Klip") birer iş olur.
// Fotoğrafçı yaptığı işi işaretler (yeşil). Son gün = çekim tarihi + paketin teslim süresi (gün).
const db = require('./db');

const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 864e5);
const SOON = 7; // bu kadar gün kala sarı

const partsOf = (pkg) => String(pkg || '').split(' + ').map((x) => x.trim()).filter(Boolean);

function daysMap() {
  const m = new Map();
  for (const p of db.listPackages()) if (p.days) m.set(p.name.toLocaleLowerCase('tr-TR'), p.days);
  return m;
}

// Bir etkinliğin işleri (yalnızca çekim tarihi olan etkinlikler)
function jobsOf(e, done, days, t, delivered = false) {
  return partsOf(e.package).map((name) => {
    const d = done.get(`${e.id}|${name}`);
    const n = days.get(name.toLocaleLowerCase('tr-TR'));
    const due = e.event_date && n ? addDays(e.event_date, n) : null;
    let base = 'open';
    if (delivered) base = 'open'; // teslim edilmiş çiftte gecikme uyarısı yok
    else if (due && due < t) base = 'late';
    else if (due && daysBetween(t, due) <= SOON) base = 'soon';
    const state = d ? 'done' : base;
    return { eventId: e.id, name, done: Boolean(d), doneAt: d ? d.done_at : null, due, state, base, left: due ? daysBetween(t, due) : null, shot: e.event_date && e.event_date <= t };
  });
}

function forCouple(coupleId) {
  const t = today();
  const evs = db.listEvents(coupleId).filter((e) => partsOf(e.package).length);
  const done = new Map(db.jobDone(evs.map((e) => e.id)).map((r) => [`${r.event_id}|${r.job}`, r]));
  const tasks = new Map(db.jobTasks(evs.map((e) => e.id)).map((x) => [`${x.job_event}|${x.job_name}`, x]));
  const days = daysMap();
  const c = db.getCouple(coupleId);
  const groups = evs.map((e) => ({ event: e, jobs: jobsOf(e, done, days, t, Boolean(c && c.delivered_at)).map((j) => ({ ...j, task: tasks.get(`${e.id}|${j.name}`) || null })) }));
  const all = groups.flatMap((g) => g.jobs);
  return { groups, total: all.length, doneCount: all.filter((j) => j.done).length, late: all.filter((j) => j.state === 'late').length };
}

// Bugün ekranı: geciken ve bu hafta (7 gün) teslim edilmesi gereken işler, bütün çiftler
function dueList() {
  const t = today();
  const done = new Map(db.allJobDone().map((r) => [`${r.event_id}|${r.job}`, r]));
  const days = daysMap();
  const out = [];
  const delivered = new Set(db.listCouples().filter((c) => c.delivered_at).map((c) => c.id));
  for (const e of db.allEvents()) {
    if (!e.event_date || !partsOf(e.package).length || delivered.has(e.couple_id)) continue;
    for (const j of jobsOf(e, done, days, t)) if (j.state === 'late' || j.state === 'soon') out.push({ ...j, coupleId: e.couple_id, coupleName: e.couple_name, eventType: e.event_type || 'Etkinlik' });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

module.exports = { forCouple, dueList, partsOf };
