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
  if (!c.album_design_state || !c.album_choice) return false;
  // Tasarımdan sonra seçildiyse sipariş onaya gidene kadar değiştirilebilir
  const at = Date.parse((choiceOf(c) || {}).at || '') || 0;
  const design = Date.parse(`${String(c.album_design_at || '').replace(' ', 'T')}Z`) || 0;
  return !(at > design);
}
// Stüdyo isteyebilir mi: model seçilmemiş ve sipariş hâlâ açık (fotoğraf seçimi bitmemiş olsa da)
function askable(c, order = db.getOrder(c.id)) {
  return !(c.album_choice || c.delivered_at || c.archived_at || c.album_done_at || orderClosed(order)) && hasCatalog();
}
// Seçmesi beklenen ama seçmemiş çift (fotoğraf seçimi bitti, tasarım başladı ya da stüdyo istedi)
function missing(c, order = db.getOrder(c.id)) {
  return Boolean(c.album_locked || c.album_design_state || c.model_ask_at) && askable(c, order);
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
  }).map((c) => ({ couple: c, push: push.has(c.id), why: c.album_design_state === 'onaylandi' ? 'Tasarım onaylandı, model yok' : c.album_design_state ? 'Tasarım gönderildi, model yok' : c.album_locked ? 'Fotoğraf seçimi tamam' : 'Fotoğraf seçimi sürüyor' }));
}

module.exports = { choiceOf, orderClosed, locked, askable, missing, wanted, rows };
