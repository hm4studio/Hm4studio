'use strict';
// Personel paneli yolları (/personel). Her yol oturumu ve yetkiyi kendisi denetler.
const db = require('../db');
const P = require('../personel');
const staff = require('../staff');
const isler = require('../isler');
const views = require('../views/staffpanel');
const { getContent } = require('../content');
const { html, json, redirect, readForm, HttpError } = require('../http');

const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const flashes = new Map();
const say = (me, message, type = 'success') => flashes.set(me.id, { message, type });
const toAdmin = (title, body, url = '/admin') => { try { require('../push').notify('admin', 0, { title, body, url }); } catch { /* önemli değil */ } };
const seen = new Map();

function register(router) {
  const need = (req, res, perm) => {
    const me = P.session(req);
    if (!me) { redirect(res, '/personel/giris'); return null; }
    P.setOnline(me.id);
    if (perm && !me.can[perm]) throw new HttpError(403, 'Bu bölüm için yetkiniz yok.');
    const last = seen.get(me.id) || 0, dayOf = (t) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
    if (Date.now() - last > 5 * 60e3 || dayOf(last) !== dayOf(Date.now())) { seen.set(me.id, Date.now()); db.touchStaff(me.id); }
    return me;
  };
  const ctx = (me) => {
    const f = flashes.get(me.id); flashes.delete(me.id);
    return { me, flash: f, extra: { shoots: db.staffEvents(me.id).length > 0, flash: db.flashOfMember(me.id).length > 0 } };
  };
  const post = async (req, res, perm) => {
    const me = need(req, res, perm);
    if (!me) return null;
    const form = await readForm(req);
    P.checkCsrf(me, form.csrf);
    return { me, form };
  };
  // Kişinin görebileceği etkinlik: kendi çekimi ya da (tüm randevular / çift kartı yetkisiyle) herhangi biri
  const eventFor = (me, id) => {
    const own = db.staffEvents(me.id).find((e) => e.id === Number(id));
    const e = own || (me.can.all || me.can.couples ? db.staffEvents().find((x) => x.id === Number(id)) : null);
    if (!e) throw new HttpError(404, 'Bulunamadı');
    return e;
  };

  router.get('/personel/giris/:token', (req, res, { params }) => {
    const m = /^[A-Za-z0-9_-]{20,40}$/.test(params.token) && db.memberByToken(params.token);
    if (!m) return html(res, views.loginFail(getContent()), 410);
    P.start(res, m);
    redirect(res, '/personel');
  });
  router.get('/personel/giris', (req, res) => html(res, views.loginFail(getContent())));
  router.post('/personel/cikis', async (req, res) => {
    const x = await post(req, res);
    if (!x) return;
    P.end(req, res);
    P.setOnline(x.me.id, false);
    redirect(res, '/personel/giris');
  });

  // Uygulama arka plandan öne gelince (sayfa yenilenmeden) günün açılışı yine sayılsın
  router.post('/personel/acik', (req, res) => {
    const me = P.session(req);
    if (!me) return json(res, { ok: false }, 401);
    P.checkCsrf(me, req.headers['x-csrf-token']);
    if (req.headers['x-durum'] === 'kapali') { P.setOnline(me.id, false); return json(res, { ok: true }); }
    need(req, res);
    json(res, { ok: true });
  });
  router.get('/personel', (req, res) => {
    const me = need(req, res);
    if (!me) return;
    const mine = db.staffEvents(me.id);
    if (!mine.length) return redirect(res, '/personel/takvim');
    const t = today();
    const info = (e) => ({ crew: db.eventCrew(e.id), couple: db.getCouple(e.couple_id) });
    html(res, views.shootsPage(getContent(), ctx(me), {
      upcoming: mine.filter((e) => !e.done_at && (!e.event_date || e.event_date >= t)),
      waiting: mine.filter((e) => !e.done_at && e.event_date && e.event_date < t).reverse(), today: t, info,
    }));
  });
  router.get('/personel/cekim/:id', (req, res, { params }) => {
    const me = need(req, res);
    if (!me) return;
    const event = eventFor(me, params.id);
    html(res, views.shootPage(getContent(), ctx(me), { event, crew: db.eventCrew(event.id), couple: db.getCouple(event.couple_id), today: today() }));
  });
  router.post('/personel/cekim/:id/yaptim', async (req, res, { params }) => {
    const x = await post(req, res, 'confirm');
    if (!x) return;
    const e = db.staffEvents(x.me.id).find((v) => v.id === Number(params.id));
    if (!e || !e.event_date || e.event_date > today()) throw new HttpError(404, 'Bulunamadı');
    if (db.claimShoot(e.id, x.me.id)) toAdmin('Çekim bildirildi', `${x.me.name}: ${e.couple_name} · ${e.event_type || 'Etkinlik'}`);
    say(x.me, 'Stüdyoya bildirildi.');
    redirect(res, '/personel');
  });

  // Çekimden önce ekipman kontrolü
  const G = require('../ekipman');
  const gearFor = (me, id) => {
    const e = db.staffEvents(me.id).find((x) => x.id === Number(id));
    if (!e) throw new HttpError(404, 'Bulunamadı');
    return e;
  };
  router.get('/personel/cekim/:id/ekipman', (req, res, { params }) => {
    const me = need(req, res);
    if (!me) return;
    const event = gearFor(me, params.id);
    if (!G.open(event.event_date)) { say(me, `Ekipman kontrolü çekimden ${G.DAYS} gün önce açılır.`, 'error'); return redirect(res, '/personel'); }
    html(res, views.gearPage(getContent(), ctx(me), { event, state: G.state(event, me.role), on: G.checked(event) }));
  });
  router.post('/personel/cekim/:id/ekipman', async (req, res, { params }) => {
    const x = await post(req, res);
    if (!x) return;
    const { me, form } = x, event = gearFor(me, params.id);
    if (!G.open(event.event_date)) throw new HttpError(409, 'Bu çekim için ekipman kontrolü kapalı.');
    const items = G.itemsFor(event.duty, me.role), on = [].concat(form.kalem || []).filter((k) => items.includes(k)), json = JSON.stringify(on);
    const what = `${event.couple_name} · ${event.event_type || 'Etkinlik'}`, back = `/personel/cekim/${event.id}/ekipman`;
    if (form.ne === 'eksik') {
      const left = items.filter((k) => !on.includes(k)), note = clean(form.not, 200);
      if (!left.length && !note) { say(me, 'Eksik olanı işaretsiz bırakın ya da yazın.', 'error'); return redirect(res, back); }
      const text = [left.join(', '), note].filter(Boolean).join(' · ').slice(0, 500);
      db.setGear(event.id, me.id, json, false, text);
      toAdmin(`Eksik ekipman: ${me.name}`, `${what}: ${text}`, '/admin/ekip#ekipman');
      say(me, 'Eksik stüdyoya bildirildi.');
    } else if (form.ne === 'onay') {
      if (on.length !== items.length) { db.setGear(event.id, me.id, json, false, ''); say(me, 'Onaylamak için hepsini işaretleyin; eksik varsa “Eksik var” ile bildirin.', 'error'); return redirect(res, back); }
      db.setGear(event.id, me.id, json, true, '');
      say(me, 'Ekipmanın tamam, stüdyoya bildirildi.');
      return redirect(res, '/personel');
    } else if (!event.gear_at) db.setGear(event.id, me.id, json, false, event.gear_missing || ''); // işaretlendikçe saklanır
    redirect(res, back);
  });

  router.get('/personel/takvim', (req, res, { query }) => {
    const me = need(req, res);
    if (!me) return;
    const t = today();
    const g = /^\d{4}-\d{2}-\d{2}$/.test(query.get('g') || '') ? query.get('g') : null;
    const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.get('ay') || '') ? query.get('ay') : (g || t).slice(0, 7);
    const sel = g && g.startsWith(ym) ? g : t.startsWith(ym) ? t : `${ym}-01`;
    const events = me.can.all ? db.staffEvents() : db.staffEvents(me.id);
    const pre = me.can.all ? db.openPrebookings().map((p) => ({ name: p.name, phone: p.phone, event_type: p.event_type, est_date: p.est_date, est_text: p.est_text })) : [];
    html(res, views.calendarPage(getContent(), ctx(me), { ym, sel, today: t, events, pre }));
  });
  router.post('/personel/on-kayit', async (req, res) => {
    const x = await post(req, res, 'prebook');
    if (!x) return;
    const name = clean(x.form.name, 80);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(x.form.date || '') ? x.form.date : '';
    if (!name || !date) throw new HttpError(400, 'Ad ve tarih gerekli.');
    const wa = require('../whatsapp');
    const phone = wa.normalizePhone ? wa.normalizePhone(x.form.phone || '') : String(x.form.phone || '').replace(/\D/g, '');
    db.addPrebooking({ name, phone: phone || null, eventType: clean(x.form.type, 30), estText: '', estDate: date, price: 0, deposit: 0, note: `${clean(x.form.note, 200)} (${x.me.name} aldı)`.trim() });
    toAdmin('Yeni ön kayıt', `${x.me.name}: ${name} · ${date}`, '/admin/on-randevu');
    say(x.me, 'Ön kayıt stüdyoya gönderildi.');
    redirect(res, `/personel/takvim?ay=${date.slice(0, 7)}&g=${date}`);
  });

  router.get('/personel/ciftler', (req, res) => {
    const me = need(req, res, 'couples');
    if (!me) return;
    const t = today();
    const all = db.staffEvents();
    const rows = db.listCouples().filter((c) => !c.archived_at).map((c) => {
      const next = all.find((e) => e.couple_id === c.id && e.event_date && e.event_date >= t) || null;
      return { id: c.id, name: c.name, next, delivered: Boolean(c.delivered_at) };
    }).sort((a, b) => (a.next?.event_date || '9999').localeCompare(b.next?.event_date || '9999') || a.name.localeCompare(b.name, 'tr'));
    html(res, views.couplesPage(getContent(), ctx(me), { rows, today: t }));
  });
  router.get('/personel/ciftler/:id', (req, res, { params }) => {
    const me = need(req, res, 'couples');
    if (!me) return;
    const couple = db.getCouple(Number(params.id) || 0);
    if (!couple) throw new HttpError(404, 'Bulunamadı');
    html(res, views.couplePage(getContent(), ctx(me), { couple, events: db.staffEvents().filter((e) => e.couple_id === couple.id), jobs: isler.forCouple(couple.id), today: today() }));
  });

  router.get('/personel/gorevler', (req, res) => {
    const me = need(req, res);
    if (!me) return;
    html(res, views.tasksPage(getContent(), ctx(me), { tasks: db.memberTasks(me.id), today: today() }));
  });
  router.post('/personel/gorevler/:id/tamam', async (req, res, { params }) => {
    const x = await post(req, res);
    if (!x) return;
    const t = db.getTask(Number(params.id) || 0);
    if (!t || t.member_id !== x.me.id) throw new HttpError(404, 'Bulunamadı');
    if (!t.done_at) {
      db.setTaskDone(t.id, true);
      if (t.job_event && t.job_name) db.setJobDone(t.job_event, t.job_name, true); // çift kartındaki iş de tamamlanır
      toAdmin('Görev tamamlandı', `${x.me.name}: ${t.title}`, '/admin/gorevler');
    }
    say(x.me, 'Görev tamamlandı.');
    redirect(res, '/personel/gorevler');
  });

  const jobFor = (me, id) => {
    const job = db.getFlashJob(Number(id) || 0);
    if (!job || job.member_id !== me.id) throw new HttpError(404, 'Bulunamadı');
    return job;
  };
  router.get('/personel/teslim', (req, res) => {
    const me = need(req, res);
    if (!me) return;
    html(res, views.flashListPage(getContent(), ctx(me), { jobs: db.flashOfMember(me.id) }));
  });
  router.get('/personel/teslim/:id', (req, res, { params }) => {
    const me = need(req, res);
    if (!me) return;
    const job = jobFor(me, params.id);
    html(res, views.flashPage(getContent(), ctx(me), { job }));
  });
  router.post('/personel/teslim/:id/isaret', async (req, res, { params }) => {
    const x = await post(req, res);
    if (!x) return;
    const job = jobFor(x.me, params.id);
    const items = P.itemsOf(job);
    const i = Number(x.form.i);
    if (job.status === 'istendi' && items[i]) { items[i].done = !items[i].done; db.setFlashItems(job.id, JSON.stringify(items)); }
    redirect(res, `/personel/teslim/${job.id}`);
  });
  router.post('/personel/teslim/:id/gonder', async (req, res, { params }) => {
    const x = await post(req, res);
    if (!x) return;
    const job = jobFor(x.me, params.id);
    if (job.status === 'istendi' && P.itemsOf(job).every((v) => v.done)) {
      db.setFlashStatus(job.id, 'kontrol');
      toAdmin('Flash bellek hazır', `${x.me.name}: ${job.couple_name} · kontrol edin`, `/admin/ciftler/${job.couple_id}#flash`);
      say(x.me, 'Kontrole gönderildi.');
    }
    redirect(res, `/personel/teslim/${job.id}`);
  });

  router.get('/personel/hakedis', (req, res) => {
    const me = need(req, res, 'earnings');
    if (!me) return;
    const t = today();
    html(res, views.earningsPage(getContent(), ctx(me), { acc: staff.account(me.id, getContent().eventTypes || ['Düğün', 'Kına', 'Nişan', 'Dış çekim', 'Diğer']), year: Number(t.slice(0, 4)), today: t }));
  });
}

module.exports = { register };
