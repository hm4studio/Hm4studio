'use strict';
// Albüm tasarımcısı: çiftin albüm seçimi (varsa düzenlenmiş halleriyle) tarayıcıda yapraklara dizilir.
// Fotoğraflar sunucuda işlenmez; taslak (yerleşim, kadraj, ayarlar) çiftin kaydında JSON olarak saklanır.
const db = require('../db');
const demo = require('../demo');
const { getContent } = require('../content');
const { html, json, readJson, readBody, readForm, redirect, sendFile, HttpError } = require('../http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const config = require('../config');
const albumsView = require('../views/albums');
const { requireAdmin, checkCsrf, toId } = require('./guards');
const views = require('../views/designer');
const editorView = require('../views/editor');
const ps = require('../photoshop');
const temizlik = require('../temizlik');
const media = require('../media');
const exif = require('../exif');
const path = require('node:path');

// Çekim zamanı: önce orijinal dosyadan, yoksa ekran boyutundan (çoğunlukla EXIF taşımaz)
const shotOf = (p) => {
  const dir = media.coupleDir(p.couple_id, p.file_key);
  if (p.original_ext === 'jpg') { const v = exif.shotTime(path.join(dir, 'original.jpg')); if (v) return v; }
  return exif.shotTime(path.join(dir, 'display.jpg'));
};

// Dosya adından eşleştirme anahtarları: "DSC01234-Edit.jpg" → ["dsc01234edit", "01234"]
const baseKey = (name) => String(name || '').toLowerCase().replace(/\.[a-z0-9]{2,5}$/, '').replace(/[^a-z0-9]/g, '');
const serialKey = (name) => { const m = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').match(/\d{3,}/g); return m ? m[m.length - 1] : ''; };

// İki dosya adı aynı kare mi (DSC04391.jpg · DSC04391-Düzenle.jpg · 04391.jpg)
function sameShot(x, y) {
  const a = baseKey(x), b = baseKey(y);
  if (!a || !b) return false;
  if (a === b || a.startsWith(b) || b.startsWith(a)) return true;
  const s = serialKey(x);
  return Boolean(s) && s === serialKey(y);
}

// Albüme girecek fotoğraflar (photos) ve sonradan eklenebilecek diğerleri (pool)
function photoSets(couple, set = 'secim') {
  if (set === 'duzenli') {
    return { photos: db.listPhotos(couple.id, 'duzenli').map((e) => ({
      id: e.id, name: e.original_name || `foto-${e.id}`, w: e.w || 3, h: e.h || 2,
      thumb: `/m/${e.id}/thumb?v=${e.rev || 0}.${String(e.file_key || '').slice(0, 8)}`, src: `/m/${e.id}/display?v=${e.rev || 0}.${String(e.file_key || '').slice(0, 8)}`, full: e.original_ext ? `/m/${e.id}/original?v=${e.rev || 0}.${String(e.file_key || '').slice(0, 8)}` : `/m/${e.id}/display?v=${e.rev || 0}.${String(e.file_key || '').slice(0, 8)}`,
      fileId: e.id, edited: true, cover: false, shot: shotOf(e),
    })), pool: [] };
  }
  const favs = db.listFavoritePhotos(couple.id);
  const cover = couple.album_cover_id && !favs.some((p) => p.id === couple.album_cover_id) ? db.getPhoto(couple.album_cover_id) : null;
  const list = cover && cover.couple_id === couple.id ? [cover, ...favs] : favs;
  const edited = db.listPhotos(couple.id, 'duzenli');
  const byBase = new Map(), bySerial = new Map();
  for (const e of edited) {
    const b = baseKey(e.original_name), s = serialKey(e.original_name);
    // aynı karenin birden çok düzenlenmişi varsa en son yüklenen geçerlidir
    if (b && !(byBase.get(b)?.id > e.id)) byBase.set(b, e);
    if (s && !(bySerial.get(s)?.id > e.id)) bySerial.set(s, e);
  }
  const findEdit = (p) => {
    const b = baseKey(p.original_name), s = serialKey(p.original_name);
    if (byBase.has(b)) return byBase.get(b);
    for (const [k, e] of byBase) if (b && (k.startsWith(b) || b.startsWith(k))) return e;
    return s ? bySerial.get(s) : p.kind === 'duzenli' ? p : null;
  };
  const map = (p) => {
    const e = findEdit(p);
    const use = e || p;
    return {
      id: p.id,
      name: p.original_name || `foto-${p.id}`,
      w: use.w || p.w || 3, h: use.h || p.h || 2,
      thumb: `/m/${use.id}/thumb?v=${use.rev || 0}.${String(use.file_key || '').slice(0, 8)}`,
      src: `/m/${use.id}/display?v=${use.rev || 0}.${String(use.file_key || '').slice(0, 8)}`,
      full: use.original_ext ? `/m/${use.id}/original?v=${use.rev || 0}.${String(use.file_key || '').slice(0, 8)}` : `/m/${use.id}/display?v=${use.rev || 0}.${String(use.file_key || '').slice(0, 8)}`,
      fileId: use.id,
      edited: Boolean(e),
      cover: p.id === couple.album_cover_id,
      shot: shotOf(p) || (e ? shotOf(e) : ''),
      note: [p.fav_tag, p.fav_note].filter(Boolean).join(' · '),
    };
  };
  const inList = new Set(list.map((p) => p.id));
  // Değişen kareler: tasarımda eski kare varsa yenisiyle değiştirilsin
  const swaps = Object.fromEntries(db.listSwaps(couple.id).filter((s) => s.new_photo_id).map((s) => [s.old_photo_id, s.new_photo_id]));
  // Bilgisayardan yüklenen, çiftin hiçbir karesine karşılık gelmeyen düzenlenmişler de albümde kullanılabilir
  const all = [...list, ...db.listPhotos(couple.id, 'secim').filter((p) => !inList.has(p.id))];
  const own = edited.filter((e) => findEdit(e)?.id === e.id && !all.some((p) => sameShot(p.original_name, e.original_name))).map(map);
  return { photos: list.map(map), pool: [...all.slice(list.length).map(map), ...own], swaps };
}
const photoList = (couple, set) => photoSets(couple, set).photos;

function register(router) {
  const coupleOr404 = (id) => {
    const c = db.getCouple(toId(id));
    if (!c) throw new HttpError(404, 'Çift bulunamadı');
    return c;
  };

  // Albüm paneli: çift seçilir (düzenlenmiş fotoğrafı olanlar) ya da sıfırdan albüm
  // Editör: bütün çiftlerin fotoğraf işi hangi aşamada, sıradaki adım ne
  router.get('/admin/editor', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
    const counts = {};
    for (const r of db.db.prepare('SELECT couple_id AS id, kind, COUNT(*) AS n FROM photos GROUP BY couple_id, kind').all()) {
      (counts[r.id] ||= { secim: 0, duzenli: 0 })[r.kind === 'duzenli' ? 'duzenli' : 'secim'] += r.n;
    }
    const orders = Object.fromEntries(db.listOrders().map((o) => [o.couple_id, o]));
    const lastShoot = Object.fromEntries(db.db.prepare("SELECT couple_id AS id, MAX(event_date) AS d, (SELECT event_type FROM events x WHERE x.couple_id = e.couple_id AND x.event_date <= ? ORDER BY x.event_date DESC LIMIT 1) AS t FROM events e WHERE event_date <= ? GROUP BY couple_id").all(today, today).map((r) => [r.id, r]));
    const jobs = [];
    for (const c of db.listCouples()) {
      if (c.archived_at || c.delivered_at) continue;
      const n = counts[c.id] || { secim: 0, duzenli: 0 };
      const o = orders[c.id];
      const fav = c.fav_count || 0;
      const shot = lastShoot[c.id];
      let stage = null;
      if (o && o.arrived_at) stage = null;
      else if (o && o.lab_at) stage = 'baski';
      else if (c.album_locked && fav && n.duzenli >= fav) stage = 'album';
      else if (c.album_locked && n.duzenli > 0) stage = 'duzen';
      else if (c.album_locked) stage = 'secildi';
      else if (n.secim > 0) stage = 'secim';
      else if (shot) stage = 'yukle';
      if (!stage) continue;
      jobs.push({ couple: c, stage, secim: n.secim, duzenli: n.duzenli, fav, order: o || {}, date: shot ? shot.d : c.event_date, typeLabel: shot && shot.t });
    }
    const stage = editorView.STAGES.some((s) => s.key === query.get('asama')) ? query.get('asama') : '';
    html(res, editorView.editorPage(getContent(), { jobs, stage, csrf: req.session.csrf, demoAdmin: demo.isDemoAdmin(req), tools: { connected: ps.tokenInfo().has } }));
  });
  // Albümler ekranı (liste) · ?cift= çiftin albümü · ?proje= bağımsız albüm projesi
  router.get('/admin/album', (req, res, { query }) => {
    if (!requireAdmin(req, res)) return;
    const common = { csrf: req.session.csrf, demoAdmin: demo.isDemoAdmin(req) };
    const cid = query.get('cift') ? toId(query.get('cift')) : 0;
    if (cid) {
      const sel = db.getCouple(cid);
      if (!sel) return redirect(res, '/admin/album');
      return html(res, views.designerPage(getContent(), { selected: sel, ...common }));
    }
    const pid = query.get('proje') ? toId(query.get('proje')) : 0;
    if (pid) {
      const pj = db.getProject(pid);
      if (!pj) return redirect(res, '/admin/album');
      return html(res, views.designerPage(getContent(), { project: pj, couples: db.listCouples().map((k) => ({ id: k.id, name: k.name, ref: k.ref_no || '', date: k.event_date || '' })), ...common }));
    }
    html(res, albumsView.albumsPage(getContent(), { items: albumItems(), starters: starterCouples(), ...common }));
  });
  router.get('/admin/ciftler/:id/tasarimci', (req, res, { params }) => {
    if (!requireAdmin(req, res)) return;
    redirect(res, `/admin/album?cift=${toId(params.id)}`);
  });

  router.get('/admin/ciftler/:id/tasarimci.json', (req, res, { params, query }) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    const couple = coupleOr404(params.id);
    let draft = null;
    try { draft = couple.album_draft ? JSON.parse(couple.album_draft) : null; } catch { draft = null; }
    const order = db.getOrder(couple.id);
    const favCount = db.favoriteCount(couple.id);
    const editedCount = db.listPhotos(couple.id, 'duzenli').length;
    const want = query.get('set') || (draft && draft.set) || (favCount ? 'secim' : 'duzenli');
    const set = want === 'duzenli' && editedCount ? 'duzenli' : favCount ? 'secim' : 'duzenli';
    json(res, {
      set, favCount, editedCount,
      couple: { id: couple.id, name: couple.name, locked: Boolean(couple.album_locked), refNo: couple.ref_no || '', design: couple.album_design_state || '' },
      ...photoSets(couple, set),
      draft,
      albumPages: db.listAlbumPages(couple.id).map((p) => ({ id: p.id, name: p.original_name, status: p.status, note: p.note, version: p.version })),
      size: order ? String(order.boyut || '') : '',
      pagesHint: order ? String(order.sayfa || '') : '',
      defaults: albumDefaults(),
    });
  });

  router.post('/admin/ciftler/:id/tasarimci/taslak', async (req, res, { params }) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    const couple = coupleOr404(params.id);
    const body = await readJson(req);
    const draft = body && typeof body === 'object' ? body : null;
    const text = draft ? JSON.stringify(draft) : '';
    if (text.length > 200 * 1024) throw new HttpError(413, 'Taslak çok büyük.');
    db.setAlbumDraft(couple.id, text || null);
    json(res, { ok: true });
  });
  // Değiştir › Bilgisayardan yükle: aynı karenin dosyasıysa o karenin yeni hali olur, değilse yeni fotoğraf olarak eklenir
  router.post('/admin/ciftler/:id/tasarimci/kare', async (req, res, { params }) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    const couple = coupleOr404(params.id);
    media.markUploadActivity();
    const parts = media.splitParts(req, await readBody(req, config.maxUploadBytes));
    const name = decodeURIComponent(String(req.headers['x-filename'] || '')).replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, 160) || 'foto.jpg';
    const set = req.headers['x-set'] === 'duzenli' ? 'duzenli' : 'secim';
    const { photos, pool } = photoSets(couple, set);
    const all = [...photos, ...pool];
    const exact = all.filter((p) => baseKey(p.name) === baseKey(name)), near = exact.length ? exact : all.filter((p) => sameShot(p.name, name));
    const hit = near.find((p) => p.id === Number(req.headers['x-photo'])) || near[0];
    const src = hit && db.getPhoto(hit.fileId);
    if (src) { ps.saveEdited(src, parts); return json(res, { ok: true, id: hit.id }); }
    if (config.demoMode && db.listPhotos(couple.id).length >= config.demoMaxPhotos) throw new HttpError(400, 'Demoda daha fazla fotoğraf yüklenemez.');
    const fileKey = crypto.randomBytes(16).toString('hex');
    media.saveCouplePhoto(couple.id, fileKey, parts);
    const dim = media.jpegSize(parts.display) || {};
    json(res, { ok: true, id: db.addPhoto({ coupleId: couple.id, fileKey, originalName: name, originalExt: parts.originalExt || null, kind: 'duzenli', w: dim.w || null, h: dim.h || null }) });
  });
  registerExtra(router, coupleOr404);
  registerProjects(router);
  // Albümler › Teslim edildi / geri al / temizle
  const albumApi = async (req) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    const b = await readJson(req) || {};
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
    const list = ids.map((id) => db.getCouple(id)).filter(Boolean);
    if (!list.length) throw new HttpError(400, 'Albüm seçilmedi.');
    return { b, list };
  };
  router.post('/admin/album/teslim', async (req, res) => {
    const { b, list } = await albumApi(req);
    list.forEach((c) => db.setAlbumDone(c.id, b.on !== false));
    json(res, { ok: true, n: list.length });
  });
  router.post('/admin/album/alan', async (req, res) => {
    const { list } = await albumApi(req);
    json(res, { ok: true, list: list.map((c) => ({ id: c.id, name: c.name, ...temizlik.info(c) })) });
  });
  router.post('/admin/album/temizle', async (req, res) => {
    const { b, list } = await albumApi(req);
    if (list.some((c) => !c.album_done_at)) throw new HttpError(409, 'Yalnızca teslim edilen albümler temizlenebilir.');
    if (!config.demoMode && !(b.sifre && require('../auth').verifyPassword(String(b.sifre), db.adminHash(req.session.userId)))) {
      await new Promise((r) => { setTimeout(r, 800); });
      throw new HttpError(403, 'Admin şifresi yanlış; hiçbir şey silinmedi.');
    }
    if (!['hafif', 'hepsi'].includes(b.ne)) throw new HttpError(400, 'Neyin silineceğini seçin.');
    let freed = 0;
    for (const c of list) freed += b.ne === 'hepsi' ? temizlik.full(c) : temizlik.light(c);
    json(res, { ok: true, n: list.length, freed });
  });
  router.post('/admin/album/varsayilan', async (req, res) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    const v = cleanDefaults(await readJson(req) || {});
    if (Object.keys(v).length < 5) throw new HttpError(400, 'Ayarlar okunamadı.');
    db.setSetting(DEF_KEY, JSON.stringify(v));
    json(res, { ok: true, defaults: v });
  });
}

