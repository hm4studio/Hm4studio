'use strict';
// Ön randevular: tarihi henüz belli olmayan çekimler (ör. dış çekim "Nisan gibi").
// Tahmini tarihten 2 hafta önce "tarihi netleştirin" hatırlatması kurulur; kesinleşince gerçek randevuya çevrilir.
const db = require('../db');
const wa = require('../whatsapp');
const demo = require('../demo');
const { getContent } = require('../content');
const { html, json, redirect, readForm, HttpError } = require('../http');
const { requireAdmin, checkCsrf, setFlash, takeFlash } = require('./guards');
const { formatDate } = require('../views/panel');
const views = require('../views/admin');
const { money, preWhen, payment, tl, flexLabel } = require('../appointments');
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const monthName = (d) => `${AYLAR[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const { today, addDays } = require('../jobs');

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const okDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const SEASONS = [['sonbahar', 9], ['ilkbahar', 3], ['bahar', 3], ['yaz', 6], ['kış', 12]];

// "Nisan 2027", "10–25 Mayıs", "Bahar" → en erken tarih (YYYY-AA-GG). Anlaşılmazsa boş.
function guessDate(text, t = today()) {
  const s = String(text || '').toLocaleLowerCase('tr-TR');
  let month = MONTHS.findIndex((m) => s.includes(m)) + 1;
  let day = 1;
  // Rakamla: 5.7 · 05/07/2027 · 5-7-27 (gün.ay[.yıl])
  const num = !month && /(?:^|[^\d])(\d{1,2})\s*[./-]\s*(\d{1,2})(?:\s*[./-]\s*(\d{2}|\d{4}))?(?!\d)/.exec(s);
  if (num && Number(num[1]) >= 1 && Number(num[1]) <= 31 && Number(num[2]) >= 1 && Number(num[2]) <= 12) {
    day = Number(num[1]); month = Number(num[2]);
    if (num[3]) { const yy = num[3].length === 2 ? 2000 + Number(num[3]) : Number(num[3]); return `${yy}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`; }
  } else if (month) {
    const d = /(\d{1,2})\s*(?:[-–—/]\s*\d{1,2}\s*)?[a-zçğıöşü]*\s*(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)/.exec(s);
    if (d && Number(d[1]) >= 1 && Number(d[1]) <= 31) day = Number(d[1]);
  } else {
    const se = SEASONS.find(([w]) => s.includes(w));
    if (!se) return '';
    month = se[1];
  }
  const y = /\b(20\d\d)\b/.exec(s);
  let year = y ? Number(y[1]) : Number(t.slice(0, 4));
  const iso = (yy) => `${yy}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (!y && iso(year) < (num ? t : `${t.slice(0, 7)}-01`)) year += 1; // geçmiş ay/gün → gelecek yıl
  return iso(year);
}

function fromForm(f) {
  const estText = clean(f.estText, 80);
  return {
    name: clean(f.name, 120), phone: wa.normalizePhone(f.phone || '') || '', eventType: clean(f.eventType, 60),
    estText, estDate: okDate(f.estDate) || guessDate(estText),
    price: money(f.price), deposit: money(f.deposit), note: String(f.note || '').replace(/\r/g, '').trim().slice(0, 600),
  };
}

// Hatırlatma: tahmini tarihten 14 gün önce (geçmişse yarın)
function syncReminder(id, p) {
  const old = p.reminder_id ? db.getReminder(p.reminder_id) : null;
  if (!p.est_date) { if (old && !old.done_at) db.doneReminder(old.id); return; }
  const due = [addDays(p.est_date, -14), addDays(today(), 1)].sort().pop();
  const r = { title: `${p.name}: ${(p.event_type || 'çekim').toLocaleLowerCase('tr-TR')} tarihini netleştirin`, dueDate: due, person: p.name, phone: p.phone || '', note: `Ön randevu · tahmini ${p.est_text || p.est_date}` };
  if (old && !old.done_at) db.updateReminder(old.id, r);
  else db.setPrebookingReminder(id, db.addReminder(r));
}
function closeReminder(p) { if (p?.reminder_id) db.doneReminder(p.reminder_id); }

