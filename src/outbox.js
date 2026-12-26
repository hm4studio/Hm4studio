'use strict';
// WhatsApp API (n8n + Meta) bağlı değilken: panelde "Gönderilecek mesajlar" listesi.
// Otomasyonun göndereceği her mesaj burada hazır metniyle durur; "Gönder" ofis WhatsApp'ında açar,
// gönderildi olarak işaretlenince listeden düşer. Kurallar otomatik gönderimle aynıdır (aynı anahtarlar).
const db = require('./db');
const wa = require('./whatsapp');
const events = require('./events');
const { getContent } = require('./content');
const { today, daysBetween, addDays } = require('./jobs');
const { dueReminders } = require('./routes/api');

const LABELS = {
  sozlesme: 'Sözleşme onaya sunuldu', sozlesmeOnay: 'Sözleşme onaylandı', gorevYarin: 'Yarınki görevler', gorevYeni: 'Yeni görev verildi', kapora: 'Kapora hatırlatma', fotograflar: 'Seçim fotoğrafları hazır', teslim: 'Teslim edildi',
  plan: 'Çekim planı hatırlatması', yorum: 'Yorum isteği', gorev: 'Ekip görevi', ekip: 'Ekip hatırlatması',
  indirildi: 'Fotoğraflar indirildi', albumTasarim: 'Albüm tasarımı hazır', karedegisim: 'Kare değişimi istendi', albumRevize: 'Albüm değişiklikleri yapıldı', albumSiparis: 'Albüm siparişi onayı', yildonumu: 'Yıl dönümü kutlaması',
};
const KEY_RE = /^(sozlesme|sozlesmeonay|kapora|gorevyarin|gorevyeni|fotograflar|teslim|plan|yorum|gorev|ekiphat|albumtasarim|albumsiparis|yildonumu|indirildi|secimdurdu):\d+(:[\w-]+)*$/;

// Yıl dönümü için esas tarih: "Düğün" etkinliği, yoksa çiftin ana tarihi
function anniversaryBase(c) {
  const evs = db.listEvents(c.id).filter((e) => e.event_date);
  const w = evs.find((e) => /düğün|dugun|nikah|nikâh/i.test(e.event_type || ''));
  return (w || evs.find((e) => e.event_date === c.event_date) || {}).event_date || null;
}

// Çifte panelde bir iş düştüğünü haber veren mesajlar: telefon bildirimi kapalıysa WhatsApp izni olmasa da elle gönderilebilir
const PANEL_NEWS = new Set(['sozlesme', 'fotograflar', 'albumTasarim', 'albumRevize', 'albumSiparis', 'teslim', 'karedegisim']);