// Tasarımcıdan aktarılmış ama artık karşılığı olmayan yaprakları sil ("Yaprak 07.jpg" gibi adlarla)
function registerExtra(router, coupleOr404) {
  router.post('/admin/ciftler/:id/tasarimci/sayfa-sil', async (req, res, { params }) => {
    if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli');
    checkCsrf(req);
    const couple = coupleOr404(params.id);
    const body = await readJson(req);
    const names = Array.isArray(body.names) ? body.names.filter((n) => /^Yaprak \d{2,3}\.jpg$/.test(String(n))).slice(0, 200) : [];
    let n = 0;
    for (const name of names) {
      const page = db.albumPageByName(couple.id, name);
      if (page) { db.deleteAlbumPage(page.id); media.removeCouplePhoto(couple.id, page.file_key); n++; }
    }
    json(res, { ok: true, deleted: n });
  });
}


// ── Stüdyo varsayılanı: yeni albümler bu tasarımcı ayarlarıyla başlar ──
const DEF_KEY = 'album_designer_defaults';
const DEF_NUM = { pw: [5, 100], ph: [5, 100], leaves: [1, 200], gapPx: [0, 400], cut: [0, 30], safe: [0, 60], foldM: [0, 60] };
const DEF_SEL = { perPage: ['mix', '3', '4'], sortMode: ['time', 'name', 'color'], dpi: ['150', '200', '250', '300'] };
function albumDefaults() { try { const v = JSON.parse(db.getSetting(DEF_KEY) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } }
function cleanDefaults(b) {
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(DEF_NUM)) { const n = Number(String(b[k] ?? '').replace(',', '.')); if (Number.isFinite(n) && n >= lo && n <= hi) out[k] = String(n); }
  for (const [k, ok] of Object.entries(DEF_SEL)) if (ok.includes(String(b[k]))) out[k] = String(b[k]);
  if (b.fullBleed !== undefined) out.fullBleed = Boolean(b.fullBleed);
  return out;
}

