'use strict';
// Kare değişimi: fotoğrafçı seçimdeki bir kare için (göz kapalı, bulanık…) yenisini ister.
// Kare seçimden çıkar, seçim kilitliyse açılır; çift aynı anın diğer karelerinden birini seçince yer değiştirir.
// Bekleyen değişim kalmayınca seçim kendiliğinden yeniden kilitlenir ve fotoğrafçıya haber gider.
const db = require('./db');

const REASONS = ['Gözler kapalı', 'Bulanık / net değil', 'Baskıya uygun değil', 'Diğer'];
const push = () => require('./push');
const notify = (...a) => { try { require('./activity').notify(...a); } catch { /* bildirim önemli değil */ } };

function request(couple, photo, reason, note) {
  if (!db.listFavoritePhotos(couple.id).some((p) => p.id === photo.id)) throw Object.assign(new Error('Bu kare çiftin seçiminde değil.'), { status: 409 });
  if (db.swapByOld(couple.id, photo.id)) return;
  db.addSwap({ coupleId: couple.id, oldId: photo.id, reason: REASONS.includes(reason) ? reason : 'Diğer', note: String(note || '').replace(/\s+/g, ' ').trim().slice(0, 300), wasLocked: couple.album_locked });
  db.setFavorite(couple.id, photo.id, false);
  if (couple.album_locked) db.setAlbumLocked(couple.id, false);
  const n = db.pendingSwaps(couple.id).length;
  try { push().toCouple(couple.id, { title: 'Fotoğrafçınızdan rica', body: `${n} kare için yeni seçim yapmanızı rica ediyoruz. Aynı anın diğer karelerinden birini seçebilirsiniz.`, url: '/panel', tag: 'kare-degisim' }).catch(() => {}); } catch { /* yok */ }
}

// Çift henüz seçmediyse isteği geri al: eski kare seçime döner
function cancel(couple, swap) {
  if (swap.new_photo_id) return false;
  db.deleteSwap(swap.id);
  db.setFavorite(couple.id, swap.old_photo_id, true);
  relockIfDone(couple, swap.was_locked);
  return true;
}

function relockIfDone(couple, wasLocked) {
  if (db.pendingSwaps(couple.id).length) return false;
  const c = db.getCouple(couple.id);
  if ((wasLocked || db.listSwaps(couple.id).some((s) => s.was_locked)) && !c.album_locked && db.favoriteCount(c.id) >= c.album_limit) { db.setAlbumLocked(c.id, true); return true; }
  return false;
}

// Çift yeni kareyi seçti (değişim ekranından ya da normal kalple)
function fill(couple, swap, newId) {
  if (!db.fillSwap(swap.id, newId)) return false;
  if (!db.pendingSwaps(couple.id).length) {
    const done = db.listSwaps(couple.id).filter((s) => s.new_photo_id).length;
    relockIfDone(couple, swap.was_locked);
    notify('secim', { coupleId: couple.id, title: 'Kare değişimi tamamlandı', text: `${couple.name} ${done} kareyi değiştirdi`, url: `/admin/ciftler/${couple.id}?g=yeni#secim`, tag: `swap-${couple.id}` });
  }
  return true;
}

// Kalple eklenen kare: bekleyen en eski değişime bağlanır; çıkarılan kare değişimi yeniden bekletir
function onFavorite(couple, photoId, on) {
  if (on) { const p = db.pendingSwaps(couple.id)[0]; if (p) fill(couple, p, photoId); }
  else db.unfillSwapByNew(couple.id, photoId);
}

// Aynı anın diğer kareleri: aynı galeride çekim sırasına göre eski karenin öncesi ve sonrası
function neighbors(couple, swap, span = 8) {
  const old = db.getPhoto(swap.old_photo_id);
  if (!old) return [];
  const blocked = new Set(db.pendingSwaps(couple.id).map((s) => s.old_photo_id));
  const all = db.listPhotos(couple.id, 'secim').filter((p) => (old.gallery_id ? p.gallery_id === old.gallery_id : true));
  const i = all.findIndex((p) => p.id === old.id);
  if (i < 0) return [];
  const pick = [];
  for (let d = 1; pick.length < span * 2 && (i - d >= 0 || i + d < all.length); d++) {
    for (const j of [i - d, i + d]) {
      const p = all[j];
      if (p && !p.is_fav && !blocked.has(p.id)) pick.push({ ...p, dist: j - i });
    }
  }
  return pick.slice(0, span * 2).sort((a, b) => a.dist - b.dist);
}

module.exports = { REASONS, request, cancel, fill, onFavorite, neighbors, relockIfDone };
