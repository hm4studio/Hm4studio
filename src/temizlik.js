'use strict';
// Biten albümlerin sunucudaki dosyalarını temizleme. Çift kartı, ödemeler, sipariş ve seçim listesi her zaman kalır; videolara dokunulmaz.
//  hafif: seçilmeyen kareler + seçim karelerinin büyük dosyası (düzenlenmişlerin büyüğü yalnızca çift indirdiyse) silinir; çiftin paneli çalışmaya devam eder
//  hepsi: bütün fotoğraflar ve albüm tasarımı silinir
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const media = require('./media');
const appt = require('./appointments');

const q = (sql) => db.db.prepare(sql);
const downloaded = (id) => Boolean(q("SELECT 1 FROM orig_purge WHERE couple_id = ? AND kind = 'duzenli'").get(id));
const sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };

function lightPlan(c) {
  const keep = new Set(db.listFavoritePhotos(c.id).map((p) => p.id));
  if (c.album_cover_id) keep.add(c.album_cover_id);
  try { const d = JSON.parse(c.album_draft || 'null'); (d && Array.isArray(d.pages) ? d.pages.flat() : []).forEach((id) => keep.add(id)); } catch { /* taslak yok */ }
  const all = db.listPhotos(c.id);
  const secim = all.filter((p) => p.kind === 'secim');
  // hiç seçim yoksa hangi karenin gereksiz olduğu bilinmez: fotoğraf silinmez
  const drop = keep.size ? secim.filter((p) => !keep.has(p.id)) : [];
  const dropIds = new Set(drop.map((p) => p.id)), dl = downloaded(c.id);
  const originals = all.filter((p) => p.original_ext && !dropIds.has(p.id) && (p.kind !== 'duzenli' || dl))
    .map((p) => ({ id: p.id, file: path.join(media.coupleDir(c.id, p.file_key), `original.${p.original_ext}`) }));
  return { drop, originals };
}
function info(c) {
  const p = lightPlan(c);
  return { light: media.photosSize(c.id, p.drop) + p.originals.reduce((t, o) => t + sizeOf(o.file), 0), all: media.coupleUsage(c.id).photos, drop: p.drop.length, downloaded: downloaded(c.id), edited: db.listPhotos(c.id, 'duzenli').length };
}
function light(c) {
  const p = lightPlan(c);
  let freed = media.photosSize(c.id, p.drop);
  media.removePhotoDirs(c.id, p.drop);
  p.drop.forEach((x) => db.deletePhoto(x.id));
  for (const o of p.originals) { freed += sizeOf(o.file); fs.rmSync(o.file, { force: true }); q('UPDATE photos SET original_ext = NULL WHERE id = ?').run(o.id); }
  return freed;
}
function full(c) {
  const favs = db.listFavoritePhotos(c.id);
  const prev = c.archived_selection ? c.archived_selection.split('\n').filter(Boolean) : [];
  const freed = media.coupleUsage(c.id).photos;
  const n = db.listPhotos(c.id).length;
  media.clearCoupleFiles(c.id, false);
  db.archiveCoupleFiles(c.id, { selection: [...prev, ...appt.selectionNames(favs)].join('\n'), photoCount: n, withVideos: false });
  q('DELETE FROM album_pages WHERE couple_id = ?').run(c.id);
  q('UPDATE couples SET album_draft = NULL WHERE id = ?').run(c.id);
  return freed;
}
module.exports = { info, light, full };