// ── Albümler ekranı ──
const parseDraft = (t) => { try { return t ? JSON.parse(t) : null; } catch { return null; } };
function draftInfo(d) {
  const pages = d && Array.isArray(d.pages) ? d.pages.filter((l) => Array.isArray(l) && l.length) : [];
  const first = pages[0] || [];
  const cfg = (d && d.cfg) || {};
  const size = cfg.pw && cfg.ph ? `${cfg.pw}×${cfg.ph}` : '';
  const planned = Math.max(pages.length, parseInt(cfg.leaves, 10) || 0);
  return { leaves: pages.length, planned, sheet: d && Number.isInteger(d.sheet) ? d.sheet + 1 : 1, size, cover: (first.length > 1 ? first : pages.flat()).slice(0, 2) };
}
function coupleStatus(c, info) {
  if (c.album_done_at) return ['tamam', 'Teslim edildi'];
  if (c.arrived_at) return ['geldi', 'Albüm geldi'];
  if (c.lab_at) return ['baski', 'Baskıda'];
  if (c.album_design_state === 'onaylandi') return ['ok', 'Onaylandı'];
  if (c.album_design_state === 'degisiklik') return ['duz', 'Düzeltme istendi'];
  if (c.album_design_state === 'hazir') return ['onay', 'Çift onayında'];
  if (info.leaves) return ['yarim', 'Yarım'];
  return ['yok', 'Başlanmadı'];
}
function albumItems() {
  const items = [];
  for (const c of db.listAlbumCouples()) {
    if (c.album_done_at && !c.photo_n) continue; // dosyaları tamamen silinmiş: iş listesinde yeri yok
    const d = parseDraft(c.album_draft), info = draftInfo(d);
    const [st, label] = coupleStatus(c, info);
    const note = st === 'duz' ? (c.change_pages ? `${c.change_pages} yaprakta not var` : 'Çift değişiklik istedi')
      : st === 'onay' ? 'Çiftin incelemesinde' : st === 'ok' ? 'Baskıya hazır' : st === 'baski' ? 'Tedarikçide'
      : st === 'geldi' ? 'Teslimi bekliyor' : st === 'tamam' ? 'Müşteride' : st === 'yarim' ? `Kaldığınız yaprak: ${info.sheet}`
      : c.fav_count ? `${c.fav_count} fotoğraf seçildi` : `${c.edited_count} düzenlenmiş fotoğraf`;
    const ch = parseDraft(c.album_choice);
    items.push({
      kind: 'cift', id: c.id, name: c.name, ref: c.ref_no || '', href: `/admin/album?cift=${c.id}`,
      choice: ch && ch.model ? [ch.model, ch.renk, ch.boy].filter(Boolean).join(' · ') : '',
      st, label, note, size: info.size || String(c.boyut || ''), leaves: info.leaves, planned: info.planned,
      at: c.album_done_at || c.album_draft_at || c.album_design_at || '', cover: info.cover.map((id) => `/m/${id}/thumb`),
    });
  }
  for (const j of db.listProjects()) {
    const info = draftInfo(parseDraft(j.draft));
    items.push({
      kind: 'proje', id: j.id, name: j.name, ref: '', href: `/admin/album?proje=${j.id}`,
      st: info.leaves ? 'yarim' : 'yok', label: info.leaves ? 'Yarım' : 'Başlanmadı',
      note: info.leaves ? `Kaldığınız yaprak: ${info.sheet}` : `${j.photo_count} fotoğraf`,
      size: info.size || j.size, leaves: info.leaves, planned: info.planned, photos: j.photo_count,
      at: j.draft_at || j.created_at, cover: info.cover.map((id) => `/admin/projeler/${j.id}/f/${id}/thumb`),
    });
  }
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
// "Yeni albüm · Çiftten başla": seçimi biten (kilitli) ya da düzenlenmiş fotoğrafı olan, henüz taslağı olmayan çiftler
function starterCouples() {
  return db.listAlbumCouples().filter((c) => !c.album_draft && !c.album_design_state && !c.arrived_at)
    .map((c) => ({ id: c.id, name: c.name, n: c.fav_count || c.edited_count, what: c.fav_count ? 'seçim' : 'düzenlenmiş' }));
}

// ── Bağımsız albüm projeleri ──
const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 80);
function registerProjects(router) {
  const admin = (req) => { if (req.session?.kind !== 'admin') throw new HttpError(401, 'Oturum gerekli'); };
  const projectOr404 = (id) => { const p = db.getProject(toId(id)); if (!p) throw new HttpError(404, 'Proje bulunamadı'); return p; };
  const photoJson = (j, p) => {
    const u = (v) => `/admin/projeler/${j.id}/f/${p.id}/${v}?v=${String(p.file_key).slice(0, 8)}`;
    return { id: p.id, name: p.name || `foto-${p.id}`, w: p.w || 3, h: p.h || 2, thumb: u('thumb'), src: u('display'), full: u('display'), fileId: p.id, edited: false, cover: false, shot: p.shot || '', proj: true };
  };

  router.post('/admin/projeler', async (req, res) => {
    admin(req); checkCsrf(req);
    const body = await readJson(req);
    const name = cleanName(body.name);
    if (!name) throw new HttpError(400, 'Projeye bir ad verin.');
    const id = db.addProject(name, cleanName(body.size));
    json(res, { ok: true, id, url: `/admin/album?proje=${id}` });
  });

  router.get('/admin/projeler/:id/tasarimci.json', (req, res, { params }) => {
    admin(req);
    const j = projectOr404(params.id);
    const m = String(j.size || '').match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/i);
    json(res, {
      set: 'proje', favCount: 0, editedCount: 0,
      couple: { id: null, name: j.name, locked: false, refNo: '' },
      photos: db.listProjectPhotos(j.id).map((p) => photoJson(j, p)), pool: [],
      draft: parseDraft(j.draft), albumPages: [], size: m ? `${m[1]}x${m[2]}` : '', pagesHint: '', defaults: albumDefaults(),
    });
  });

  router.post('/admin/projeler/:id/tasarimci/taslak', async (req, res, { params }) => {
    admin(req); checkCsrf(req);
    const j = projectOr404(params.id);
    const body = await readJson(req);
    const text = body && typeof body === 'object' ? JSON.stringify({ ...body, set: 'proje' }) : '';
    if (text.length > 200 * 1024) throw new HttpError(413, 'Taslak çok büyük.');
    db.setProjectDraft(j.id, text || null);
    json(res, { ok: true });
  });

  router.post('/admin/projeler/:id/fotograf', async (req, res, { params }) => {
    admin(req); checkCsrf(req);
    const j = projectOr404(params.id);
    if (config.demoMode && db.listProjectPhotos(j.id).length >= config.demoMaxPhotos) throw new HttpError(400, 'Demoda bir projeye daha fazla fotoğraf eklenemez.');
    media.markUploadActivity();
    const uploadKey = /^[a-f0-9]{32}$/.test(String(req.headers['x-upload-key'] || '')) ? String(req.headers['x-upload-key']) : null;
    const seen = uploadKey && db.projectPhotoByUploadKey(j.id, uploadKey);
    if (seen) { req.resume(); return json(res, { ok: true, photo: photoJson(j, db.getProjectPhoto(seen.id)), again: true }); }
    const body = await readBody(req, config.maxUploadBytes);
    const parts = media.splitParts(req, body);
    const fileKey = crypto.randomBytes(16).toString('hex');
    media.saveProjectPhoto(j.id, fileKey, parts);
    const dim = media.jpegSize(parts.display) || {};
    const name = cleanName(decodeURIComponent(String(req.headers['x-filename'] || ''))).slice(0, 160);
    const shot = /^\d{4}[:-]\d{2}[:-]\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(String(req.headers['x-shot'] || '')) ? String(req.headers['x-shot']) : '';
    const id = db.addProjectPhoto({ projectId: j.id, fileKey, name, w: dim.w, h: dim.h, shot, uploadKey });
    json(res, { ok: true, photo: photoJson(j, db.getProjectPhoto(id)) });
  });

  router.get('/admin/projeler/:id/f/:pid/:variant', (req, res, { params, query }) => {
    admin(req);
    const p = db.getProjectPhoto(toId(params.pid));
    if (!p || p.project_id !== toId(params.id)) throw new HttpError(404, 'Bulunamadı');
    const file = params.variant === 'thumb' ? 'thumb.jpg' : params.variant === 'display' ? 'display.jpg' : null;
    const dir = media.projectDir(p.project_id, p.file_key);
    if (!file || !fs.existsSync(path.join(dir, file))) throw new HttpError(404, 'Bulunamadı');
    sendFile(req, res, dir, file, { cache: query.get('v') === String(p.file_key).slice(0, 8) ? 'private, max-age=604800' : 'private, no-cache' });
  });

  router.post('/admin/projeler/:id/ad', async (req, res, { params }) => {
    admin(req); checkCsrf(req);
    const j = projectOr404(params.id);
    const name = cleanName((await readJson(req)).name);
    if (!name) throw new HttpError(400, 'Ad boş olamaz.');
    db.renameProject(j.id, name);
    json(res, { ok: true, name });
  });

  // Bağımsız projeyi bir çiftin albümüne taşı: proje fotoğrafları çiftin fotoğraflarıyla dosya adından eşleştirilir
  router.post('/admin/projeler/:id/bagla', async (req, res, { params }) => {
    admin(req); checkCsrf(req);
    const j = projectOr404(params.id);
    const b = await readJson(req);
    const couple = db.getCouple(toId(b.cift));
    if (!couple) throw new HttpError(400, 'Çift bulunamadı.');
    const d = parseDraft(j.draft);
    if (!d || !Array.isArray(d.pages) || !d.pages.some((l) => Array.isArray(l) && l.length)) throw new HttpError(400, 'Projede yerleştirilmiş yaprak yok.');
    if (couple.album_draft && !b.ustune) return json(res, { ok: false, needConfirm: true, message: `${couple.name} için başlanmış bir albüm taslağı var. Üzerine yazılsın mı?` });
    const key = (n) => String(n || '').toLowerCase().replace(/\.[a-z0-9]{2,5}$/, '').replace(/[^a-z0-9]/g, '');
    const ser = (n) => { const m = String(n || '').replace(/\.[a-z0-9]{2,5}$/i, '').match(/\d{3,}/g); return m ? m[m.length - 1] : ''; };
    const used = [...new Set(d.pages.flat())];
    const pph = new Map(db.listProjectPhotos(j.id).map((p) => [p.id, p]));
    // Hangi küme (albüm seçimi ya da tüm düzenlenmişler) daha çok eşleşiyorsa o
    let best = null;
    for (const set of ['secim', 'duzenli']) {
      const list = photoList(couple, set);
      const byK = new Map(); const byS = new Map();
      list.forEach((p) => { const k = key(p.name), s2 = ser(p.name); if (k && !byK.has(k)) byK.set(k, p.id); if (s2 && !byS.has(s2)) byS.set(s2, p.id); });
      const map = new Map(); const miss = [];
      for (const id of used) {
        const pp = pph.get(id);
        const hit = pp && (byK.get(key(pp.name)) || (ser(pp.name) && byS.get(ser(pp.name))));
        if (hit) map.set(id, hit); else miss.push(pp ? pp.name : `#${id}`);
      }
      if (!best || map.size > best.map.size) best = { set, map, miss };
    }
    if (!best.map.size) throw new HttpError(400, `Projedeki fotoğraflar ${couple.name} çiftinin fotoğraflarıyla eşleşmedi. Dosya adları aynı olmalı (ör. DSC04412).`);
    const pages = d.pages.map((l) => (Array.isArray(l) ? l.map((id) => best.map.get(id)).filter(Boolean) : []));
    const crop = {};
    Object.entries(d.crop || {}).forEach(([k, v]) => { const n = best.map.get(Number(k)); if (n) crop[n] = v; });
    db.setAlbumDraft(couple.id, JSON.stringify({ ...d, set: best.set, pages, crop, sent: undefined, sentV: 2 }));
    const all = !best.miss.length;
    if (all) { db.deleteProject(j.id); media.removeProjectFolder(j.id); }
    json(res, { ok: true, url: `/admin/album?cift=${couple.id}`, moved: best.map.size, miss: best.miss.slice(0, 20), missCount: best.miss.length, deleted: all });
  });

  router.post('/admin/projeler/:id/sil', async (req, res, { params }) => {
    if (!requireAdmin(req, res)) return;
    const form = await readForm(req);
    checkCsrf(req, form.csrf);
    const j = projectOr404(params.id);
    db.deleteProject(j.id);
    media.removeProjectFolder(j.id);
    redirect(res, '/admin/album');
  });
}

module.exports = { register, photoList };