function register(router) {
  const c = () => getContent();
  const formPage = (req, res, extra, status = 200) => html(res, views.prebookForm(c(), { csrf: req.session.csrf, demoAdmin: demo.isDemoAdmin(req), ...extra }), status);

  router.get('/admin/on-randevu', (req, res) => {
    if (!requireAdmin(req, res)) return;
    html(res, views.prebookList(c(), { list: db.openPrebookings(), csrf: req.session.csrf, demoAdmin: demo.isDemoAdmin(req), flash: takeFlash(req) }));
  });

  // Formdaki "Takvimde … görünecek" önizlemesi
  router.get('/admin/on-randevu/tarih', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const estText = clean(query.get('t'), 80);
    const estDate = okDate(query.get('d')) || guessDate(estText);
    const w = preWhen({ est_text: estText, est_date: estDate });
    json(res, { date: estDate, exact: w.exact, month: w.month, label: estDate ? (w.exact ? formatDate(estDate) : monthName(estDate)) : '' });
  });

  // Takvimde isme dokununca açılan özet (kesin randevu: e=etkinlik, ön randevu: on=id)
  router.get('/admin/takvim/ozet', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const ph = (p) => (p ? { phone: p, phoneText: wa.displayPhone(p) } : {});
    if (query.get('on')) {
      const p = db.getPrebooking(Number(query.get('on')) || 0);
      if (!p || p.couple_id) throw new HttpError(404, 'Ön randevu bulunamadı');
      const w = preWhen(p);
      return json(res, {
        kind: 'on', id: p.id, name: p.name, type: p.event_type || 'Çekim',
        when: w.exact ? formatDate(w.date) : w.month ? `${w.label} (gün belli değil)` : (p.est_text || 'Tarih belli değil'),
        price: p.price ? tl(p.price) : '', deposit: p.deposit ? `${tl(p.deposit)} alındı` : 'Alınmadı', note: p.note || '', ...ph(p.phone),
        date: w.exact ? w.date : '',
      });
    }
    const e = db.getEvent(Number(query.get('e')) || 0);
    if (!e) throw new HttpError(404, 'Randevu bulunamadı');
    const k = db.getCoupleCard(e.couple_id);
    const team = db.eventMemberIds(e.id).map((id) => (db.listTeam().find((m) => m.id === id) || {}).name).filter(Boolean);
    const pay = payment(k);
    json(res, {
      kind: 'e', id: e.id, coupleId: k.id, name: k.name, type: e.event_type || 'Etkinlik', date: e.event_date,
      when: `${e.event_date ? formatDate(e.event_date) : 'Tarih yok'}${e.start_time ? ` · ${e.start_time}` : ''}${e.flex ? ` · esnek (${flexLabel(e.flex)})` : ''}`,
      place: [e.city, e.venue].filter(Boolean).join(' · '), pkg: e.package || '', team: team.join(', '),
      pay: pay[0] === 'deposit' || pay[0] === 'unpaid' ? `${pay[1]} · kalan ${tl(pay[2])}` : pay[1], ...ph(k.phone),
    });
  });

  router.get('/admin/on-randevu/yeni', (req, res) => {
    if (!requireAdmin(req, res)) return;
    formPage(req, res, { values: { eventType: 'Dış çekim' }, action: '/admin/on-randevu', title: 'Yeni ön randevu' });
  });

  router.post('/admin/on-randevu', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    const x = fromForm(form);
    if (!x.name) return formPage(req, res, { values: form, action: '/admin/on-randevu', title: 'Yeni ön randevu', errors: ['Çiftin adını yazın.'] }, 400);
    const id = db.addPrebooking(x);
    syncReminder(id, db.getPrebooking(id));
    const due = db.getReminder(db.getPrebooking(id).reminder_id || 0)?.due_date;
    setFlash(req, { message: due ? `Ön randevu kaydedildi. ${formatDate(due)} günü “tarihi netleştirin” hatırlatması gelecek.` : 'Ön randevu kaydedildi. Tahmini tarih anlaşılamadı; hatırlatma için tarih seçebilirsiniz.', type: 'success' });
    redirect(res, '/admin/on-randevu');
  });

  router.get('/admin/on-randevu/:id', (req, res, { params }) => {
    if (!requireAdmin(req, res)) return;
    const p = db.getPrebooking(Number(params.id) || 0);
    if (!p || p.couple_id) throw new HttpError(404, 'Ön randevu bulunamadı');
    formPage(req, res, { id: p.id, values: { name: p.name, phone: p.phone ? wa.displayPhone(p.phone) : '', eventType: p.event_type || '', estText: p.est_text || '', estDate: p.est_date || '', price: p.price || '', deposit: p.deposit || '', note: p.note || '' }, action: `/admin/on-randevu/${p.id}`, title: 'Ön randevuyu düzenle' });
  });

  router.post('/admin/on-randevu/:id', async (req, res, { params }) => {
    if (!requireAdmin(req, res)) return;
    const p = db.getPrebooking(Number(params.id) || 0);
    if (!p || p.couple_id) throw new HttpError(404, 'Ön randevu bulunamadı');
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    const x = fromForm(form);
    if (!x.name) return formPage(req, res, { id: p.id, values: form, action: `/admin/on-randevu/${p.id}`, title: 'Ön randevuyu düzenle', errors: ['Çiftin adını yazın.'] }, 400);
    db.updatePrebooking(p.id, x);
    syncReminder(p.id, db.getPrebooking(p.id));
    setFlash(req, { message: 'Ön randevu güncellendi.', type: 'success' });
    redirect(res, '/admin/on-randevu');
  });

  router.post('/admin/on-randevu/:id/sil', async (req, res, { params }) => {
    if (!requireAdmin(req, res)) return;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    const p = db.getPrebooking(Number(params.id) || 0);
    if (p) { closeReminder(p); db.deletePrebooking(p.id); }
    setFlash(req, { message: 'Ön randevu silindi.', type: 'success' });
    redirect(res, '/admin/on-randevu');
  });
}

module.exports = { register, guessDate, closeReminder };
