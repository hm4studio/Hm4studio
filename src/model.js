'use strict';
// Albüm modeli seçimi: kim seçmedi, çiftin panelinde ne zaman istenir, seçim ne zaman kilitlenir.
const db = require('./db');

const choiceOf = (c) => { try { return JSON.parse(c.album_choice || 'null'); } catch { return null; } };
const hasCatalog = () => { try { return require('./katalog').forCouples().length > 0; } catch { return false; } };
// Sipariş çiftin onayına gittiyse ya da onaylandıysa seçim kapalıdır
const orderClosed = (o) => Boolean(o && ['onay', 'onaylandi'].includes(o.state));

// Seçilmiş model tasarımla birlikte kilitlenir; hiç seçilmemişse sipariş onaya gidene kadar seçilebilir
function locked(c) {
  if (orderClosed(db.getOrder(c.id))) return true;
  return Boolean(c.album_design_state && c.album_choice);
}
// Seçmesi beklenen ama seçmemiş çift (fotoğraf seçimi bitti ya da tasarım başladı)
function missing(c, order = db.getOrder(c.id)) {
  if (c.album_choice || c.delivered_at || c.archived_at) return false;
  if (!c.album_locked && !c.album_design_state) return false;
  if (orderClosed(order)) return false;
  return hasCatalog();
}
// Çiftin ana sayfasında istenir mi: tasarım başlamadıysa kendiliğinden, başladıysa stüdyo bildirim gönderince
const wanted = (c) => missing(c) && ((!c.album_design_state && !c.delivery_only) || Boolean(c.model_ask_at));

// Listelerde ve çift kartında: model seçmeyenler
function rows(couples) {
  if (!hasCatalog()) return [];
  const push = db.couplesWithPush();
  const orders = new Map(db.listOrders().map((o) => [o.couple_id, o]));
  return couples.filter((c) => {
    const o = orders.get(c.id);
    return missing(c, o) && !(o && o.model && o.renk && o.boyut); // siparişe elle yazılmışsa seçilmiş sayılır
  }).map((c) => ({ couple: c, push: push.has(c.id), why: c.album_design_state === 'onaylandi' ? 'Tasarım onaylandı, model yok' : c.album_design_state ? 'Tasarım gönderildi, model yok' : 'Fotoğraf seçimi tamam' }));
}

module.exports = { choiceOf, orderClosed, locked, missing, wanted, rows };
