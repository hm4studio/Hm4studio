'use strict';
// Albümcü cari hesap: liste, kayıt ekle/düzenle/sil, Excel
const db = require('../db');
const demo = require('../demo');
const orders = require('../orders');
const ac = require('../albumcu');
const views = require('../views/albumcu');
const { getContent } = require('../content');
const { html, redirect, readForm, HttpError } = require('../http');
const { requireAdmin, checkCsrf, setFlash, takeFlash, toId } = require('./guards');

const money = (v) => Math.max(0, Math.round(Number(String(v ?? '').replace(/[^\d]/g, '')) || 0));
const isoDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const clean = (v, n) => String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const safeBack = (b, d) => (/^\/admin[\w/?=&#.-]*$/.test(String(b || '')) ? String(b) : d);
const csvCell = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// Laba giden albümün borç kaydı (sipariş özetiyle)
function addAlbumFor(coupleId, amount, note) {
  const c = db.getCouple(coupleId);
  if (!c) throw new HttpError(404, 'Çift bulunamadı');
  const prev = db.albumcuOfCouple(coupleId);
  const o = db.getOrder(coupleId);
  const x = { kind: 'album', coupleId, label: c.name, detail: orders.summary(o), amount, onDate: prev ? prev.on_date : today(), note };
  if (prev) db.updateAlbumcu(prev.id, { ...prev, label: prev.label || x.label, detail: prev.detail || x.detail, amount, onDate: prev.on_date, note: note || prev.note });
  else db.addAlbumcu(x);
}

function register(router) {
  const guard = async (req, res) => {
    if (!requireAdmin(req, res)) return null;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    return form;
  };

  router.get('/admin/albumcu', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const y = query.get('yil');
    const year = /^\d{4}$/.test(y || '') ? y : '';
    const kind = ['album', 'odeme'].includes(query.get('tur')) ? query.get('tur') : '';
    const o = ac.overview(year);
    const years = [...new Set([String(new Date().getFullYear()), ...o.all.map((r) => r.on_date.slice(0, 4))])].sort().reverse();
    html(res, views.page(getContent(), { o, year, years, kind, csrf: req.session.csrf, flash: takeFlash(req), demoAdmin: demo.isDemoAdmin(req) }));
  });

  router.post('/admin/albumcu/ekle', async (req, res) => {
    const form = await guard(req, res);
    if (!form) return;
    const amount = money(form.amount);
    const back = safeBack(form.back, '/admin/albumcu');
    if (!amount) { setFlash(req, { message: 'Tutar yazın.', type: 'error' }); return redirect(res, back); }
    const kind = ['album', 'odeme', 'devir'].includes(form.kind) ? form.kind : 'odeme';
    const note = clean(form.note, 120);
    if (kind === 'album' && toId(form.couple_id)) addAlbumFor(toId(form.couple_id), amount, note);
    else {
      db.addAlbumcu({ kind, label: kind === 'odeme' ? '' : clean(form.label, 80) || ac.KINDS[kind], amount, onDate: isoDate(form.on_date) || today(),
        method: kind === 'odeme' ? (ac.METHODS.includes(form.method) ? form.method : '') : '', note });
    }
    setFlash(req, { message: kind === 'odeme' ? `Ödeme kaydedildi: ${views.tl(amount)}` : `Borç yazıldı: ${views.tl(amount)}`, type: 'success' });
    redirect(res, back);
  });

  router.post('/admin/albumcu/:id', async (req, res, { params }) => {
    const form = await guard(req, res);
    if (!form) return;
    const r = db.getAlbumcu(toId(params.id));
    if (!r) throw new HttpError(404, 'Kayıt bulunamadı');
    const amount = money(form.amount);
    if (!amount) throw new HttpError(400, 'Tutar yazın.');
    db.updateAlbumcu(r.id, { label: r.kind === 'odeme' ? '' : clean(form.label, 80) || r.label, detail: r.detail, amount, onDate: isoDate(form.on_date) || r.on_date,
      method: r.kind === 'odeme' ? (ac.METHODS.includes(form.method) ? form.method : r.method) : '', note: clean(form.note, 120) });
    setFlash(req, { message: 'Kayıt güncellendi.', type: 'success' });
    redirect(res, safeBack(form.back, '/admin/albumcu'));
  });

  router.post('/admin/albumcu/:id/sil', async (req, res, { params }) => {
    const form = await guard(req, res);
    if (!form) return;
    const r = db.getAlbumcu(toId(params.id));
    if (r) db.deleteAlbumcu(r.id);
    setFlash(req, { message: 'Kayıt silindi.', type: 'success' });
    redirect(res, safeBack(form.back, '/admin/albumcu'));
  });

  router.get('/admin/albumcu.csv', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const y = /^\d{4}$/.test(query.get('yil') || '') ? query.get('yil') : '';
    const o = ac.overview(y);
    const lines = ['Tarih;Tür;Açıklama;Detay;Not;Borç;Ödeme;Bakiye'];
    for (const r of o.rows) lines.push([r.on_date.split('-').reverse().join('.'), ac.KINDS[r.kind] + (r.method ? ` (${r.method})` : ''), r.label, r.detail, r.note, r.debt || '', r.paid || '', r.balance].map(csvCell).join(';'));
    lines.push(['', '', 'TOPLAM', '', '', o.debt, o.paid, o.balance].map(csvCell).join(';'));
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="hm4-albumcu${y ? `-${y}` : ''}.csv"`, 'Cache-Control': 'no-store' });
    res.end('\ufeff' + lines.join('\r\n'));
  });
}

module.exports = { register, addAlbumFor };
