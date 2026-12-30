'use strict';
// SQLite veritabanı (Node.js'in yerleşik node:sqlite modülü). Ek kurulum gerekmez.
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(config.privateDir, { recursive: true });
fs.mkdirSync(config.publicMediaDir, { recursive: true });

const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS couples (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  access_code TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  event_date TEXT,
  stage INTEGER NOT NULL DEFAULT 0,
  stage_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  file_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL DEFAULT '',
  original_ext TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS photos_couple ON photos(couple_id);
CREATE TABLE IF NOT EXISTS favorites (
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (couple_id, photo_id)
);
CREATE TABLE IF NOT EXISTS portfolio (
  id INTEGER PRIMARY KEY,
  file_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT '',
  alt TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  rating INTEGER,
  message TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('admin','couple')),
  user_id INTEGER NOT NULL,
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
`);

// Sonradan eklenen alanlar (mevcut veritabanlarını bozmadan eklenir)
function addColumn(table, column, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}
addColumn('couples', 'due_date', 'TEXT');
addColumn('couples', 'album_limit', 'INTEGER NOT NULL DEFAULT 35');
addColumn('couples', 'album_locked', 'INTEGER NOT NULL DEFAULT 0');
addColumn('couples', 'sel_open', 'INTEGER NOT NULL DEFAULT 0'); // tamamlanan seçimi stüdyo düzenlemeye açtı
// "Belki" listesi: çiftin karar veremediği kareler (sınıra sayılmaz). Stüdyo çift bazında açar.
addColumn('couples', 'belki_on', 'INTEGER NOT NULL DEFAULT 0');
addColumn('couples', 'album_done_at', 'TEXT'); // albüm müşteriye teslim edildi (Albümler › Teslim edilenler)
addColumn('couples', 'deposit_ask_at', 'TEXT'); // kapora hatırlatması çifte iletildi
addColumn('couples', 'model_ask_at', 'TEXT'); // stüdyo "albüm modelinizi seçin" bildirimi gönderdi
db.exec(`CREATE TABLE IF NOT EXISTS maybes (
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (couple_id, photo_id)
)`);
addColumn('couples', 'plan_json', "TEXT NOT NULL DEFAULT '{}'");
addColumn('couples', 'phone', 'TEXT');
addColumn('couples', 'wa_optin', 'INTEGER NOT NULL DEFAULT 1');
addColumn('couples', 'stage_changed_at', 'TEXT');
addColumn('photos', 'uploaded_on', 'TEXT');
// Albüm seçiminde nazik uyarı: 'bulanik'; warn_ok = fotoğrafçı "bilerek" dedi
addColumn('photos', 'warn', 'TEXT');
addColumn('photos', 'warn_ok', 'INTEGER NOT NULL DEFAULT 0');

// Aile galerisi: çiftin şifreli paylaşım linki (düzenlenmiş fotoğraflar + video)
db.exec(`
CREATE TABLE IF NOT EXISTS share_links (
  couple_id INTEGER PRIMARY KEY REFERENCES couples(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  pin TEXT NOT NULL,
  photos INTEGER NOT NULL DEFAULT 1,
  videos INTEGER NOT NULL DEFAULT 1,
  allow_dl INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  blocked INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  last_view TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);

// İş takibi: çekim sonrası "yapıldı mı?" kontrolleri ve görevler
db.exec(`CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'diger',
  member_id INTEGER,
  state TEXT NOT NULL DEFAULT 'open',
  snooze_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  UNIQUE (event_id, title)
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER REFERENCES couples(id) ON DELETE CASCADE,
  check_id INTEGER,
  title TEXT NOT NULL,
  member_id INTEGER REFERENCES team(id) ON DELETE SET NULL,
  due_date TEXT NOT NULL,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS tasks_open ON tasks(done_at, due_date);
-- Albüm siparişi: randevuda bilinenler (state ''), tasarım onayından sonra form, çiftin onayı
CREATE TABLE IF NOT EXISTS album_orders (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL UNIQUE REFERENCES couples(id) ON DELETE CASCADE,
  paket TEXT NOT NULL DEFAULT '', boyut TEXT NOT NULL DEFAULT '', sayfa TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '', renk TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', plan_note TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '', round INTEGER NOT NULL DEFAULT 0, change_note TEXT NOT NULL DEFAULT '',
  sent_at TEXT, approved_at TEXT, lab_at TEXT, arrived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
// Çiftin birden çok galerisi (ör. "Sokak çekimi", "Plato"); albüm seçimi (favoriler) hepsinde ortaktır
db.exec(`CREATE TABLE IF NOT EXISTS galleries (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
); CREATE INDEX IF NOT EXISTS galleries_couple ON galleries(couple_id);`);
addColumn('photos', 'gallery_id', 'INTEGER');
// Portfolyo etiketleri (birden çok: "Sinop", "Gün batımı"...). Eski tek kategori ilk etikete taşınır.
addColumn('portfolio', 'tags', "TEXT NOT NULL DEFAULT ''");
addColumn('portfolio', 'ig_id', "TEXT NOT NULL DEFAULT ''"); // Instagram'dan alındıysa fotoğrafın ve gönderinin kimliği
addColumn('portfolio', 'ig_post', "TEXT NOT NULL DEFAULT ''");
db.exec("UPDATE portfolio SET tags = json_array(category) WHERE tags = '' AND category <> ''");
addColumn('photos', 'kind', "TEXT NOT NULL DEFAULT 'secim'"); // secim: albüm seçimi için · duzenli: düzenlenmiş (renkli) teslim
addColumn('couples', 'discount', 'INTEGER NOT NULL DEFAULT 0'); // randevuda uygulanan indirim (₺); toplam = etkinlik fiyatları − indirim
addColumn('photos', 'w', 'INTEGER'); // küçük önizlemenin boyutu: galeride fotoğraflar kırpılmadan, kendi oranında dizilir
addColumn('photos', 'h', 'INTEGER');
addColumn('photos', 'upload_key', 'TEXT'); // tarayıcının her dosyaya verdiği anahtar: tekrar denemede aynı fotoğraf iki kez eklenmez
db.exec('CREATE INDEX IF NOT EXISTS photos_upload_key ON photos(couple_id, upload_key)');
addColumn('couples', 'archived_at', 'TEXT');
addColumn('couples', 'archived_selection', "TEXT NOT NULL DEFAULT ''");
addColumn('couples', 'archived_photos', 'INTEGER NOT NULL DEFAULT 0');
addColumn('couples', 'wa_consent_at', 'TEXT');
addColumn('couples', 'video_status', "TEXT NOT NULL DEFAULT ''");
// Albüm tasarım onayı: çift sayfaları tek tek onaylar ya da değişiklik ister
addColumn('couples', 'album_design_state', "TEXT NOT NULL DEFAULT ''"); // '' | hazir | degisiklik | onaylandi
addColumn('couples', 'album_design_round', 'INTEGER NOT NULL DEFAULT 0');
addColumn('couples', 'album_design_at', 'TEXT');
addColumn('couples', 'delivered_at', 'TEXT'); // teslim tutanağı imzalandı
db.exec(`
CREATE TABLE IF NOT EXISTS album_pages (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  file_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'bekliyor',
  note TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS album_pages_couple ON album_pages(couple_id);
CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  couple_id INTEGER REFERENCES couples(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT '',
  event_date TEXT,
  place TEXT NOT NULL DEFAULT '',
  items_json TEXT NOT NULL DEFAULT '[]',
  discount INTEGER NOT NULL DEFAULT 0,
  deposit INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  valid_until TEXT,
  status TEXT NOT NULL DEFAULT 'hazir',
  viewed_at TEXT,
  accepted_at TEXT,
  accepted_name TEXT NOT NULL DEFAULT '',
  accepted_phone TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS quotes_lead ON quotes(lead_id);
CREATE TABLE IF NOT EXISTS gift_codes (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  expires_on TEXT NOT NULL,
  used_at TEXT,
  used_lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  used_couple_id INTEGER REFERENCES couples(id) ON DELETE SET NULL,
  reward_given_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS gift_codes_couple ON gift_codes(couple_id);
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  snapshot TEXT NOT NULL,
  signer_name TEXT NOT NULL,
  signature TEXT NOT NULL,
  ip TEXT, user_agent TEXT,
  hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS deliveries_couple ON deliveries(couple_id);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  due_date TEXT NOT NULL,
  due_time TEXT,
  person TEXT, phone TEXT, note TEXT,
  couple_id INTEGER REFERENCES couples(id) ON DELETE SET NULL,
  lead_id INTEGER,
  notified_at TEXT, done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS reminders_due ON reminders(done_at, due_date);
CREATE TABLE IF NOT EXISTS prebookings (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT, event_type TEXT, est_text TEXT, est_date TEXT,
  price INTEGER NOT NULL DEFAULT 0, deposit INTEGER NOT NULL DEFAULT 0, note TEXT,
  reminder_id INTEGER, couple_id INTEGER REFERENCES couples(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);
// Randevu kartı alanları
for (const [col, def] of [
  ['ref_no', 'TEXT'], ['full_name', "TEXT NOT NULL DEFAULT ''"], ['partner_name', "TEXT NOT NULL DEFAULT ''"],
  ['event_type', "TEXT NOT NULL DEFAULT ''"], ['start_time', "TEXT NOT NULL DEFAULT ''"], ['city', "TEXT NOT NULL DEFAULT ''"],
  ['venue', "TEXT NOT NULL DEFAULT ''"], ['package', "TEXT NOT NULL DEFAULT ''"], ['package_detail', "TEXT NOT NULL DEFAULT ''"],
  ['total_amount', 'INTEGER NOT NULL DEFAULT 0'], ['deposit', 'INTEGER NOT NULL DEFAULT 0'], ['paid_full', 'INTEGER NOT NULL DEFAULT 0'],
  ['source', "TEXT NOT NULL DEFAULT ''"], ['notes', "TEXT NOT NULL DEFAULT ''"],
  ['photo_ready', 'INTEGER NOT NULL DEFAULT 0'], ['video_ready', 'INTEGER NOT NULL DEFAULT 0'], ['album_ready', 'INTEGER NOT NULL DEFAULT 0'],
  ['album_info_sent_at', 'TEXT'],
  ['cover_photo_id', 'INTEGER'], ['album_cover_id', 'INTEGER'], ['deposit_promise', 'INTEGER NOT NULL DEFAULT 0'], ['deposit_promise_on', 'TEXT'], ['deposit_reminder_id', 'INTEGER'], ['first_seen_at', 'TEXT'], ['last_seen_at', 'TEXT'], ['visit_count', 'INTEGER NOT NULL DEFAULT 0'],
]) addColumn('couples', col, def);
// Yalnız teslim: çekimi önceden yapılmış çift; panel yalnızca fotoğraf, video ve albüm için (sözleşme, tarih, ödeme yok)
addColumn('couples', 'delivery_only', 'INTEGER NOT NULL DEFAULT 0');
addColumn('couples', 'season', "TEXT NOT NULL DEFAULT ''");
addColumn('couples', 'dlv_video', 'INTEGER NOT NULL DEFAULT 0');
addColumn('couples', 'album_draft', 'TEXT'); // albüm tasarımcısı taslağı (JSON)
addColumn('photos', 'rev', 'INTEGER NOT NULL DEFAULT 0'); // dosya yenilendikçe artar (Photoshop rötuşu)
addColumn('couples', 'dl_video_at', 'TEXT'); // çift videoyu ilk indirdiğinde
addColumn('couples', 'dl_override', 'INTEGER NOT NULL DEFAULT 0'); // kalan ödeme olsa da indirme açık
addColumn('couples', 'app_first_at', 'TEXT'); // çift ana ekrandaki uygulamayı ilk açtığında
addColumn('couples', 'app_last_at', 'TEXT');
addColumn('couples', 'tour_seen_at', 'TEXT'); // ilk giriş kılavuzu görüldü
addColumn('couples', 'album_choice', 'TEXT'); // katalogdan seçilen albüm modeli (JSON: model, renk, boy, kapak yazısı)
// Çift fotoğrafları toplu indirince: orijinallerin silineceği gün (küçük haller kalır)
db.exec(`CREATE TABLE IF NOT EXISTS orig_purge (
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  downloaded_at TEXT NOT NULL,
  due_on TEXT,
  done_at TEXT,
  freed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (couple_id, kind)
);`);
db.exec(`CREATE TABLE IF NOT EXISTS ps_jobs (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  photo_id INTEGER NOT NULL,
  file_photo_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'bekliyor',
  result_photo_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS photo_versions (
  id INTEGER PRIMARY KEY,
  photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  file_key TEXT,
  original_ext TEXT,
  w INTEGER, h INTEGER,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS photo_versions_photo ON photo_versions(photo_id);`);

db.exec(`
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  event_date TEXT,
  place TEXT NOT NULL DEFAULT '',
  service TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'site',
  status TEXT NOT NULL DEFAULT 'yeni',
  couple_id INTEGER REFERENCES couples(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS leads_phone ON leads(phone);
`);
addColumn('leads', 'wa_consent', 'INTEGER NOT NULL DEFAULT 0');
addColumn('leads', 'kvkk_at', 'TEXT');
addColumn('leads', 'gift_code', 'TEXT'); // hediye kuponuyla gelen talep
db.exec(`
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL DEFAULT '',
  event_date TEXT,
  start_time TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  package TEXT NOT NULL DEFAULT '',
  package_detail TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  team TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS events_couple ON events(couple_id);
CREATE INDEX IF NOT EXISTS events_date ON events(event_date);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  paid_on TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS payments_couple ON payments(couple_id);
CREATE TABLE IF NOT EXISTS team (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  phone TEXT,
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  wa_optin INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS packages (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'Klip',
  file_key TEXT,
  ext TEXT,
  size INTEGER NOT NULL DEFAULT 0,
  link TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS videos_couple ON videos(couple_id);
CREATE TABLE IF NOT EXISTS event_team (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, member_id)
);
CREATE TABLE IF NOT EXISTS contracts (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  snapshot TEXT NOT NULL,
  sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  signed_at TEXT,
  signer_name TEXT, signer_tc TEXT, signer_address TEXT, consent TEXT,
  signature TEXT, ip TEXT, user_agent TEXT, hash TEXT,
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS contracts_couple ON contracts(couple_id);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  key TEXT PRIMARY KEY,
  sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);
addColumn('events', 'flex', "TEXT NOT NULL DEFAULT ''"); // dış çekim gibi esnek tarih: '' | '3' | '7' | 'ay'
// Personel ödemeleri: kişi başı çekim türü ücreti, etkinliğe özel ücret (event_team.fee), yapılan ödemeler
addColumn('event_team', 'fee', 'INTEGER'); // boşsa kişinin o çekim türü ücreti geçerli
db.exec(`CREATE TABLE IF NOT EXISTS team_rates (
  member_id INTEGER NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member_id, event_type)
);
CREATE TABLE IF NOT EXISTS staff_payments (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  paid_on TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS staff_payments_member ON staff_payments(member_id);
-- Silinen çiftlerin geçmiş görevleri: hakediş hesabı bozulmasın diye tutarıyla saklanır
CREATE TABLE IF NOT EXISTS staff_archive (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  event_date TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT '',
  couple_name TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0
);`);
// Stüdyonun "gördüm" dediği sözleşme onayları (Bugün sayfasındaki bildirim). Eskiler görülmüş sayılır.
if (!db.prepare('PRAGMA table_info(contracts)').all().some((c) => c.name === 'admin_seen_at')) {
  db.exec('ALTER TABLE contracts ADD COLUMN admin_seen_at TEXT');
  db.exec('UPDATE contracts SET admin_seen_at = signed_at WHERE signed_at IS NOT NULL');
}
// Hatırlatmanın 1 gün önceki bildirimi (eski kayıtlar bildirilmiş sayılır)
if (!db.prepare('PRAGMA table_info(reminders)').all().some((c) => c.name === 'pre_notified_at')) {
  db.exec('ALTER TABLE reminders ADD COLUMN pre_notified_at TEXT');
  db.exec("UPDATE reminders SET pre_notified_at = datetime('now') WHERE notified_at IS NOT NULL OR done_at IS NOT NULL");
}


const q = (sql) => db.prepare(sql);

// Eski tek-etkinlikli kayıtları yeni yapıya taşı (bir kez çalışır)
(function migrateSingleEvent() {
  const rows = q(`SELECT * FROM couples c WHERE NOT EXISTS (SELECT 1 FROM events e WHERE e.couple_id = c.id)
    AND (c.event_type <> '' OR c.total_amount > 0 OR c.venue <> '')`).all();
  for (const c of rows) {
    q('INSERT INTO events(couple_id, event_type, event_date, start_time, city, venue, package, package_detail, price) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(c.id, c.event_type, c.event_date, c.start_time, c.city, c.venue, c.package, c.package_detail, c.total_amount || 0);
    const paid = c.paid_full ? c.total_amount : c.deposit;
    if (paid > 0) q("INSERT INTO payments(couple_id, amount, paid_on, note) VALUES(?, ?, date('now'), 'Kapora')").run(c.id, paid);
  }
})();

// Teslim tarihi çekimden sonra sayılır: elle girilmemişse (ya da eski kayıtta çekimden önceye düşüyorsa)
// son çekim tarihi + varsayılan teslim süresi. due_manual = elle girilen değer (formda yalnızca o gösterilir).
function withDue(r) {
  if (!r) return r;
  let days = 45;
  try { days = Number(require('./content').getContent().appointments?.defaultDeliveryDays) || 45; } catch { /* varsayılan */ }
  const plus = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  r.due_manual = r.due_date || null;
  const invalid = r.due_date && r.event_date && r.due_date <= r.event_date;
  if (!r.due_date || invalid) { r.due_date = r.event_date ? plus(r.event_date, days) : null; r.due_auto = Boolean(r.due_date); }
  return r;
}

// Boyutu bilinmeyen fotoğrafların önizleme boyutu dosyadan okunup kaydedilir (eski yüklemeler için bir kez)
function withDims(rows) {
  const missing = rows.filter((p) => !p.w);
  if (missing.length) {
    const media = require('./media');
    const upd = q('UPDATE photos SET w = ?, h = ? WHERE id = ?');
    for (const p of missing) {
      const d = media.thumbSize(p.couple_id, p.file_key);
      if (d && d.w && d.h) { p.w = d.w; p.h = d.h; upd.run(d.w, d.h, p.id); }
    }
  }
  return rows;
}

// Kart özeti: etkinlik sayısı, toplam tutar, ödenen, sıradaki etkinlik
// Son gelişmeler: çiftlerin yaptıkları (seçim, onay, indirme...) ana sayfada kalıcı olarak görünsün
db.exec(`CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER REFERENCES couples(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  action_label TEXT NOT NULL DEFAULT '',
  action_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  seen_at TEXT
); CREATE INDEX IF NOT EXISTS activity_created ON activity(created_at);`);
// "Tamam" denilen gelişme ana sayfadan kalkar. İlk kurulumda geçmişteki kayıtlar (son 5 hariç) tamamlanmış sayılır.
if (!db.prepare('PRAGMA table_info(activity)').all().some((c) => c.name === 'done_at')) {
  db.exec(`ALTER TABLE activity ADD COLUMN done_at TEXT;
    UPDATE activity SET done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id NOT IN (SELECT id FROM activity ORDER BY id DESC LIMIT 5);`);
}

const CARD_SQL = `
  SELECT c.*,
    (SELECT COUNT(*) FROM photos p WHERE p.couple_id = c.id) AS photo_count,
    (SELECT COUNT(*) FROM favorites f WHERE f.couple_id = c.id) AS fav_count,
    (SELECT COUNT(*) FROM events e WHERE e.couple_id = c.id) AS event_count,
    (SELECT COALESCE(SUM(price), 0) FROM events e WHERE e.couple_id = c.id) AS gross,
    MAX((SELECT COALESCE(SUM(price), 0) FROM events e WHERE e.couple_id = c.id) - COALESCE(c.discount, 0), 0) AS total,
    (SELECT COALESCE(SUM(amount), 0) FROM payments y WHERE y.couple_id = c.id) AS paid,
    (SELECT group_concat(event_type, ', ') FROM (SELECT event_type FROM events e WHERE e.couple_id = c.id AND event_type <> '' ORDER BY event_date)) AS types,
    (SELECT MIN(event_date) FROM events e WHERE e.couple_id = c.id AND event_date >= date('now', '+3 hours')) AS next_date,
    (SELECT CASE WHEN k.signed_at IS NOT NULL THEN 'imzali' ELSE 'bekliyor' END FROM contracts k WHERE k.couple_id = c.id AND k.cancelled_at IS NULL ORDER BY k.id DESC LIMIT 1) AS contract_status
  FROM couples c`;

// Albüm projeleri: çifte bağlı olmayan (sıfırdan) albümler. Fotoğrafların ekran boyu kopyası sunucuda,
// orijinaller kullanıcının cihazında kalır; baskıda klasör seçilip dosya adından eşleştirilir.
addColumn('couples', 'album_draft_at', 'TEXT');
db.exec(`
CREATE TABLE IF NOT EXISTS album_projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '',
  draft TEXT,
  draft_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS project_photos (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES album_projects(id) ON DELETE CASCADE,
  file_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  w INTEGER, h INTEGER,
  shot TEXT NOT NULL DEFAULT '',
  upload_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS project_photos_p ON project_photos(project_id);`);

// Personel hakedişi onayla yazılır: event_team.done_at. İlk kurulumda geçmiş çekimler onaylı sayılır (bakiyeler değişmesin).
addColumn('event_team', 'done_at', 'TEXT');
// Personel paneli: giriş linki, yetkiler, çekimdeki görev, "çekimi yaptım" bildirimi ve flash bellek teslimi
addColumn('team', 'access_token', 'TEXT');
addColumn('team', 'access_role', "TEXT NOT NULL DEFAULT 'cekim'");
addColumn('team', 'perms', 'TEXT');
addColumn('team', 'last_seen', 'TEXT');
addColumn('team', 'shift_at', "TEXT NOT NULL DEFAULT ''");   // mesai başlangıcı (09:00); boşsa geç kalma hesaplanmaz
addColumn('team', 'shift_days', "TEXT NOT NULL DEFAULT '1,2,3,4,5,6'"); // çalışma günleri (0 pazar … 6 cumartesi)
// Personelin panelini açtığı günler: günün ilk ve son açılışı (Türkiye saati), 180 gün saklanır
db.exec(`CREATE TABLE IF NOT EXISTS staff_days (
  member_id INTEGER NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  day TEXT NOT NULL, first_at TEXT NOT NULL, last_at TEXT NOT NULL,
  PRIMARY KEY (member_id, day)
)`);
addColumn('event_team', 'duty', "TEXT NOT NULL DEFAULT ''");
addColumn('event_team', 'claimed_at', 'TEXT');
addColumn('event_team', 'gear_json', 'TEXT');            // ekipman kontrolü: işaretlenenler
addColumn('event_team', 'gear_at', 'TEXT');              // "hepsi tamam" onayı
addColumn('event_team', 'gear_missing', "TEXT NOT NULL DEFAULT ''"); // bildirilen eksik
db.exec(`
CREATE TABLE IF NOT EXISTS staff_sessions (
  id_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES team(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS flash_jobs (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  member_id INTEGER REFERENCES team(id) ON DELETE SET NULL,
  items TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'istendi',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ready_at TEXT, sent_at TEXT, done_at TEXT
);`);
if (!(q("SELECT value FROM settings WHERE key = 'staff_confirm_v1'").get())) {
  db.exec(`UPDATE event_team SET done_at = (SELECT e.event_date FROM events e WHERE e.id = event_team.event_id)
    WHERE done_at IS NULL AND event_id IN (SELECT id FROM events WHERE event_date IS NOT NULL AND event_date < date('now', '+3 hours'))`);
  q("INSERT OR REPLACE INTO settings(key, value) VALUES('staff_confirm_v1', '1')").run();
}

// Çiftin albüm karelerine bıraktığı düzenleme notu (kare seçimden çıkarılınca satırla birlikte silinir)
addColumn('favorites', 'note', "TEXT NOT NULL DEFAULT ''");
addColumn('favorites', 'note_tag', "TEXT NOT NULL DEFAULT ''");
addColumn('favorites', 'note_at', 'TEXT');
addColumn('favorites', 'note_done_at', 'TEXT');

// İş takibi: her etkinliğin paket/hizmetleri birer iş; "yapıldı" işareti burada, teslim süresi paketde (gün)
addColumn('packages', 'days', 'INTEGER');
addColumn('tasks', 'job_event', 'INTEGER'); // iş takibinden verilen görev: hangi etkinliğin hangi işi
addColumn('tasks', 'job_name', 'TEXT');
db.exec(`
CREATE TABLE IF NOT EXISTS job_done (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  job TEXT NOT NULL,
  done_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (event_id, job)
);`);

// Kare değişimi: fotoğrafçı seçimdeki bir kare için yenisini ister; çift yenisini seçince yer değiştirir
db.exec(`
CREATE TABLE IF NOT EXISTS photo_swaps (
  id INTEGER PRIMARY KEY,
  couple_id INTEGER NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  old_photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  new_photo_id INTEGER REFERENCES photos(id) ON DELETE SET NULL,
  reason TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  was_locked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  done_at TEXT,
  processed_at TEXT
);
CREATE INDEX IF NOT EXISTS photo_swaps_c ON photo_swaps(couple_id);`);

// Albümcü cari: laba giden albümler borç, yapılan ödemeler alacak; "devir" ilk kurulumdaki açık bakiye
db.exec(`
CREATE TABLE IF NOT EXISTS albumcu (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  couple_id INTEGER REFERENCES couples(id) ON DELETE SET NULL,
  label TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  on_date TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS albumcu_c ON albumcu(couple_id);`);

// Fotoğraflar dosya adındaki seri numarasına göre sıralanır (DSC09998, DSC09999, DSC10000…);
// yükleme aynı anda birkaç dosyayla yapıldığından yükleme sırası karışık olabilir.
const serialCmp = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' });
function bySerial(rows) { return rows.sort((a, b) => serialCmp.compare(a.original_name || '', b.original_name || '') || a.id - b.id); }

module.exports = {
  db,

  // ── Personel ödemeleri ──
  memberRates: (memberId) => Object.fromEntries(q('SELECT event_type, amount FROM team_rates WHERE member_id = ?').all(memberId).map((r) => [r.event_type, r.amount])),
  allRates: () => q('SELECT member_id, event_type, amount FROM team_rates').all(),
  setMemberRates: (memberId, rates) => {
    q('DELETE FROM team_rates WHERE member_id = ?').run(memberId);
    for (const [type, amount] of Object.entries(rates)) if (amount > 0) q('INSERT INTO team_rates(member_id, event_type, amount) VALUES(?, ?, ?)').run(memberId, type, amount);
  },
  // Kişinin bütün görevleri (ücret hesabı için): etkinlik + çift + etkinliğe özel ücret
  staffAssignments: (memberId = null) => q(`SELECT x.member_id, x.fee, x.done_at, e.id AS event_id, e.event_type, e.event_date, e.couple_id, c.name AS couple_name
    FROM event_team x JOIN events e ON e.id = x.event_id JOIN couples c ON c.id = e.couple_id
    WHERE e.event_date IS NOT NULL ${memberId ? 'AND x.member_id = ?' : ''} ORDER BY e.event_date DESC`).all(...(memberId ? [memberId] : [])),
  archivedAssignments: (memberId = null) => q(`SELECT member_id, event_date, event_type, couple_name, amount, -id AS event_id, NULL AS couple_id, 1 AS archived FROM staff_archive ${memberId ? 'WHERE member_id = ?' : ''} ORDER BY event_date DESC`).all(...(memberId ? [memberId] : [])),
  confirmShoot: (eventId, memberId = null) => q(`UPDATE event_team SET done_at = date('now', '+3 hours') WHERE event_id = ? AND done_at IS NULL ${memberId ? 'AND member_id = ?' : ''}`).run(...(memberId ? [eventId, memberId] : [eventId])).changes,
  unconfirmShoot: (eventId, memberId) => q('UPDATE event_team SET done_at = NULL, claimed_at = NULL WHERE event_id = ? AND member_id = ?').run(eventId, memberId).changes,
  archiveAssignment: (a) => q('INSERT INTO staff_archive(member_id, event_date, event_type, couple_name, amount) VALUES(?, ?, ?, ?, ?)').run(a.member_id, a.event_date, a.event_type || '', a.couple_name || '', a.amount),
  setAssignmentFee: (eventId, memberId, fee) => q('UPDATE event_team SET fee = ? WHERE event_id = ? AND member_id = ?').run(fee, eventId, memberId),
  staffPayments: (memberId = null) => q(`SELECT * FROM staff_payments ${memberId ? 'WHERE member_id = ?' : ''} ORDER BY paid_on DESC, id DESC`).all(...(memberId ? [memberId] : [])),
  addStaffPayment: (p) => q('INSERT INTO staff_payments(member_id, amount, paid_on, method, note) VALUES(?, ?, ?, ?, ?)').run(p.memberId, p.amount, p.paidOn, p.method, p.note),
  deleteStaffPayment: (id, memberId) => q('DELETE FROM staff_payments WHERE id = ? AND member_id = ?').run(id, memberId),

  // ── Son gelişmeler ──
  logActivity: ({ coupleId = null, kind, text, url = '', actionLabel = '', actionUrl = '' }) =>
    q('INSERT INTO activity(couple_id, kind, text, url, action_label, action_url) VALUES(?, ?, ?, ?, ?, ?)').run(coupleId, kind, text, url, actionLabel, actionUrl),
  listActivity: (limit = 8) => q(`SELECT a.*, c.name AS couple_name FROM activity a LEFT JOIN couples c ON c.id = a.couple_id ORDER BY a.id DESC LIMIT ?`).all(limit),
  // tab: 'acik' (Tamam denmemiş) | 'tamam'
  activityBy: (tab, limit) => q(`SELECT a.*, c.name AS couple_name FROM activity a LEFT JOIN couples c ON c.id = a.couple_id WHERE a.done_at IS ${tab === 'tamam' ? 'NOT NULL ORDER BY a.done_at DESC, a.id DESC' : 'NULL ORDER BY a.id DESC'} LIMIT ?`).all(limit),
  openActivityCount: () => q('SELECT COUNT(*) AS n FROM activity WHERE done_at IS NULL').get().n,
  setActivityDone: (id, on) => q("UPDATE activity SET done_at = CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END WHERE id = ?").run(on ? 1 : 0, id).changes,
  doneActivityUpTo: (id) => q("UPDATE activity SET done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE done_at IS NULL AND id <= ?").run(id).changes,
  // Aynı çiftin aynı işi yeniden gelirse eskisi listede ikinci kez durmasın
  supersedeActivity: (o) => q("UPDATE activity SET done_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE done_at IS NULL AND couple_id = ? AND kind = ? AND action_label = ? AND action_url = ?").run(o.coupleId, o.kind, o.actionLabel, o.actionUrl),
  unseenActivity: () => q('SELECT COUNT(*) AS n FROM activity WHERE seen_at IS NULL').get().n,
  markActivitySeen: (upToId) => q("UPDATE activity SET seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE seen_at IS NULL AND id <= ?").run(upToId),
  pruneActivity: () => q("DELETE FROM activity WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-180 days')").run(),

  // ── Ayarlar ──
  getSetting: (key) => q('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null,
  setSetting: (key, value) =>
    q('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value),

  // ── Admin ──
  countAdmins: () => q('SELECT COUNT(*) AS n FROM admins').get().n,
  getAdminByUsername: (u) => q('SELECT * FROM admins WHERE username = ?').get(u),
  findAdminLogin: (u) => q("SELECT * FROM admins WHERE lower(username) = lower(?) AND username <> 'demo'").get(u),
  getAdmin: (id) => q('SELECT id, username FROM admins WHERE id = ?').get(id),
  adminHash: (id) => q('SELECT password_hash FROM admins WHERE id = ?').get(id)?.password_hash || '',
  upsertAdmin: (username, hash) =>
    q('INSERT INTO admins(username, password_hash) VALUES(?, ?) ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash').run(username, hash),
  setAdminPassword: (id, hash) => q('UPDATE admins SET password_hash = ? WHERE id = ?').run(hash, id),

  // ── Çiftler ──
  listCouples: () => q(`${CARD_SQL} ORDER BY c.created_at DESC, c.id DESC`).all().map(withDue),
  getCoupleCard: (id) => withDue(q(`${CARD_SQL} WHERE c.id = ?`).get(id)),
  getCouple: (id) => withDue(q('SELECT * FROM couples WHERE id = ?').get(id)),
  getCoupleByCode: (code) => withDue(q('SELECT * FROM couples WHERE access_code = ?').get(code)),
  createCouple: ({ name, accessCode, hash, eventDate }) =>
    Number(q('INSERT INTO couples(name, access_code, password_hash, event_date) VALUES(?, ?, ?, ?)')
      .run(name, accessCode, hash, eventDate || null).lastInsertRowid),
  updateCouple: (id, { name, eventDate, dueDate, albumLimit }) =>
    q('UPDATE couples SET name = ?, event_date = ?, due_date = ?, album_limit = ? WHERE id = ?').run(name, eventDate || null, dueDate || null, albumLimit, id),
  setCoupleDue: (id, dueDate) => q('UPDATE couples SET due_date = ? WHERE id = ?').run(dueDate || null, id),
  setAlbum: (id, { limit, locked }) => q('UPDATE couples SET album_limit = ?, album_locked = ?, sel_open = 0 WHERE id = ?').run(limit, locked ? 1 : 0, id),
  setBelkiOn: (id, on) => q('UPDATE couples SET belki_on = ? WHERE id = ?').run(on ? 1 : 0, id),
  maybeIds: (coupleId) => q('SELECT photo_id FROM maybes WHERE couple_id = ?').all(coupleId).map((r) => r.photo_id),
  setMaybe: (coupleId, photoId, on) => on
    ? q('INSERT OR IGNORE INTO maybes(couple_id, photo_id) VALUES(?, ?)').run(coupleId, photoId)
    : q('DELETE FROM maybes WHERE couple_id = ? AND photo_id = ?').run(coupleId, photoId),
  setSelOpen: (id, open) => q('UPDATE couples SET sel_open = ? WHERE id = ?').run(open ? 1 : 0, id),
  setAlbumLocked: (id, locked) => q('UPDATE couples SET album_locked = ?, sel_open = 0 WHERE id = ?').run(locked ? 1 : 0, id),
  setPlan: (id, plan) => q('UPDATE couples SET plan_json = ? WHERE id = ?').run(JSON.stringify(plan), id),
  selectionDates: (coupleId) => q("SELECT (SELECT MAX(COALESCE(uploaded_on, created_at)) FROM photos WHERE couple_id = ? AND kind = 'secim') AS uploaded, (SELECT MAX(created_at) FROM favorites WHERE couple_id = ?) AS faved").get(coupleId, coupleId),
  favoriteCount: (coupleId) => q('SELECT COUNT(*) AS n FROM favorites WHERE couple_id = ?').get(coupleId).n,
  setCouplePassword: (id, hash) => q('UPDATE couples SET password_hash = ? WHERE id = ?').run(hash, id),
  setCoupleStage: (id, stage, note) => q("UPDATE couples SET stage_changed_at = CASE WHEN stage <> ? THEN date('now') ELSE stage_changed_at END, stage = ?, stage_note = ? WHERE id = ?").run(stage, stage, note, id),
  setCoupleContact: (id, phone, optin) => q('UPDATE couples SET phone = ?, wa_optin = ? WHERE id = ?').run(phone || null, optin ? 1 : 0, id),
  getCoupleByPhone: (phone) => q('SELECT * FROM couples WHERE phone = ? ORDER BY id DESC LIMIT 1').get(phone),
  // Randevu kartı: otomatik numara (HM4-2026-001) ve tüm alanların güncellenmesi
  nextRefNo: (year) => {
    const prefix = `HM4-${year}-`;
    const last = q("SELECT ref_no FROM couples WHERE ref_no LIKE ? ORDER BY ref_no DESC LIMIT 1").get(`${prefix}%`)?.ref_no;
    const n = last ? Number(last.slice(prefix.length)) + 1 : 1;
    return `${prefix}${String(n).padStart(3, '0')}`;
  },
  setRefNo: (id, ref) => q('UPDATE couples SET ref_no = ? WHERE id = ?').run(ref, id),
  updateAppointment: (id, a) => q(`UPDATE couples SET name = ?, full_name = ?, partner_name = ?, phone = ?, source = ?,
      event_type = ?, event_date = ?, start_time = ?, city = ?, venue = ?, due_date = ?,
      package = ?, package_detail = ?, total_amount = ?, deposit = ?, paid_full = ?,
      photo_ready = ?, video_ready = ?, album_ready = ?, album_limit = ?, wa_optin = ?, notes = ? WHERE id = ?`)
    .run(a.name, a.fullName, a.partnerName, a.phone || null, a.source, a.eventType, a.eventDate || null, a.startTime, a.city, a.venue,
      a.dueDate || null, a.package, a.packageDetail, a.total, a.deposit, a.paidFull ? 1 : 0,
      a.photoReady ? 1 : 0, a.videoReady ? 1 : 0, a.albumReady ? 1 : 0, a.albumLimit, a.waOptin ? 1 : 0, a.notes, id),
  updateCard: (id, a) => q(`UPDATE couples SET name = ?, full_name = ?, partner_name = ?, phone = ?, source = ?, due_date = ?,
      photo_ready = ?, video_ready = ?, album_ready = ?, album_limit = ?, wa_optin = ?, notes = ? WHERE id = ?`)
    .run(a.name, a.fullName, a.partnerName, a.phone || null, a.source, a.dueDate || null,
      a.photoReady ? 1 : 0, a.videoReady ? 1 : 0, a.albumReady ? 1 : 0, a.albumLimit, a.waOptin ? 1 : 0, a.notes, id),
  // Çiftin ana tarihi = son etkinlik (teslim ve hatırlatmalar buna göre)
  setDiscount: (id, amount) => q('UPDATE couples SET discount = ? WHERE id = ?').run(Math.max(Math.round(Number(amount) || 0), 0), id),
  syncCoupleDate: (id) => q('UPDATE couples SET event_date = (SELECT MAX(event_date) FROM events WHERE couple_id = ?) WHERE id = ?').run(id, id),

  // ── Etkinlikler (bir çiftin birden çok tarihi) ──
  listEvents: (coupleId) => q("SELECT * FROM events WHERE couple_id = ? ORDER BY COALESCE(event_date, '9999'), start_time, id").all(coupleId),
  getEvent: (id) => q('SELECT * FROM events WHERE id = ?').get(id),
  eventsBetween: (from, to) => q(`SELECT e.*, c.name AS couple_name, c.stage AS couple_stage, c.phone AS couple_phone FROM events e JOIN couples c ON c.id = e.couple_id
    WHERE e.event_date BETWEEN ? AND ? ORDER BY e.event_date, e.start_time, e.id`).all(from, to),
  eventsOn: (date, exceptCoupleId) => q(`SELECT e.*, c.name AS couple_name FROM events e JOIN couples c ON c.id = e.couple_id
    WHERE e.event_date = ? AND e.couple_id <> ? ORDER BY e.start_time`).all(date, exceptCoupleId || 0),
  allEvents: () => q(`SELECT e.*, c.name AS couple_name, c.source AS couple_source FROM events e JOIN couples c ON c.id = e.couple_id ORDER BY e.event_date`).all(),
  addEvent: (coupleId, e) => Number(q(`INSERT INTO events(couple_id, event_type, event_date, start_time, city, venue, package, package_detail, price, team, flex)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(coupleId, e.eventType, e.eventDate || null, e.startTime, e.city, e.venue, e.package, e.packageDetail, e.price, e.team, e.flex || '').lastInsertRowid),
  updateEvent: (id, e) => q(`UPDATE events SET event_type = ?, event_date = ?, start_time = ?, city = ?, venue = ?, package = ?, package_detail = ?, price = ?, team = ?, flex = ? WHERE id = ?`)
    .run(e.eventType, e.eventDate || null, e.startTime, e.city, e.venue, e.package, e.packageDetail, e.price, e.team, e.flex || '', id),
  // ── Ekip ──
  listTeam: () => q(`SELECT t.*, (SELECT COUNT(*) FROM event_team x JOIN events e ON e.id = x.event_id WHERE x.member_id = t.id AND e.event_date >= date('now', '+3 hours')) AS upcoming
    FROM team t ORDER BY t.active DESC, t.name`).all(),
  getMember: (id) => q('SELECT * FROM team WHERE id = ?').get(id),
  addMember: (m) => Number(q('INSERT INTO team(name, role, phone, notes, active, wa_optin) VALUES(?, ?, ?, ?, ?, ?)').run(m.name, m.role, m.phone || null, m.notes, m.active ? 1 : 0, m.waOptin ? 1 : 0).lastInsertRowid),
  updateMember: (id, m) => q('UPDATE team SET name = ?, role = ?, phone = ?, notes = ?, active = ?, wa_optin = ? WHERE id = ?').run(m.name, m.role, m.phone || null, m.notes, m.active ? 1 : 0, m.waOptin ? 1 : 0, id),
  deleteMember: (id) => q('DELETE FROM team WHERE id = ?').run(id),
  memberEvents: (memberId) => q(`SELECT e.*, c.name AS couple_name FROM event_team x JOIN events e ON e.id = x.event_id JOIN couples c ON c.id = e.couple_id
    WHERE x.member_id = ? ORDER BY e.event_date DESC LIMIT 30`).all(memberId),
  eventMemberIds: (eventId) => q('SELECT member_id FROM event_team WHERE event_id = ?').all(eventId).map((r) => r.member_id),
  eventMembers: (eventId) => q('SELECT t.* FROM event_team x JOIN team t ON t.id = x.member_id WHERE x.event_id = ? ORDER BY t.name').all(eventId),
  // Etkinliğin ekibini ayarlar; yeni eklenen kişilerin kimliklerini döndürür (onlara görev mesajı gider)
  setEventTeam: (eventId, ids) => {
    const before = new Set(q('SELECT member_id FROM event_team WHERE event_id = ?').all(eventId).map((r) => r.member_id));
    const valid = new Set(q('SELECT id FROM team').all().map((r) => r.id));
    const want = [...new Set(ids)].filter((id) => valid.has(id));
    // Var olanlar korunur (etkinliğe özel ücretleri silinmesin); çıkarılanlar silinir, yeniler eklenir
    for (const id of before) if (!want.includes(id)) q('DELETE FROM event_team WHERE event_id = ? AND member_id = ?').run(eventId, id);
    for (const id of want) if (!before.has(id)) q('INSERT INTO event_team(event_id, member_id) VALUES(?, ?)').run(eventId, id);
    const names = want.length ? q(`SELECT group_concat(name, ', ') AS n FROM (SELECT name FROM team WHERE id IN (${want.map(() => '?').join(',')}) ORDER BY name)`).get(...want).n : '';
    q('UPDATE events SET team = ? WHERE id = ?').run(names || '', eventId);
    return want.filter((id) => !before.has(id));
  },
  // ── Paketler ──
  listPackages: () => q(`SELECT p.*, (SELECT COUNT(*) FROM events e WHERE e.package = p.name) AS used FROM packages p ORDER BY p.active DESC, p.event_type, p.price, p.name`).all(),
  getPackage: (id) => q('SELECT * FROM packages WHERE id = ?').get(id),
  addPackage: (x) => Number(q('INSERT INTO packages(name, price, detail, event_type, active, days) VALUES(?, ?, ?, ?, ?, ?)').run(x.name, x.price, x.detail, x.eventType, x.active ? 1 : 0, x.days ?? null).lastInsertRowid),
  updatePackage: (id, x) => q('UPDATE packages SET name = ?, price = ?, detail = ?, event_type = ?, active = ?, days = ? WHERE id = ?').run(x.name, x.price, x.detail, x.eventType, x.active ? 1 : 0, x.days ?? null, id),
  setStaffAccess: (id, token, role, perms) => q('UPDATE team SET access_token = ?, access_role = ?, perms = ? WHERE id = ?').run(token, role, perms, id),
  memberByToken: (token) => q('SELECT * FROM team WHERE access_token = ? AND active = 1').get(token) || null,
  addStaffSession: (idHash, memberId, csrf, expires) => { q('DELETE FROM staff_sessions WHERE expires_at < ?').run(Date.now()); q('INSERT INTO staff_sessions(id_hash, member_id, csrf, expires_at) VALUES(?, ?, ?, ?)').run(idHash, memberId, csrf, expires); },
  getStaffSession: (idHash) => q('SELECT s.* FROM staff_sessions s JOIN team t ON t.id = s.member_id WHERE s.id_hash = ? AND s.expires_at > ? AND t.active = 1').get(idHash, Date.now()) || null,
  dropStaffSession: (idHash) => q('DELETE FROM staff_sessions WHERE id_hash = ?').run(idHash),
  dropStaffSessions: (memberId) => { q('DELETE FROM staff_sessions WHERE member_id = ?').run(memberId); q("DELETE FROM push_subs WHERE kind = 'staff' AND user_id = ?").run(memberId); },
  touchStaff: (id) => {
    q("UPDATE team SET last_seen = datetime('now') WHERE id = ?").run(id);
    const n = new Date(Date.now() + 3 * 3600e3).toISOString(), day = n.slice(0, 10), at = n.slice(11, 16);
    const isNew = !q('SELECT 1 FROM staff_days WHERE member_id = ? AND day = ?').get(id, day);
    q('INSERT INTO staff_days(member_id, day, first_at, last_at) VALUES(?, ?, ?, ?) ON CONFLICT(member_id, day) DO UPDATE SET last_at = excluded.last_at').run(id, day, at, at);
    if (isNew) q("DELETE FROM staff_days WHERE day < date('now', '-180 days')").run();
  },
  staffDays: (id, limit = 30) => q('SELECT * FROM staff_days WHERE member_id = ? ORDER BY day DESC LIMIT ?').all(id, limit),
  staffOnDay: (day) => q('SELECT * FROM staff_days WHERE day = ?').all(day),
  setStaffShift: (id, at, days) => q('UPDATE team SET shift_at = ?, shift_days = ? WHERE id = ?').run(at, days, id),
  // Personelin göreceği çekimler: hiçbir para alanı seçilmez
  staffEvents: (memberId = null) => q(`SELECT e.id, e.couple_id, e.event_type, e.event_date, e.start_time, e.city, e.venue, e.package, e.team, e.flex, c.name AS couple_name
      ${memberId ? ', x.duty, x.done_at, x.claimed_at, x.gear_json, x.gear_at, x.gear_missing' : ''} FROM events e JOIN couples c ON c.id = e.couple_id ${memberId ? 'JOIN event_team x ON x.event_id = e.id AND x.member_id = ?' : ''}
      ORDER BY e.event_date, e.start_time, e.id`).all(...(memberId ? [memberId] : [])),
  eventCrew: (eventId) => q('SELECT t.id, t.name, x.duty, x.done_at, x.claimed_at FROM event_team x JOIN team t ON t.id = x.member_id WHERE x.event_id = ? ORDER BY t.name').all(eventId),
  gearRows: (from, to) => q(`SELECT x.event_id, x.member_id, x.duty, x.gear_json, x.gear_at, x.gear_missing, t.name AS member_name, t.role, t.phone, t.access_token,
      e.event_type, e.event_date, e.start_time, e.couple_id, c.name AS couple_name FROM event_team x JOIN team t ON t.id = x.member_id AND t.active = 1
      JOIN events e ON e.id = x.event_id JOIN couples c ON c.id = e.couple_id WHERE e.event_date BETWEEN ? AND ? AND x.done_at IS NULL ORDER BY e.event_date, e.start_time, e.id, t.name`).all(from, to),
  // Aynı gün aynı görevle birden çok çekimi varsa tek kontrol hepsine sayılır
  setGear: (eventId, memberId, json, ok, missing) => q(`UPDATE event_team SET gear_json = ?, gear_missing = ?, gear_at = CASE WHEN ? THEN datetime('now') ELSE NULL END
      WHERE member_id = ? AND duty = (SELECT duty FROM event_team WHERE event_id = ? AND member_id = ?)
        AND event_id IN (SELECT id FROM events WHERE event_date = (SELECT event_date FROM events WHERE id = ?))`).run(json, missing, ok ? 1 : 0, memberId, eventId, memberId, eventId),
  clearGear: (eventId) => q("UPDATE event_team SET gear_json = NULL, gear_at = NULL, gear_missing = '' WHERE event_id = ?").run(eventId), // tarih değişti: kontrol yeniden yapılır
  setDuty: (eventId, memberId, duty) => q('UPDATE event_team SET duty = ? WHERE event_id = ? AND member_id = ?').run(duty, eventId, memberId),
  claimShoot: (eventId, memberId) => q("UPDATE event_team SET claimed_at = datetime('now') WHERE event_id = ? AND member_id = ? AND done_at IS NULL AND claimed_at IS NULL").run(eventId, memberId).changes,
  claimedShoots: () => q(`SELECT x.event_id, x.member_id, t.name AS member_name, e.event_type, e.event_date, e.couple_id, c.name AS couple_name FROM event_team x
      JOIN team t ON t.id = x.member_id JOIN events e ON e.id = x.event_id JOIN couples c ON c.id = e.couple_id WHERE x.claimed_at IS NOT NULL AND x.done_at IS NULL ORDER BY e.event_date`).all(),
  memberTasks: (memberId) => q(`SELECT k.*, c.name AS couple_name FROM tasks k LEFT JOIN couples c ON c.id = k.couple_id
      WHERE k.member_id = ? AND (k.done_at IS NULL OR k.done_at >= datetime('now', '-30 days')) ORDER BY k.done_at IS NOT NULL, k.due_date`).all(memberId),
  addFlash: (coupleId, memberId, items) => Number(q('INSERT INTO flash_jobs(couple_id, member_id, items) VALUES(?, ?, ?)').run(coupleId, memberId, items).lastInsertRowid),
  getFlashJob: (id) => q('SELECT f.*, c.name AS couple_name, t.name AS member_name FROM flash_jobs f JOIN couples c ON c.id = f.couple_id LEFT JOIN team t ON t.id = f.member_id WHERE f.id = ?').get(id) || null,
  flashOfCouple: (coupleId) => q('SELECT f.*, t.name AS member_name FROM flash_jobs f LEFT JOIN team t ON t.id = f.member_id WHERE f.couple_id = ? ORDER BY f.id DESC LIMIT 1').get(coupleId) || null,
  flashOfMember: (memberId) => q(`SELECT f.*, c.name AS couple_name FROM flash_jobs f JOIN couples c ON c.id = f.couple_id WHERE f.member_id = ? AND (f.status != 'teslim' OR f.done_at >= datetime('now', '-30 days')) ORDER BY f.status = 'teslim', f.id`).all(memberId),
  openFlash: () => q("SELECT f.*, c.name AS couple_name, t.name AS member_name FROM flash_jobs f JOIN couples c ON c.id = f.couple_id LEFT JOIN team t ON t.id = f.member_id WHERE f.status != 'teslim' ORDER BY f.id").all(),
  setFlashItems: (id, items) => q('UPDATE flash_jobs SET items = ? WHERE id = ?').run(items, id),
  setFlashStatus: (id, status, note = '') => q(`UPDATE flash_jobs SET status = ?, note = ?,
      ready_at = CASE WHEN ? = 'kontrol' THEN datetime('now') ELSE ready_at END,
      sent_at = CASE WHEN ? = 'cift' THEN datetime('now') ELSE sent_at END,
      done_at = CASE WHEN ? = 'teslim' THEN datetime('now') ELSE done_at END WHERE id = ?`).run(status, note, status, status, status, id),
  deleteFlash: (id) => q('DELETE FROM flash_jobs WHERE id = ?').run(id),
  markDelivered: (coupleId) => q("UPDATE couples SET delivered_at = COALESCE(delivered_at, datetime('now')) WHERE id = ?").run(coupleId),
  getShare: (coupleId) => q('SELECT * FROM share_links WHERE couple_id = ?').get(coupleId) || null,
  shareByToken: (token) => q('SELECT * FROM share_links WHERE token = ?').get(token) || null,
  createShare: (coupleId, token, pin) => q('INSERT OR IGNORE INTO share_links(couple_id, token, pin) VALUES(?, ?, ?)').run(coupleId, token, pin),
  updateShare: (coupleId, x) => q('UPDATE share_links SET photos = ?, videos = ?, allow_dl = ?, active = ? WHERE couple_id = ?').run(x.photos ? 1 : 0, x.videos ? 1 : 0, x.allowDl ? 1 : 0, x.active ? 1 : 0, coupleId),
  renewShare: (coupleId, token, pin) => q('UPDATE share_links SET token = ?, pin = ?, views = 0, last_view = NULL WHERE couple_id = ?').run(token, pin, coupleId),
  blockShare: (coupleId, blocked) => q('UPDATE share_links SET blocked = ? WHERE couple_id = ?').run(blocked ? 1 : 0, coupleId),
  shareViewed: (coupleId) => q("UPDATE share_links SET views = views + 1, last_view = datetime('now') WHERE couple_id = ?").run(coupleId),
  jobDone: (eventIds) => (eventIds.length ? q(`SELECT * FROM job_done WHERE event_id IN (${eventIds.map(() => '?').join(',')})`).all(...eventIds) : []),
  allJobDone: () => q('SELECT * FROM job_done').all(),
  jobTasks: (eventIds) => (eventIds.length ? q(`SELECT t.*, m.name AS member_name FROM tasks t LEFT JOIN team m ON m.id = t.member_id WHERE t.job_event IN (${eventIds.map(() => '?').join(',')})`).all(...eventIds) : []),
  addJobTask: (x) => Number(q('INSERT INTO tasks(couple_id, title, member_id, due_date, job_event, job_name) VALUES(?, ?, ?, ?, ?, ?)').run(x.coupleId, x.title, x.memberId || null, x.dueDate, x.eventId, x.job).lastInsertRowid),
  setJobTaskDone: (eventId, job, done) => q(`UPDATE tasks SET done_at = ${done ? "COALESCE(done_at, datetime('now'))" : 'NULL'} WHERE job_event = ? AND job_name = ?`).run(eventId, job),
  setJobDone: (eventId, job, on) => (on ? q('INSERT OR IGNORE INTO job_done(event_id, job) VALUES(?, ?)').run(eventId, job) : q('DELETE FROM job_done WHERE event_id = ? AND job = ?').run(eventId, job)),
  deletePackage: (id) => q('DELETE FROM packages WHERE id = ?').run(id),
  packageNames: () => q("SELECT package, COUNT(*) AS n FROM events WHERE package <> '' GROUP BY package ORDER BY n DESC LIMIT 30").all().map((r) => r.package),
  teamNames: () => q("SELECT DISTINCT team FROM events WHERE team <> '' ORDER BY team").all().map((r) => r.team),
  deleteEvent: (id) => q('DELETE FROM events WHERE id = ?').run(id),

  // ── Ödemeler ──
  listPayments: (coupleId) => q('SELECT * FROM payments WHERE couple_id = ? ORDER BY paid_on, id').all(coupleId),
  allPayments: () => q('SELECT * FROM payments ORDER BY paid_on').all(),
  addPayment: (coupleId, p) => Number(q('INSERT INTO payments(couple_id, amount, paid_on, method, note) VALUES(?, ?, ?, ?, ?)')
    .run(coupleId, p.amount, p.paidOn, p.method || '', p.note || '').lastInsertRowid),
  getPayment: (id) => q('SELECT * FROM payments WHERE id = ?').get(id),
  deletePayment: (id) => q('DELETE FROM payments WHERE id = ?').run(id),

  setVideoStatus: (id, v) => q('UPDATE couples SET video_status = ? WHERE id = ?').run(v, id),
  listVideos: (coupleId) => q("SELECT * FROM videos WHERE couple_id = ? ORDER BY CASE kind WHEN 'Reels' THEN 1 ELSE 0 END, id").all(coupleId),
  getVideo: (id) => q('SELECT * FROM videos WHERE id = ?').get(id),
  addVideo: (v) => Number(q('INSERT INTO videos(couple_id, title, kind, file_key, ext, size, link) VALUES(?, ?, ?, ?, ?, ?, ?)').run(v.coupleId, v.title, v.kind, v.fileKey || null, v.ext || null, v.size || 0, v.link || null).lastInsertRowid),
  deleteVideo: (id) => q('DELETE FROM videos WHERE id = ?').run(id),
  videoCount: (coupleId) => q('SELECT COUNT(*) AS n FROM videos WHERE couple_id = ?').get(coupleId).n,
  // Dosyaları temizlenmiş çift: seçim listesi ve sayı saklanır, fotoğraf/video kayıtları silinir
  archiveCoupleFiles: (id, { selection, photoCount, withVideos, onlySelection }) => {
    q("UPDATE couples SET archived_at = date('now'), archived_selection = ?, archived_photos = archived_photos + ? WHERE id = ?").run(selection, photoCount, id);
    q('DELETE FROM favorites WHERE couple_id = ?').run(id);
    if (onlySelection) q("DELETE FROM photos WHERE couple_id = ? AND kind = 'secim'").run(id);
    else q('DELETE FROM photos WHERE couple_id = ?').run(id);
    if (withVideos) q('DELETE FROM videos WHERE couple_id = ? AND file_key IS NOT NULL').run(id);
  },
  // Yalnızca çiftin seçmediği seçim fotoğrafları silinir; seçilenler (favoriler) ve düzenlenmişler kalır
  archiveUnselected: (id, { photoCount, withVideos }) => {
    q("UPDATE couples SET archived_at = date('now'), archived_photos = archived_photos + ? WHERE id = ?").run(photoCount, id);
    q("DELETE FROM photos WHERE couple_id = ? AND kind = 'secim' AND id NOT IN (SELECT photo_id FROM favorites WHERE couple_id = ?)").run(id, id);
    if (withVideos) q('DELETE FROM videos WHERE couple_id = ? AND file_key IS NOT NULL').run(id);
  },
  clampStages: (n) => q('UPDATE couples SET stage = ? WHERE stage > ?').run(n - 1, n - 1),
  markAlbumInfoSent: (id) => q("UPDATE couples SET album_info_sent_at = date('now') WHERE id = ?").run(id),
  deleteCouple: (id) => q('DELETE FROM couples WHERE id = ?').run(id),

  // ── Çift fotoğrafları ──
  // kind verilmezse çiftin bütün fotoğrafları; 'secim' veya 'duzenli' ile yalnızca o grup
  listPhotos: (coupleId, kind) => bySerial(withDims(kind
    ? q(`SELECT p.*, f.photo_id IS NOT NULL AS is_fav, COALESCE(f.note, '') AS fav_note, COALESCE(f.note_tag, '') AS fav_tag FROM photos p LEFT JOIN favorites f ON f.photo_id = p.id AND f.couple_id = p.couple_id WHERE p.couple_id = ? AND p.kind = ? ORDER BY p.id`).all(coupleId, kind)
    : q(`SELECT p.*, f.photo_id IS NOT NULL AS is_fav, COALESCE(f.note, '') AS fav_note, COALESCE(f.note_tag, '') AS fav_tag FROM photos p LEFT JOIN favorites f ON f.photo_id = p.id AND f.couple_id = p.couple_id WHERE p.couple_id = ? ORDER BY p.id`).all(coupleId))),
  listFavoritePhotos: (coupleId) => bySerial(withDims(q(`
    SELECT p.*, 1 AS is_fav, f.note AS fav_note, f.note_tag AS fav_tag, f.note_done_at AS fav_done FROM favorites f JOIN photos p ON p.id = f.photo_id
    WHERE f.couple_id = ? ORDER BY p.id`).all(coupleId))),
  setPhotoWarn: (id, warn) => q('UPDATE photos SET warn = ? WHERE id = ?').run(warn || null, id),
  setPhotoWarnOk: (id, ok) => q('UPDATE photos SET warn_ok = ? WHERE id = ?').run(ok ? 1 : 0, id),
  getPhoto: (id) => q('SELECT * FROM photos WHERE id = ?').get(id),
  addSwap: (x) => Number(q('INSERT INTO photo_swaps(couple_id, old_photo_id, reason, note, was_locked) VALUES(?, ?, ?, ?, ?)').run(x.coupleId, x.oldId, x.reason, x.note, x.wasLocked ? 1 : 0).lastInsertRowid),
  getSwap: (id) => q('SELECT * FROM photo_swaps WHERE id = ?').get(id) || null,
  deleteSwap: (id) => q('DELETE FROM photo_swaps WHERE id = ?').run(id),
  // Bekleyen (çift henüz yenisini seçmedi) ve işlenmemiş (yeni seçildi, fotoğrafçı işlemedi) değişimler
  listSwaps: (coupleId) => q(`SELECT s.*, o.original_name AS old_name, o.rev AS old_rev, o.file_key AS old_key, n.original_name AS new_name, n.rev AS new_rev, n.file_key AS new_key
    FROM photo_swaps s JOIN photos o ON o.id = s.old_photo_id LEFT JOIN photos n ON n.id = s.new_photo_id
    WHERE s.couple_id = ? AND s.processed_at IS NULL ORDER BY s.id`).all(coupleId),
  pendingSwaps: (coupleId) => q('SELECT * FROM photo_swaps WHERE couple_id = ? AND new_photo_id IS NULL AND processed_at IS NULL ORDER BY id').all(coupleId),
  swapByOld: (coupleId, photoId) => q('SELECT * FROM photo_swaps WHERE couple_id = ? AND old_photo_id = ? AND new_photo_id IS NULL AND processed_at IS NULL').get(coupleId, photoId) || null,
  fillSwap: (id, newId) => q("UPDATE photo_swaps SET new_photo_id = ?, done_at = datetime('now') WHERE id = ? AND new_photo_id IS NULL").run(newId, id).changes,
  unfillSwapByNew: (coupleId, newId) => q('UPDATE photo_swaps SET new_photo_id = NULL, done_at = NULL WHERE couple_id = ? AND new_photo_id = ? AND processed_at IS NULL').run(coupleId, newId).changes,
  processSwaps: (coupleId) => q("UPDATE photo_swaps SET processed_at = datetime('now') WHERE couple_id = ? AND new_photo_id IS NOT NULL AND processed_at IS NULL").run(coupleId).changes,
  setFavNote: (coupleId, photoId, tag, note) => q(`UPDATE favorites SET note = ?, note_tag = ?, note_at = CASE WHEN ? = '' AND ? = '' THEN NULL ELSE datetime('now') END, note_done_at = NULL WHERE couple_id = ? AND photo_id = ?`).run(note, tag, note, tag, coupleId, photoId).changes,
  setFavNoteDone: (coupleId, photoId, done) => q(`UPDATE favorites SET note_done_at = ${done ? "datetime('now')" : 'NULL'} WHERE couple_id = ? AND photo_id = ?`).run(coupleId, photoId).changes,
  favNotes: (coupleId) => bySerial(q(`SELECT p.*, f.note AS fav_note, f.note_tag AS fav_tag, f.note_at, f.note_done_at FROM favorites f JOIN photos p ON p.id = f.photo_id
    WHERE f.couple_id = ? AND (f.note <> '' OR f.note_tag <> '') ORDER BY p.id`).all(coupleId)),
  // ── Galeriler ──
  listGalleries: (coupleId) => q(`SELECT g.*, (SELECT COUNT(*) FROM photos p WHERE p.gallery_id = g.id AND p.kind = 'secim') AS photo_count,
      (SELECT MIN(p.id) FROM photos p WHERE p.gallery_id = g.id AND p.kind = 'secim') AS first_photo_id
    FROM galleries g WHERE g.couple_id = ? ORDER BY g.sort, g.id`).all(coupleId),
  getGallery: (id) => q('SELECT * FROM galleries WHERE id = ?').get(id),
  addGallery: (coupleId, name) => {
    const n = q('SELECT COUNT(*) AS n FROM galleries WHERE couple_id = ?').get(coupleId).n;
    return Number(q('INSERT INTO galleries(couple_id, name, sort) VALUES(?, ?, ?)').run(coupleId, name || `Galeri ${n + 1}`, n + 1).lastInsertRowid);
  },
  renameGallery: (id, name) => q('UPDATE galleries SET name = ? WHERE id = ?').run(name, id),
  deleteGallery: (id) => q('DELETE FROM galleries WHERE id = ?').run(id),
  galleryPhotos: (galleryId) => q('SELECT * FROM photos WHERE gallery_id = ?').all(galleryId),
  // İlk galeri: yoksa "Galeri 1" açılır ve galerisiz eski seçim fotoğrafları ona bağlanır
  defaultGallery: (coupleId) => {
    let g = q('SELECT id FROM galleries WHERE couple_id = ? ORDER BY sort, id LIMIT 1').get(coupleId);
    const id = g ? g.id : Number(q("INSERT INTO galleries(couple_id, name, sort) VALUES(?, 'Galeri 1', 1)").run(coupleId).lastInsertRowid);
    q("UPDATE photos SET gallery_id = ? WHERE couple_id = ? AND kind = 'secim' AND gallery_id IS NULL").run(id, coupleId);
    return id;
  },
  unseenSignedContracts: () => q(`SELECT k.id, k.couple_id, k.signed_at, k.signer_name, c.name FROM contracts k JOIN couples c ON c.id = k.couple_id
    WHERE k.signed_at IS NOT NULL AND k.admin_seen_at IS NULL AND k.cancelled_at IS NULL ORDER BY k.signed_at DESC`).all(),
  markContractSeen: (id) => q("UPDATE contracts SET admin_seen_at = datetime('now') WHERE id = ?").run(id),
  // Kapora sözü: çift kaporayı ileri bir tarihte ödeyecek (ödenmiş sayılmaz)
  setDepositPromise: (id, amount, on, reminderId) => q('UPDATE couples SET deposit_promise = ?, deposit_promise_on = ?, deposit_reminder_id = ?, deposit_ask_at = NULL WHERE id = ?').run(amount || 0, on || null, reminderId || null, id),
  // ── İş takibi ──
  addCheck: (x) => q('INSERT OR IGNORE INTO checks(couple_id, event_id, title, kind, member_id) VALUES(?, ?, ?, ?, ?)').run(x.coupleId, x.eventId, x.title, x.kind, x.memberId || null),
  openChecks: () => q(`SELECT k.*, e.event_date, e.event_type, c.name AS couple_name, c.album_locked, t.name AS member_name
    FROM checks k JOIN events e ON e.id = k.event_id JOIN couples c ON c.id = k.couple_id LEFT JOIN team t ON t.id = k.member_id
    WHERE k.state = 'open' ORDER BY e.event_date, k.id`).all(),
  getCheck: (id) => q('SELECT * FROM checks WHERE id = ?').get(id),
  resolveCheck: (id, state) => q("UPDATE checks SET state = ?, resolved_at = datetime('now') WHERE id = ?").run(state, id),
  snoozeCheck: (id, until) => q('UPDATE checks SET snooze_until = ? WHERE id = ?').run(until, id),
  // Albüm siparişi
  firstCouplePhotoId: (coupleId) => (q(`SELECT p.id FROM photos p WHERE p.couple_id = ? ORDER BY EXISTS(SELECT 1 FROM favorites f WHERE f.photo_id = p.id) DESC, (p.kind = 'duzenli') DESC, p.id LIMIT 1`).get(coupleId) || {}).id || null,
  setAlbumDone: (id, on) => q("UPDATE couples SET album_done_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ?").run(on ? 1 : 0, id),
  setDepositAsk: (id) => q('UPDATE couples SET deposit_ask_at = ? WHERE id = ?').run(new Date().toISOString(), id),
  setModelAsk: (id) => q('UPDATE couples SET model_ask_at = ? WHERE id = ?').run(new Date().toISOString(), id),
  setAlbumChoice: (id, v) => q('UPDATE couples SET album_choice = ? WHERE id = ?').run(v, id),
  getOrder: (coupleId) => q('SELECT * FROM album_orders WHERE couple_id = ?').get(coupleId) || null,
  listOrders: () => q(`SELECT o.*, c.name AS couple_name, c.album_design_state, c.album_design_at, c.event_date FROM album_orders o JOIN couples c ON c.id = o.couple_id`).all(),
  saveOrder: (coupleId, x) => {
    q('INSERT OR IGNORE INTO album_orders(couple_id) VALUES(?)').run(coupleId);
    const keys = ['paket', 'boyut', 'sayfa', 'model', 'renk', 'note', 'plan_note', 'state', 'change_note'].filter((k) => x[k] !== undefined);
    if (keys.length) q(`UPDATE album_orders SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE couple_id = ?`).run(...keys.map((k) => String(x[k])), coupleId);
  },
  sendOrder: (coupleId) => q("UPDATE album_orders SET state = 'onay', round = round + 1, sent_at = datetime('now'), change_note = '', updated_at = datetime('now') WHERE couple_id = ?").run(coupleId),
  approveOrder: (coupleId) => q("UPDATE album_orders SET state = 'onaylandi', approved_at = datetime('now'), updated_at = datetime('now') WHERE couple_id = ?").run(coupleId),
  setOrderStamp: (coupleId, col, on) => { if (['lab_at', 'arrived_at'].includes(col)) q(`UPDATE album_orders SET ${col} = ${on ? "datetime('now')" : 'NULL'} WHERE couple_id = ?`).run(coupleId); },
  setCoupleName: (id, name) => q('UPDATE couples SET name = ? WHERE id = ?').run(name, id),
  setCouplePhone: (id, phone) => q('UPDATE couples SET phone = ? WHERE id = ?').run(phone || null, id),
  listEditedCouples: () => q(`SELECT c.id, c.name, c.ref_no, c.album_cover_id,
      (SELECT COUNT(*) FROM photos p WHERE p.couple_id = c.id AND p.kind = 'duzenli') AS edited_count,
      (SELECT COUNT(*) FROM favorites f WHERE f.couple_id = c.id) AS fav_count,
      (SELECT MAX(p.created_at) FROM photos p WHERE p.couple_id = c.id AND p.kind = 'duzenli') AS edited_at
    FROM couples c WHERE EXISTS(SELECT 1 FROM photos p WHERE p.couple_id = c.id AND p.kind = 'duzenli')
    ORDER BY edited_at DESC`).all(),
  markTourSeen: (id) => q("UPDATE couples SET tour_seen_at = datetime('now') WHERE id = ? AND tour_seen_at IS NULL").run(id),
  markAppOpen: (id) => q("UPDATE couples SET app_first_at = COALESCE(app_first_at, datetime('now')), app_last_at = datetime('now') WHERE id = ?").run(id),
  setDownloadOverride: (id, on) => q('UPDATE couples SET dl_override = ? WHERE id = ?').run(on ? 1 : 0, id),
  setAlbumDraft: (id, json) => q("UPDATE couples SET album_draft = ?, album_draft_at = datetime('now') WHERE id = ?").run(json || null, id),
  // Albümler ekranı: albüm işi olan çiftler (taslak, tasarım durumu, kilitli seçim ya da düzenlenmiş fotoğraf)
  listAlbumCouples: () => q(`SELECT c.id, c.name, c.ref_no, c.album_choice, c.album_draft, c.album_draft_at, c.album_design_state, c.album_design_at, c.album_locked, c.delivered_at, c.album_done_at,
      (SELECT COUNT(*) FROM photos p WHERE p.couple_id = c.id) AS photo_n,
      (SELECT COUNT(*) FROM favorites f WHERE f.couple_id = c.id) AS fav_count,
      (SELECT COUNT(*) FROM photos p WHERE p.couple_id = c.id AND p.kind = 'duzenli') AS edited_count,
      (SELECT COUNT(*) FROM album_pages a WHERE a.couple_id = c.id AND a.status = 'degisiklik') AS change_pages,
      o.boyut, o.lab_at, o.arrived_at, o.sent_at
    FROM couples c LEFT JOIN album_orders o ON o.couple_id = c.id
    WHERE c.album_draft IS NOT NULL OR c.album_design_state <> ''
      OR EXISTS(SELECT 1 FROM photos p WHERE p.couple_id = c.id AND p.kind = 'duzenli')
      OR (c.album_locked = 1 AND EXISTS(SELECT 1 FROM favorites f WHERE f.couple_id = c.id))`).all(),
  listProjects: () => q(`SELECT j.*, (SELECT COUNT(*) FROM project_photos p WHERE p.project_id = j.id) AS photo_count FROM album_projects j ORDER BY COALESCE(j.draft_at, j.created_at) DESC`).all(),
  getProject: (id) => q('SELECT * FROM album_projects WHERE id = ?').get(id) || null,
  addProject: (name, size) => Number(q('INSERT INTO album_projects(name, size) VALUES(?, ?)').run(name, size || '').lastInsertRowid),
  renameProject: (id, name) => q('UPDATE album_projects SET name = ? WHERE id = ?').run(name, id),
  setProjectDraft: (id, json) => q("UPDATE album_projects SET draft = ?, draft_at = datetime('now') WHERE id = ?").run(json || null, id),
  deleteProject: (id) => q('DELETE FROM album_projects WHERE id = ?').run(id),
  listAlbumcu: () => q('SELECT * FROM albumcu ORDER BY on_date, id').all(),
  getAlbumcu: (id) => q('SELECT * FROM albumcu WHERE id = ?').get(id) || null,
  albumcuOfCouple: (cid) => q("SELECT * FROM albumcu WHERE couple_id = ? AND kind = 'album' ORDER BY id DESC").get(cid) || null,
  addAlbumcu: (x) => Number(q('INSERT INTO albumcu(kind, couple_id, label, detail, amount, on_date, method, note) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
    .run(x.kind, x.coupleId || null, x.label || '', x.detail || '', x.amount || 0, x.onDate, x.method || '', x.note || '').lastInsertRowid),
  updateAlbumcu: (id, x) => q('UPDATE albumcu SET label = ?, detail = ?, amount = ?, on_date = ?, method = ?, note = ? WHERE id = ?').run(x.label || '', x.detail || '', x.amount || 0, x.onDate, x.method || '', x.note || '', id),
  deleteAlbumcu: (id) => q('DELETE FROM albumcu WHERE id = ?').run(id),
  // Labda olup tutarı girilmemiş siparişler
  albumcuPending: () => q(`SELECT o.*, c.name AS couple_name FROM album_orders o JOIN couples c ON c.id = o.couple_id
    WHERE o.lab_at IS NOT NULL AND o.arrived_at IS NULL AND NOT EXISTS (SELECT 1 FROM albumcu a WHERE a.couple_id = o.couple_id AND a.kind = 'album') ORDER BY o.lab_at`).all(),
  listProjectPhotos: (projectId) => q('SELECT * FROM project_photos WHERE project_id = ? ORDER BY id').all(projectId),
  getProjectPhoto: (id) => q('SELECT * FROM project_photos WHERE id = ?').get(id) || null,
  projectPhotoByUploadKey: (projectId, key) => q('SELECT id FROM project_photos WHERE project_id = ? AND upload_key = ?').get(projectId, key) || null,
  addProjectPhoto: (x) => Number(q('INSERT INTO project_photos(project_id, file_key, name, w, h, shot, upload_key) VALUES(?, ?, ?, ?, ?, ?, ?)').run(x.projectId, x.fileKey, x.name || '', x.w || null, x.h || null, x.shot || '', x.uploadKey || null).lastInsertRowid),
  deleteProjectPhoto: (id) => q('DELETE FROM project_photos WHERE id = ?').run(id),
  setDeliveryOnly: (id, x) => q('UPDATE couples SET delivery_only = ?, season = ?, event_type = ?, dlv_video = ?, album_limit = ? WHERE id = ?').run(x.on ? 1 : 0, x.season || '', x.eventType || '', x.video ? 1 : 0, x.limit, id),
  addTask: (x) => Number(q('INSERT INTO tasks(couple_id, check_id, title, member_id, due_date) VALUES(?, ?, ?, ?, ?)').run(x.coupleId || null, x.checkId || null, x.title, x.memberId || null, x.dueDate).lastInsertRowid),
  lastTask: () => q('SELECT * FROM tasks ORDER BY id DESC LIMIT 1').get(),
  getTask: (id) => q('SELECT * FROM tasks WHERE id = ?').get(id),
  openTasks: () => q(`SELECT k.*, c.name AS couple_name, t.name AS member_name, t.phone AS member_phone, t.active AS member_active, t.wa_optin AS member_optin
    FROM tasks k LEFT JOIN couples c ON c.id = k.couple_id LEFT JOIN team t ON t.id = k.member_id
    WHERE k.done_at IS NULL ORDER BY k.due_date, k.id`).all(),
  doneTasks: (limit = 30) => q(`SELECT k.*, c.name AS couple_name, t.name AS member_name FROM tasks k LEFT JOIN couples c ON c.id = k.couple_id LEFT JOIN team t ON t.id = k.member_id
    WHERE k.done_at IS NOT NULL ORDER BY k.done_at DESC LIMIT ?`).all(limit),
  setTaskDone: (id, done) => (done ? q("UPDATE tasks SET done_at = datetime('now') WHERE id = ?") : q('UPDATE tasks SET done_at = NULL WHERE id = ?')).run(id),
  updateTask: (id, x) => q('UPDATE tasks SET title = ?, member_id = ?, due_date = ? WHERE id = ?').run(x.title, x.memberId || null, x.dueDate, id),
  deleteTask: (id) => q('DELETE FROM tasks WHERE id = ?').run(id),
  setAlbumCover: (coupleId, photoId) => q('UPDATE couples SET album_cover_id = ? WHERE id = ?').run(photoId || null, coupleId),
  setCoverPhoto: (coupleId, photoId) => q('UPDATE couples SET cover_photo_id = ? WHERE id = ?').run(photoId || null, coupleId),
  addPhoto: ({ coupleId, fileKey, originalName, originalExt, kind, uploadKey, w = null, h = null, galleryId = null }) =>
    Number(q("INSERT INTO photos(couple_id, file_key, original_name, original_ext, uploaded_on, kind, upload_key, w, h, gallery_id) VALUES(?, ?, ?, ?, date('now'), ?, ?, ?, ?, ?)")
      .run(coupleId, fileKey, originalName, originalExt || null, kind === 'duzenli' ? 'duzenli' : 'secim', uploadKey || null, w, h, kind === 'duzenli' ? null : galleryId).lastInsertRowid),
  // Lightroom'dan yeniden yayın: dosyalar değişir, numara/seçim aynı kalır (rev önbelleği yeniler)
  replacePhotoFiles: (id, { fileKey, w = null, h = null }) => q('UPDATE photos SET file_key = ?, original_ext = NULL, w = ?, h = ?, rev = rev + 1 WHERE id = ?').run(fileKey, w, h, id),
  isFavorite: (photoId) => Boolean(q('SELECT 1 FROM favorites WHERE photo_id = ? LIMIT 1').get(photoId)),
  photoByUploadKey: (coupleId, uploadKey) => q('SELECT id FROM photos WHERE couple_id = ? AND upload_key = ?').get(coupleId, uploadKey),
  deletePhoto: (id) => q('DELETE FROM photos WHERE id = ?').run(id),

  // ── Favoriler ──
  setFavorite: (coupleId, photoId, on) => on
    ? q('INSERT OR IGNORE INTO favorites(couple_id, photo_id) VALUES(?, ?)').run(coupleId, photoId)
    : q('DELETE FROM favorites WHERE couple_id = ? AND photo_id = ?').run(coupleId, photoId),

  // ── Portfolyo ──
  listPortfolio: () => q('SELECT * FROM portfolio ORDER BY id DESC').all(),
  getPortfolioItem: (id) => q('SELECT * FROM portfolio WHERE id = ?').get(id),
  addPortfolioItem: ({ fileKey, tags = [], alt = '', igId = '', igPost = '' }) =>
    Number(q('INSERT INTO portfolio(file_key, category, tags, alt, ig_id, ig_post) VALUES(?, ?, ?, ?, ?, ?)').run(fileKey, tags[0] || '', JSON.stringify(tags), alt, igId, igPost).lastInsertRowid),
  portfolioByIg: (igId) => q("SELECT * FROM portfolio WHERE ig_id = ? AND ig_id <> ''").get(String(igId)),
  igImported: () => q("SELECT ig_id, ig_post FROM portfolio WHERE ig_id <> ''").all(),
  updatePortfolioItem: (id, { tags = [], alt }) => q('UPDATE portfolio SET category = ?, tags = ?, alt = ? WHERE id = ?').run(tags[0] || '', JSON.stringify(tags), alt, id),
  setPortfolioTags: (id, tags) => q('UPDATE portfolio SET category = ?, tags = ? WHERE id = ?').run(tags[0] || '', JSON.stringify(tags), id),
  deletePortfolioItem: (id) => q('DELETE FROM portfolio WHERE id = ?').run(id),

  // ── Talepler (yeni müşteri adayları) ──
  setLeadGift: (id, code) => q('UPDATE leads SET gift_code = ? WHERE id = ?').run(code, id),
  addLead: (l) => Number(q("INSERT INTO leads(name, phone, event_date, place, service, message, source, wa_consent, kvkk_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN datetime('now') END)")
    .run(l.name || '', l.phone || '', l.eventDate || null, l.place || '', l.service || '', l.message || '', l.source || 'site', l.waConsent ? 1 : 0, l.kvkk ? 1 : 0).lastInsertRowid),
  setLeadConsent: (id, waConsent) => q("UPDATE leads SET wa_consent = ?, kvkk_at = datetime('now') WHERE id = ?").run(waConsent ? 1 : 0, id),
  // KVKK: sonuçlanmayan ve 1 yıldır dokunulmamış talepler silinir
  // ── Albüm tasarım sayfaları ──
  listAlbumPages: (coupleId) => q('SELECT * FROM album_pages WHERE couple_id = ?').all(coupleId)
    .sort((a, b) => a.original_name.localeCompare(b.original_name, 'tr', { numeric: true }) || a.id - b.id),
  getAlbumPage: (id) => q('SELECT * FROM album_pages WHERE id = ?').get(id),
  albumPageByName: (coupleId, name) => q('SELECT * FROM album_pages WHERE couple_id = ? AND original_name = ?').get(coupleId, name),
  addAlbumPage: (coupleId, fileKey, name) => Number(q('INSERT INTO album_pages(couple_id, file_key, original_name) VALUES(?, ?, ?)').run(coupleId, fileKey, name).lastInsertRowid),
  // Revize sayfa: dosya değişir, inceleme sıfırlanır (çiftin önceki notu görünür kalır ki neyin düzeltildiği bilinsin)
  replaceAlbumPage: (id, fileKey) => q("UPDATE album_pages SET file_key = ?, status = 'bekliyor', version = version + 1, updated_at = datetime('now') WHERE id = ?").run(fileKey, id),
  reviewAlbumPage: (id, status, note) => q("UPDATE album_pages SET status = ?, note = ?, updated_at = datetime('now') WHERE id = ?").run(status, note, id),
  // Düzeltilip çiftin yeniden bakmasını bekleyen sayfalar
  revisedAlbumPages: (coupleId) => q("SELECT * FROM album_pages WHERE couple_id = ? AND version > 1 AND status = 'bekliyor'").all(coupleId),
  deleteAlbumPage: (id) => q('DELETE FROM album_pages WHERE id = ?').run(id),
  setAlbumDesign: (coupleId, state, bumpRound = false) => q(`UPDATE couples SET album_design_state = ?, album_design_at = datetime('now')${bumpRound ? ', album_design_round = album_design_round + 1' : ''} WHERE id = ?`).run(state, coupleId),

  // ── Teslim tutanakları ──
  // ── Hatırlatıcılar (stüdyonun kendi girdiği: "yarın 14:00 Ayşe ile görüşme") ──
  addReminder: (x) => Number(q('INSERT INTO reminders(title, due_date, due_time, person, phone, note, couple_id, lead_id) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
    .run(x.title, x.dueDate, x.dueTime || null, x.person || null, x.phone || null, x.note || null, x.coupleId || null, x.leadId || null).lastInsertRowid),
  updateReminder: (id, x) => q('UPDATE reminders SET title = ?, due_date = ?, due_time = ?, person = ?, phone = ?, note = ?, notified_at = NULL, pre_notified_at = NULL WHERE id = ?')
    .run(x.title, x.dueDate, x.dueTime || null, x.person || null, x.phone || null, x.note || null, id),
  getReminder: (id) => q('SELECT r.*, c.name AS couple_name FROM reminders r LEFT JOIN couples c ON c.id = r.couple_id WHERE r.id = ?').get(id),
  openReminders: () => q("SELECT r.*, c.name AS couple_name FROM reminders r LEFT JOIN couples c ON c.id = r.couple_id WHERE r.done_at IS NULL ORDER BY r.due_date, COALESCE(r.due_time, '99:99'), r.id").all(),
  doneReminder: (id) => q("UPDATE reminders SET done_at = datetime('now') WHERE id = ? AND done_at IS NULL").run(id).changes > 0,
  deleteReminder: (id) => q('DELETE FROM reminders WHERE id = ?').run(id),
  // Saati gelmiş (ya da saatsizse sabah 9'u geçmiş), henüz bildirilmemiş hatırlatıcılar
  remindersToNotify: (day, hm) => q("SELECT * FROM reminders WHERE done_at IS NULL AND notified_at IS NULL AND (due_date < ? OR (due_date = ? AND COALESCE(due_time, '09:00') <= ?))").all(day, day, hm),
  markReminderPreNotified: (id) => q("UPDATE reminders SET pre_notified_at = datetime('now') WHERE id = ?").run(id),
  markReminderNotified: (id) => q("UPDATE reminders SET notified_at = datetime('now') WHERE id = ?").run(id),

  // Ön randevular: tarihi belli olmayan çekimler (ör. dış çekim). Kesinleşince gerçek randevuya çevrilir.
  addPrebooking: (x) => Number(q('INSERT INTO prebookings(name, phone, event_type, est_text, est_date, price, deposit, note) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
    .run(x.name, x.phone || null, x.eventType || null, x.estText || null, x.estDate || null, x.price || 0, x.deposit || 0, x.note || null).lastInsertRowid),
  updatePrebooking: (id, x) => q('UPDATE prebookings SET name = ?, phone = ?, event_type = ?, est_text = ?, est_date = ?, price = ?, deposit = ?, note = ? WHERE id = ?')
    .run(x.name, x.phone || null, x.eventType || null, x.estText || null, x.estDate || null, x.price || 0, x.deposit || 0, x.note || null, id),
  setPrebookingReminder: (id, rid) => q('UPDATE prebookings SET reminder_id = ? WHERE id = ?').run(rid || null, id),
  setPrebookingCouple: (id, coupleId) => q('UPDATE prebookings SET couple_id = ? WHERE id = ?').run(coupleId, id),
  // Çiftin panele girişi: 30 dakikadan uzun aradan sonraki her açılış yeni ziyaret sayılır
  touchCouple: (id) => q(`UPDATE couples SET first_seen_at = COALESCE(first_seen_at, datetime('now')),
    visit_count = visit_count + CASE WHEN last_seen_at IS NULL OR last_seen_at < datetime('now', '-30 minutes') THEN 1 ELSE 0 END,
    last_seen_at = datetime('now') WHERE id = ?`).run(id),
  getPrebooking: (id) => q('SELECT * FROM prebookings WHERE id = ?').get(id),
  openPrebookings: () => q("SELECT * FROM prebookings WHERE couple_id IS NULL ORDER BY COALESCE(est_date, '9999'), id").all(),
  deletePrebooking: (id) => q('DELETE FROM prebookings WHERE id = ?').run(id),

  addDelivery: (x) => {
    const id = Number(q('INSERT INTO deliveries(couple_id, snapshot, signer_name, signature, ip, user_agent, hash) VALUES(?, ?, ?, ?, ?, ?, ?)')
      .run(x.coupleId, JSON.stringify(x.snapshot), x.signerName, x.signature, x.ip || null, x.userAgent || null, x.hash).lastInsertRowid);
    q("UPDATE couples SET delivered_at = datetime('now') WHERE id = ?").run(x.coupleId);
    return id;
  },
  listDeliveries: (coupleId) => q('SELECT id, couple_id, signer_name, created_at, snapshot FROM deliveries WHERE couple_id = ? ORDER BY id').all(coupleId),
  getDelivery: (id) => q('SELECT * FROM deliveries WHERE id = ?').get(id),

  // ── Hediye kuponları ──
  giftCodesFor: (coupleId) => q('SELECT g.*, u.name AS used_by FROM gift_codes g LEFT JOIN couples u ON u.id = g.used_couple_id WHERE g.couple_id = ? ORDER BY g.id').all(coupleId),
  giftByCode: (code) => q('SELECT g.*, c.name AS owner FROM gift_codes g JOIN couples c ON c.id = g.couple_id WHERE g.code = ?').get(code),
  addGiftCode: (coupleId, code, expiresOn) => q('INSERT INTO gift_codes(couple_id, code, expires_on) VALUES(?, ?, ?)').run(coupleId, code, expiresOn),
  useGiftCode: (id, leadId, coupleId) => q("UPDATE gift_codes SET used_at = datetime('now'), used_lead_id = COALESCE(?, used_lead_id), used_couple_id = ? WHERE id = ? AND used_couple_id IS NULL").run(leadId || null, coupleId, id).changes,
  markGiftLead: (id, leadId) => q('UPDATE gift_codes SET used_lead_id = ? WHERE id = ? AND used_couple_id IS NULL').run(leadId, id),
  giveGiftReward: (id) => q("UPDATE gift_codes SET reward_given_at = datetime('now') WHERE id = ?").run(id),
  giftUsedBy: (coupleId) => q('SELECT g.*, c.name AS owner FROM gift_codes g JOIN couples c ON c.id = g.couple_id WHERE g.used_couple_id = ?').get(coupleId),
  giftRewardsDue: () => q('SELECT g.*, c.name AS owner, u.name AS used_by FROM gift_codes g JOIN couples c ON c.id = g.couple_id JOIN couples u ON u.id = g.used_couple_id WHERE g.reward_given_at IS NULL').all(),
  giftStats: () => q('SELECT c.id, c.name, COUNT(g.id) AS total, SUM(g.used_couple_id IS NOT NULL) AS used FROM gift_codes g JOIN couples c ON c.id = g.couple_id GROUP BY c.id ORDER BY used DESC, c.name').all(),

  // ── Teklifler ──
  addQuote: (x) => Number(q(`INSERT INTO quotes(token, lead_id, name, phone, event_type, event_date, place, items_json, discount, deposit, note, valid_until)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(x.token, x.leadId || null, x.name, x.phone || '', x.eventType || '', x.eventDate || null, x.place || '', JSON.stringify(x.items || []), x.discount || 0, x.deposit || 0, x.note || '', x.validUntil || null).lastInsertRowid),
  updateQuote: (id, x) => q(`UPDATE quotes SET name = ?, phone = ?, event_type = ?, event_date = ?, place = ?, items_json = ?, discount = ?, deposit = ?, note = ?, valid_until = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(x.name, x.phone || '', x.eventType || '', x.eventDate || null, x.place || '', JSON.stringify(x.items || []), x.discount || 0, x.deposit || 0, x.note || '', x.validUntil || null, id),
  getQuote: (id) => q('SELECT * FROM quotes WHERE id = ?').get(id),
  quoteByToken: (token) => q('SELECT * FROM quotes WHERE token = ?').get(token),
  listQuotes: () => q('SELECT * FROM quotes ORDER BY id DESC LIMIT 300').all(),
  quotesForLeads: () => q('SELECT * FROM quotes WHERE lead_id IS NOT NULL ORDER BY id').all(),
  markQuoteViewed: (id) => q("UPDATE quotes SET viewed_at = datetime('now'), status = CASE WHEN status = 'hazir' THEN 'goruldu' ELSE status END WHERE id = ? AND viewed_at IS NULL").run(id).changes,
  acceptQuote: (id, name, phone) => q("UPDATE quotes SET status = 'kabul', accepted_at = datetime('now'), accepted_name = ?, accepted_phone = ? WHERE id = ? AND status <> 'kabul'").run(name, phone, id).changes,
  setQuoteCouple: (id, coupleId) => q('UPDATE quotes SET couple_id = ? WHERE id = ?').run(coupleId, id),
  deleteQuote: (id) => q('DELETE FROM quotes WHERE id = ?').run(id),

  purgeOldLeads: () => q("DELETE FROM leads WHERE couple_id IS NULL AND status IN ('yeni', 'gorusuldu', 'kayip') AND updated_at < datetime('now', '-1 year')").run().changes,
  setCoupleWaConsent: (id, on) => q("UPDATE couples SET wa_optin = ?, wa_consent_at = datetime('now') WHERE id = ?").run(on ? 1 : 0, id),
  updateLeadDetails: (id, l) => q("UPDATE leads SET name = COALESCE(NULLIF(?, ''), name), event_date = COALESCE(?, event_date), place = COALESCE(NULLIF(?, ''), place), service = COALESCE(NULLIF(?, ''), service), message = CASE WHEN ? = '' THEN message WHEN message = '' THEN ? ELSE message || char(10) || ? END, updated_at = datetime('now') WHERE id = ?")
    .run(l.name || '', l.eventDate || null, l.place || '', l.service || '', l.message || '', l.message || '', l.message || '', id),
  openLeadByPhone: (phone) => q("SELECT * FROM leads WHERE phone = ? AND status IN ('yeni', 'gorusuldu') ORDER BY id DESC LIMIT 1").get(phone),
  listLeads: () => q("SELECT * FROM leads ORDER BY CASE status WHEN 'yeni' THEN 0 WHEN 'gorusuldu' THEN 1 WHEN 'rezervasyon' THEN 2 ELSE 3 END, id DESC").all(),
  getLead: (id) => q('SELECT * FROM leads WHERE id = ?').get(id),
  setLeadStatus: (id, status, coupleId) => q("UPDATE leads SET status = ?, couple_id = COALESCE(?, couple_id), updated_at = datetime('now') WHERE id = ?").run(status, coupleId || null, id),
  deleteLead: (id) => q('DELETE FROM leads WHERE id = ?').run(id),
  countNewLeads: () => q("SELECT COUNT(*) AS n FROM leads WHERE status = 'yeni'").get().n,

  // ── Sözleşmeler (gönderilen metin dondurulur; imzalandıktan sonra değiştirilemez) ──
  activeContract: (coupleId) => q('SELECT * FROM contracts WHERE couple_id = ? AND cancelled_at IS NULL ORDER BY id DESC LIMIT 1').get(coupleId),
  getContract: (id) => q('SELECT * FROM contracts WHERE id = ?').get(id),
  createContract: (coupleId, snapshot) => {
    q("UPDATE contracts SET cancelled_at = datetime('now') WHERE couple_id = ? AND cancelled_at IS NULL AND signed_at IS NULL").run(coupleId);
    return Number(q('INSERT INTO contracts(couple_id, snapshot) VALUES(?, ?)').run(coupleId, snapshot).lastInsertRowid);
  },
  cancelContract: (id) => q("UPDATE contracts SET cancelled_at = datetime('now') WHERE id = ?").run(id),
  signContract: (id, f) => q(`UPDATE contracts SET signed_at = ?, signer_name = ?, signer_tc = ?, signer_address = ?, consent = ?, signature = ?, ip = ?, user_agent = ?, hash = ?
    WHERE id = ? AND signed_at IS NULL AND cancelled_at IS NULL`).run(f.signedAt, f.ad, f.tc, f.adres, f.izin, f.imza, f.ip, f.ua, f.hash, id).changes,

  // ── Telefon bildirimi abonelikleri ──
  addPushSub: (s) => q(`INSERT INTO push_subs(endpoint, kind, user_id, p256dh, auth, device) VALUES(?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET kind = excluded.kind, user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device`).run(s.endpoint, s.kind, s.userId, s.p256dh, s.auth, s.device || ''),
  deleteOwnPushSub: (endpoint, kind, userId) => q('DELETE FROM push_subs WHERE endpoint = ? AND kind = ? AND user_id = ?').run(endpoint, kind, userId),
  couplesWithPush: () => new Set(q("SELECT DISTINCT user_id FROM push_subs WHERE kind = 'couple'").all().map((r) => r.user_id)),
  deletePushSub: (endpoint) => q('DELETE FROM push_subs WHERE endpoint = ?').run(endpoint),
  listPushSubs: (kind, userId) => (kind === 'admin' ? q("SELECT * FROM push_subs WHERE kind = 'admin'").all() : q('SELECT * FROM push_subs WHERE kind = ? AND user_id = ?').all(kind, userId)),
  // ── Gönderilen bildirimler (aynı mesaj iki kez gitmesin) ──
  wasNotified: (key) => Boolean(q('SELECT 1 FROM notifications WHERE key = ?').get(key)),
  markNotified: (key) => q('INSERT OR IGNORE INTO notifications(key) VALUES(?)').run(key),
  notifiedSince: (key, isoDateTime) => Boolean(q('SELECT 1 FROM notifications WHERE key = ? AND sent_at >= ?').get(key, isoDateTime)),
  touchNotified: (key) => q("INSERT INTO notifications(key, sent_at) VALUES(?, datetime('now')) ON CONFLICT(key) DO UPDATE SET sent_at = datetime('now')").run(key),
  lastUploadDay: (coupleId) => q('SELECT MAX(uploaded_on) AS d FROM photos WHERE couple_id = ?').get(coupleId).d,

  // ── Görüşler ──
  addFeedback: ({ name, role, area, rating, message, device }) =>
    q('INSERT INTO feedback(name, role, area, rating, message, device) VALUES(?, ?, ?, ?, ?, ?)')
      .run(name, role, area, rating, message, device),
  listFeedback: () => q('SELECT * FROM feedback ORDER BY id DESC').all(),
  deleteFeedback: (id) => q('DELETE FROM feedback WHERE id = ?').run(id),

  // ── Demo sıfırlama: görüşler ve gerçek admin hesapları korunur ──
  resetDemoData: () => db.exec(`
    DELETE FROM contracts; DELETE FROM push_subs WHERE kind = 'couple'; DELETE FROM favorites; DELETE FROM ps_jobs; DELETE FROM photo_versions; DELETE FROM orig_purge; DELETE FROM photos; DELETE FROM videos; DELETE FROM event_team; DELETE FROM staff_payments; DELETE FROM staff_archive; DELETE FROM team_rates; DELETE FROM team; DELETE FROM packages; DELETE FROM events; DELETE FROM payments; DELETE FROM couples; DELETE FROM portfolio; DELETE FROM leads; DELETE FROM notifications; DELETE FROM activity; DELETE FROM project_photos; DELETE FROM album_projects; DELETE FROM albumcu;
    DELETE FROM settings WHERE key = 'hero_portfolio_id';
    DELETE FROM sessions WHERE kind = 'couple';
    DELETE FROM sessions WHERE kind = 'admin' AND user_id IN (SELECT id FROM admins WHERE username = 'demo');
  `),

  // ── Oturumlar ──
  createSession: (idHash, kind, userId, csrf, expiresAt) =>
    q('INSERT INTO sessions(id_hash, kind, user_id, csrf, expires_at) VALUES(?, ?, ?, ?, ?)').run(idHash, kind, userId, csrf, expiresAt),
  getSession: (idHash) => q('SELECT * FROM sessions WHERE id_hash = ? AND expires_at > ?').get(idHash, Date.now()),
  deleteSession: (idHash) => q('DELETE FROM sessions WHERE id_hash = ?').run(idHash),
  deleteSessionsFor: (kind, userId) => q('DELETE FROM sessions WHERE kind = ? AND user_id = ?').run(kind, userId),
  purgeSessions: () => q('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now()),
};