function list({ onlyNoPush = false } = {}) {
  const t = today();
  const withPush = db.couplesWithPush();
  const last = getContent().stages.length - 1;
  const recent = (d, n) => Boolean(d) && daysBetween(String(d).slice(0, 10), t) <= n; // eski işler listeyi doldurmasın
  const items = [];
  let gate = null; // çift döngüsünde: { opt, noPush }
  const add = (type, key, couple, phone, tpl, vars, to, extra = []) => {
    if (db.wasNotified(key)) return;
    let noPush = false;
    if (gate) {
      noPush = gate.noPush && PANEL_NEWS.has(type);
      if (!gate.opt && !noPush) return; // WhatsApp izni yok: yalnızca bildirimi kapalı çifte panel haberleri
      if (onlyNoPush && !noPush) return;
    } else if (onlyNoPush) return;
    items.push({ type, keys: [key, ...extra], couple, phone, tpl, vars, to, noPush });
  };
  const before = Number(require('./content').getWhatsapp().kurallar?.hatirlatmaGunOnce) || 3;

  for (const c of db.listCouples()) {
    const opt = events.canMessage(c);
    const noPush = Boolean(c.phone) && !withPush.has(c.id);
    if (!opt && !noPush) continue;
    gate = { opt, noPush };
    const who = { id: c.id, name: c.name };
    const link = wa.panelLink();
    const k = db.activeContract(c.id);
    if (k && !k.signed_at && recent(k.sent_at, 7)) add('sozlesme', `sozlesme:${c.id}:${k.id}`, who, c.phone, 'sozlesme', { ad: c.name, link });
    if (c.deposit_promise > 0 && c.deposit_promise_on && c.deposit_promise_on <= t && daysBetween(c.deposit_promise_on, t) <= 5) {
      const ev = db.listEvents(c.id).map((e) => e.event_date).filter(Boolean).sort()[0];
      add('kapora', `kapora:${c.id}:${c.deposit_promise_on.replace(/-/g, '')}`, who, c.phone, 'kapora', { ad: c.name, tutar: `${Number(c.deposit_promise).toLocaleString('tr-TR')} ₺`, tarih: ev ? require('./views/panel').formatDate(ev) : 'çekim' });
    }
    if (k && k.signed_at && recent(k.signed_at, 7)) add('sozlesmeOnay', `sozlesmeonay:${c.id}:${k.id}`, who, c.phone, 'sozlesmeOnay', { ad: c.name, link });
    const sel = db.listPhotos(c.id, 'secim');
    const firstUp = sel.map((p) => p.uploaded_on).filter(Boolean).sort()[0];
    if (sel.length && !c.album_locked && recent(firstUp, 7)) add('fotograflar', `fotograflar:${c.id}`, who, c.phone, 'fotograflar', { ad: c.name, link });
    if (c.album_design_state === 'hazir' && recent(c.album_design_at, 7)) {
      const rev = c.album_design_round > 1 && db.revisedAlbumPages(c.id).length;
      add(rev ? 'albumRevize' : 'albumTasarim', `albumtasarim:${c.id}:${c.album_design_round}`, who, c.phone, rev ? 'albumRevize' : 'albumTasarim', { ad: c.name, link: `${link}` });
    }
    {
      const pend = db.pendingSwaps(c.id);
      if (pend.length && recent(pend[pend.length - 1].created_at, 7)) add('karedegisim', `karedegisim:${c.id}:${pend[pend.length - 1].id}`, who, c.phone, 'karedegisim', { ad: c.name, sayi: String(pend.length), link: `${link}` });
    }
    const ao = c.album_design_state ? db.getOrder(c.id) : null;
    if (ao && ao.state === 'onay' && recent(ao.sent_at, 7)) add('albumSiparis', `albumsiparis:${c.id}:${ao.round}`, who, c.phone, 'albumSiparis', { ad: c.name, link });
    // Yıl dönümü: düğün tarihinden her yıl sonra, o günden itibaren bir hafta listede kalır
    const wedding = anniversaryBase(c);
    if (wedding) {
      const years = Number(t.slice(0, 4)) - Number(wedding.slice(0, 4));
      const day = `${t.slice(0, 4)}${wedding.slice(4) === '-02-29' ? '-02-28' : wedding.slice(4)}`;
      const late = daysBetween(day, t);
      if (years >= 1 && late >= 0 && late <= (Number(require('./content').getWhatsapp().kurallar?.yildonumuGunSonra) || 7)) {
        add('yildonumu', `yildonumu:${c.id}:${years}`, who, c.phone, 'yildonumu', { ad: c.name, yil: years, link: `${require('./config').siteUrl}/talep` });
      }
    }
    for (const r of Object.values(require('./purge').statusFor(c))) {
      if (r.due_on && !r.done_at && recent(r.downloaded_at, 3)) add('indirildi', `indirildi:${c.id}:${r.kind}:${r.due_on.replace(/-/g, '')}`, who, c.phone, 'indirildi', { ad: c.name, tarih: r.dueText });
    }
    if (c.stage >= last && recent(c.stage_changed_at, 7)) add('teslim', `teslim:${c.id}`, who, c.phone, db.videoCount(c.id) > 0 ? 'teslimVideo' : 'teslim', { ad: c.name, link });
  }

  gate = null;

  // Ekip görevi (önümüzdeki 60 gündeki etkinlikler; görev verildiğinde bir kez)
  for (const ev of db.eventsBetween(t, addDays(t, 60))) {
    for (const m of db.eventMembers(ev.id)) {
      if (!m.phone || !m.active || !m.wa_optin) continue;
      // Çekim yakınsa görev mesajı hatırlatmanın yerine de geçer (aynı kişiye iki mesaj gitmesin)
      const soon = daysBetween(t, ev.event_date) <= before ? [`ekiphat:${ev.id}:${m.id}:${ev.event_date}`] : [];
      add('gorev', `gorev:${ev.id}:${m.id}:${ev.event_date}`, { id: ev.couple_id, name: ev.couple_name }, m.phone, 'gorev', wa.taskVars(m, ev, ev.couple_name), m.name, soon);
    }
  }

  // Görevler sayfasında birine görev verilince: o kişiye bildirim (3 gün listede kalır)
  for (const x of db.openTasks().filter((x) => x.member_id && x.member_phone && x.member_active && x.member_optin && recent(x.created_at, 3))) {
    const tarih = new Date(`${x.due_date}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
    add('gorevYeni', `gorevyeni:${x.id}`, { id: x.couple_id || 0, name: x.member_name }, x.member_phone, 'gorevYeni', { ad: x.member_name.split(' ')[0], gorev: x.title, tarih }, x.member_name);
  }

  // Akşam 18:00'den sonra: ekip üyesine yarınki görev listesi
  if (require('./reminders').nowHm() >= '18:00') {
    const tm = addDays(t, 1);
    const byMember = new Map();
    for (const x of db.openTasks().filter((x) => x.due_date === tm && x.member_id && x.member_phone && x.member_active && x.member_optin)) {
      byMember.set(x.member_id, [...(byMember.get(x.member_id) || []), x]);
    }
    for (const [mid, list] of byMember) {
      add('gorevYarin', `gorevyarin:${mid}:${tm.replace(/-/g, '')}`, { id: list[0].couple_id || 0, name: list[0].member_name }, list[0].member_phone, 'gorevYarin', { ad: list[0].member_name.split(' ')[0], liste: list.map((x) => `• ${x.title}`).join('\n') }, list[0].member_name);
    }
  }

  // Günlük hatırlatmalar (plan, yorum, ekip hatırlatması) — otomasyonla aynı kurallar
  const covered = new Set(items.flatMap((x) => x.keys));
  if (!onlyNoPush) for (const r of dueReminders()) if (!r.keys.some((k) => covered.has(k))) items.push({ ...r, to: r.member?.name });

  return items.map((x) => {
    const text = wa.templateText(x.tpl, x.vars);
    return { type: x.type, label: LABELS[x.type] || x.type, noPush: x.noPush, to: x.to || x.couple?.name || '', coupleId: x.couple?.id, keys: x.keys, text, href: wa.waLink(x.phone, text), team: x.type === 'gorev' || x.type === 'ekip' || x.type === 'gorevYarin' || x.type === 'gorevYeni' };
  });
}

module.exports = { list, KEY_RE };
