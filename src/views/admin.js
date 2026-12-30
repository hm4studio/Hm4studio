'use strict';
// Yönetim paneli sayfaları.
const { h, raw } = require('./html');
const { panelLayout, statusBar, flash, icon } = require('./components');
const { photoTile, galleryTabs, logoutForm, formatDate, albumBar, planView } = require('./panel');
const { jobStatus, daysBetween, today, addDays } = require('../jobs');
const holidays = require('../holidays');
const { displayPhone, taskText } = require('../whatsapp');
const { payment, tl, shortDate, eventIndexes } = require('../appointments');
const journey = require('./journey');
const config = require('../config');

const SETTINGS_KEYS = ['gifts', 'cities', 'messages', 'contract', 'account', 'feedback', 'portfolio', 'team', 'packages', 'site', 'data'];
function adminNav(active, csrf, demoAdmin = false) {
  const items = [
    { href: '/admin', label: 'Bugün', key: 'couples', icon: 'users' },
    { href: '/admin/talepler', label: 'Talepler', key: 'leads', icon: 'whatsapp' },
    { href: '/admin/takvim', label: 'Takvim', key: 'calendar', icon: 'clock' },
    { href: '/admin/ciftler', label: 'Çiftler', key: 'list', icon: 'heart' },
    { href: '/admin/siparisler', label: 'Siparişler', key: 'orders', icon: 'book' },
    { href: '/admin/editor', label: 'Editör', key: 'editor', icon: 'image' },
    { href: '/admin/album', label: 'Albümler', key: 'album', icon: 'folder' },
    { href: '/admin/gorevler', label: 'Görevler', key: 'tasks', icon: 'tasks' },
    { href: '/admin/ekip', label: 'Ekip', key: 'team', icon: 'team' },
    { href: '/admin/rapor', label: 'Rapor', key: 'report', icon: 'chart' },
    { href: '/admin/hesap', label: 'Ayarlar', key: 'settings', icon: 'settings' },
    { href: '/admin/rehber', label: 'Panel rehberi', key: 'help', icon: 'help' },
  ];
  const cur = SETTINGS_KEYS.includes(active) && active !== 'team' ? 'settings' : active;
  return h`<nav class="panel-nav" aria-label="Yönetim menüsü">
    ${items.map((i) => h`<a class="panel-nav__link${i.key === 'settings' || i.key === 'help' ? ' panel-nav__link--keep' : ''}${i.key === 'help' ? ' panel-nav__link--icon' : ''}" href="${i.href}"${i.key === cur ? raw(' aria-current="page"') : ''}>${icon(i.icon)}<span>${i.label}</span></a>`)}
    ${logoutForm(csrf)}
  </nav>`;
}

// Telefonda alttaki sekme menüsü
function adminTabs(active, demoAdmin = false) {
  return [
    { href: '/admin', label: 'Bugün', icon: 'users', active: active === 'couples' },
    { href: '/admin/talepler', label: 'Talepler', icon: 'whatsapp', active: active === 'leads' },
    { href: '/admin/takvim', label: 'Takvim', icon: 'clock', active: active === 'calendar' },
    { href: '/admin/ciftler', label: 'Çiftler', icon: 'heart', active: active === 'list' },
    { href: '/admin/gorevler', label: 'Görevler', icon: 'tasks', active: active === 'tasks' },
  ];
}

const csrfField = (csrf) => h`<input type="hidden" name="csrf" value="${csrf}">`;

function flashBlock(f) {
  if (!f) return '';
  const cr = f.credentials;
  const text = cr?.text ? cr.text : cr ? `Merhaba ${cr.name || ''}, HM4 Studio panelinize bu bağlantıya dokunarak girebilirsiniz:\n${cr.link || cr.url}\n\nUygulamayı telefonunuzun ana ekranına eklerseniz ilk girişte bu bilgiler istenir:\nErişim kodu: ${cr.code}\nŞifre: ${cr.password}` : '';
  return h`
  ${flash(f.message, f.type)}
  ${cr ? h`
  <div class="credentials creds" role="status">
    <p class="creds__title">Çiftin giriş bilgileri${cr.sent ? h` <span class="muted">· WhatsApp'tan otomatik gönderildi</span>` : ''}</p>
    <div class="creds__grid">
      <div><span class="creds__label">Erişim kodu</span><span class="creds__value">${cr.code}</span></div>
      <div><span class="creds__label">Şifre</span><span class="creds__value">${cr.password}</span></div>
    </div>
    <p class="creds__url">${cr.link || cr.url}</p>
    <div class="creds__actions">
      ${cr.phone ? h`<a class="btn btn--primary btn--sm" href="https://wa.me/${cr.phone}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${icon('whatsapp')}WhatsApp'tan gönder</a>` : h`<a class="btn btn--primary btn--sm" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${icon('whatsapp')}WhatsApp'tan gönder</a>`}
      <button type="button" class="btn btn--outline btn--sm" data-copy="${text}">Mesajı kopyala</button>
    </div>
    <p class="creds__note">Şifre güvenlik nedeniyle yalnızca şimdi gösterilir. Kaybolursa "Şifre yenile" ile yenisini oluşturun.</p>
  </div>` : ''}`;
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
// Etkinlik türü renkleri (takvim, kartlar, etiketler)
const TYPE_CLASS = { 'Düğün': 'dugun', 'Nişan': 'nisan', 'Kına': 'kina', 'Söz': 'soz', 'Dış Çekim': 'dis' };
const typeClass = (t) => `t-${TYPE_CLASS[t] || 'diger'}`;
const typeChips = (types) => String(types || '').split(', ').filter(Boolean).map((t) => h`<span class="tchip ${typeClass(t)}">${t}</span>`);
const relDays = (n) => (n === 0 ? 'bugün' : n === 1 ? 'yarın' : n > 0 ? `${n} gün sonra` : `${-n} gün önce`);
const longDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });

// Ay takvimi: her günde o günün etkinlikleri (bir çiftin farklı günlerdeki etkinlikleri ayrı ayrı görünür)
function monthCalendar(monthEvents, ym, base = '/admin/takvim', pre = [], counts = null) {
  const { preWhen } = require('../appointments');
  const preDay = new Map(); const preMonth = [];
  for (const p of pre) { const w = preWhen(p); if (w.month !== ym) continue; if (w.exact) { const d = Number(w.date.slice(8)); if (!preDay.has(d)) preDay.set(d, []); preDay.get(d).push(p); } else preMonth.push({ p, w }); }
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // pazartesi başlangıç
  const t = today();
  const byDay = new Map();
  for (const e of monthEvents) {
    const d = Number(e.event_date.slice(8));
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(e);
  }
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= daysIn; d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  return h`
  <section class="cal" aria-labelledby="cal-title">
    <div class="cal__head">
      <h2 class="sec-title" id="cal-title">${MONTHS[m - 1]} <span class="sec-light">${y}</span></h2>
      <div class="cal__nav">
        <a class="cal__btn" href="${base}?ay=${prev}" aria-label="Önceki ay">${icon('left')}</a>
        <a class="cal__today" href="${base}">Bu ay</a>
        <a class="cal__btn" href="${base}?ay=${next}" aria-label="Sonraki ay">${icon('right')}</a>
      </div>
    </div>
    ${counts ? (() => {
      const now = t.slice(0, 7);
      const start = ym < now ? ym : now;
      const list = Array.from({ length: 12 }, (_, i) => { const [yy, mm] = start.split('-').map(Number); return new Date(Date.UTC(yy, mm - 1 + i, 1)).toISOString().slice(0, 7); });
      return h`<nav class="cal__months" aria-label="Aya git">${list.map((x, i) => {
        const n = counts[x] || {};
        const yr = i === 0 || x.endsWith('-01');
        return h`<a class="cal__mo${x === ym ? ' is-on' : ''}${x === now ? ' is-now' : ''}" href="${base}?ay=${x}"${x === ym ? raw(' aria-current="true"') : ''}><span>${MONTHS[Number(x.slice(5)) - 1]}${yr ? h` <small>${x.slice(0, 4)}</small>` : ''}</span><em>${n.ev ? h`<b>${n.ev}</b>` : ''}${n.pre ? h`<b class="r">${n.pre}</b>` : ''}</em></a>`;
      })}</nav>`;
    })() : ''}
    ${preMonth.length ? h`<p class="cal__pre">${icon('calendar')}<span><b>Bu ay ön randevu (gün belli değil, kesin değil):</b> ${preMonth.map(({ p, w }, i) => h`${i ? ', ' : ''}<a href="/admin/on-randevu/${p.id}" data-pv="on=${p.id}">${p.name}</a> <span class="muted">(${w.label})</span>`)}</span></p>` : ''}
    <div class="cal__grid" role="grid">
      ${DAYS.map((d) => h`<div class="cal__dow" role="columnheader">${d}</div>`)}
      ${cells.map((d) => {
        if (!d) return h`<div class="cal__cell cal__cell--empty"></div>`;
        const iso = `${ym}-${String(d).padStart(2, '0')}`;
        const list = byDay.get(d) || [];
        const pl = preDay.get(d) || [];
        const hol = holidays.on(iso);
        const top = hol[0];
        return h`<div class="cal__cell${iso === t ? ' is-today' : ''}${list.length > 1 ? ' is-busy' : ''}${pl.length ? ' has-pre' : ''}${top && top.kind !== 'onemli' ? ` hol--${top.kind}` : ''}${holidays.inRamazan(iso) ? ' is-ramazan' : ''}" role="gridcell">
          <a class="cal__day" href="/admin/randevu/yeni?tarih=${iso}" title="${shortDate(iso)} için randevu oluştur">${d}</a>
          ${hol.map((x) => h`<span class="cal__hol cal__hol--${x.kind}" title="${x.name}">${x.short}</span>`)}
          ${list.map((e) => h`<a class="cal__ev" href="/admin/ciftler/${e.couple_id}" data-pv="e=${e.id}" title="${e.couple_name} · ${e.event_type || 'Etkinlik'}${e.start_time ? ' · ' + e.start_time : ''}${e.flex ? ' · esnek tarih' : ''}">
            <span class="cal__ev-time">${e.start_time || ''}${e.flex ? '~' : ''}</span><span class="cal__ev-name">${e.couple_name}</span></a>`)}
          ${pl.map((p) => h`<a class="cal__ev cal__ev--pre" href="/admin/on-randevu/${p.id}" data-pv="on=${p.id}" title="Ön randevu (kesin değil) · ${p.name} · ${p.event_type || 'çekim'}${p.est_text ? ' · ' + p.est_text : ''}"><span class="cal__ev-time">Ön</span><span class="cal__ev-name">${p.name}</span></a>`)}
        </div>`;
      })}
    </div>
    <p class="cal__hint">Bir güne dokunarak o tarihe randevu oluşturun.${pre.length ? h` <span class="cal__legend"><i></i>Kırmızı: ön randevu (kesin değil)</span>` : ''}</p>
    <div class="cal__key" aria-label="Renkler">
      <span><i class="k-resmi"></i>Resmi tatil</span><span><i class="k-dini"></i>Dini bayram</span><span><i class="k-arefe"></i>Arefe (yarım gün)</span><span><i class="k-ram"></i>Ramazan ayı</span><span><i class="k-onemli"></i>Önemli gün</span>
    </div>
    ${(() => {
      const ml = holidays.month(ym);
      return ml.length ? h`<ul class="cal__special" aria-label="Bu ayın özel günleri">${ml.map((x) => h`<li><span>${Number(x.date.slice(8))} ${MONTHS[m - 1]}</span><em>${x.items.map((i) => i.name).join(' · ')}</em></li>`)}</ul>` : '';
    })()}
  </section>`;
}

// Kapora hatırlatmasını çifte iletme düğmesi: bildirimi açıksa telefonuna gider, değilse hazır WhatsApp mesajı açılır
function kaporaActs(couple, csrf, back = '') {
  const kapora = require('../kapora');
  const url = `/admin/ciftler/${couple.id}/kapora-hatirlat`, push = kapora.hasPush(couple), href = kapora.waHref(couple);
  const sent = couple.deposit_ask_at ? new Date(couple.deposit_ask_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const label = sent ? 'Tekrar hatırlat' : 'Çifte hatırlat';
  return h`<div class="kapact" data-sectir>
    ${!push && href ? h`<a class="btn btn--primary btn--sm" href="${href}" target="_blank" rel="noopener" data-sectir-wa="${url}">${icon('whatsapp')}${label}</a>`
    : h`<form method="post" action="${url}">${csrfField(csrf)}<input type="hidden" name="back" value="${back}"><button class="btn btn--primary btn--sm" type="submit">${icon('bell')}${label}</button></form>`}
    ${push && href ? h`<a class="btn btn--outline btn--sm" href="${href}" target="_blank" rel="noopener" data-sectir-wa="${url}">${icon('whatsapp')}WhatsApp</a>` : ''}
    <small data-sectir-st>${sent ? h`${icon('check')}Çifte iletildi: ${sent}` : push ? 'Paneline ve telefonuna gider' : href ? 'Hazır WhatsApp mesajı açılır, paneline de düşer' : 'Paneline düşer'}</small>
  </div>`;
}
const withoutDup = (r) => (r.person && !r.title.toLocaleLowerCase('tr-TR').includes(r.person.toLocaleLowerCase('tr-TR')) ? r.person : '');

// Program: önümüzdeki 7 gün (bugün dahil), gün gün
function programBlock(c, upcoming, tomorrowDue, reminders = [], csrf = '') {
  const t = today();
  const tm = addDays(t, 1);
  const end = addDays(t, 6);
  const list = upcoming.filter((e) => e.event_date >= t && e.event_date <= end);
  const rems = reminders.filter((r) => r.due_date > t && r.due_date <= end); // bugünküler Yapılacaklar'da
  const later = reminders.filter((r) => r.due_date > end);
  const days = [...new Set([...list.map((e) => e.event_date), ...rems.map((r) => r.due_date)])].sort();
  const rem = (r) => { const kc = require('../kapora').ofReminder(r); return h`
    <li class="prog__rem${kc ? ' has-act' : ''}">
      <a href="/admin/hatirlatma/${r.id}">${icon('bell')}<span class="prog__time">${r.due_time || 'Gün içinde'}</span>${r.title}${withoutDup(r) ? h` <span class="muted">· ${r.person}</span>` : ''}</a>
      ${kc ? kaporaActs(kc, csrf, 'bugun') : ''}
    </li>`; };
  const dayLabel = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
  const shoot = (e) => h`
    <li class="prog__shoot">
      <div class="prog__when"><b>${e.start_time || '—'}</b><span>${e.event_type || 'Etkinlik'}</span></div>
      <div class="prog__box">
        <div class="prog__head">
          <a class="prog__name" href="/admin/ciftler/${e.couple_id}">${e.couple_name}</a>
          ${e.couple_phone ? h`<a class="tmr__call" href="tel:+${e.couple_phone}" aria-label="${e.couple_name} ara">${icon('phone')}</a>` : ''}
        </div>
        ${e.venue || e.city ? h`<p class="prog__line">${[e.venue, e.city].filter(Boolean).join(' · ')}</p>` : ''}
        ${e.team ? h`<p class="prog__team">${String(e.team).split(/,\s*/).map((m) => h`<span class="tav" title="${m}">${initials(m)}</span>`)}</p>` : ''}
        ${e.package_detail ? h`<p class="prog__note">${e.package_detail}</p>` : ''}
      </div>
    </li>`;
  return h`
  <section class="prog" aria-labelledby="prog-title">
    <header class="sec-head">
      <h2 class="sec-title" id="prog-title">${icon('calendar')}Program</h2>
      <span class="sec-note">Önümüzdeki 7 gün</span>
    </header>
    ${days.length ? days.map((d) => h`
    <section class="prog__day${d <= tm ? ' is-tomorrow' : ''}">
      <h3 class="prog__date">${d === t ? h`<span class="prog__tag">Bugün</span>` : d === tm ? h`<span class="prog__tag">Yarın</span>` : ''}${dayLabel(d)}</h3>
      <ul class="prog__list">${list.filter((e) => e.event_date === d).map(shoot)}${rems.filter((r) => r.due_date === d).map(rem)}</ul>
    </section>`) : h`<p class="sec-empty">Önümüzdeki 7 günde çekim yok.</p>`}
    ${later.length ? h`<details class="prog__later"><summary>Sonraki hatırlatmalar (${later.length})</summary><ul class="prog__list">${later.map((r) => h`<li class="prog__rem"><a href="/admin/hatirlatma/${r.id}">${icon('bell')}<span class="prog__time">${formatDate(r.due_date)}${r.due_time ? ` ${r.due_time}` : ''}</span>${r.title}</a></li>`)}</ul></details>` : ''}
    ${tomorrowDue.length ? h`<p class="tmr__due">Yarın teslim: ${tomorrowDue.map((k, i) => h`${i ? ', ' : ''}<a href="/admin/ciftler/${k.id}">${k.name}</a>`)}</p>` : ''}
  </section>`;
}

// Takip listesi: dikkat isteyen işler (en acil üstte)

// Çiftin panele girişi: "bugün 14:20", "dün", "5 gün önce" (kayıtlar UTC)
function seenText(utc) {
  if (!utc) return '';
  const d = new Date(`${utc.replace(' ', 'T')}Z`);
  const local = new Date(d.getTime() + 3 * 3600 * 1000).toISOString();
  const day = local.slice(0, 10);
  const n = daysBetween(day, today());
  if (n <= 0) return `bugün ${local.slice(11, 16)}`;
  if (n === 1) return `dün ${local.slice(11, 16)}`;
  if (n < 30) return `${n} gün önce`;
  return formatDate(day);
}
const SEEN_SINCE = '2026-11-08'; // giriş takibi bu gün başladı; eski çiftler de 3 gün süre alır
function panelSeen(k) {
  return k.last_seen_at ? `Panele son giriş ${seenText(k.last_seen_at)}${k.visit_count > 1 ? ` · ${k.visit_count} kez girdi` : ''}` : 'Panele henüz girmedi';
}

// Ana ekrandaki uygulama ve bildirim durumu
function appSeen(k, { push = null } = {}) {
  const parts = [];
  if (k.app_last_at) parts.push(`Uygulama telefonunda · son açılış ${seenText(k.app_last_at)}`);
  else parts.push('Uygulamayı telefonuna eklemedi');
  if (push != null) parts.push(push ? 'bildirimler açık' : 'bildirimler kapalı');
  return parts.join(' · ');
}

function attentionItems(c, couples) {
  const t = today();
  const last = c.stages.length - 1;
  const items = [];
  for (const k of couples) {
    const pay = payment(k);
    const st = jobStatus(k, c.stages);
    let plan = {};
    try { plan = JSON.parse(k.plan_json || '{}') || {}; } catch { /* boş */ }
    if (st[0] === 'late') items.push({ k, level: 3, text: `Teslim ${daysBetween(k.due_date, t)} gün gecikti`, tag: 'Teslim' });
    else if (st[0] !== 'upcoming' && k.due_date && k.stage < last && k.due_date >= t && daysBetween(t, k.due_date) <= 7) items.push({ k, level: 2, text: `Teslime ${daysBetween(t, k.due_date)} gün kaldı`, tag: 'Teslim' });
    if (k.next_date && pay[2] > 0 && daysBetween(t, k.next_date) <= 14) items.push({ k, level: daysBetween(t, k.next_date) <= 3 ? 3 : 2, text: `Etkinlik ${relDays(daysBetween(t, k.next_date))}, ${tl(pay[2])} bakiye var`, tag: 'Ödeme' });
    if (k.next_date && !plan.saved && daysBetween(t, k.next_date) <= 10) items.push({ k, level: 1, text: 'Gün planı doldurulmadı', ctx: `etkinlik ${relDays(daysBetween(t, k.next_date))}`, tag: 'Plan' });
    if (k.contract_status === 'bekliyor') items.push({ k, level: k.next_date && daysBetween(t, k.next_date) <= 14 ? 2 : 1, text: 'Sözleşme onayı bekleniyor', tag: 'Sözleşme' });
    if (k.deposit_promise > 0 && k.deposit_promise_on && k.deposit_promise_on <= t) items.push({ k, level: k.deposit_promise_on < t ? 3 : 2, text: k.deposit_promise_on < t ? `Kapora sözü geçti: ${tl(k.deposit_promise)} (${formatDate(k.deposit_promise_on)})` : `Kapora günü bugün: ${tl(k.deposit_promise)}`, tag: 'Ödeme' });
    if (k.album_design_state === 'degisiklik') items.push({ k, level: 2, text: 'Albüm tasarımında değişiklik istendi', tag: 'Albüm' });
    if (!k.last_seen_at && k.stage < last && k.created_at && daysBetween([k.created_at.slice(0, 10), SEEN_SINCE].sort().pop(), t) >= 3) items.push({ k, level: 1, text: 'Panele hiç girmedi; giriş bilgilerini yeniden gönderin', tag: 'Panel' });
    const until = journey.keepUntil(c, k);
    if (until && until < t && !k.archived_at && k.photo_count > 0) items.push({ k, level: 1, text: 'İndirme süresi doldu; dosyaları sunucudan silebilirsiniz', tag: 'Dosyalar' });
  }
  // Tavsiye eden çifte borçlu olunan teşekkür hediyeleri
  for (const g of require('../db').giftRewardsDue()) {
    const k = couples.find((x) => x.id === g.couple_id);
    if (k) items.push({ k, level: 1, text: `Teşekkür hediyesi borçlusunuz: ${c.gifts?.reward || 'hediye'} (${g.used_by} kuponla geldi)`, tag: 'Hediye' });
  }
  // Aynı çiftin aynı başlıktaki işleri tek satırda: "Etkinlik yarın, 15.000 ₺ bakiye var · Gün planı doldurulmadı"
  const groups = new Map();
  for (const x of items) {
    const grp = todoGroup(x.tag, x.level);
    const key = `${x.k.id}:${grp}`;
    const g = groups.get(key) || { k: x.k, level: 0, grp, items: [] };
    g.level = Math.max(g.level, x.level);
    g.items.push(x);
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => {
    const hasWhen = g.items.some((x) => x.text.startsWith('Etkinlik'));
    const sorted = g.items.sort((a, b) => b.level - a.level);
    return { k: g.k, level: g.level, grp: g.grp, tag: sorted[0].tag, text: sorted.map((x) => (x.ctx && !hasWhen ? `${x.text} (${x.ctx})` : x.text)).join(' · ') };
  }).sort((a, b) => b.level - a.level);
}

// Çift satırı (panelde arama ve süzgeçle)
// Ön randevu satırı (çiftler listesinde kırmızı etiketle)
function preCard(p) {
  const { preWhen } = require('../appointments');
  const w = preWhen(p), t = today();
  const sortKey = w.date && w.date >= t.slice(0, 7) ? `0${w.date}` : w.date ? `1${99999999 - Number(w.date.replace(/-/g, ''))}` : '0~';
  const search = [p.name, p.phone, p.event_type, p.est_text, 'ön randevu'].join(' ').toLocaleLowerCase('tr-TR');
  return h`<li class="crow crow--pre" data-card data-pre data-sel="none" data-search="${search}" data-stage="pre" data-type="${p.event_type || ''}" data-pay="${p.deposit ? 'deposit' : 'none'}" data-date="${sortKey}">
    <a class="crow__link" href="/admin/on-randevu/${p.id}">
      <span class="crow__who"><span class="crow__name">${p.name} <span class="otag otag--pre">Ön randevu</span></span><span class="crow__sub">${p.event_type || 'Çekim'} · kesin değil</span></span>
      <span class="crow__date"><span>${w.exact ? shortDate(w.date) : w.label}</span><span class="crow__sub">${w.exact ? 'tahmini gün' : 'gün belli değil'}</span></span>
      <span class="crow__stage"><span class="crow__sub">Tarih netleşince randevuya çevirin</span></span>
      <span class="crow__pay">${p.deposit ? h`<span>${tl(p.deposit)}</span><span class="crow__sub">kapora</span>` : h`<span class="crow__sub">—</span>`}</span>
      <span class="crow__ready"></span>
    </a>
  </li>`;
}

function coupleCard(c, k) {
  const pay = payment(k);
  const t = today();
  const shown = k.next_date || k.event_date;
  const dlv = Boolean(k.delivery_only);
  const search = [k.name, k.full_name, k.partner_name, k.ref_no, k.phone, k.types, dlv ? 'yalnız teslim' : ''].join(' ').toLocaleLowerCase('tr-TR');
  const done = k.stage >= c.stages.length - 1;
  // Sıralama: önce yaklaşanlar (en yakın üstte), sonra geçmiş etkinlikler (en yeni üstte)
  const sortKey = k.next_date ? `0${k.next_date}` : shown ? `1${99999999 - Number(shown.replace(/-/g, ''))}` : '2';
  const urgent = pay[2] > 0 && k.next_date && daysBetween(t, k.next_date) <= 14;
  return h`<li class="crow${done ? ' is-done' : ''}" data-card data-sel="${k.album_locked ? 'done' : k.fav_count > 0 ? 'doing' : 'none'}" data-search="${search}" data-stage="${k.stage}" data-type="${k.types || ''}" data-pay="${pay[0]}" data-date="${sortKey}">
    <a class="crow__link" href="/admin/ciftler/${k.id}">
      <span class="crow__who"><span class="crow__name">${k.name}</span><span class="crow__sub">${dlv ? [k.event_type, k.season ? `${k.season} sezonu` : ''].filter(Boolean).join(' · ') || 'Önceki sezon' : k.types || 'Etkinlik yok'}</span></span>
      <span class="crow__date">${dlv ? h`<span class="otag otag--dlv">Yalnız teslim</span>` : shown ? h`<span>${shortDate(shown)}</span><span class="crow__sub">${k.next_date ? relDays(daysBetween(t, shown)) : 'tamamlandı'}</span>` : h`<span class="crow__sub">Tarih yok</span>`}</span>
      <span class="crow__stage">
        <span class="steps" aria-hidden="true">${c.stages.map((s, i) => h`<i class="${i < k.stage ? 'is-done' : i === k.stage ? 'is-now' : ''}"></i>`)}</span>
        <span class="crow__sub">${c.stages[k.stage] || c.stages[0]}${k.video_status ? ` · Video: ${k.video_status.toLocaleLowerCase('tr-TR')}` : ''}</span>
      </span>
      <span class="crow__pay${urgent ? ' is-urgent' : ''}">${dlv ? h`<span class="crow__sub">—</span>` : pay[0] === 'paid' ? h`<span class="crow__sub">Ödendi</span>` : pay[0] === 'none' ? h`<span class="crow__sub">Tutar yok</span>` : h`<span>${tl(pay[2])}</span><span class="crow__sub">kalan</span>`}</span>
      <span class="crow__ready" aria-label="Hazır olanlar">
        <span class="${k.photo_ready ? 'is-on' : ''}" title="Fotoğraf">F</span><span class="${k.video_ready ? 'is-on' : ''}" title="Video">V</span><span class="${k.album_ready ? 'is-on' : ''}" title="Albüm">A</span>${dlv ? '' : h`<span class="${k.contract_status === 'imzali' ? 'is-on' : ''}" title="${k.contract_status === 'imzali' ? 'Sözleşme onaylandı' : k.contract_status ? 'Sözleşme onay bekliyor' : 'Sözleşme gönderilmedi'}">S</span>`}<span class="${k.last_seen_at ? 'is-on' : ''}" title="${panelSeen(k)}">P</span><span class="${k.app_last_at ? 'is-on' : ''}" title="${appSeen(k)}">U</span>
      </span>
    </a>
  </li>`;
}

// Aşama panosu: her aşama bir sütun
function stageBoard(c, couples) {
  return h`<div class="board" data-board hidden>
    ${c.stages.map((s, i) => {
      const list = couples.filter((k) => k.stage === i).sort((a, b) => (a.next_date || a.event_date || '9').localeCompare(b.next_date || b.event_date || '9'));
      return h`<section class="board__col">
        <h3 class="board__head"><span>${s}</span><span class="board__count">${list.length}</span></h3>
        <ul class="board__list">${list.map((k) => {
          const pay = payment(k);
          return h`<li data-bcard data-sel="${k.album_locked ? 'done' : k.fav_count > 0 ? 'doing' : 'none'}" data-search="${[k.name, k.full_name, k.partner_name, k.ref_no, k.phone, k.types].join(' ').toLocaleLowerCase('tr-TR')}" data-stage="${k.stage}" data-type="${k.types || ''}" data-pay="${pay[0]}">
            <a class="bcard" href="/admin/ciftler/${k.id}">
              <strong>${k.name}</strong>
              <span class="bcard__meta">${shortDate(k.next_date || k.event_date) || 'Tarih yok'}</span>
              <span class="bcard__meta">${k.types || ''}</span>
              ${pay[2] > 0 ? h`<span class="bcard__pay">${tl(pay[2])} kalan</span>` : ''}
            </a></li>`;
        })}</ul>
      </section>`;
    })}
  </div>`;
}

// Yapılacaklar: bekleyen işler, gönderilecek mesajlar, tamamlanan seçimler, kabul edilen teklifler ve yeni talepler tek listede
const TAG_ICON = { Hatırlatma: ['bell', 'cek'], Teslim: ['gift', 'tes'], Ödeme: ['lira', 'pay'], Plan: ['calendar', 'cek'], Sözleşme: ['sign', 'soz'], Albüm: ['book', 'alb'], Hediye: ['gift', 'alb'], Dosyalar: ['folder', 'vid'], Mesaj: ['whatsapp', 'tes'], Ekip: ['users', 'soz'], Seçim: ['heart', 'sec'], Teklif: ['sign', 'pay'], Talep: ['inbox', 'sec'], Panel: ['users', 'soz'], Görev: ['tasks', 'pay'] };
// Yapılacaklar başlıkları: acil olanlar (gecikenler) üstte, diğerleri konusuna göre
const TODO_GROUPS = [
  { key: 'acil', title: 'Acil', icon: 'alert', tone: 'late', open: true },
  { key: 'secim', title: 'Seçimi duran çiftler', icon: 'heart', tone: 'alb', open: true },
  { key: 'mesaj', title: 'Gönderilecek mesajlar', icon: 'whatsapp', tone: 'tes', open: true },
  { key: 'gorev', title: 'Görevler', icon: 'tasks', tone: 'pay', open: true },
  { key: 'hatirlatma', title: 'Hatırlatmalar', icon: 'bell', tone: 'cek', open: true },
  { key: 'soz', title: 'Sözleşme onayı bekleyenler', icon: 'sign', tone: 'soz' },
  { key: 'alb', title: 'Albüm ve seçim', icon: 'book', tone: 'alb' },
  { key: 'pay', title: 'Ödeme ve gün planı', icon: 'lira', tone: 'pay' },
  { key: 'diger', title: 'Diğer', icon: 'folder', tone: 'vid' },
];
const TAG_GROUP = { Görev: 'gorev', Mesaj: 'mesaj', Ekip: 'mesaj', Hatırlatma: 'hatirlatma', Sözleşme: 'soz', Albüm: 'alb', Seçim: 'alb', Ödeme: 'pay', Plan: 'pay', Teklif: 'pay' };
function initials(name) {
  const up = (w) => (w || '').charAt(0).toLocaleUpperCase('tr-TR');
  const sides = String(name || '').split('&').map((x) => x.trim().split(/\s+/).filter(Boolean)).filter((x) => x.length);
  if (sides.length > 1) return up(sides[0][0]) + up(sides[1][0]);
  const w = sides[0] || [];
  return (up(w[0]) + (w.length > 1 ? up(w[w.length - 1]) : '')) || '•';
}
function greet() {
  const hr = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }).format(new Date()));
  return hr < 5 ? 'İyi geceler' : hr < 12 ? 'Günaydın' : hr < 18 ? 'İyi günler' : 'İyi akşamlar';
}
function todoGroup(tag, level) {
  if (TAG_GROUP[tag] === 'mesaj' || TAG_GROUP[tag] === 'hatirlatma' || TAG_GROUP[tag] === 'gorev') return TAG_GROUP[tag];
  return level >= 3 ? 'acil' : TAG_GROUP[tag] || 'diger';
}
const TAG_TAB = { Teslim: 'teslim', Ödeme: 'odeme', Plan: 'plan', Sözleşme: 'odeme', Albüm: 'album', Hediye: 'hediye', Dosyalar: 'ayar', Panel: 'ayar' };
function todoList(c, { couples, outbox, selections, quotes, newLeads, reminders = [], tasks = [], csrf = '' }) {
  const rows = [];
  const t0 = today();
  for (const x of tasks.filter((x) => x.due_date <= t0)) {
    rows.push({ grp: 'gorev', level: x.due_date < t0 ? 3 : 2, tag: 'Görev', name: x.title, href: '/admin/gorevler',
      text: `${x.member_name || 'Kişi atanmadı'} · ${x.due_date < t0 ? `${daysBetween(x.due_date, t0)} gün gecikti` : 'bugün'}`,
      actions: h`<form method="post" action="/admin/gorevler/${x.id}/tamam" class="inline-form">${csrfField(csrf)}<input type="hidden" name="back" value="/admin#yapilacaklar"><button class="btn btn--outline btn--sm" type="submit">${icon('check')}Yapıldı</button></form>` });
  }
  // Çekim günü geçmiş, ekip hakedişi onay bekleyen çekimler
  try {
    for (const g of require('../staff').overview(c.appointments?.eventTypes || [], t0.slice(0, 4)).pending) {
      rows.push({ grp: 'gorev', level: daysBetween(g.event_date, t0) > 3 ? 2 : 1, tag: 'Hakediş', name: `${g.couple_name} · ${g.event_type || 'Etkinlik'}`, href: '/admin/rapor#onay-bekleyen',
        text: `Çekim yapıldı mı? ${g.members.map((m) => m.name).join(', ')} · ${tl(g.total)}`,
        actions: h`<form method="post" action="/admin/ekip/cekim/${g.event_id}/onay" class="inline-form">${csrfField(csrf)}<input type="hidden" name="back" value="/admin#yapilacaklar"><button class="btn btn--outline btn--sm" type="submit">${icon('check')}Çekim yapıldı</button></form>` });
    }
  } catch { /* rapor verisi alınamazsa listeyi bozma */ }
  const t = today();
  const hmNow = require('../reminders').nowHm();
  for (const r of reminders.filter((x) => x.due_date < t || (x.due_date === t && x.due_time && x.due_time <= hmNow))) {
    const kc = require('../kapora').ofReminder(r);
    rows.push({ grp: 'hatirlatma', level: 0, past: true, tag: 'Hatırlatma', name: r.title, href: `/admin/hatirlatma/${r.id}`,
      text: [r.due_date < t ? `${formatDate(r.due_date)} (geçti)` : `Bugün ${r.due_time} (geçti)`, r.person, r.couple_name, r.note].filter(Boolean).join(' · '),
      actions: h`${kc ? kaporaActs(kc, csrf, 'bugun') : r.phone ? h`<a class="btn btn--text btn--sm" href="https://wa.me/${r.phone}" target="_blank" rel="noopener" aria-label="WhatsApp">${icon('whatsapp')}</a><a class="btn btn--text btn--sm" href="tel:+${r.phone}" aria-label="Ara">${icon('phone')}</a>` : ''}
        <form method="post" action="/admin/hatirlatma/${r.id}/ertele" class="inline-form">${csrfField(csrf)}<button class="btn btn--text btn--sm" type="submit" title="Yarına ertele">Yarın</button></form>
        <form method="post" action="/admin/hatirlatma/${r.id}/tamam" class="inline-form">${csrfField(csrf)}<button class="btn btn--primary btn--sm" type="submit">${icon('check')}Tamam</button></form>` });
  }
  for (const x of attentionItems(c, couples)) {
    rows.push({ grp: x.grp, level: x.level, tag: x.tag, name: x.k.name, href: `/admin/ciftler/${x.k.id}`, text: x.text,
      actions: h`<a class="go go--${(TAG_ICON[x.tag] || ['', 'soz'])[1]}" href="/admin/ciftler/${x.k.id}#${TAG_TAB[x.tag] || 'ozet'}" aria-label="${x.k.name} aç">${icon('right')}</a>` });
  }
  for (const x of require('../secim').stalled(couples, c.stages.length - 1)) {
    rows.push({ grp: 'secim', level: 1, tag: 'Seçim', name: x.k.name, href: `/admin/ciftler/${x.k.id}#album`, text: x.text, pct: x.pct, outbox: { keys: [x.key], coupleId: x.k.id },
      actions: h`${x.href ? h`<a class="btn btn--primary btn--sm" href="${x.href}" target="_blank" rel="noopener" data-outbox-send>${icon('whatsapp')}Hatırlat</a>` : ''}<button type="button" class="btn btn--text btn--sm" data-outbox-skip>1 hafta sustur</button>` });
  }
  for (const x of outbox) {
    rows.push({ grp: 'mesaj', level: x.noPush ? 3 : 2, tag: x.team ? 'Ekip' : 'Mesaj', name: x.to, href: x.coupleId && !x.team ? `/admin/ciftler/${x.coupleId}` : '', text: x.noPush ? `${x.label} · bildirimleri kapalı, haberi olmadı` : x.label, outbox: x,
      actions: h`<a class="btn btn--primary btn--sm" href="${x.href}" target="_blank" rel="noopener" data-outbox-send>${icon('whatsapp')}${x.noPush ? 'WhatsApp’tan bildir' : 'Gönder'}</a><button type="button" class="btn btn--text btn--sm" data-outbox-skip title="Göndermeden listeden kaldır">Atla</button>` });
  }
  for (const { k, names } of selections) {
    rows.push({ grp: 'alb', level: 2, tag: 'Seçim', name: k.name, href: `/admin/ciftler/${k.id}#album`, text: `Albüm seçimini tamamladı (${names.length} kare). Albüm tasarımını hazırlayın.`,
      actions: h`<button type="button" class="btn btn--text btn--sm" data-copy="${names.join(' ')}" title="Seri numaralarını boşlukla ayrılmış olarak kopyalar (Lightroom/Bridge araması için)">Kopyala</button><a class="btn btn--outline btn--sm" href="/admin/ciftler/${k.id}/secim.txt">${icon('download')}Liste</a>` });
  }
  for (const q of quotes) {
    rows.push({ grp: 'acil', level: 3, tag: 'Teklif', name: q.accepted_name || q.name, href: `/admin/teklif/${q.id}`, text: `Teklifi kabul etti (${tl(require('./quotes').total(q))})`,
      actions: h`<a class="btn btn--primary btn--sm" href="/admin/randevu/yeni?teklif=${q.id}">Randevuya çevir</a>` });
  }
  if (newLeads) rows.push({ grp: 'acil', level: 2, tag: 'Talep', name: `${newLeads} yeni talep`, href: '/admin/talepler', text: 'Yanıt bekliyor', actions: h`<a class="btn btn--outline btn--sm" href="/admin/talepler">Talepler</a>` });
  return rows.sort((a, b) => b.level - a.level);
}

// Çiftler: tüm randevular, arama/süzme, liste ve aşama görünümü
function couplesPage(c, { couples, csrf, flash: f, demoAdmin, prebookings = [] }) {
  const o = c.appointments || {};
  const body = h`
  <div class="container">
    ${flashBlock(f)}
    ${require('./orders').seg('list')}
    <div class="panel-title-row"><h1 class="page-title">Çiftler</h1><a class="btn btn--primary btn--sm" href="/admin/randevu/yeni">${icon('plus')}Yeni randevu</a></div>
    ${require('./guide').hint('list')}
    <section class="couples" aria-labelledby="cards-title">
      <header class="sec-head cards-head">
        <h2 class="sec-title" id="cards-title">Tümü <span class="sec-count" data-card-count>${couples.length}</span></h2>
        <div class="seg" role="tablist" aria-label="Görünüm">
          <button type="button" class="seg__btn is-on" data-view="cards" role="tab" aria-selected="true">Liste</button>
          <button type="button" class="seg__btn" data-view="board" role="tab" aria-selected="false">Aşamalar</button>
        </div>
        <a class="btn btn--text btn--sm" href="/admin/arw" title="Eski seçim listesiyle ARW'leri bul">${icon('folder')}ARW Bulucu</a>
        <a class="btn btn--text btn--sm" href="/admin/panel-girisleri">${icon('eye')}Panel girişleri</a>
        <a class="btn btn--text btn--sm" href="/admin/randevular.csv">${icon('download')}Excel</a>
      </header>
      <div class="card-filters" data-card-filters>
        <label class="sr-only" for="q">Ara</label>
        <input id="q" type="search" placeholder="Ara: isim, telefon, randevu no" data-f-q autocomplete="off">
        <label class="sr-only" for="f-stage">Aşama</label>
        <select id="f-stage" data-f-stage><option value="">Tüm aşamalar</option>${prebookings.length ? h`<option value="pre">Ön randevular</option>` : ''}${c.stages.map((s, i) => h`<option value="${i}">${s}</option>`)}</select>
        <label class="sr-only" for="f-type">Tür</label>
        <select id="f-type" data-f-type><option value="">Tüm türler</option>${(o.eventTypes || []).map((x) => h`<option>${x}</option>`)}</select>
        <label class="sr-only" for="f-pay">Ödeme</label>
        <select id="f-pay" data-f-pay><option value="">Tüm ödemeler</option><option value="unpaid">Ödeme bekleniyor</option><option value="deposit">Kapora alındı</option><option value="paid">Ödendi</option><option value="none">Tutar girilmedi</option></select>
        <label class="sr-only" for="f-sel">Seçim</label>
        <select id="f-sel" data-f-sel><option value="">Seçim: tümü</option><option value="done">Seçim yapan</option><option value="doing">Seçim sürüyor</option><option value="none">Seçim yok</option></select>
        <label class="sr-only" for="f-sort">Sıralama</label>
        <select id="f-sort" data-f-sort><option value="date">Tarihe göre</option><option value="new">En yeni kayıt</option></select>
      </div>
      ${couples.length ? h`<div class="crow-head" aria-hidden="true"><span>Çift</span><span>Tarih</span><span>Aşama</span><span>Bakiye</span><span>Hazır</span></div>
        <ul class="ccards crows" data-cards>${prebookings.map((p) => preCard(p))}${couples.map((k) => coupleCard(c, k))}</ul>
        ${stageBoard(c, couples)}
        <p class="sec-empty" data-cards-empty hidden>Aramaya uyan çift yok.</p>
        <p class="crow-legend">Hazır: <b>F</b> fotoğraf · <b>V</b> video · <b>A</b> albüm · <b>S</b> sözleşme onaylı</p>`
        : h`<p class="sec-empty">Henüz randevu yok. <a href="/admin/randevu/yeni">İlk randevuyu oluşturun.</a></p>`}
    </section>
  </div>`;
  return panelLayout(c, { title: 'Çiftler', csrf, nav: adminNav('list', csrf, demoAdmin), home: '/admin', tabs: adminTabs('list', demoAdmin), body, scripts: ['/js/dashboard.js?v=25'] });
}

// Bugünün hatırlatmaları: saati geçene kadar Bugün ekranının en üstünde
function remNotice(list, csrf) {
  if (!list.length) return '';
  return h`<section class="remnote" aria-labelledby="remnote-title">
    <div class="remnote__hd"><span class="remnote__ic" aria-hidden="true">${icon('bell')}</span><h2 id="remnote-title">Bugün hatırlatma</h2></div>
    <ul class="remnote__list">${list.map((r) => h`<li${r.due_time ? raw(` data-until="${r.due_time}"`) : ''}>
      <a class="remnote__m" href="/admin/hatirlatma/${r.id}"><b>${r.due_time || 'Gün içi'}</b><span><strong>${r.title}</strong>${[r.person, r.couple_name, r.note].filter(Boolean).length ? h`<em>${[r.person, r.couple_name, r.note].filter(Boolean).join(' · ')}</em>` : ''}</span></a>
      <span class="remnote__a">${r.phone ? h`<a class="remnote__ib" href="https://wa.me/${r.phone}" target="_blank" rel="noopener" aria-label="WhatsApp">${icon('whatsapp')}</a><a class="remnote__ib" href="tel:+${r.phone}" aria-label="Ara">${icon('phone')}</a>` : ''}
        <form method="post" action="/admin/hatirlatma/${r.id}/tamam" class="inline-form">${csrfField(csrf)}<button class="remnote__ok" type="submit" aria-label="Tamam, yapıldı" title="Tamam">${icon('check')}</button></form></span>${(() => { const kc = require('../kapora').ofReminder(r); return kc ? kaporaActs(kc, csrf, 'bugun') : ''; })()}</li>`)}</ul>
  </section>`;
}

// Görev verilen kişiye WhatsApp bildirimi (Bugün ve Görevler ekranının üstünde)
function taskNotice(items) {
  if (!items.length) return '';
  return h`<section class="wanote" data-outbox data-wa-banner aria-labelledby="wanote-title">
    <div class="wanote__hd"><span class="wanote__ic" aria-hidden="true">${icon('whatsapp')}</span>
      <div><h2 id="wanote-title">Görev verilen kişiye haber verin</h2><p>WhatsApp'tan bildirin; gönderince listeden düşer.</p></div></div>
    <ul class="wanote__list">${items.map((x) => h`<li data-outbox-item data-keys="${x.keys.join(',')}">
      <span class="wanote__m"><strong>${x.to}</strong><span>${x.text.split('\n').find((l) => l.startsWith('•'))?.slice(2) || x.label}</span></span>
      <a class="btn btn--primary btn--sm" href="${x.href}" target="_blank" rel="noopener" data-outbox-send>${icon('whatsapp')}Gönder</a>
      <button type="button" class="btn btn--text btn--sm" data-outbox-skip title="Göndermeden kaldır">Atla</button></li>`)}</ul>
  </section>`;
}

// Son gelişmeler: çiftlerin yaptıkları (seçim, onay, indirme…) — görülmeyenler altın noktalı
const ACT = { secim: ['heart', 'sec', 'Seçim'], album: ['book', 'alb', 'Albüm'], siparis: ['check', 'pay', 'Albüm'], sozlesme: ['sign', 'soz', 'Sözleşme'], plan: ['calendar', 'cek', 'Diğer'], teklif: ['sign', 'pay', 'Teklif ve talep'], talep: ['inbox', 'sec', 'Teklif ve talep'], indirme: ['download', 'vid', 'Diğer'], sistem: ['alert', 'pay', 'Diğer'] };
const ACT_FILTERS = ['Seçim', 'Albüm', 'Sözleşme', 'Teklif ve talep', 'Diğer'];
function actWhen(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'şimdi';
  if (min < 60) return `${min} dk önce`;
  if (min < 180) return `${Math.floor(min / 60)} saat önce`;
  const loc = new Date(new Date(iso).getTime() + 3 * 3600e3).toISOString();
  const n = daysBetween(loc.slice(0, 10), today());
  if (n <= 0) return `Bugün ${loc.slice(11, 16)}`;
  if (n === 1) return `Dün ${loc.slice(11, 16)}`;
  return new Date(`${loc.slice(0, 10)}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
}
function actRow(a) {
  const [ic, tone, grp] = ACT[a.kind] || ['bell', 'soz', 'Diğer'];
  const text = String(a.text).replace(/\n+/g, ' · ');
  const name = a.couple_name || '', starts = name && text.startsWith(name);
  return h`<li class="act__row${a.seen_at || a.done_at ? '' : ' is-new'}" data-grp="${grp}" data-act="${a.id}">
    <span class="aitem__av av--${tone}">${icon(ic)}</span>
    <a class="act__m" href="${a.url || '/admin'}"><span>${name ? h`<strong>${name}</strong>${starts ? text.slice(name.length) : ` · ${text}`}` : text}</span><small>${actWhen(a.created_at)}</small></a>
    <span class="act__b">${a.action_label && !a.done_at ? h`<a class="btn btn--outline btn--sm act__go" href="${a.action_url}">${a.action_label}</a>` : ''}
    <button type="button" class="btn btn--sm act__ok" data-act-done="${a.done_at ? '0' : '1'}">${a.done_at ? 'Geri al' : h`${icon('check')}Tamam`}</button></span>
  </li>`;
}
function activityBlock(list, open) {
  return h`<section class="act" aria-labelledby="act-title" data-act-box>
    <div class="ahd"><h2 id="act-title">Son gelişmeler</h2>${open ? h`<span class="act__new">${open} bekliyor</span>` : ''}<span class="act__hd">${list.length > 1 ? h`<button type="button" data-act-all="${list[0].id}" data-n="${open}">Hepsi tamam</button>` : ''}<a href="/admin/gelismeler">Tümü</a></span></div>
    ${list.length ? h`<ul class="abox act__list">${list.map(actRow)}</ul>` : h`<p class="abox act__none">${icon('check')}Hepsine baktınız, bekleyen gelişme yok.</p>`}
  </section>`;
}
function activityPage(c, { list, open = 0, tab = 'acik', csrf, demoAdmin }) {
  const body = h`
  <div class="container act-page" data-act-box>
    <a class="back-link" href="/admin">${icon('left')}Bugün</a>
    <h1 class="page-title">Son gelişmeler</h1>
    <nav class="oseg" aria-label="Gelişmeler"><a href="/admin/gelismeler"${tab === 'acik' ? raw(' aria-current="page"') : ''}>Bekleyen${open ? ` ${open}` : ''}</a><a href="/admin/gelismeler?tur=tamam"${tab === 'tamam' ? raw(' aria-current="page"') : ''}>Tamamlanan</a></nav>
    ${list.length ? h`<div class="act__chips" role="toolbar" aria-label="Süz">
      <button type="button" class="chip is-on" data-act-f="">Tümü</button>
      ${ACT_FILTERS.map((g) => h`<button type="button" class="chip" data-act-f="${g}">${g}</button>`)}
    </div><ul class="abox act__list">${list.map(actRow)}</ul>` : h`<p class="muted">${tab === 'tamam' ? 'Henüz tamam dediğiniz bir gelişme yok.' : 'Bekleyen gelişme yok. Çiftler seçim yaptıkça, onay verdikçe burada görünecek.'}</p>`}
  </div>`;
  return panelLayout(c, { title: 'Son gelişmeler', csrf, nav: adminNav('couples', csrf, demoAdmin), home: '/admin', tabs: adminTabs('couples', demoAdmin), body, scripts: ['/js/dashboard.js?v=25'] });
}

// Panel girişleri: sezona göre kaç çift panele girdi, kim hiç girmedi
function panelLoginsPage(c, { couples, year, years, csrf, demoAdmin }) {
  const list = couples.filter((k) => (k.event_date || k.created_at || '').slice(0, 4) === String(year))
    .sort((a, b) => (a.last_seen_at ? 1 : 0) - (b.last_seen_at ? 1 : 0) || (b.last_seen_at || '').localeCompare(a.last_seen_at || '') || (a.event_date || '').localeCompare(b.event_date || ''));
  const seen = list.filter((k) => k.last_seen_at).length;
  const app = list.filter((k) => k.app_last_at).length;
  const pct = list.length ? Math.round((seen / list.length) * 100) : 0;
  const ini = (n) => (n || '').split(/\s*(?:&|ve|-)\s*|\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toLocaleUpperCase('tr-TR')).join('');
  const date = (d) => d ? d.slice(0, 10).split('-').reverse().slice(0, 2).join('.') : '';
  const row = (k) => h`<li class="act__row" data-grp="${k.last_seen_at ? 'Girdi' : 'Girmedi'}">
    <span class="aitem__av av--${k.last_seen_at ? 'sec' : 'pay'}">${ini(k.name)}</span>
    <a class="act__m" href="/admin/ciftler/${k.id}"><span><strong>${k.name}</strong></span><small>${[k.event_date ? `Düğün ${date(k.event_date)}` : '', k.last_seen_at ? `son giriş ${seenText(k.last_seen_at)} · ${k.visit_count} kez` : 'panele hiç girmedi'].filter(Boolean).join(' · ')}</small></a>
    ${k.last_seen_at ? h`<span class="muted" title="${appSeen(k)}">${icon(k.app_last_at ? 'phone' : 'eye')}</span>` : h`<a class="btn btn--outline btn--sm act__go" href="/admin/ciftler/${k.id}#access-title">Bilgi gönder</a>`}
  </li>`;
  const body = h`
  <div class="container act-page">
    <a class="back-link" href="/admin/ciftler">${icon('left')}Çiftler</a>
    <h1 class="page-title">Panel girişleri</h1>
    <div class="act__chips act__chips--season" role="toolbar" aria-label="Sezon">
      ${years.map((y) => h`<a class="chip${y === year ? ' is-on' : ''}" href="/admin/panel-girisleri?sezon=${y}">${y} sezonu</a>`)}
    </div>
    <div class="stats stats--4">
      <div class="stat"><span class="stat__num">${list.length}</span><span class="stat__label">Toplam çift</span></div>
      <div class="stat"><span class="stat__num">${seen}</span><span class="stat__label">Panele giren · %${pct}</span></div>
      <div class="stat"><span class="stat__num">${app}</span><span class="stat__label">Uygulamayı kuran</span></div>
      <div class="stat"><span class="stat__num">${list.length - seen}</span><span class="stat__label">Hiç girmeyen</span></div>
    </div>
    <div class="act__chips" role="toolbar" aria-label="Süz">
      <button type="button" class="chip is-on" data-act-f="">Tümü</button>
      <button type="button" class="chip" data-act-f="Girdi">Girdi</button>
      <button type="button" class="chip" data-act-f="Girmedi">Girmedi</button>
    </div>
    ${list.length ? h`<ul class="abox act__list">${list.map(row)}</ul>` : h`<p class="muted">Bu sezonda çift yok.</p>`}
    <p class="muted">Giriş takibi 8 Kasım 2026'da başladı; daha önce giren çiftler, o tarihten sonra girdilerse görünür.</p>
  </div>`;
  return panelLayout(c, { title: 'Panel girişleri', csrf, nav: adminNav('list', csrf, demoAdmin), home: '/admin', tabs: adminTabs('list', demoAdmin), body, scripts: ['/js/dashboard.js?v=25'] });
}

// Bildirimi kapalı çifte gitmeyen haberin kısa adı (Bugün ekranı)
const NOPUSH_TEXT = { karedegisim: 'Kare değişimi istendi', albumTasarim: 'Albümü onaya gitti', albumRevize: 'Albüm değişiklikleri onaya gitti', albumSiparis: 'Albüm siparişi onaya gitti', sozlesme: 'Sözleşmesi onaya gitti', fotograflar: 'Seçim fotoğrafları yüklendi', teslim: 'Teslimatı hazır' };
function dashboard(c, { activity = [], openActivity = 0, outbox = [], selections = [], quotes = [], newLeads = 0, reminders = [], prebookings = [], signed = [], disk = null, adminName = '', checks = [], orderPrompts = [], tasks = [], team = [], couples, monthEvents, upcoming, ym, csrf, flash: f, demoAdmin }) {
  const t = today();
  const tm = addDays(t, 1);
  const tomorrowDue = couples.filter((k) => k.due_date === tm && k.stage < c.stages.length - 1);
  const balance = couples.reduce((s, k) => s + payment(k)[2], 0);
  const late = couples.filter((k) => jobStatus(k, c.stages)[0] === 'late').length;
  const newTasks = outbox.filter((x) => x.type === 'gorevYeni');
  const todo = todoList(c, { couples, outbox: outbox.filter((x) => x.type !== 'gorevYeni'), selections, quotes, newLeads, reminders, tasks, csrf });
  const todayN = upcoming.filter((e) => e.event_date === t).length;
  const weekN = upcoming.filter((e) => e.event_date <= addDays(t, 6)).length;
  const o = c.appointments || {};
  const nChecks = checks.reduce((n, g) => n + g.items.length, 0);
  const stalled = todo.filter((x) => x.grp === 'secim');
  const top = todo.filter((x) => x.grp !== 'secim' && !x.past && !x.outbox?.noPush).slice(0, 3);
  const noPush = outbox.filter((x) => x.noPush);
  const body = h`
  <div class="container dashboard adash">
    <header class="ahead">
      <p class="ahead__date">${longDay(t)}</p>
      <h1 class="ahead__title">${greet()}${adminName ? h`, <em>${adminName}</em>` : ''}</h1>
    </header>
    ${flashBlock(f)}
    ${remNotice(reminders.filter((r) => r.due_date === t && (!r.due_time || r.due_time > require('../reminders').nowHm())), csrf)}
    ${taskNotice(newTasks)}
    ${activityBlock(activity, openActivity)}
    ${disk && disk.used >= 0.85 ? h`<div class="flash flash--error" role="alert">Sunucu diski %${Math.round(disk.used * 100)} dolu, ${(disk.free / 1024 ** 3).toFixed(1)} GB boş yer kaldı. Disk dolarsa fotoğraf yüklenemez. <a href="/admin/veriler">Veriler ve arşiv</a></div>` : ''}

    <section class="ahero is-hidden" data-money aria-label="Özet">
      <div class="ahero__money">
        <a class="ahero__k" href="/admin/rapor">Bekleyen ödemeler</a>
        <p class="ahero__v"><span class="dstat__real">${tl(balance)}</span><span class="dstat__mask" aria-hidden="true">••••• ₺</span>
          <button type="button" class="ahero__eye" data-money-toggle aria-pressed="false" aria-label="Tutarı göster">${icon('eye')}${icon('eyeOff')}</button></p>
        <p class="ahero__s">${couples.filter((k) => payment(k)[2] > 0).length} çiftte · ${todayN ? `bugün ${todayN} çekim` : 'bugün çekim yok'}${weekN > todayN ? ` · 7 günde ${weekN}` : ''}</p>
      </div>
      <div class="ahero__stats">
        <a href="/admin/takvim"><b>${monthEvents.length}</b><span>${MONTHS[Number(ym.slice(5)) - 1]} çekimi</span></a>
        <a href="/admin/talepler"><b>${newLeads}</b><span>Yeni talep</span></a>
        <a href="/admin/takvim#teslimler"${late ? raw(' class="is-late"') : ''}><b>${late}</b><span>Geciken teslim</span></a>
        <a href="/admin/ciftler" class="ahero__wide"><b>${couples.filter((k) => k.stage < c.stages.length - 1).length}</b><span>Aktif çift</span></a>
      </div>
    </section>

    <nav class="aqa" aria-label="Hızlı işlemler">
      <a class="is-pri" href="/admin/randevu/yeni"><i>${icon('plus')}</i>Randevu</a>
      <a href="/admin/hatirlatma/yeni"><i>${icon('bell')}</i>Hatırlatma</a>
      <a href="/admin/editor"><i>${icon('image')}</i>Editör</a>
      <a href="/admin/takvim"><i>${icon('calendar')}</i>Takvim</a>
    </nav>

    <div class="agrid">
    <section class="acol" aria-labelledby="att-title">
      <div class="ahd"><h2 id="att-title">Dikkat</h2>${todo.length > top.length ? h`<a href="#yapilacaklar" data-open-all>Tümü (${todo.length})</a>` : ''}</div>
      <ul class="abox alist">
        ${top.length ? top.map((x) => h`<li><a class="aitem${x.level >= 3 ? ' is-urgent' : ''}" href="${x.href || '#yapilacaklar'}">
          <span class="aitem__av av--${(TAG_ICON[x.tag] || ['', 'soz'])[1]}">${/^\/admin\/ciftler\//.test(x.href || '') ? initials(x.name) : icon((TAG_ICON[x.tag] || ['alert'])[0])}</span>
          <span class="aitem__m"><strong>${x.name}</strong><span>${x.text}</span></span>${icon('right')}</a></li>`) : h`<li><span class="aitem"><span class="aitem__av av--ok">${icon('check')}</span><span class="aitem__m"><strong>Bekleyen iş yok</strong><span>Her şey yolunda</span></span></span></li>`}
        ${nChecks ? h`<li><a class="aitem" href="#kontrol" data-open-checks><span class="aitem__av av--cek">${icon('check')}</span><span class="aitem__m"><strong>Yapıldı mı? ${nChecks} iş</strong><span>${checks.map((g) => g.coupleName).slice(0, 3).join(', ')}${checks.length > 3 ? '…' : ''}</span></span>${icon('right')}</a></li>` : ''}
        ${stalled.length ? h`<li data-stalled-row><a class="aitem" href="#yapilacaklar" data-open-all data-goto="secim"><span class="aitem__av av--cek">${icon('heart')}</span><span class="aitem__m"><strong>Seçimi duran ${stalled.length} çift</strong><span>${stalled.map((x) => x.name).slice(0, 3).join(', ')}${stalled.length > 3 ? '…' : ''}</span></span>${icon('right')}</a></li>` : ''}
      </ul>
      ${staffNews(csrf)}
      ${(() => { const due = require('../isler').dueList(); if (!due.length) return ''; const late = due.filter((j) => j.state === 'late').length; return h`<section class="duejobs" aria-labelledby="dj-t">
        <p class="duejobs__h" id="dj-t">İşler${late ? h` · <b class="is-late">${late} gecikti</b>` : ''}${due.length - late ? h` · <b class="is-soon">${due.length - late} bu hafta</b>` : ''}</p>
        <ul>${due.slice(0, 8).map((j) => h`<li><a href="/admin/ciftler/${j.coupleId}#is"><span class="duejobs__dot is-${j.state}" aria-hidden="true"></span><b>${j.coupleName}</b><span>${j.eventType} · ${j.name}</span><em class="is-${j.state}">${j.state === 'late' ? `${-j.left} gün gecikti` : j.left === 0 ? 'bugün son gün' : `${j.left} gün kaldı`}</em></a></li>`)}</ul>
        ${due.length > 8 ? h`<p class="muted duejobs__more">+${due.length - 8} iş daha</p>` : ''}
      </section>`; })()}
      ${noPush.length ? h`<section class="nopush" data-outbox data-wa-banner aria-labelledby="nopush-t">
        <p class="nopush__h" id="nopush-t">${icon('bell')}Bildirimleri kapalı · haberleri olmadı</p>
        <ul>${noPush.map((x) => h`<li class="nopush__i" data-outbox-item data-keys="${x.keys.join(',')}">
          <a class="nopush__m" href="/admin/ciftler/${x.coupleId}"><strong>${x.to}</strong><span>${NOPUSH_TEXT[x.type] || x.label}</span></a>
          <a class="btn btn--wa btn--sm" href="${x.href}" target="_blank" rel="noopener" data-outbox-send>${icon('whatsapp')}WhatsApp’tan bildir</a>
          <button type="button" class="nopush__x" data-outbox-skip title="Bildirmeden kaldır" aria-label="Kaldır">${icon('close')}</button></li>`)}</ul>
      </section>` : ''}
      ${signed.length ? h`<section class="signed" aria-label="Sözleşme onayları">${signed.map((k) => h`
        <div class="signed__item">
          <span class="signed__icon" aria-hidden="true">${icon('check')}</span>
          <p class="signed__text"><a href="/admin/ciftler/${k.couple_id}#odeme"><strong>${k.name}</strong></a> sözleşmeyi onayladı
            <span class="signed__when">${seenText(k.signed_at)}${k.signer_name && k.signer_name !== k.name ? ` · imzalayan: ${k.signer_name}` : ''}</span></p>
          <form method="post" action="/admin/sozlesme/${k.id}/gordum" class="inline-form">${csrfField(csrf)}<button class="btn btn--outline btn--sm" type="submit">Tamam</button></form>
        </div>`)}</section>` : ''}
    </section>
    <section class="acol aprog">
      ${programBlock(c, upcoming, tomorrowDue, reminders, csrf)}
    </section>
    </div>

    ${require('./orders').promptsBlock(orderPrompts)}
    ${nChecks ? h`<details class="achk" id="kontrol-wrap"><summary>${icon('check')}<span>Yapıldı mı? <b>${nChecks} iş</b></span><span class="achk__more">Göster</span></summary>${checksBlock(checks, team, csrf)}</details>` : ''}
    <details class="achk aall" id="isler-wrap"><summary>${icon('tasks')}<span>Tüm işler <b>${todo.length}</b></span><span class="achk__more">Göster</span></summary>
    <div class="dgrid">
    <section class="todo" id="yapilacaklar" aria-labelledby="todo-title" data-outbox>
      <header class="sec-head">
        <h2 class="sec-title" id="todo-title">Tüm işler <span class="sec-count" data-todo-count>${todo.length}</span></h2>
        <span class="sec-note">Bekleyen işler ve gönderilecek mesajlar</span>
      </header>
      ${todo.length ? (() => {
        const item = (x) => h`
        <li class="todo__item${x.level === 3 ? ' is-urgent' : ''}" data-todo-item${x.outbox ? raw(` data-outbox-item data-keys="${x.outbox.keys.join(',')}"`) : ''}>
          ${/^\/admin\/ciftler\//.test(x.href || '') || x.outbox?.coupleId ? h`<span class="av av--${(TAG_ICON[x.tag] || ['', 'soz'])[1]}${x.level >= 3 ? ' av--late' : ''}" aria-hidden="true">${initials(x.name)}</span>` : h`<span class="dic dic--${(TAG_ICON[x.tag] || ['alert', 'soz'])[1]}" aria-hidden="true">${icon((TAG_ICON[x.tag] || ['alert'])[0])}</span>`}
          <span class="todo__main">
            <span class="todo__tag">${x.tag}</span>
            ${x.href ? h`<a class="todo__name" href="${x.href}">${x.name}</a>` : h`<span class="todo__name">${x.name}</span>`}
            <span class="todo__text">${x.text}</span>
            ${x.pct === undefined ? '' : h`<span class="todo__pct" aria-hidden="true"><i data-pct="${x.pct}"></i></span>`}
          </span>
          <span class="todo__actions">${x.actions}</span>
        </li>`;
        const groups = TODO_GROUPS.map((g) => ({ ...g, rows: todo.filter((x) => (x.grp || 'diger') === g.key) })).filter((g) => g.rows.length);
        return h`
        <div class="tgf" role="toolbar" aria-label="Yapılacakları süz" data-tg-filter>
          <button type="button" class="tgf__c is-on" data-tg="">Tümü <b>${todo.length}</b></button>
          ${groups.map((g) => h`<button type="button" class="tgf__c" data-tg="${g.key}">${g.key === 'gorev' ? 'Görevler' : g.key === 'mesaj' ? 'Mesajlar' : g.key === 'soz' ? 'Sözleşme' : g.key === 'alb' ? 'Albüm' : g.key === 'secim' ? 'Seçim' : g.key === 'pay' ? 'Ödeme ve plan' : g.title} <b data-tg-count="${g.key}">${g.rows.length}</b></button>`)}
        </div>
        ${groups.map((g) => h`
        <details class="tg tg--${g.tone}" data-tg-group="${g.key}"${g.open || g.rows.some((x) => x.level >= 3) ? raw(' open') : ''}>
          <summary class="tg__head">
            <span class="dic dic--${g.tone}" aria-hidden="true">${icon(g.icon)}</span>
            <span class="tg__title">${g.title}</span>
            <span class="tg__n" data-tg-count="${g.key}">${g.rows.length}</span>
            <span class="tg__names">${[...new Set(g.rows.map((x) => String(x.name).split(/\s+&\s+|\s+/)[0]))].slice(0, 4).join(', ')}${g.rows.length > 4 ? '…' : ''}</span>
            <span class="tg__chev" aria-hidden="true">${icon('right')}</span>
          </summary>
          <ul class="todo__list">${g.rows.map(item)}</ul>
        </details>`)}`;
      })() : h`<p class="sec-empty">Bekleyen iş yok.</p>`}
      <p class="sec-empty" data-todo-empty hidden>Bekleyen iş kalmadı.</p>
    </section>

    <aside class="dgrid__side">
      <div class="dmini">
        <a href="/admin/on-randevu"><b>${prebookings.length}</b>Ön randevu</a>
        <a href="/admin/hatirlatma/yeni"><b>${reminders.length}</b>Hatırlatma</a>
        <a href="/admin/ciftler"><b>${couples.filter((k) => k.stage < c.stages.length - 1).length}</b>Aktif çift</a>
      </div>
    </aside>
    </div>
    </details>
    ${prebookings.length ? prebookBlock(prebookings) : ''}

  </div>`;
  return panelLayout(c, { title: 'Bugün', csrf, nav: adminNav('couples', csrf, demoAdmin), home: '/admin', tabs: adminTabs('couples', demoAdmin), body, scripts: ['/js/sectir.js?v=1', '/js/dashboard.js?v=25', '/js/outbox.js?v=5'] });
}

// Bir etkinlik bloğu (formda tekrar eder; JS "Tarih ekle" ile kopyalar)
function eventBlock(c, values, i, n, team = [], packages = []) {
  const o = c.appointments || {};
  const v = (k) => values[`ev${i}_${k}`] ?? '';
  const id = (k) => `ev${i}_${k}`;
  return h`
  <div class="ev-block" data-ev data-ev-index="${i}">
    <div class="ev-block__head">
      <h3 class="ev-block__title">${icon('calendar')}<span><span data-ev-num>${n}</span>. tarih</span> <span class="ev-block__same" data-ev-same hidden>· aynı gün</span></h3>
      <div class="ev-block__tools">
        <button type="button" class="btn btn--text btn--sm" data-ev-sameday title="Bu günün tarih, şehir ve mekânıyla yeni bir hizmet ekler">${icon('plus')}Aynı güne hizmet ekle</button>
        <button type="button" class="btn btn--text btn--sm btn--danger-text" data-ev-remove>${icon('trash')}Kaldır</button>
      </div>
    </div>
    <input type="hidden" name="${id('id')}" value="${v('id')}">
    <div class="appt-row ev-row1">
      <div class="field"><label for="${id('type')}">Etkinlik türü</label><select id="${id('type')}" name="${id('type')}"><option value="">Seçin</option>${(o.eventTypes || []).map((x) => h`<option${x === v('type') ? raw(' selected') : ''}>${x}</option>`)}</select></div>
      <div class="field"><label for="${id('date')}">Tarih</label><input id="${id('date')}" name="${id('date')}" type="date" value="${v('date')}" data-ev-date></div>
      <div class="field"><label for="${id('time')}">Başlangıç saati</label><input id="${id('time')}" name="${id('time')}" type="time" value="${v('time')}"></div>
    </div>
    ${(() => {
      const { FLEX, isOutdoor } = require('../appointments');
      const f = v('flex');
      return h`<div class="ev-flex" data-ev-flex${isOutdoor(v('type')) || f ? '' : raw(' hidden')}>
        <label class="check"><input type="checkbox" data-ev-flex-on${f ? raw(' checked') : ''}><span>${icon('calendar')}Esnek tarih <span class="muted">(hava ve ışığa göre değişebilir; sözleşmeye yazılır)</span></span></label>
        <select name="${id('flex')}" data-ev-flex-sel aria-label="Esneklik"${f ? '' : raw(' hidden disabled')}>${Object.entries(FLEX).map(([k, t]) => h`<option value="${k}"${(f || '7') === k ? raw(' selected') : ''}>${t}</option>`)}</select>
      </div>`;
    })()}
    <p class="ev-block__warn" data-ev-warn hidden></p>
    <div class="appt-row">
      <div class="field"><label for="${id('city')}">Şehir</label><input id="${id('city')}" name="${id('city')}" type="text" maxlength="60" value="${v('city')}"></div>
      <div class="field"><label for="${id('venue')}">Mekân</label><input id="${id('venue')}" name="${id('venue')}" type="text" maxlength="160" value="${v('venue')}"></div>
    </div>
    ${(() => {
      // Paketler: birden fazla seçilebilir; listede olmayan bir hizmet "Diğer" alanına yazılır.
      // Kayıtta "Fotoğraf + Video + Gelin alma" biçiminde tek metin olarak saklanır.
      const names = new Set(packages.map((x) => x.name));
      const posted = values[`ev${i}_pkgs`];
      const whole = String(v('package')).trim();
      const parts = posted !== undefined ? [].concat(posted) : names.has(whole) ? [whole] : whole.split(' + ').map((x) => x.trim()).filter(Boolean);
      const checked = new Set(parts.filter((x) => names.has(x)));
      const custom = posted !== undefined ? v('package') : parts.filter((x) => !names.has(x)).join(' + ');
      return h`<div class="field ev-pkgs">
        <span class="ev-team__label">Paket ve hizmetler <span class="muted">(birden fazla seçebilirsiniz; tutar toplanır)</span></span>
        ${packages.length ? h`<div class="ev-team__list">${packages.map((x) => h`<label class="ev-team__item">
          <input type="checkbox" name="${id('pkgs')}[]" value="${x.name}" data-ev-pkg data-price="${x.price || 0}" data-detail="${x.detail || ''}" data-type="${x.event_type || ''}"${checked.has(x.name) ? raw(' checked') : ''}>
          <span>${x.name}${x.price ? h` <span class="muted">· ${tl(x.price)}</span>` : ''}</span>
        </label>`)}</div>` : h`<p class="muted ev-team__empty">Paket listeniz boş. <a href="/admin/paketler" target="_blank" rel="noopener">Paketler sayfasından</a> hizmetlerinizi ekleyin.</p>`}
      </div>
      <div class="appt-row">
        <div class="field"><label for="${id('package')}">${packages.length ? 'Diğer hizmet' : 'Paket'} <span class="muted">(isteğe bağlı)</span></label><input id="${id('package')}" name="${id('package')}" type="text" maxlength="120" list="pkg-list" value="${custom}" data-ev-package autocomplete="off" placeholder="${packages.length ? 'Listede olmayan bir hizmet' : ''}"></div>
        <div class="field"><label for="${id('price')}">Tutar (₺)</label><input id="${id('price')}" name="${id('price')}" type="text" inputmode="numeric" placeholder="0" value="${v('price')}" data-money data-ev-price></div>
      </div>`;
    })()}
    ${(() => {
      const chosen = new Set([].concat(values[`ev${i}_team`] || []).map(Number));
      const list = team.filter((m) => m.active || chosen.has(m.id));
      return h`<div class="field ev-team">
        <span class="ev-team__label">Ekip <span class="muted">(seçilen kişiye görev mesajı gider)</span></span>
        ${list.length ? h`<div class="ev-team__list">${list.map((m) => h`<div class="ev-team__row"><label class="ev-team__item">
          <input type="checkbox" name="${id('team')}[]" value="${m.id}"${chosen.has(m.id) ? raw(' checked') : ''}>
          <span>${m.name}${m.role ? h` <span class="muted">· ${m.role}</span>` : ''}${m.phone ? '' : h` <span class="muted">· telefon yok</span>`}</span>
        </label><select class="ev-team__duty" name="${id(`duty_${m.id}`)}" aria-label="${m.name} görevi"><option value="">Görev</option>${require('../personel').DUTIES.map((d) => h`<option${values[`ev${i}_duty_${m.id}`] === d ? raw(' selected') : ''}>${d}</option>`)}</select></div>`)}</div>` : h`<p class="muted ev-team__empty">Ekip listeniz boş. <a href="/admin/ekip" target="_blank" rel="noopener">Ekip sayfasından</a> personel ekleyin.</p>`}
      </div>`;
    })()}
    <div class="field"><label for="${id('detail')}">Paket detayı ve istekler</label><textarea id="${id('detail')}" name="${id('detail')}" rows="3" maxlength="1500" placeholder="Bu gün için özel istekler, çekim süresi, ek hizmetler…">${v('detail')}</textarea></div>
  </div>`;
}

// Kişi kartı formu (yeni ve düzenleme ortak)
// Yeni çift: Randevu | Yalnız teslim
function newKindSeg(on) {
  return h`<nav class="oseg oseg--kind" aria-label="Çift türü"><a href="/admin/randevu/yeni"${on === 'randevu' ? raw(' aria-current="page"') : ''}>Randevu</a><a href="/admin/teslim-cift/yeni"${on === 'teslim' ? raw(' aria-current="page"') : ''}>Yalnız teslim</a></nav>`;
}

// Yalnız teslim çifti: çekimi önceden yapılmış; panel yalnızca fotoğraf, video ve albüm için
function deliveryOnlyPage(c, { values = {}, errors = [], csrf, demoAdmin }) {
  const v = (k) => values[k] ?? '';
  const on = (k) => values[k] && values[k] !== '0';
  const year = Number(new Date().toISOString().slice(0, 4));
  const types = c.appointments?.eventTypes || ['Düğün', 'Nişan', 'Dış çekim', 'Kına', 'Söz'];
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/ciftler">${icon('left')}Çiftler</a>
    <div class="panel-title-row"><h1 class="page-title">Yeni çift</h1>${newKindSeg('teslim')}</div>
    <p class="muted">Çekimi daha önce yapılmış; panel yalnızca fotoğraf, video ve albüm için kullanılacak.</p>
    ${errors.length ? h`<div class="flash flash--error" role="alert">${errors.map((e) => h`<div>${e}</div>`)}</div>` : ''}
    <form class="form appt-form dlv-form" method="post" action="/admin/teslim-cift">
      ${csrfField(csrf)}
      <div class="appt-group">
        <div class="appt-row">
          <div class="field"><label for="d-name">Çiftin adı</label><input id="d-name" name="name" required maxlength="120" value="${v('name')}" placeholder="Selin &amp; Emre"></div>
          <div class="field"><label for="d-phone">Telefon <span class="muted">(giriş bilgisi için)</span></label><input id="d-phone" name="phone" type="tel" inputmode="tel" value="${v('phone')}" placeholder="0532 000 00 00"></div>
        </div>
        <div class="appt-row">
          <div class="field"><label for="d-type">Çekim türü <span class="muted">(isteğe bağlı)</span></label><select id="d-type" name="eventType"><option value="">Seçin</option>${types.map((t) => h`<option${t === v('eventType') ? raw(' selected') : ''}>${t}</option>`)}</select></div>
          <div class="field"><label for="d-season">Sezon <span class="muted">(isteğe bağlı)</span></label><select id="d-season" name="season"><option value="">Seçin</option>${[0, 1, 2, 3].map((i) => String(year - i)).map((y) => h`<option${y === String(v('season')) ? raw(' selected') : ''}>${y}</option>`)}</select></div>
        </div>
        <fieldset class="field dlv-on"><legend>Panelde açık olacaklar</legend>
          <div class="dlv-chips">
            <label class="dlv-chip is-fixed"><input type="checkbox" checked disabled><span>${icon('check')}Fotoğraflar</span></label>
            <label class="dlv-chip"><input type="checkbox" name="secim" value="1"${on('secim') ? raw(' checked') : ''}><span>${icon('check')}Albüm seçimi</span></label>
            <label class="dlv-chip"><input type="checkbox" name="video" value="1"${on('video') ? raw(' checked') : ''}><span>${icon('check')}Video</span></label>
          </div>
          <p class="muted dlv-help">Albüm tasarımı ve albüm siparişi, tasarımı yüklediğinizde kendiliğinden açılır.</p>
        </fieldset>
        <div class="appt-row"><div class="field"><label for="d-limit">Albüm için seçilecek kare</label><input id="d-limit" name="limit" type="number" min="1" max="500" value="${v('limit') || 35}"></div><div class="field"></div></div>
        <p class="pre-note">${icon('alert')}<span>Bu çiftte <b>sözleşme, tarih, ödeme ve çekim hatırlatmaları olmaz.</b> Takvimde ve bekleyen ödemelerde görünmez.</span></p>
      </div>
      <div class="form__actions"><button class="btn btn--primary" type="submit">Kaydet ve giriş bilgilerini hazırla</button><a class="btn btn--outline" href="/admin/ciftler">Vazgeç</a></div>
    </form>
  </div>`;
  return panelLayout(c, { title: 'Yalnız teslim çifti', csrf, nav: adminNav('list', csrf, demoAdmin), home: '/admin', tabs: adminTabs('list', demoAdmin), body });
}

function appointmentPage(c, { values = {}, action, title, submitLabel, csrf, errors = [], talepId, teklifId, back, demoAdmin, isNew, team = [], packages = [] }) {
  const o = c.appointments || {};
  const v = (k) => values[k] ?? '';
  const sel = (name, list, placeholder) => h`<select id="${name}" name="${name}"><option value="">${placeholder}</option>${(list || []).map((x) => h`<option${x === v(name) ? raw(' selected') : ''}>${x}</option>`)}</select>`;
  const chk = (name, label) => h`<label class="check"><input type="checkbox" name="${name}" value="1"${values[name] && values[name] !== '0' ? raw(' checked') : ''}><span>${label}</span></label>`;
  const idx = eventIndexes(values);
  const coupleId = (/\/admin\/ciftler\/(\d+)\//.exec(action) || [])[1] || '';
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="${back}">${icon('left')}Geri</a>
    ${isNew && !values.on && !talepId && !teklifId ? h`<div class="panel-title-row"><h1 class="page-title">${title}</h1>${newKindSeg('randevu')}</div>` : h`<h1 class="page-title">${title}</h1>`}
    ${values.on ? h`<p class="pre-note">${icon('calendar')}<span>Ön randevudan geldi. Kesin tarihi girip kaydedin.</span></p>` : isNew ? h`<p class="pre-note">${icon('calendar')}<span>Tarih henüz belli değil mi? <a href="/admin/on-randevu/yeni">Ön randevu olarak kaydedin</a></span></p>` : ''}
    ${errors.length ? h`<div class="flash flash--error" role="alert">${errors.map((e) => h`<div>${e}</div>`)}</div>` : ''}
    <form class="form appt-form" method="post" action="${action}" data-appt-form data-couple="${coupleId}" data-packages="${JSON.stringify(packages.map((x) => ({ n: x.name, p: x.price, d: x.detail, t: x.event_type })))}">
      ${csrfField(csrf)}
      ${talepId ? h`<input type="hidden" name="talep" value="${talepId}">` : ''}
      ${teklifId || values.teklif ? h`<input type="hidden" name="teklif" value="${teklifId || values.teklif}">` : ''}
      ${values.on ? h`<input type="hidden" name="on" value="${values.on}">` : ''}
      <datalist id="pkg-list">${packages.map((x) => h`<option value="${x.name}">${x.price ? tl(x.price) : ''}</option>`)}</datalist>

      <fieldset class="appt-group">
        <legend class="sr-only">Çift</legend><div class="appt-head"><span class="appt-head__n appt-head__n--1">1</span>${icon('users')}<span class="appt-head__t">Çift</span></div>
        <div class="appt-row">
          <div class="field"><label for="fullName">Ad soyad</label><input id="fullName" name="fullName" type="text" required maxlength="80" value="${v('fullName')}" autocomplete="off"></div>
          <div class="field"><label for="partnerName">Eş adı</label><input id="partnerName" name="partnerName" type="text" maxlength="80" value="${v('partnerName')}" autocomplete="off"></div>
        </div>
        <div class="appt-row">
          <div class="field"><label for="phone">Telefon</label><input id="phone" name="phone" type="tel" inputmode="tel" maxlength="20" placeholder="05XX XXX XX XX" value="${v('phone')}"></div>
          <div class="field"><label for="source">Müşteri kaynağı</label>${sel('source', o.sources, 'Seçin')}</div>
        </div>
      </fieldset>

      <fieldset class="appt-group">
        <legend class="sr-only">Çekimler</legend><div class="appt-head"><span class="appt-head__n appt-head__n--2">2</span>${icon('camera')}<span class="appt-head__t">Çekimler</span></div>
        <p class="muted appt-help">Her hizmeti ayrı etkinlik olarak girin; her birinin kendi paketi, tutarı ve ekibi olur. Aynı gün birden fazla hizmet varsa (örn. dış çekim + düğün) “Aynı güne hizmet ekle”ye dokunun: tarih, şehir ve mekân kopyalanır.</p>
        <div class="ev-list" data-ev-list>
          ${idx.map((i, n) => eventBlock(c, values, i, n + 1, team, packages))}
        </div>
        <template data-ev-template>${eventBlock(c, {}, '__i__', '__n__', team, packages)}</template>
        <button type="button" class="btn btn--outline btn--sm ev-add" data-ev-add>${icon('plus')}Tarih ekle</button>
      </fieldset>

      <fieldset class="appt-group">
        <legend class="sr-only">Ödeme</legend><div class="appt-head"><span class="appt-head__n appt-head__n--3">3</span>${icon('lira')}<span class="appt-head__t">Ödeme</span></div>
        <div class="appt-row">
          <div class="field"><label for="discount">İndirim <span class="muted">(₺ ya da %, isteğe bağlı)</span></label><input id="discount" name="discount" type="text" inputmode="decimal" placeholder="Örn. 2.000 ya da %10" value="${v('discount')}" data-discount></div>
        </div>
        <div class="appt-sum" data-sum aria-live="polite"></div>
        ${isNew ? h`<div class="depsel" role="radiogroup" aria-label="Kapora durumu">
          <label><input type="radio" name="depositLater" value="" data-dep-kind${values.depositLater ? '' : raw(' checked')}><span><b>Kapora alındı</b><small>ya da kapora yok</small></span></label>
          <label><input type="radio" name="depositLater" value="1" data-dep-kind data-dep-later${values.depositLater ? raw(' checked') : ''}><span><b>Kapora sözü</b><small>sonra ödeyecek</small></span></label>
        </div>
        <div class="appt-row">
          <div class="field"><label for="deposit">Kapora (₺)</label><input id="deposit" name="deposit" type="text" inputmode="numeric" placeholder="0" value="${v('deposit')}" data-money data-deposit></div>
          <div class="field"><label for="depositDate" data-dep-date-label>${values.depositLater ? 'Söz verilen tarih' : 'Kapora tarihi'}</label><input id="depositDate" name="depositDate" type="date" value="${v('depositDate')}"></div>
          <p class="muted appt-help dep-later" data-dep-help${values.depositLater ? '' : raw(' hidden')}>Söz verilen gün size hatırlatılır; “Çifte hatırlat” ile çifte de iletirsiniz.</p>
        </div>` : h`<p class="muted appt-help">Ödemeleri kişi kartındaki "Ödemeler" bölümünden ekleyin.</p>`}
      </fieldset>

      <fieldset class="appt-group">
        <legend class="sr-only">Teslim ve ek</legend><div class="appt-head"><span class="appt-head__n appt-head__n--4">4</span>${icon('book')}<span class="appt-head__t">Teslim ve ek</span><span class="appt-head__s">isteğe bağlı</span></div>
        <div class="appt-row">
          ${isNew ? '' : h`<div class="field"><label for="dueDate">Teslim tarihi <span class="muted">(boş bırakın: son çekimden ${o.defaultDeliveryDays || 45} gün sonra)</span></label><input id="dueDate" name="dueDate" type="date" value="${v('dueDate')}"></div>`}
          <div class="field"><label for="albumLimit">Albüm kare sayısı</label><input id="albumLimit" name="albumLimit" type="number" min="1" max="1000" inputmode="numeric" value="${v('albumLimit') || 35}"></div>
        </div>
        ${(() => {
          const ov = require('./orders');
          const ord = coupleId ? require('../db').getOrder(Number(coupleId)) : null;
          const had = Object.keys(values).some((k) => k.startsWith('al_'));
          const vals = had || !ord ? { ...values } : { ...values, ...Object.fromEntries(require('../orders').FIELDS.map(([k]) => [`al_${k}`, ord[k]])), al_note: ord.plan_note };
          vals.__coupleId = coupleId;
          return ov.planFields(vals, require('../orders').options(), ord);
        })()}
        ${isNew ? h`<p class="muted appt-help">Teslim tarihi çekimden sonra kendiliğinden belirlenir: son çekimden ${o.defaultDeliveryDays || 45} gün sonra. Gerekirse çekimden sonra kişi kartından değiştirebilirsiniz.</p>` : ''}
        ${isNew ? '' : h`<div class="appt-checks">${chk('photoReady', 'Fotoğraflar hazır')}${chk('videoReady', 'Video hazır')}${chk('albumReady', 'Albüm hazır')}</div>`}
        ${chk('waOptin', 'WhatsApp bildirimleri gönderilsin')}
        ${isNew ? h`<div class="field"><label for="hediye">Hediye kuponu <span class="muted">(bir çiftin kuponuyla geldiyse)</span></label><input id="hediye" name="hediye" type="text" maxlength="40" placeholder="ör. ELIF-BURAK-7K2" value="${v('hediye')}" autocapitalize="characters"></div>` : ''}
        <div class="field"><label for="notes">Notlar <span class="muted">(yalnızca siz görürsünüz)</span></label><textarea id="notes" name="notes" rows="3" maxlength="3000">${v('notes')}</textarea></div>
      </fieldset>

      <div class="appt-actions">
        <div class="appt-bar" data-bar aria-live="polite"><span class="appt-bar__k">Toplam</span><b data-bar-total>—</b><span class="appt-bar__k" data-bar-rest-k hidden>Kalan</span><b data-bar-rest hidden></b></div>
        <a class="btn btn--text" href="${back}">Vazgeç</a>
        <button class="btn btn--primary" type="submit">${submitLabel}</button>
      </div>
    </form>
  </div>`;
  return panelLayout(c, { title, csrf, nav: adminNav('couples', csrf, demoAdmin), home: '/admin', tabs: adminTabs('couples', demoAdmin), body, scripts: ['/js/dashboard.js?v=25', '/js/outbox.js?v=5'] });
}

// Kişi kartı özeti, etkinlikler ve ödemeler (çift sayfasında)
// Çift kartı › İş takibi: etkinlik etkinlik paket/hizmetler; tıklayınca yapıldı (yeşil)
const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const dShort = (d) => (d ? `${Number(d.slice(8, 10))} ${AYK[Number(d.slice(5, 7)) - 1]}${d.slice(0, 4) !== String(new Date().getFullYear()) ? ` ${d.slice(0, 4)}` : ''}` : '');
function jobsSection(couple, t, csrf) {
  const pct = t.total ? Math.round((t.doneCount / t.total) * 100) : 0;
  const open = (j) => (j.base === 'late' ? `${-j.left} gün gecikti` : j.base === 'soon' ? (j.left === 0 ? 'bugün son gün' : `${j.left} gün kaldı`) : j.due ? `son gün ${dShort(j.due)}` : j.shot ? 'teslim süresi yok' : 'çekim bekliyor');
  const label = (j) => (j.done ? 'Yapıldı' : open(j));
  return h`<section class="panel-section jobs" aria-labelledby="jobs-t" data-jobs>
    <div class="panel-section__head jobs__head"><h2 class="panel-section__title" id="jobs-t">İş takibi</h2>
      <span class="jobs__prog"><span class="jobs__bar"><span data-w="${pct}"></span></span><em data-jobs-count>${t.doneCount} / ${t.total} bitti</em></span></div>
    <p class="muted jobs__lead">Randevuda işaretlediğiniz paket ve hizmetler. Yaptığınız işe tıklayın, yeşile döner. Son günler Ayarlar › Paketler'deki teslim sürelerinden hesaplanır.</p>
    ${t.groups.map((g) => h`<div class="jobs__ev"><p class="jobs__evh"><b>${g.event.event_type || 'Etkinlik'}</b>${g.event.event_date ? ` · ${dShort(g.event.event_date)}` : ''}</p>
      <ul class="jobs__l">${g.jobs.map((j) => h`<li><form method="post" action="/admin/ciftler/${couple.id}/is" class="inline-form" data-job>${csrfField(csrf)}
        <input type="hidden" name="event" value="${j.eventId}"><input type="hidden" name="job" value="${j.name}"><input type="hidden" name="on" value="${j.done ? '0' : '1'}">
        <button type="submit" class="job is-${j.state}" data-prev="${j.base}" data-label="${open(j)}" aria-pressed="${j.done ? 'true' : 'false'}" title="${j.done ? 'Yapılmadı olarak işaretle' : 'Yapıldı olarak işaretle'}"><span class="job__ck" aria-hidden="true">${icon('check')}</span><span class="job__n">${j.name}</span><span class="job__d">${label(j)}</span>${j.task && !j.done ? h`<span class="job__task" title="Görevler'de">${icon('tasks')}${dShort(j.task.due_date)}${j.task.member_name ? ` · ${j.task.member_name.split(' ')[0]}` : ''}</span>` : ''}</button>
      </form>${!j.done && !j.task ? h`<button type="button" class="job__give" data-jobtask data-event="${j.eventId}" data-job="${j.name}" data-due="${j.due || ''}" data-title="${g.event.event_type || 'Etkinlik'} · ${j.name}" aria-label="${j.name} işini görev olarak ver" title="Görev olarak ver">${icon('tasks')}</button>` : ''}</li>`)}</ul></div>`)}
  </section>
  <dialog class="ac-dlg" id="jt-dlg" aria-labelledby="jt-dlg-t">
    <form method="post" action="/admin/ciftler/${couple.id}/is/gorev" class="ac-dlg__in">${csrfField(csrf)}
      <input type="hidden" name="event"><input type="hidden" name="job">
      <h2 id="jt-dlg-t">Görev olarak ver</h2><p class="muted" data-jt-title></p>
      <label class="ac-l" for="jt-due">Ne zamana kadar</label><input class="ac-in" id="jt-due" type="date" name="due" required>
      <label class="ac-l" for="jt-mem">Kime</label><select class="ac-in" id="jt-mem" name="member"><option value="">Bana</option>${require('../db').listTeam().filter((m) => m.active).map((m) => h`<option value="${m.id}">${m.name}</option>`)}</select>
      <p class="muted ac-small">Görevler'de görünür; görev tamamlanınca bu iş de yeşile döner.</p>
      <div class="ac-foot"><button type="button" class="btn btn--outline" data-jt-close>Vazgeç</button><button class="btn btn--primary">Görevi ekle</button></div>
    </form></dialog>`;
}

// "Değiştirsin": çiftten seçimdeki kare için yenisini isteme penceresi
function swapDialog(csrf) {
  const R = require('../swaps').REASONS;
  return h`<dialog class="ac-dlg" id="sw-dlg" aria-labelledby="sw-dlg-t">
    <form method="post" class="ac-dlg__in" data-sw-dlg>${csrfField(csrf)}
      <h2 id="sw-dlg-t">Bu kare için yeni seçim iste</h2><p class="muted" data-sw-name></p>
      <div class="sw-reasons" role="radiogroup" aria-label="Sebep">${R.map((r, i) => h`<label><input type="radio" name="reason" value="${r}"${i === 0 ? raw(' checked') : ''}><span>${r}</span></label>`)}</div>
      <label class="ac-l" for="sw-note">Çifte not <span class="muted">(isteğe bağlı)</span></label>
      <textarea class="ac-in" id="sw-note" name="note" rows="2" maxlength="300">Yanındaki karelerden birini seçebilirsiniz.</textarea>
      <p class="muted ac-small">Kare çiftin seçiminden çıkar; seçim kilitliyse yeni kare seçebilmesi için açılır. Çifte bildirim gider.</p>
      <div class="ac-foot"><button type="button" class="btn btn--outline" data-sw-close>Vazgeç</button><button class="btn btn--danger">Çifte gönder</button></div>
    </form></dialog>`;
}

// Çiftin albüm karelerine bıraktığı düzenleme notları (Özet)
function favNotesBox(couple, csrf) {
  const notes = require('../db').favNotes(couple.id);
  if (!notes.length) return '';
  const open = notes.filter((n) => !n.note_done_at).length;
  return h`<section class="panel-section fnotes" id="notlar" aria-labelledby="fn-t">
    <div class="panel-section__head"><h2 class="panel-section__title" id="fn-t">Çiftin düzenleme notları <span class="fnotes__n">${open ? `${open} bekliyor` : 'hepsi yapıldı'}</span></h2>
      <a class="btn btn--outline btn--sm" href="/admin/ciftler/${couple.id}/arw">ARW bul</a></div>
    <p class="muted fnotes__lead">Albüm karelerine bıraktıkları notlar. Dosya adı ARW'yi bulmanız içindir.</p>
    <ul class="fnotes__l">${notes.map((n) => h`<li class="${n.note_done_at ? 'is-done' : ''}">
      <a class="fnotes__img" href="/m/${n.id}/display?v=${n.rev || 0}.${String(n.file_key || '').slice(0, 8)}" target="_blank" rel="noopener"><img src="/m/${n.id}/thumb?v=${n.rev || 0}.${String(n.file_key || '').slice(0, 8)}" alt="${n.original_name || 'Fotoğraf'}" loading="lazy"></a>
      <div class="fnotes__t"><b>${n.original_name || `Fotoğraf ${n.id}`}</b><p>${n.fav_tag ? h`<span class="fnotes__tag">${n.fav_tag}</span>` : ''}${n.fav_note}</p></div>
      <form method="post" action="/admin/ciftler/${couple.id}/not/${n.id}" class="inline-form">${csrfField(csrf)}<input type="hidden" name="done" value="${n.note_done_at ? '0' : '1'}">
        <button class="btn btn--sm ${n.note_done_at ? 'btn--text' : 'btn--outline'}" type="submit" aria-pressed="${n.note_done_at ? 'true' : 'false'}">${icon('check')}${n.note_done_at ? 'Yapıldı' : 'Yapıldı işaretle'}</button></form>
    </li>`)}</ul>
  </section>`;
}

// Çiftin katalogdan seçtiği albüm modeli ve kapak yazısı (Özet)
// Model seçmeyen çift için tek düğme: paneline kart düşer; telefon bildirimi kapalıysa hazır WhatsApp mesajı da açılır
function sectirActs(couple, csrf, { back = '', push = require('../db').listPushSubs('couple', couple.id).length > 0 } = {}) {
  const wa = require('../whatsapp');
  const base = `/admin/ciftler/${couple.id}`;
  const asked = couple.model_ask_at ? new Date(couple.model_ask_at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const href = !push && couple.phone ? wa.waLink(couple.phone, wa.templateText('albumModel', { ad: couple.name, link: `${require('../auth').loginLink(couple.id, couple.password_hash || require('../db').getCouple(couple.id).password_hash)}?git=album` })) : '';
  const label = asked ? 'Tekrar iste' : 'Albüm seçtir';
  return h`<div class="sectir" data-sectir>
    ${href ? h`<a class="btn btn--primary btn--sm" href="${href}" target="_blank" rel="noopener" data-sectir-wa="${base}/album-iste">${icon('book')}${label}</a>`
    : h`<form method="post" action="${base}/album-iste">${csrfField(csrf)}<input type="hidden" name="back" value="${back}"><button class="btn btn--primary btn--sm" type="submit">${icon('book')}${label}</button></form>`}
    <a class="sectir__me" href="${base}/album-sec">Ben seçeyim</a>
    <small class="muted" data-sectir-st>${asked ? `İstendi: ${asked}` : push ? 'Paneline ve telefonuna düşer' : href ? 'Paneline düşer, WhatsApp mesajı açılır' : 'Paneline düşer'}</small>
  </div>`;
}
// Çift kartının üstü: model seçilmediyse tek düğmeli şerit
function sectirBar(couple, csrf, photos) {
  const model = require('../model');
  if (!(photos ? model.askable(couple) : model.missing(couple))) return ''; // yeni randevuda, fotoğraf yokken görünmez
  return h`<section class="sectirbar" aria-label="Albüm modeli"><b>${icon('clock')}Albüm modeli seçilmedi</b>${sectirActs(couple, csrf)}</section>`;
}

function albumChoiceBox(couple, csrf) {
  let ch = null;
  try { ch = JSON.parse(couple.album_choice || 'null'); } catch { ch = null; }
  if (!ch) return '';
  const when = ch && ch.at ? new Date(ch.at).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  return h`<section class="panel-section achoice" aria-labelledby="ach-t">
    <div class="panel-section__head"><h2 class="panel-section__title" id="ach-t">Albüm seçimi</h2>
      ${ch ? h`<a class="btn btn--outline btn--sm" href="/admin/album/onizle?cift=${couple.id}">${icon('book')}Modeli gör</a>` : ''}</div>
    ${ch ? h`<dl class="achoice__l">
        <div><dt>Model</dt><dd><b>${ch.model}</b>${ch.fark ? h` <span class="muted">(${ch.fark > 0 ? '+' : ''}${Number(ch.fark).toLocaleString('tr-TR')} ₺)</span>` : ''}</dd></div>
        <div><dt>Renk</dt><dd>${ch.renk}</dd></div>
        <div><dt>Boy</dt><dd>${ch.boy || ch.kod}</dd></div>
        <div><dt>Kapak yazısı</dt><dd>${ch.isim}${ch.tarih ? ` · ${ch.tarih}` : ''}</dd></div>
        ${ch.not ? h`<div class="achoice__note"><dt>Çiftin notu</dt><dd>${ch.not}</dd></div>` : ''}
      </dl>${when ? h`<p class="muted achoice__at">${ch.by === 'studyo' ? `Stüdyo ${when} tarihinde çift adına seçti.` : `Çift ${when} tarihinde seçti.`}</p>` : ''}`
      : ''}
  </section>`;
}

function appointmentSummary(c, k, events, payments, csrf) {
  const pay = payment(k);
  const base = `/admin/ciftler/${k.id}`;
  const row = (label, value) => (value ? h`<div><dt>${label}</dt><dd>${value}</dd></div>` : '');
  return h`
  <section class="panel-section" aria-labelledby="card-title">
    <div class="panel-section__head appt-card__head">
      <h2 class="panel-section__title" id="card-title">Kişi kartı</h2>
      <div class="appt-card__actions">
        <a class="btn btn--outline btn--sm" href="${base}/belge">${icon('download')}Randevu belgesi</a>
        <a class="btn btn--primary btn--sm" href="${base}/duzenle">Düzenle</a>
      </div>
    </div>
    <div class="appt-cols">
      <dl class="appt-dl">
        ${row('Randevu no', k.ref_no)}
        ${row('Ad soyad', k.full_name)}
        ${row('Eş adı', k.partner_name)}
        ${k.phone ? h`<div><dt>Telefon</dt><dd><a href="tel:+${k.phone}">${displayPhone(k.phone)}</a> · <a href="https://wa.me/${k.phone}" target="_blank" rel="noopener">WhatsApp</a></dd></div>` : ''}
        ${row('Kaynak', k.source)}
        ${row('Teslim', k.due_date ? shortDate(k.due_date) : '')}
        <div><dt>Hazır</dt><dd>${[k.photo_ready && 'Fotoğraf', k.video_ready && 'Video', k.album_ready && 'Albüm'].filter(Boolean).join(', ') || 'Henüz yok'}</dd></div>
        ${row('Albüm bilgisi gönderildi', k.album_info_sent_at ? shortDate(k.album_info_sent_at) : '')}
        ${row('Notlar', k.notes)}
      </dl>

      <div>
        <h3 class="appt-sub">Etkinlikler <span class="muted">(${events.length})</span></h3>
        ${events.length ? h`<ol class="ev-view">${events.map((e) => h`
          <li class="ev-view__item">
            <div class="ev-view__date"><span class="ev-view__day">${e.event_date ? Number(e.event_date.slice(8)) : '—'}</span><span class="ev-view__mon">${e.event_date ? MONTHS[Number(e.event_date.slice(5, 7)) - 1].slice(0, 3) : ''}</span></div>
            <div class="ev-view__main">
              <span><strong>${e.event_type || 'Etkinlik'}</strong>${e.start_time ? h` · ${e.start_time}` : ''}${e.flex ? h` <span class="ev-flexpill">Esnek ${require('../appointments').flexLabel(e.flex)}</span>` : ''}</span>
              <span class="muted">${[e.venue, e.city].filter(Boolean).join(', ')}</span>
              ${e.package ? h`<span>${e.package}${e.price ? h` · ${tl(e.price)}` : ''}</span>` : e.price ? h`<span>${tl(e.price)}</span>` : ''}
              ${e.package_detail ? h`<span class="ev-view__note">${e.package_detail}</span>` : ''}
              ${(e.members || []).length ? h`<span class="ev-view__team">${e.members.map((m) => h`<span class="ev-view__member">${m.name}${m.phone ? h` <a href="https://wa.me/${m.phone}?text=${encodeURIComponent(taskText(m, e, k.name))}" target="_blank" rel="noopener" title="Görev mesajını WhatsApp'tan gönder">${icon('whatsapp')}</a>` : ''}</span>`)}</span>` : ''}
            </div>
          </li>`)}</ol>` : h`<p class="muted">Etkinlik girilmedi.</p>`}
      </div>
    </div>
  </section>`;
}

function paymentsSection(c, k, payments, csrf) {
  const pay = payment(k);
  const base = `/admin/ciftler/${k.id}`;
  return h`
  <section class="panel-section" id="odemeler" aria-labelledby="pay-title">
    <div class="panel-section__head">
      <h2 class="panel-section__title" id="pay-title">Ödemeler</h2>
    </div>
    ${k.deposit_promise > 0 ? h`<div class="dep-promise${k.deposit_promise_on < today() ? ' is-late' : ''}">
      <p>${icon('clock')}<span><strong>Kapora sözü: ${tl(k.deposit_promise)}</strong> · ${k.deposit_promise_on < today() ? `${formatDate(k.deposit_promise_on)} geçti` : k.deposit_promise_on === today() ? 'bugün' : formatDate(k.deposit_promise_on)}</span></p>
      ${kaporaActs(k, csrf)}
      <div class="dep-promise__acts">
        <form method="post" action="${base}/kapora-alindi" class="inline-form">${csrfField(csrf)}<button class="btn btn--primary btn--sm" type="submit">${icon('check')}Kapora alındı</button></form>
        <form method="post" action="${base}/kapora-soz" class="dep-promise__move">${csrfField(csrf)}<input type="hidden" name="amount" value="${k.deposit_promise}"><label class="sr-only" for="dp-on">Yeni tarih</label><input id="dp-on" type="date" name="on" value="${k.deposit_promise_on}"><button class="btn btn--outline btn--sm" type="submit">Tarihi değiştir</button></form>
        <form method="post" action="${base}/kapora-soz" class="inline-form" data-confirm="Kapora sözü kaldırılsın mı?">${csrfField(csrf)}<input type="hidden" name="remove" value="1"><button class="btn btn--text btn--sm btn--danger-text" type="submit">Kaldır</button></form>
      </div>
    </div>` : !k.paid ? h`<details class="dep-add">
      <summary>${icon('clock')}<span>Kapora sözü ekle</span></summary>
      <form method="post" action="${base}/kapora-soz">${csrfField(csrf)}
        <div class="field"><label for="ds-a">Kapora (₺)</label><input id="ds-a" name="amount" type="text" inputmode="numeric" required data-money></div>
        <div class="field"><label for="ds-d">Söz verilen tarih</label><input id="ds-d" name="on" type="date" required min="${today()}"></div>
        <button class="btn btn--primary btn--sm" type="submit">Sözü kaydet</button>
        <p class="muted">Söz verilen gün size hatırlatılır; “Çifte hatırlat” ile çifte de iletirsiniz.</p>
      </form>
    </details>` : ''}
    <div class="pay-sum">
      <div><span class="pay-sum__label">Toplam</span><span class="pay-sum__num">${tl(k.total)}</span></div>
      <div><span class="pay-sum__label">Alınan</span><span class="pay-sum__num">${tl(k.paid)}</span></div>
      <div><span class="pay-sum__label">Kalan</span><span class="pay-sum__num">${tl(pay[2])}</span></div>
      <div><span class="pay-sum__label">Durum</span><span class="paypill paypill--${pay[0]}">${pay[1]}</span></div>
    </div>
    ${payments.length ? h`<ul class="pay-list">${payments.map((p) => h`
      <li><span>${shortDate(p.paid_on)}</span><strong>${tl(p.amount)}</strong><span class="muted">${[p.method, p.note].filter(Boolean).join(' · ')}</span>
        <form method="post" action="${base}/odeme/${p.id}/sil" data-confirm="${tl(p.amount)} ödeme kaydı silinsin mi?">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit" aria-label="Sil">${icon('trash')}</button></form>
      </li>`)}</ul>` : ''}
    ${pay[2] > 0 || !k.total ? h`<form class="pay-form" method="post" action="${base}/odeme">
      ${csrfField(csrf)}
      <div class="field"><label for="p-amount">Tutar (₺)</label><input id="p-amount" name="amount" type="text" inputmode="numeric" required value="${pay[2] ? pay[2].toLocaleString('tr-TR') : ''}" data-money></div>
      <div class="field"><label for="p-date">Tarih</label><input id="p-date" name="paidOn" type="date" value="${today()}"></div>
      <div class="field"><label for="p-method">Yöntem</label><select id="p-method" name="method"><option>IBAN</option><option>Nakit</option><option>Kart</option><option>Diğer</option></select></div>
      <div class="field"><label for="p-note">Not</label><input id="p-note" name="note" type="text" maxlength="120" placeholder="Örn. 2. taksit"></div>
      <button class="btn btn--outline btn--sm" type="submit">${icon('plus')}Ödeme ekle</button>
    </form>` : ''}
  </section>`;
}

// Randevu belgesi: yazdırılır veya "PDF olarak kaydet" ile paylaşılır
function appointmentDoc(c, { card: k, events, payments, back, forCouple }) {
  const pay = payment(k);
  const contact = c.contact || {};
  return String(h`<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Randevu belgesi ${k.ref_no || ''} — ${c.brand.name}</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="/css/style.css?v=160">
</head><body class="doc-body">
<div class="doc-tools">
  <a class="btn btn--text btn--sm" href="${back}">${icon('left')}Geri</a>
  <button class="btn btn--primary btn--sm" type="button" data-print>${icon('download')}Yazdır / PDF kaydet</button>
</div>
<main class="doc">
  <header class="doc__head">
    <div><img class="doc-logo doc-logo--h" src="/images/logo/hm4-yatay-lacivert.svg" alt="${c.brand.name}" width="190" height="22"><p class="doc__tag">${c.footer?.note || ''}</p></div>
    <div class="doc__ref"><span>Randevu no</span><strong>${k.ref_no || '—'}</strong><span>${shortDate(today())}</span></div>
  </header>
  <h1 class="doc__title">Randevu belgesi</h1>
  <dl class="doc__people">
    <div><dt>Ad soyad</dt><dd>${k.full_name || k.name}</dd></div>
    ${k.partner_name ? h`<div><dt>Eş adı</dt><dd>${k.partner_name}</dd></div>` : ''}
    ${k.phone ? h`<div><dt>Telefon</dt><dd>${displayPhone(k.phone)}</dd></div>` : ''}
  </dl>
  <table class="doc__table">
    <thead><tr><th>Tarih</th><th>Etkinlik</th><th>Yer</th><th>Paket</th><th class="num">Tutar</th></tr></thead>
    <tbody>${events.map((e) => h`<tr>
      <td>${shortDate(e.event_date)}${e.start_time ? h`<br><span class="muted">${e.start_time}</span>` : ''}${e.flex ? h`<br><span class="muted">Esnek ${require('../appointments').flexLabel(e.flex)}</span>` : ''}</td>
      <td>${e.event_type}</td>
      <td>${[e.venue, e.city].filter(Boolean).join(', ')}</td>
      <td>${e.package}${e.package_detail ? h`<div class="doc__detail">${e.package_detail}</div>` : ''}</td>
      <td class="num">${e.price ? tl(e.price) : ''}</td></tr>`)}</tbody>
    <tfoot>
      ${k.discount ? h`<tr><td colspan="4">Hizmetler toplamı</td><td class="num">${tl(k.gross)}</td></tr><tr><td colspan="4">İndirim</td><td class="num">− ${tl(k.discount)}</td></tr>` : ''}
      <tr><td colspan="4">Toplam</td><td class="num">${tl(k.total)}</td></tr>
      ${payments.map((p) => h`<tr class="doc__paid"><td colspan="4">Ödeme · ${shortDate(p.paid_on)}${p.note ? ` · ${p.note}` : ''}</td><td class="num">− ${tl(p.amount)}</td></tr>`)}
      <tr class="doc__rest"><td colspan="4">Kalan bakiye</td><td class="num">${tl(pay[2])}</td></tr>
    </tfoot>
  </table>
  ${k.due_date ? h`<p class="doc__note">Tahmini teslim tarihi: ${shortDate(k.due_date)}</p>` : ''}
  <footer class="doc__foot">
    ${[contact.phone, contact.email, contact.instagram ? '@' + String(contact.instagram).replace(/^@/, '') : ''].filter(Boolean).join(' · ')}
  </footer>
</main>
<script src="/js/dashboard.js?v=5" defer></script>
</body></html>`);
}

// Aylık rapor: etkinlik sayısı, ciro ve alınan (ikisi de etkinlik ayına göre), müşteri kaynakları
function report(c, { staff = null, albumcu = null, year, events, payments, couples, csrf, demoAdmin }) {
  // Ciro indirim düşülerek: çiftin indirimi etkinliklerine fiyatları oranında dağıtılır
  const kOf = new Map(couples.map((k) => [k.id, k]));
  const net = (e) => { const k = kOf.get(e.couple_id); return k && k.discount && k.gross ? Math.round(e.price * (k.total / k.gross)) : e.price; };
  // Alınan (kapora + ödemeler): çiftin ödemeleri, etkinliklerine fiyatları oranında dağıtılır;
  // böylece geçen yıl alınan kapora, etkinliğin olduğu yılın raporunda görünür.
  const paidBy = new Map(); for (const p of payments) paidBy.set(p.couple_id, (paidBy.get(p.couple_id) || 0) + p.amount);
  const netBy = new Map(); for (const e of events) netBy.set(e.couple_id, (netBy.get(e.couple_id) || 0) + net(e));
  const cntBy = new Map(); for (const e of events) cntBy.set(e.couple_id, (cntBy.get(e.couple_id) || 0) + 1);
  const got = (e) => { const P = paidBy.get(e.couple_id) || 0; if (!P) return 0; const N = netBy.get(e.couple_id) || 0; return N ? P * net(e) / N : P / (cntBy.get(e.couple_id) || 1); };
  const cashIn = payments.filter((p) => p.paid_on.startsWith(String(year))).reduce((s, p) => s + p.amount, 0);
  const months = MONTHS.map((name, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    const evs = events.filter((e) => e.event_date && e.event_date.startsWith(key));
    return { name, key, count: evs.length, revenue: evs.reduce((s, e) => s + net(e), 0), collected: evs.reduce((s, e) => s + got(e), 0) };
  });
  const gotYear = Math.round(months.reduce((s, m) => s + m.collected, 0));
  for (const m of months) m.collected = Math.round(m.collected);
  const maxRev = Math.max(1, ...months.map((m) => Math.max(m.revenue, m.collected)));
  const yearCouples = couples.filter((k) => events.some((e) => e.couple_id === k.id && e.event_date && e.event_date.startsWith(String(year))));
  const sources = new Map();
  for (const k of yearCouples) {
    const s = k.source || 'Belirtilmedi';
    const cur = sources.get(s) || { count: 0, revenue: 0 };
    cur.count++; cur.revenue += events.filter((e) => e.couple_id === k.id && e.event_date && e.event_date.startsWith(String(year))).reduce((x, e) => x + net(e), 0);
    sources.set(s, cur);
  }
  const srcList = [...sources.entries()].sort((a, b) => b[1].count - a[1].count);
  const maxSrc = Math.max(1, ...srcList.map(([, v]) => v.count));
  const types = new Map();
  for (const e of events) if (e.event_date && e.event_date.startsWith(String(year))) types.set(e.event_type || 'Diğer', (types.get(e.event_type || 'Diğer') || 0) + 1);
  const tot = months.reduce((a, m) => ({ count: a.count + m.count, revenue: a.revenue + m.revenue, collected: a.collected + m.collected }), { count: 0, revenue: 0, collected: 0 });
  const body = h`
  <div class="container">
    <div class="panel-title-row">
      <h1 class="page-title">Rapor · ${year}</h1>
      <div class="cal__nav">
        <a class="cal__btn" href="/admin/rapor?yil=${year - 1}" aria-label="Önceki yıl">${icon('left')}</a>
        <a class="cal__btn" href="/admin/rapor?yil=${year + 1}" aria-label="Sonraki yıl">${icon('right')}</a>
      </div>
    </div>
    <div class="stats stats--4">
      <div class="stat"><span class="stat__num">${tot.count}</span><span class="stat__label">Etkinlik</span></div>
      <div class="stat"><span class="stat__num">${yearCouples.length}</span><span class="stat__label">Müşteri</span></div>
      <div class="stat"><span class="stat__num stat__num--sm">${tl(tot.revenue)}</span><span class="stat__label">Ciro (etkinlik tarihine göre)</span></div>
      <div class="stat"><span class="stat__num stat__num--sm">${tl(gotYear)}</span><span class="stat__label">Alınan (kapora + ödeme)</span><span class="stat__sub">Kalan ${tl(Math.max(0, tot.revenue - gotYear))} · Bu yıl kasaya giren ${tl(cashIn)}</span></div>
    </div>

    <section class="panel-section">
      <div class="panel-section__head"><h2 class="panel-section__title">Aylara göre</h2>
        <p class="muted"><span class="legend legend--rev"></span>Ciro <span class="legend legend--col"></span>Alınan</p></div>
      <ul class="rbars">${months.map((m) => h`
        <li class="rbar">
          <span class="rbar__name">${m.name}</span>
          <span class="rbar__bars">
            <span class="rbar__bar rbar__bar--rev" data-pct="${Math.round(m.revenue / maxRev * 100)}"></span>
            <span class="rbar__bar rbar__bar--col" data-pct="${Math.round(m.collected / maxRev * 100)}"></span>
          </span>
          <span class="rbar__val">${m.count ? `${m.count} etkinlik · ` : ''}${tl(m.revenue)}${m.collected ? ` · alınan ${tl(m.collected)}` : ''}</span>
        </li>`)}</ul>
    </section>

    ${albumcu ? require('./albumcu').reportSection(albumcu, { year, revenue: tot.revenue }) : ''}

    ${staff ? (() => {
      const maxM = Math.max(1, ...months.map((m, i) => Math.max(m.revenue, staff.months[i] + staff.plannedMonths[i])));
      const grand = staff.total + staff.plannedTotal;
      const people = staff.people.filter((p) => p.yearAmount || p.balance);
      const maxP = Math.max(1, ...people.map((p) => p.yearAmount));
      const share = tot.revenue ? Math.round((grand / tot.revenue) * 100) : 0;
      const due = staff.people.filter((p) => p.balance > 0).sort((a, b) => b.balance - a.balance);
      return h`<section class="panel-section staffrep" id="personel" aria-labelledby="staff-title">
        <div class="panel-section__head"><h2 class="panel-section__title" id="staff-title">Personel giderleri</h2>
          <a class="btn btn--text btn--sm" href="/admin/rapor/personel.csv?yil=${year}">${icon('download')}Excel</a></div>
        <div class="staffrep__k">
          <div class="is-nv"><small>${year} personel gideri</small><b>${tl(grand)}</b><em>onaylı ${tl(staff.total)} · planlanan ${tl(staff.plannedTotal)}</em></div>
          <div><small>Ciro içindeki payı</small><b>%${share}</b><em>planlanan dahil</em></div>
          <div><small>Onay bekleyen</small><b class="${staff.waitingTotal ? 'is-warn' : ''}">${tl(staff.waitingTotal)}</b><em>${staff.pending.length} çekim</em></div>
          <div><small>Ödenecek (şu an)</small><b class="${staff.due ? 'is-due' : ''}">${tl(staff.due)}</b><em>${due.length} kişi · onaylı hakediş − ödeme</em></div>
        </div>
        ${staff.pending.length ? h`<div class="staffrep__wait" id="onay-bekleyen"><h3 class="appt-sub">Onay bekleyen çekimler <span class="staffrep__n">${staff.pending.length}</span></h3>
          <p class="muted">Çekim günü geçti. “Çekim yapıldı” deyince ekibin hakedişi hesaplarına yazılır.</p>
          <ul>${staff.pending.map((g) => h`<li><div><b>${formatDate(g.event_date)} · ${g.couple_name} – ${g.event_type || 'Etkinlik'}</b><span>${g.members.map((m) => `${m.name} ${tl(m.amount)}`).join(' · ')}</span></div>
            <div class="staffrep__wr"><em>${tl(g.total)}</em><form method="post" action="/admin/ekip/cekim/${g.event_id}/onay" class="inline-form">${csrfField(csrf)}<input type="hidden" name="back" value="/admin/rapor?yil=${year}#personel"><button class="btn btn--primary btn--sm" type="submit">${icon('check')}Çekim yapıldı</button></form></div></li>`)}</ul></div>` : ''}
        ${due.length ? h`<div class="staffrep__due"><h3 class="appt-sub">Kime ne ödenecek</h3><ul class="ledger">${due.map((p) => h`<li class="ledger__row"><span class="ledger__m"><a href="/admin/ekip/${p.id}/hesap"><strong>${p.name}</strong></a>${p.role ? ` · ${p.role}` : ''}</span><b class="ledger__a is-due">${tl(p.balance)}</b><a class="btn btn--outline btn--sm" href="/admin/ekip/${p.id}/hesap">Öde</a></li>`)}</ul></div>` : ''}
        <h3 class="appt-sub">Aylara göre <span class="muted"><span class="legend legend--staff"></span>Onaylı <span class="legend legend--plan"></span>Planlanan <span class="legend legend--col"></span>Ciro</span></h3>
        <ul class="rbars">${months.map((m, i) => { const ok = staff.months[i], pl = staff.plannedMonths[i], all = ok + pl; return h`
          <li class="rbar"><span class="rbar__name">${m.name}</span>
            <span class="rbar__bars"><span class="rbar__stack"><span class="rbar__bar rbar__bar--staff" data-pct="${Math.round(ok / maxM * 100)}"></span><span class="rbar__bar rbar__bar--plan" data-pct="${Math.round(pl / maxM * 100)}"></span></span><span class="rbar__bar rbar__bar--col" data-pct="${Math.round(m.revenue / maxM * 100)}"></span></span>
            <span class="rbar__val">${all ? tl(all) : '—'}${pl ? h` <span class="muted">· ${ok ? `${tl(pl)} planlanan` : 'planlanan'}</span>` : ''}${m.revenue && all ? h` <span class="muted">· %${Math.round(all / m.revenue * 100)}</span>` : ''}</span></li>`; })}</ul>
        <div class="report-cols">
          <div><h3 class="appt-sub">Kişilere göre</h3>
            ${people.length ? h`<ul class="rbars">${people.sort((a, b) => b.yearAmount - a.yearAmount).map((p) => h`<li class="rbar"><span class="rbar__name"><a href="/admin/ekip/${p.id}/hesap">${p.name}</a></span><span class="rbar__bars"><span class="rbar__bar rbar__bar--ink" data-pct="${Math.round(p.yearAmount / maxP * 100)}"></span></span><span class="rbar__val">${tl(p.yearAmount)} <span class="muted">· ${p.yearCount} görev</span></span></li>`)}</ul>` : h`<p class="muted">Bu yıl personel görevi yok.</p>`}
            ${staff.people.some((p) => p.noRates && p.active) ? h`<p class="muted staffrep__note">Ücreti girilmemiş kişiler var: ${staff.people.filter((p) => p.noRates && p.active).map((p, i) => h`${i ? ', ' : ''}<a href="/admin/ekip?duzenle=${p.id}">${p.name}</a>`)}</p>` : ''}
          </div>
          <div><h3 class="appt-sub">Çekim türüne göre</h3>
            ${staff.byType.length ? h`<ul class="plain-stats">${staff.byType.map((x) => h`<li><span>${x.type} <span class="muted">· ${x.count} çekim · çekim başı ${tl(Math.round(x.amount / Math.max(1, x.count)))}</span></span><strong>${tl(x.amount)}</strong></li>`)}</ul>` : h`<p class="muted">Bu yıl kayıt yok.</p>`}
          </div>
        </div>
      </section>`;
    })() : ''}

    <div class="report-cols">
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Müşteri kaynakları</h2></div>
        ${srcList.length ? h`<ul class="rbars">${srcList.map(([name, v]) => h`
          <li class="rbar"><span class="rbar__name">${name}</span>
            <span class="rbar__bars"><span class="rbar__bar rbar__bar--rev" data-pct="${Math.round(v.count / maxSrc * 100)}"></span></span>
            <span class="rbar__val">${v.count} müşteri · ${tl(v.revenue)}</span></li>`)}</ul>` : h`<p class="muted">Bu yıl kayıt yok.</p>`}
      </section>
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Etkinlik türleri</h2></div>
        ${types.size ? h`<ul class="plain-stats">${[...types.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => h`<li><span>${t}</span><strong>${n}</strong></li>`)}</ul>` : h`<p class="muted">Bu yıl kayıt yok.</p>`}
      </section>
    </div>
  </div>
  ${albumcu ? require('./albumcu').dialogs(csrf, `/admin/rapor?yil=${year}#albumcu`) : ''}`;
  return panelLayout(c, { title: `Rapor ${year}`, csrf, nav: adminNav('report', csrf, demoAdmin), home: '/admin', tabs: adminTabs('report', demoAdmin), body, scripts: albumcu ? ['/js/albumcu.js?v=1'] : [] });
}

// Hediye kuponları: bu çiftin kuponları, kuponla gelenler, borçlu olunan teşekkür hediyeleri
function giftSection(couple, { codes, settings: gs, cameWith, today: t }, base, csrf) {
  return h`<section class="panel-section" id="hediye" aria-labelledby="gift-title">
    <div class="panel-section__head"><h2 class="panel-section__title" id="gift-title">Hediye kuponları</h2>${gs.active ? '' : h`<span class="state state--done">Program kapalı</span>`}</div>
    ${cameWith ? h`<p>Bu çift <strong>${cameWith.owner}</strong> çiftinin hediye kuponuyla geldi (${cameWith.code}).</p>` : ''}
    ${codes.length ? h`<ul class="gift-admin">${codes.map((g) => h`<li>
      <code>${g.code}</code>
      ${g.used_couple_id ? h`<span>Kullandı: <a href="/admin/ciftler/${g.used_couple_id}">${g.used_by}</a></span>
        ${g.reward_given_at ? h`<span class="state state--ok">Teşekkür hediyesi verildi</span>` : h`<form method="post" action="${base}/hediye/${g.id}/verildi" class="inline-form">
          <input type="hidden" name="csrf" value="${csrf}"><button class="btn btn--outline btn--sm" type="submit">${gs.reward || 'Teşekkür hediyesi'} verildi</button></form>`}`
      : g.used_lead_id ? h`<span class="muted">Talep geldi, rezervasyon bekleniyor</span>`
      : g.expires_on < t ? h`<span class="muted">Süresi doldu</span>` : h`<span class="muted">Kullanılmadı · ${g.expires_on.split('-').reverse().join('.')} tarihine kadar</span>`}
    </li>`)}</ul>
    <div class="btn-row"><a class="btn btn--outline btn--sm" href="${base}/hediye-kartlari" target="_blank" rel="noopener">${icon('download')}Basılı kartları yazdır</a></div>` : h`
    <p class="muted">${gs.active ? 'Kuponlar iş “Teslim” aşamasına geçince çiftin panelinde kendiliğinden oluşur.' : 'Program kapalı; Ayarlar › Hediye kuponları’ndan açabilirsiniz.'} İsterseniz şimdi oluşturabilirsiniz.</p>
    <form method="post" action="${base}/hediye-olustur" class="inline-form"><input type="hidden" name="csrf" value="${csrf}"><button class="btn btn--outline btn--sm" type="submit">${icon('plus')}${gs.perCouple} kupon oluştur</button></form>`}
  </section>`;
}

// Basılı hediye kartları (A4'e 3 kart; albüm kutusuna konur)
function giftCards(c, { couple, codes, settings: gs, qr, url }) {
  return String(h`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Hediye kartları — ${couple.name}</title><meta name="robots" content="noindex">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Inter:wght@400;500&display=swap">
  <link rel="stylesheet" href="/css/style.css?v=160"></head>
  <body class="gift-print"><main>
    <p class="gift-print__hint no-print">Yazdırmak için Ctrl/Cmd + P. Kartları kesik çizgilerden kesip albüm kutusuna koyun.</p>
    ${codes.filter((g) => !g.used_couple_id).map((g) => h`<article class="gcard">
      <div class="gcard__text">
        <p class="gcard__brand">${c.brand.name}</p>
        <h1 class="gcard__title">Size bir hediyemiz var</h1>
        <p class="gcard__from">${couple.name} sizi bize önerdi.</p>
        <p class="gcard__gift">${gs.gift}</p>
        <p class="gcard__code">Kupon: <strong>${g.code}</strong></p>
        <p class="gcard__rules">${gs.rules} Son kullanma: ${g.expires_on.split('-').reverse().join('.')}.</p>
      </div>
      <div class="gcard__qr">${raw(qr(url(g.code)))}<span>Okutun, hediyenizi görün</span></div>
    </article>`)}
  </main></body></html>`);
}

// Ayarlar › Hediye kuponları
function giftSettingsPage(c, { gs, stats, csrf, flash: f, demoAdmin }) {
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Hediye kuponları</h1>
    ${flashBlock(f)}
    <p class="muted">Teslim alan çift, yakında evlenecek arkadaşlarına sizden bir hediye gönderir. Kuponla gelen çift rezervasyon yapınca tavsiye eden çifte teşekkür hediyesi verilir; panel size hatırlatır.</p>
    <form class="form" method="post" action="/admin/hediye">
      ${csrfField(csrf)}
      <label class="check"><input type="checkbox" name="active" value="1"${gs.active ? raw(' checked') : ''}><span><strong>Program açık</strong> (kapalıyken çiftler kupon görmez, kupon sayfaları çalışmaz)</span></label>
      <div class="field"><label for="g-gift">Arkadaşa giden hediye</label><input id="g-gift" name="gift" maxlength="120" value="${gs.gift}"></div>
      <div class="field"><label for="g-reward">Tavsiye eden çifte teşekkür hediyesi</label><input id="g-reward" name="reward" maxlength="120" value="${gs.reward}"></div>
      <div class="appt-row">
        <div class="field"><label for="g-n">Çift başına kupon</label><input id="g-n" name="perCouple" type="number" min="1" max="10" value="${gs.perCouple}"></div>
        <div class="field"><label for="g-d">Geçerlilik (gün)</label><input id="g-d" name="validDays" type="number" min="30" max="1095" value="${gs.validDays}"></div>
      </div>
      <div class="field"><label for="g-r">Koşullar</label><textarea id="g-r" name="rules" rows="3" maxlength="400">${gs.rules}</textarea></div>
      <button class="btn btn--primary" type="submit">Kaydet</button>
    </form>
    ${stats.length ? h`<section class="panel-section"><div class="panel-section__head"><h2 class="panel-section__title">Kim kaç kişi getirdi</h2></div>
      <ul class="plain-stats">${stats.map((x) => h`<li><span><a href="/admin/ciftler/${x.id}#hediye">${x.name}</a></span><strong>${x.used || 0} / ${x.total}</strong></li>`)}</ul></section>` : ''}
  </div>`;
  return panelLayout(c, { title: 'Hediye kuponları', csrf, nav: adminNav('gifts', csrf, demoAdmin), home: '/admin', tabs: adminTabs('gifts', demoAdmin), body });
}

// Albüm tasarım onayı: sayfaları yükle, çifte gönder, çiftin notlarını gör
const ALBUM_STATE = { '': 'Henüz gönderilmedi', hazir: 'Çiftin incelemesinde', degisiklik: 'Çift değişiklik istedi', onaylandi: 'Çift onayladı' };
const PAGE_STATE = { bekliyor: ['İncelenmedi', 'upcoming'], onay: ['Beğendi', 'ok'], degisiklik: ['Değişiklik istiyor', 'soon'] };
// Kişi kartında albüm siparişi satırı (sipariş ya da randevu notu varsa ya da tasarım onaylandıysa)
function orderRow(couple, always = false) {
  const orders = require('../orders');
  const o = require('../db').getOrder(couple.id);
  const st = orders.stage(o, couple);
  if (!always && !o && st.key !== 'tamamla') return '';
  return h`<a class="orowcard" href="/admin/ciftler/${couple.id}/siparis">
    <span class="dic dic--alb">${icon('book')}</span>
    <span class="orowcard__m"><b>Albüm siparişi</b><span>${orders.summary(o) || (o && o.plan_note) || 'Paket, boyut, sayfa, model, renk'}</span></span>
    <span class="otag otag--${st.tone}">${st.label}</span>${icon('right')}
  </a>`;
}

function albumDesignSection(couple, pages, base, csrf) {
  const st = couple.album_design_state || '';
  const n = (k) => pages.filter((p) => p.status === k).length;
  const canSend = pages.length && st !== 'onaylandi' && (st !== 'hazir' || pages.some((p) => p.status === 'bekliyor' && p.version > 1));
  return h`<section class="panel-section" aria-labelledby="ad-title">
    <div class="panel-section__head">
      <h2 class="panel-section__title" id="ad-title">Albüm tasarımı</h2>
      <span class="state state--${st === 'onaylandi' ? 'ok' : st === 'degisiklik' ? 'soon' : 'upcoming'}">${ALBUM_STATE[st]}${couple.album_design_round > 1 ? ` · ${couple.album_design_round}. tur` : ''}</span>
    </div>
    <p class="muted">Tasarım sayfalarını (JPG) yükleyin ve “Çifte gönder”e basın. Çift her sayfayı “beğendim” ya da “değişiklik istiyorum + not” ile işaretler. Düzelttiğiniz sayfayı <strong>aynı dosya adıyla</strong> yüklerseniz eskisinin yerine geçer ve yeniden onaya düşer.</p>
    <div class="ad-designer"><p><strong>Albüm tasarımcısı</strong><br><span class="muted">Seçilen kareleri yapraklara dizin; düzenlenmiş halleri kendiliğinden kullanılır.</span></p><a class="btn btn--primary btn--sm" href="/admin/album?cift=${couple.id}">${icon('grid')}Tasarımcıda aç</a></div>
    ${pages.length ? h`<p class="ad-sum">${pages.length} sayfa · <span class="is-ok">${n('onay')} beğenildi</span> · <span class="is-due">${n('degisiklik')} değişiklik</span> · ${n('bekliyor')} incelenmedi</p>` : ''}
    <form class="uploader" data-uploader data-endpoint="${base}/album-sayfa">
      <label class="uploader__drop">
        ${icon('upload')}
        <span><strong>Albüm sayfalarını seçin</strong> veya buraya sürükleyin</span>
        <span class="muted">JPG · sayfa sırası dosya adına göre (01.jpg, 02.jpg …)</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple data-files>
      </label>
      <ul class="uploader__list" data-list aria-live="polite"></ul>
    </form>
    ${pages.length ? h`<ul class="ad-grid">${pages.map((p, i) => h`<li class="ad-page ad-page--${p.status}">
      <a href="/m/a/${p.id}/display?v=${p.version}.${String(p.file_key || '').slice(0, 8)}" data-lb data-caption="Sayfa ${i + 1} · ${p.original_name}"><img src="/m/a/${p.id}/thumb?v=${p.version}.${String(p.file_key || '').slice(0, 8)}" alt="Sayfa ${i + 1}" loading="lazy" decoding="async"></a>
      <div class="ad-page__meta">
        <span><strong>${i + 1}.</strong> ${p.original_name}${p.version > 1 ? h` <span class="muted">· ${p.version}. sürüm</span>` : ''}</span>
        <span class="state state--${PAGE_STATE[p.status][1]}">${PAGE_STATE[p.status][0]}</span>
      </div>
      ${p.note ? h`<p class="ad-page__note">“${p.note}”</p>` : ''}
      <form method="post" action="${base}/album-sayfa/${p.id}/sil" class="inline-form" data-confirm="Bu sayfa silinsin mi?">
        <input type="hidden" name="csrf" value="${csrf}"><button class="btn btn--text btn--sm btn--danger-text" type="submit">${icon('trash')}Sil</button>
      </form>
    </li>`)}</ul>` : ''}
    ${canSend ? h`<form method="post" action="${base}/album-gonder" class="ad-send">
      <input type="hidden" name="csrf" value="${csrf}">
      <button class="btn btn--primary" type="submit">${icon('send')}${st === 'degisiklik' || st === 'hazir' ? 'Düzeltmeleri çifte gönder' : 'Çifte gönder'}</button>
      <span class="muted">Çifte telefon bildirimi gider; WhatsApp mesajı “Gönderilecek mesajlar”a düşer.</span>
    </form>` : ''}
  </section>`;
}

// Kalan ödeme varsa çift indiremez (çifte gösterilmez); yöneticiye not ve istisna anahtarı
function downloadAccess(couple, csrf) {
  const st = require('../access').downloadState(couple);
  if (!st.remaining) return '';
  return h`<form class="dlacc${st.ok ? ' is-open' : ''}" method="post" action="/admin/ciftler/${couple.id}/indirme-izni">
    <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="on" value="${st.override ? '0' : '1'}">
    ${icon(st.ok ? 'download' : 'lock')}
    <span>${st.ok ? h`<strong>İndirme sizin izninizle açık</strong> · kalan ödeme ${tl(st.remaining)}` : h`<strong>İndirme kapalı</strong> · kalan ödeme ${tl(st.remaining)} <span class="muted">· çift yalnızca görüntüleyebilir, kendisine bir uyarı gösterilmez</span>`}</span>
    <button class="btn btn--${st.ok ? 'text' : 'outline'} btn--sm" type="submit">${st.ok ? 'İndirmeyi kapat' : 'İndirmeyi aç'}</button>
  </form>`;
}

// Flash bellek teslimi: iste → personel hazırlar → stüdyo kontrol eder → çift onaylar
function flashBox(couple, csrf) {
  const db = require('../db');
  const P = require('../personel');
  const job = db.flashOfCouple(couple.id);
  const base = `/admin/ciftler/${couple.id}/flash`;
  const hidden = h`<input type="hidden" name="csrf" value="${csrf}">`;
  const act = (what, label, cls = 'outline', confirm = '') => h`<form method="post" action="${base}" class="inline-form"${confirm ? raw(` data-confirm="${confirm}"`) : ''}>${hidden}<input type="hidden" name="what" value="${what}"><button class="btn btn--${cls} btn--sm" type="submit">${label}</button></form>`;
  const team = db.listTeam().filter((m) => m.active && m.access_token);
  if (!job) return h`<details class="flbox" id="flash"><summary>${icon('gift')}<strong>Flash bellek teslimi</strong><span class="muted">istenmedi</span></summary>
    ${team.length ? h`<form method="post" action="${base}" class="flbox__new">${hidden}<input type="hidden" name="what" value="iste">
      <label>Kim hazırlasın? <select name="member">${team.map((m) => h`<option value="${m.id}">${m.name}</option>`)}</select></label>
      <button class="btn btn--primary btn--sm" type="submit">Teslimi iste</button></form>`
      : h`<p class="muted">Önce <a href="/admin/ekip">Ekip</a> sayfasından bir personelin panelini açın.</p>`}</details>`;
  const items = P.itemsOf(job);
  const n = items.filter((x) => x.done).length;
  const who = job.member_name || 'Personel';
  const st = { istendi: `${who} hazırlıyor · ${n}/${items.length}`, kontrol: `${who} hazırladı, kontrolünüzü bekliyor`, cift: 'çiftin onayında', teslim: 'teslim edildi' }[job.status];
  const due = require('../access').downloadState(couple).remaining;
  return h`<details class="flbox is-${job.status}" id="flash"${job.status === 'kontrol' ? raw(' open') : ''}><summary>${icon('gift')}<strong>Flash bellek teslimi</strong><span class="muted">${st}</span></summary>
    ${job.note ? h`<p class="flbox__note">${job.note}</p>` : ''}
    <ul class="flbox__list">${items.map((x) => h`<li class="${x.done ? 'on' : ''}"><span>${x.label}</span><b>${x.done ? '✓' : '—'}</b></li>`)}</ul>
    ${due && job.status !== 'teslim' ? h`<p class="flbox__due">${icon('alert')}Bu çiftin kalan ödemesi var: <b>${tl(due)}</b></p>` : ''}
    <div class="flbox__acts">
      ${job.status === 'kontrol' ? h`${act('cifte', 'Çifte onaya gönder', 'primary')}
        <form method="post" action="${base}" class="flbox__back">${hidden}<input type="hidden" name="what" value="geri"><input name="note" maxlength="200" placeholder="Ne eksik?" aria-label="Geri yollama notu"><button class="btn btn--outline btn--sm" type="submit">Geri yolla</button></form>` : ''}
      ${job.status === 'cift' ? act('teslim', 'Teslim edildi say', 'outline', 'Çiftin onayı beklenmeden teslim edildi olarak işaretlensin mi?') : ''}
      ${job.status === 'teslim' ? act('iptal', 'Yeni teslim iste', 'text') : act('iptal', 'Talebi iptal et', 'text', 'Flash teslim talebi silinsin mi?')}
    </div></details>`;
}

// Bugün: personelin bildirdiği çekimler ve kontrol bekleyen flash bellekler
function staffNews(csrf) {
  const db = require('../db');
  const claims = db.claimedShoots();
  const flash = db.openFlash().filter((j) => j.status === 'kontrol' || /^Çift:/.test(j.note));
  if (!claims.length && !flash.length) return '';
  return h`<section class="duejobs" aria-label="Personelden gelenler"><p class="duejobs__h">Personelden gelenler</p><ul>
    ${flash.map((j) => h`<li><a href="/admin/ciftler/${j.couple_id}#flash"><span class="duejobs__dot is-soon" aria-hidden="true"></span><b>${j.couple_name}</b><span>Flash bellek · ${j.member_name || ''}</span><em class="is-soon">kontrol et</em></a></li>`)}
    ${claims.map((x) => h`<li class="claim"><span class="duejobs__dot is-soon" aria-hidden="true"></span><b>${x.member_name}</b><span>${x.couple_name} · ${x.event_type || 'Etkinlik'} · çekimi yaptım</span>
      <form method="post" action="/admin/ekip/${x.member_id}/onay/${x.event_id}" class="inline-form">${csrfField(csrf)}<input type="hidden" name="back" value="/admin"><button class="btn btn--outline btn--sm" type="submit">Onayla</button></form></li>`)}
  </ul></section>`;
}

// Çift seçimini tamamladıysa kalp, kapak ve silme yanlışlıkla dokunulmasın diye kilitli
const selSealed = (couple) => Boolean(couple.album_locked && !couple.sel_open);
function selLockBox(couple, base, csrf) {
  if (!couple.album_locked) return '';
  const sealed = selSealed(couple);
  return h`<form method="post" action="${base}/secim-kilidi" class="slock${sealed ? ' is-on' : ''}">${csrfField(csrf)}<input type="hidden" name="open" value="${sealed ? '1' : '0'}">
    <div><b>${icon('lock')}${sealed ? 'Seçim kilitli' : 'Düzenleme açık'}</b><small>${sealed ? 'Çift seçimini tamamladı. Kalp ve kapak değişmez.' : 'İşiniz bitince tekrar kilitleyin.'}</small></div>
    <button type="submit" role="switch" aria-checked="${sealed ? 'true' : 'false'}" aria-label="Seçim kilidi"><i></i></button></form>`;
}

// Çiftin panelinde "Belki" listesi: çift bazında açılır (seçim sürerken)
function belkiBox(couple, base, csrf) {
  if (couple.album_locked) return '';
  const on = Boolean(couple.belki_on);
  return h`<form method="post" action="${base}/belki" class="slock slock--opt${on ? ' is-on' : ''}">${csrfField(csrf)}<input type="hidden" name="on" value="${on ? '0' : '1'}">
    <div><b>${icon('bookmark')}Belki listesi ${on ? 'açık' : 'kapalı'}</b><small>${on ? 'Çift kararsız kaldığı kareleri ayırıp karşılaştırabiliyor.' : 'Açarsanız çift kararsız kaldığı kareleri ayırıp karşılaştırır.'}</small></div>
    <button type="submit" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="Belki listesi"><i></i></button></form>`;
}

// Uyarıya rağmen albüme seçilen kareler (bulanık olabilir)
function warnBox(couple, base, csrf) {
  const list = require('../db').listFavoritePhotos(couple.id).filter((p) => p.warn && !p.warn_ok);
  if (!list.length) return '';
  const label = { bulanik: 'Bulanık olabilir' };
  const open = couple.album_design_state !== 'onaylandi';
  return h`<div class="kwarn" id="uyari"><p class="kwarn__h">${icon('alert')}Uyarıya rağmen seçilen ${list.length} kare</p>
    <ul>${list.map((p) => h`<li><img src="/m/${p.id}/thumb${p.rev ? `?r=${p.rev}` : ''}" alt="" loading="lazy">
      <div><b>${p.original_name || 'Fotoğraf'}</b>${p.warn.split(',').map((w) => h`<span class="kwarn__tag">${label[w] || w}</span>`)}
        <div class="kwarn__acts"><form method="post" action="${base}/uyari/${p.id}" class="inline-form">${csrfField(csrf)}<input type="hidden" name="ok" value="1"><button class="btn btn--outline btn--sm" type="submit">Bilerek</button></form>
        ${open ? h`<button type="button" class="btn btn--outline btn--sm" data-swap-open="${base}/degisim/${p.id}" data-swap-name="${p.original_name || ''}">Değiştirsin</button>` : ''}</div></div></li>`)}</ul></div>`;
}

// Aile galerisi: çift link oluşturduysa durumu ve stüdyonun kapatma anahtarı
function shareAccess(couple, csrf) {
  const s = require('../db').getShare(couple.id);
  if (!s) return '';
  const on = s.active && !s.blocked;
  return h`<form class="dlacc${on ? ' is-open' : ''}" method="post" action="/admin/ciftler/${couple.id}/aile-galerisi">
    <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="blocked" value="${s.blocked ? '0' : '1'}">
    ${icon(on ? 'team' : 'lock')}
    <span><strong>Aile galerisi ${s.blocked ? 'sizin tarafınızdan kapatıldı' : s.active ? 'açık' : 'çift tarafından kapatıldı'}</strong> · ${s.views} kez açıldı${s.blocked ? '' : h` <span class="muted">· şifre ${s.pin}</span>`}</span>
    <button class="btn btn--${s.blocked ? 'outline' : 'text'} btn--sm" type="submit">${s.blocked ? 'Paylaşıma izin ver' : 'Paylaşımı kapat'}</button>
  </form>`;
}

// Çiftin indirmeleri ve orijinal temizliği (yöneticiye not)
function downloadNotes(couple) {
  const st = require('../purge').statusFor(couple);
  const when = (iso) => new Date(`${String(iso).replace(' ', 'T')}Z`).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const gb = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`);
  const items = Object.values(st).map((r) => [r.label.replace(' fotoğraflar', ' fotoğraflar'), `indirildi · ${when(r.downloaded_at)}`,
    r.done_at ? `orijinaller silindi${r.freed ? ` (${gb(r.freed)} açıldı)` : ''}` : r.waiting ? 'orijinaller albüm onayı için bekletiliyor' : r.due_on ? `orijinaller ${r.dueText} tarihinde silinecek` : 'orijinaller saklanıyor']);
  if (couple.dl_video_at) items.push(['Video', `indirildi · ${when(couple.dl_video_at)}`, '']);
  if (!items.length) return '';
  return h`<ul class="dlnotes">${items.map(([a, b, c2]) => h`<li>${icon('download')}<span><strong>${a}</strong> ${b}${c2 ? h` · <span class="muted">${c2}</span>` : ''}</span></li>`)}</ul>`;
}

function coupleDetail(c, { couple, galleries = [], gal = null, swaps = [], newIds = new Set(), card, contract: ct = null, selection = [], videos = [], edited = [], albumPages = [], gift = null, deliveries = [], events: evs, payments, photos, totalCount, favCount, view, csrf, flash: f, loginUrl, demoAdmin }) {
  const isTrack = require('../isler').forCouple(couple.id);
  const base = `/admin/ciftler/${couple.id}`;
  const body = h`
  <div class="container">
    <a class="back-link" href="/admin">${icon('left')}Bugün</a>
    ${(() => {
      const pay = payment(card);
      const first = evs.map((e) => e.event_date).filter(Boolean).sort()[0];
      const meta = couple.delivery_only
        ? ['Yalnız teslim', [couple.event_type, couple.season].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
        : [couple.ref_no, first ? `${card.types ? card.types.split(', ')[0] + ' ' : ''}${formatDate(card.next_date || first)}` : card.types].filter(Boolean).join(' · ');
      const { st } = journey.forAdmin(c, { couple, card, contract: ct, events: evs, totalCount, favCount });
      const steps = st.list || [];
      const done = steps.filter((x) => x.state === 'done').length;
      const pct = card.total ? Math.round(Math.min((card.paid || 0) / card.total, 1) * 100) : 0;
      return h`<section class="cdhero" aria-label="Özet">
        <div class="cdhero__top"><span class="cdhero__pill">${c.stages[couple.stage] || ''}</span><span class="cdhero__seen">${panelSeen(couple)}</span></div>
        <h1 class="cdhero__name">${couple.name}</h1>
        <p class="cdhero__meta">${meta}</p>
        <div class="cdhero__row">
          ${!couple.delivery_only && card.total ? h`<div class="cdhero__money">
            <span class="cdhero__k">${pay[2] ? 'Kalan ödeme' : 'Ödeme'}</span>
            <b class="cdhero__v${pay[2] ? '' : ' is-done'}">${pay[2] ? tl(pay[2]) : 'Tamamlandı'}</b>
            <span class="cdhero__s">Toplam ${tl(card.total)} · ödenen ${tl(card.paid || 0)}</span>
            <progress class="cdhero__bar" max="100" value="${pct}">%${pct}</progress>
          </div>` : ''}
          ${steps.length ? h`<div class="cdhero__steps">
            <span class="cdhero__k">İşin yolu · ${done} / ${steps.length}</span>
            <ol class="cdhero__road">${steps.map((x) => h`<li class="is-${x.state}" title="${x.label}"></li>`)}</ol>
            <span class="cdhero__s">${st.current ? h`Şu an: <b>${st.current.label}</b>` : 'Tamamlandı'}</span>
          </div>` : ''}
        </div>
        <p class="cdhero__app${couple.app_last_at ? ' is-on' : ''}">${icon('phone')}<span>${appSeen(couple, { push: require('../db').listPushSubs('couple', couple.id).length > 0 })}</span></p>
      </section>
      <nav class="aqa aqa--cd" aria-label="Hızlı işlemler">
        ${couple.phone ? h`<a href="tel:+${couple.phone}"><i>${icon('phone')}</i>Ara</a><a href="https://wa.me/${couple.phone}" target="_blank" rel="noopener"><i>${icon('whatsapp')}</i>WhatsApp</a>` : ''}
        <a href="#foto" data-tab-go="foto"><i>${icon('upload')}</i>Fotoğraf</a>
        <a class="is-pri" href="/admin/album?cift=${couple.id}"><i>${icon('book')}</i>Albüm</a>
      </nav>`;
    })()}
    ${flashBlock(f)}
    ${sectirBar(couple, csrf, totalCount)}
    ${downloadAccess(couple, csrf)}
    ${shareAccess(couple, csrf)}
    ${flashBox(couple, csrf)}
    ${downloadNotes(couple)}

    <nav class="cd-tabs" data-cd-tabs aria-label="Çift sayfası bölümleri" hidden>
      ${[['ozet', 'Özet'], ...(isTrack.total ? [['is', `İş takibi${isTrack.total - isTrack.doneCount ? ` ${isTrack.total - isTrack.doneCount}` : ' ✓'}`]] : []), ...(couple.delivery_only ? [] : [['odeme', 'Sözleşme ve ödeme']]), ['foto', `Fotoğraflar${totalCount + edited.length ? ` ${totalCount + edited.length}` : ''}`], ['album', 'Albüm'], ['video', `Video${videos.length ? ` ${videos.length}` : ''}`], ['teslim', 'Teslim'], ['ayar', 'Ayarlar']]
        .map(([k, l]) => h`<a href="#${k}" data-tab="${k}">${l}</a>`)}
    </nav>

    ${isTrack.total ? h`<div class="cd-pane" data-pane="is">${jobsSection(couple, isTrack, csrf)}</div>` : ''}
    <div class="cd-pane" data-pane="ozet">
    ${journey.adminBlock(c, { couple, card, contract: ct, events: evs, totalCount, favCount }, { showRoad: false })}
    ${orderRow(couple)}
    ${albumChoiceBox(couple, csrf)}
    ${favNotesBox(couple, csrf)}
    ${require('./swaps').adminBox(couple, swaps, csrf)}
    ${couple.delivery_only ? h`<section class="panel-section dlv-info" aria-labelledby="dlv-info-t">
      <div class="panel-section__head"><h2 class="panel-section__title" id="dlv-info-t">Kişi bilgileri</h2></div>
      <form class="form" method="post" action="/admin/ciftler/${couple.id}/kisi">${csrfField(csrf)}
        <div class="appt-row">
          <div class="field"><label for="dk-name">Çiftin adı</label><input id="dk-name" name="name" required maxlength="120" value="${couple.name}" autocomplete="off"></div>
          <div class="field"><label for="dk-phone">Telefon</label><input id="dk-phone" name="phone" type="tel" inputmode="tel" value="${couple.phone ? require('../whatsapp').displayPhone(couple.phone) : ''}" placeholder="0532 000 00 00"></div>
        </div>
        <button class="btn btn--primary btn--sm" type="submit">Kaydet</button>
      </form></section>` : appointmentSummary(c, card, evs, payments, csrf)}

    ${couple.delivery_only ? '' : h`<div id="plan">${planView(couple)}</div>`}

    <div>
      <section class="panel-section cd-stage" aria-labelledby="stage-title">
        <div class="panel-section__head"><h2 class="panel-section__title" id="stage-title">Çifte görünen durum</h2>
          <p class="muted">Aşama ve video durumu çiftin Durum sayfasında görünür. Son aşamaya geçince çifte teslim mesajı gider.</p></div>
        <form class="form" method="post" action="${base}/asama">
          ${csrfField(csrf)}
          <div class="field">
            <label for="stage">Aşama</label>
            <select id="stage" name="stage">
              ${c.stages.map((s, i) => h`<option value="${i}"${i === couple.stage ? raw(' selected') : ''}>${i + 1}. ${s}</option>`)}
            </select>
          </div>
          <div class="field">
            <label for="vstatus">Video durumu</label>
            <select id="vstatus" name="videoStatus">
              <option value="">Bu işte video yok</option>
              ${(c.appointments?.videoStages || []).map((v) => h`<option${v === couple.video_status ? raw(' selected') : ''}>${v}</option>`)}
            </select>
          </div>
          <div class="field">
            <label for="note">Çifte not <span class="muted">(isteğe bağlı)</span></label>
            <textarea id="note" name="note" rows="3" maxlength="500" placeholder="Örn. Video kurgusu bu hafta tamamlanacak.">${couple.stage_note}</textarea>
          </div>
          <button class="btn btn--primary" type="submit">Kaydet</button>
        </form>
      </section>


    </div>

    </div>

    ${couple.delivery_only ? '' : h`<div class="cd-pane" data-pane="odeme">
    ${paymentsSection(c, card, payments, csrf)}
    ${require('./contract').adminSection({ coupleId: couple.id, k: ct, csrf, phone: couple.phone, loginUrl, coupleName: couple.name })}
    </div>`}

    <div class="cd-pane" data-pane="foto">

    <section class="panel-section" aria-labelledby="upload-title">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="upload-title">Fotoğraf yükle</h2>
        <p class="muted">Fotoğraflar tarayıcınızda web için küçültülür, sonra yüklenir. Dosyalar gizli klasörde saklanır; yalnızca bu çift ve siz görebilirsiniz.</p>
      </div>
      <form class="uploader" data-uploader data-endpoint="${base}/fotograflar">
        <div class="field field--inline">
          <label for="up-kind">Bu fotoğraflar</label>
          <select id="up-kind" data-category data-kind-select>
            <option value="secim">Seçim için (çift albüm karelerini seçer)</option>
            <option value="duzenli">Düzenlenmiş / renkli (teslim)</option>
          </select>
        </div>
        <div class="field field--inline" data-gallery-field>
          <label for="up-gal">Galeri</label>
          <select id="up-gal" data-gallery-select>
            ${galleries.length ? galleries.map((g) => h`<option value="${g.id}"${(gal ? g.id === gal.id : g === galleries[galleries.length - 1]) ? raw(' selected') : ''}>${g.name} (${g.photo_count})</option>`) : h`<option value="">Galeri 1</option>`}
          </select>
          <button type="submit" form="new-gal" class="btn btn--text btn--sm">${icon('plus')}Yeni galeri</button>
        </div>
        <label class="uploader__drop">
          ${icon('upload')}
          <span><strong>Fotoğraf seçin</strong> veya buraya sürükleyin</span>
          <span class="muted">JPG, PNG veya WEBP · çoklu seçim</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple data-files>
        </label>
        <label class="check">
          <input type="checkbox" data-keep-original checked>
          <span>Orijinal dosyaları da sakla (çift tam çözünürlükte indirebilsin)</span>
        </label>
        <ul class="uploader__list" data-list aria-live="polite"></ul>
      </form>
    </section>

    <section class="panel-section" aria-labelledby="gallery-title">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="gallery-title">Galeri ve albüm seçimi</h2>
        <p class="muted">Birden çok çekim varsa (ör. sokak ve plato) her birini ayrı galeriye yükleyin: “Yeni galeri” ile açın, adını verin. Çift tek galeri varsa doğrudan fotoğrafları, birden çok varsa galerileri görür; seçtikleri kareler tek albüm listesinde toplanır. Kalbe dokunarak çiftin albüm seçimini düzenleyebilirsiniz. ${icon('star')} ile çiftin Fotoğraflar sayfasındaki tam ekran kapak fotoğrafını seçin${couple.cover_photo_id ? '' : ' (seçmezseniz sistem yatay bir fotoğrafı otomatik koyar)'}.</p>
        ${totalCount ? h`<div class="dl-row"><a class="btn btn--outline btn--sm" href="${base}/indir" download>${icon('download')}Tümünü indir (${totalCount})</a>${favCount ? h`<a class="btn btn--text btn--sm" href="${base}/indir?g=fav" download>${icon('download')}Seçimi indir (${favCount})</a>` : ''}</div>` : ''}
      </div>
      <form id="new-gal" method="post" action="${base}/galeri" hidden>${csrfField(csrf)}</form>
      ${galleries.length > 1 || gal ? h`<nav class="galbar" aria-label="Galeriler">
        <a class="galbar__c${!gal && view !== 'fav' ? ' is-on' : ''}" href="${base}#foto">Tümü <span>${totalCount}</span></a>
        ${galleries.map((g) => h`<a class="galbar__c${gal && gal.id === g.id ? ' is-on' : ''}" href="${base}?gal=${g.id}#foto">${g.name} <span>${g.photo_count}</span></a>`)}
      </nav>` : ''}
      ${gal ? h`<div class="galedit">
        <form method="post" action="${base}/galeri/${gal.id}" class="galedit__name">${csrfField(csrf)}
          <label class="sr-only" for="gal-name">Galeri adı</label>
          <input id="gal-name" name="name" maxlength="60" value="${gal.name}" placeholder="Ör. Sokak çekimi">
          <button class="btn btn--outline btn--sm" type="submit">Adı kaydet</button>
        </form>
        <form method="post" action="${base}/galeri/${gal.id}/sil" class="inline-form" data-pass data-confirm="“${gal.name}” galerisi ve içindeki ${gal.photo_count} fotoğraf kalıcı olarak silinsin mi?">${csrfField(csrf)}
          <button class="btn btn--text btn--sm btn--danger-text" type="submit">${icon('trash')}Galeriyi sil</button>
        </form>
      </div>` : ''}
      ${selLockBox(couple, base, csrf)}${belkiBox(couple, base, csrf)}
      ${warnBox(couple, base, csrf)}
      ${galleryTabs(base, view, totalCount, favCount, newIds.size)}
      ${view === 'yeni' ? h`<div class="swnew"><span>Çiftin değiştirdiği kareler. Yalnız bunları işlemeniz yeterli.</span><a class="btn btn--outline btn--sm" href="${base}/yeni-kareler.zip">${icon('download')}Sadece yenileri indir</a><a class="btn btn--outline btn--sm" href="${base}/arw?yeni=1">ARW bul (yeniler)</a></div>` : ''}
      ${photos.length ? h`
      <ul class="tiles${selSealed(couple) ? '' : ' tiles--edit'}" data-gallery>
        ${photos.map((p) => photoTile(p, { sealed: selSealed(couple), okAction: `${base}/uyari/${p.id}`, swapAction: couple.album_design_state === 'onaylandi' ? '' : `${base}/degisim/${p.id}`, isNew: newIds.has(p.id) ? (() => { const s = swaps.find((x) => x.new_photo_id === p.id); return s ? `${s.reason} · ${s.old_name || 'eski kare'} yerine` : 'Yeni'; })() : null, favEndpoint: `${base}/favori`, canDelete: true, csrf, deleteAction: `${base}/fotograflar/${p.id}/sil`, coverAction: `${base}/kapak/${p.id}`, isCover: p.id === couple.cover_photo_id, albumCover: couple.album_cover_id }))}
      </ul>` : h`<div class="empty-box">${icon('image')}<p>${view === 'fav' ? 'Bu çift henüz albüm için kare seçmedi.' : 'Henüz fotoğraf yüklenmedi.'}</p></div>`}
    </section>

    <section class="panel-section" id="duzenli" aria-labelledby="edited-title">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="edited-title">Düzenlenmiş fotoğraflar <span class="sec-count">${edited.length}</span></h2>
        <p class="muted">Renk ve ışık düzenlemesi yapılmış teslim fotoğrafları. Çift, Fotoğraflar sayfasında bunları ayrı görür ve tek tıkla indirir. Yüklerken yukarıda "Düzenlenmiş / renkli" seçin; orijinal dosyaları sakla işaretli kalsın.</p>
        ${edited.length ? h`<div class="dl-row"><a class="btn btn--outline btn--sm" href="${base}/indir?g=duzenli" download>${icon('download')}Tümünü indir (${edited.length})</a></div>` : ''}
      </div>
      ${edited.length ? h`<ul class="tiles" data-gallery>${edited.map((p) => photoTile(p, { canDelete: true, csrf, noFav: true, deleteAction: `${base}/fotograflar/${p.id}/sil`, coverAction: selSealed(couple) ? '' : `${base}/kapak/${p.id}`, isCover: p.id === couple.cover_photo_id }))}</ul>` : h`<p class="sec-empty">Henüz düzenlenmiş fotoğraf yüklenmedi.</p>`}
    </section>

    </div>

    <div class="cd-pane" data-pane="album">
    <section class="panel-section" id="secim" aria-labelledby="pick-title">
      <div class="panel-section__head"><h2 class="panel-section__title" id="pick-title">Albüm seçimi</h2>
        <p class="muted">Çiftin seçtiği kareler. Seçimi düzenlemek için Fotoğraflar sekmesinde kalbe dokunun.</p></div>
      ${albumBar(couple, favCount, { admin: true, csrf, base })}
      ${selection.length ? h`<div class="sel-box">
        <div class="sel-box__head">
          <span><strong>Seçilen karelerin seri numaraları</strong> <span class="muted">(${selection.length}${couple.album_locked ? ', seçim tamamlandı' : ', çift seçmeye devam ediyor'})</span></span>
          <span class="sel__actions">
            <a class="btn btn--primary btn--sm" href="${base}/arw">${icon('folder')}ARW'leri bul ve topla</a>
            <button type="button" class="btn btn--text btn--sm" data-copy="${selection.join(' ')}" title="Seri numaralarını boşlukla ayrılmış kopyalar; Lightroom'da Metin › Dosya adı › İçerir alanına yapıştırın">Lightroom için kopyala</button>
            <a class="btn btn--outline btn--sm" href="${base}/secim.txt">${icon('download')}Listeyi indir</a>
          </span>
        </div>
        <p class="sel-box__names">${selection.join(', ')}</p>
        ${(() => { const d = selection.filter((x, i) => selection.indexOf(x) !== i); return d.length ? h`<p class="sel-box__warn">Dikkat: aynı adla birden fazla dosya seçilmiş: ${[...new Set(d)].join(', ')}. RAW eşleştirmesinde kontrol edin.</p>` : ''; })()}
      </div>` : ''}
      ${totalCount ? '' : h`<p class="sec-empty">Henüz seçim fotoğrafı yüklenmedi.</p>`}
    </section>
    ${albumDesignSection(couple, albumPages, base, csrf)}
    ${orderRow(couple, true)}
    </div>

    <div class="cd-pane" data-pane="video">
    <section class="panel-section" id="video" aria-labelledby="video-title">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="video-title">Video teslimi</h2>
        <p class="muted">Klip, düğün filmi ve reels. Çift "Video" sayfasından izleyip indirir. Büyük dosyalar parça parça yüklenir; yükleme sırasında bu sayfayı kapatmayın.</p>
      </div>
      ${videos.length ? h`<ul class="vlist">${videos.map((v) => h`
        <li class="vlist__item">
          <span class="vlist__main"><strong>${v.title || v.kind}</strong><span class="muted">${v.kind}${v.size ? `, ${Math.max(1, Math.round(v.size / 1024 / 1024))} MB` : ''}${v.link ? ', bağlantı' : ''}</span></span>
          <span class="sel__actions">
            ${v.file_key ? h`<a class="btn btn--text btn--sm" href="/v/${v.id}" target="_blank" rel="noopener">İzle</a>` : h`<a class="btn btn--text btn--sm" href="${v.link}" target="_blank" rel="noopener">Aç</a>`}
            <form method="post" action="${base}/video/${v.id}/sil" data-confirm="Bu video silinsin mi?">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit" aria-label="Sil">${icon('trash')}</button></form>
          </span>
        </li>`)}</ul>` : ''}
      <form class="vup" data-video-upload data-endpoint="${base}/video/parca">
        <div class="appt-row">
          <div class="field"><label for="v-title">Başlık</label><input id="v-title" type="text" maxlength="120" placeholder="Örn. Düğün klibi" data-v-title></div>
          <div class="field"><label for="v-kind">Tür</label><select id="v-kind" data-v-kind>${['Klip', 'Düğün filmi', 'Reels', 'Teaser', 'Diğer'].map((k) => h`<option>${k}</option>`)}</select></div>
        </div>
        <label class="btn btn--outline btn--sm vup__pick">${icon('upload')}Video seç ve yükle<input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v" data-v-file></label>
        <div class="vup__progress" data-v-progress hidden><span class="vup__bar"><span data-v-bar></span></span><span class="vup__text" data-v-text></span></div>
      </form>
      <details class="vlink">
        <summary>Ya da bağlantı ekleyin (Google Drive, YouTube, Vimeo…)</summary>
        <form class="form" method="post" action="${base}/video/baglanti">
          ${csrfField(csrf)}
          <div class="appt-row">
            <div class="field"><label for="l-title">Başlık</label><input id="l-title" name="title" type="text" maxlength="120"></div>
            <div class="field"><label for="l-kind">Tür</label><select id="l-kind" name="kind">${['Klip', 'Düğün filmi', 'Reels', 'Teaser', 'Diğer'].map((k) => h`<option>${k}</option>`)}</select></div>
          </div>
          <div class="field"><label for="l-link">Bağlantı</label><input id="l-link" name="link" type="text" inputmode="url" placeholder="https://" required></div>
          <button class="btn btn--outline btn--sm" type="submit">Bağlantıyı ekle</button>
        </form>
      </details>
    </section>

    </div>

    <div class="cd-pane" data-pane="teslim">
      <section class="panel-section" id="teslim" aria-labelledby="dl-title">
        <div class="panel-section__head appt-card__head">
          <h2 class="panel-section__title" id="dl-title">Teslim tutanağı</h2>
          <a class="btn btn--primary btn--sm" href="${base}/teslim">${icon('check')}${deliveries.length ? 'Yeni tutanak' : 'Teslim et'}</a>
        </div>
        ${deliveries.length ? h`<ul class="dl-list">${deliveries.map((d) => h`<li><span class="paypill paypill--paid">İmzalandı</span> ${require('./contract').trTime(d.created_at)} · ${d.signer_name} · <a href="${base}/teslim/${d.id}">Tutanağı aç</a></li>`)}</ul>`
          : h`<p class="muted">Flash bellek, albüm ve baskıları ofiste teslim ederken “Teslim et”e basın; çift ekranda imzalar, iş “Teslim” aşamasına geçer.</p>`}
      </section>
      ${gift ? giftSection(couple, gift, base, csrf) : ''}
    </div>

    <div class="cd-pane" data-pane="ayar">
      <section class="panel-section" aria-labelledby="dlv-title">
        <div class="panel-section__head"><h2 class="panel-section__title" id="dlv-title">Yalnız teslim</h2>
          <p class="muted">Çekimi önceden yapılmış çiftler için: sözleşme, tarih, ödeme ve plan gizlenir; panel yalnızca fotoğraf, video ve albüm için kullanılır.</p></div>
        <form class="form" method="post" action="${base}/yalniz-teslim">
          ${csrfField(csrf)}
          ${couple.delivery_only ? h`<input type="hidden" name="on" value="0">
            <p>Bu çift <b>yalnız teslim</b>${[couple.event_type, couple.season].filter(Boolean).length ? ` (${[couple.event_type, couple.season].filter(Boolean).join(' · ')})` : ''}.</p>
            <button class="btn btn--outline btn--sm" type="submit">Normal randevuya çevir</button>`
          : h`<input type="hidden" name="on" value="1">
            <div class="field-row">
              <div class="field"><label for="dl-season">Sezon <span class="muted">(isteğe bağlı)</span></label><select id="dl-season" name="season"><option value="">Seçin</option>${[0, 1, 2, 3].map((i) => String(Number(new Date().toISOString().slice(0, 4)) - i)).map((y) => h`<option>${y}</option>`)}</select></div>
              <div class="field field--check-end"><label class="check"><input type="checkbox" name="video" value="1"${couple.video_status || couple.dlv_video ? raw(' checked') : ''}><span>Video da teslim edilecek</span></label></div>
            </div>
            <button class="btn btn--outline btn--sm" type="submit">Yalnız teslime çevir</button>`}
        </form>
      </section>
          <section class="panel-section" aria-labelledby="access-title">
        <div class="panel-section__head"><h2 class="panel-section__title" id="access-title">Giriş bilgileri</h2></div>
        <p class="muted">Giriş adresi: <code>${loginUrl}</code></p>
        <p class="muted">Erişim kodu: <code>${couple.access_code}</code></p>
        <p class="muted">${couple.first_seen_at ? `İlk giriş ${seenText(couple.first_seen_at)}, son giriş ${seenText(couple.last_seen_at)}, toplam ${couple.visit_count} kez.` : 'Çift panele henüz hiç girmedi. Giriş bilgilerini WhatsApp’tan yeniden gönderebilir ya da şifreyi yenileyebilirsiniz.'}</p>
        <form method="post" action="${base}/sifre" data-confirm="Yeni şifre oluşturulsun mu? Eski şifre çalışmayı bırakır.">
          ${csrfField(csrf)}
          <button class="btn btn--outline" type="submit">Şifre yenile</button>
        </form>
      </section>

    <section class="danger-zone" id="dosyalar" aria-labelledby="files-title">
      <h2 class="card__title" id="files-title">Sunucudan dosyaları sil</h2>
      ${couple.archived_at ? h`<p class="muted">Dosyalar ${shortDate(couple.archived_at)} tarihinde temizlendi (${couple.archived_photos} fotoğraf). Seçim listesi hâlâ indirilebilir: <a href="${base}/secim.txt">Listeyi indir</a></p>` : ''}
      <p class="muted">Teslim bittiyse yer açmak için yalnızca fotoğraf ve video dosyalarını silin. Çift kartı, randevular, ödemeler ve albüm seçim listesi kalır.</p>
      <form method="post" action="${base}/dosyalari-sil" class="form form--compact" data-pass data-confirm="${couple.name} için dosyalar sunucudan kalıcı olarak silinsin mi? Arşivi indirdiniz mi?">
        ${csrfField(csrf)}
        <div class="clear-what">
          <label class="check"><input type="radio" name="ne" value="secilmeyen" checked><span>Sadece yüklenen, seçilmeyen fotoğraflar (seçilenler ve düzenlenmişler kalsın)</span></label>
          <label class="check"><input type="radio" name="ne" value="hepsi"><span>Tüm fotoğraflar (seçim + düzenlenmiş)</span></label>
          <label class="check"><input type="radio" name="ne" value="secim"><span>Sadece seçim fotoğrafları (düzenlenmişler çiftte kalsın)</span></label>
        </div>
        <label class="check"><input type="checkbox" name="videolar" value="1"><span>Videoları da sil</span></label>
        <button class="btn btn--outline btn--sm btn--danger-text" type="submit">Dosyaları sil</button>
      </form>
    </section>

    <section class="danger-zone" aria-labelledby="danger-title">
      <h2 class="card__title" id="danger-title">Çifti sil</h2>
      <p class="muted">Çift, tüm fotoğrafları ve favorileri kalıcı olarak silinir.</p>
      <form method="post" action="${base}/sil" data-pass data-confirm="${couple.name} ve tüm fotoğrafları kalıcı olarak silinsin mi? Bu işlem geri alınamaz.">
        ${csrfField(csrf)}
        <button class="btn btn--danger" type="submit">${icon('trash')}Çifti sil</button>
      </form>
    </section>
    </div>
  </div>`;
  return panelLayout(c, { title: couple.name, csrf, nav: adminNav('list', csrf, demoAdmin), home: '/admin', tabs: adminTabs('list', demoAdmin), body: h`${body}${swapDialog(csrf)}`, scripts: ['/js/sectir.js?v=1', '/js/kontrol.js?v=1', '/js/panel.js?v=10', '/js/admin.js?v=9', '/js/video-upload.js?v=1', '/js/cdtabs.js?v=1', '/js/degisim.js?v=1', '/js/isler.js?v=3'] });
}

function calendar(c, { couples, monthEvents = [], prebookings = [], monthCounts = {}, ym = today().slice(0, 7), csrf, demoAdmin }) {
  const t = today();
  const rows = couples.map((k) => ({ k, st: jobStatus(k, c.stages) }));
  const count = (key) => rows.filter((r) => r.st[0] === key).length;
  const deliveries = rows.filter((r) => ['late', 'soon', 'ok'].includes(r.st[0])).sort((a, b) => (a.k.due_date || '9').localeCompare(b.k.due_date || '9'));
  const shoots = rows.filter((r) => r.st[0] === 'upcoming').sort((a, b) => a.k.event_date.localeCompare(b.k.event_date));
  const done = rows.filter((r) => r.st[0] === 'done');
  const item = (r, mode) => {
    const d = mode === 'shoot' ? r.k.event_date : r.k.due_date;
    const dt = d ? new Date(`${d}T12:00:00`) : null;
    const n = d ? daysBetween(t, d) : null;
    const rel = n === null ? 'Teslim tarihi yok' : n === 0 ? 'bugün' : n > 0 ? `${n} gün kaldı` : `${Math.abs(n)} gün geçti`;
    return h`<li class="job">
      <div class="job__date" aria-hidden="true">${dt ? h`<span class="job__day">${dt.getDate()}</span><span class="job__mon">${dt.toLocaleDateString('tr-TR', { month: 'short' })}</span>` : h`<span class="job__day">—</span>`}</div>
      <div class="job__main"><a class="strong-link" href="/admin/ciftler/${r.k.id}">${r.k.name}</a>
        <span class="muted">${mode === 'shoot' ? `Çekim · ${formatDate(d)}` : `${d ? `Teslim · ${formatDate(d)}` : 'Teslim tarihi girilmedi'} · ${c.stages[r.k.stage] || ''}`}</span></div>
      <div class="job__side"><span class="state state--${r.st[0]}">${r.st[1]}</span>${mode === 'done' ? '' : h`<span class="muted job__rel">${rel}</span>`}</div>
    </li>`;
  };
  const body = h`
  <div class="container">
    <div class="panel-title-row"><h1 class="page-title">Takvim</h1><a class="btn btn--primary btn--sm" href="/admin/randevu/yeni">${icon('plus')}Yeni randevu</a></div>
    ${require('./guide').hint('calendar')}
    ${monthCalendar(monthEvents, ym, '/admin/takvim', prebookings, monthCounts)}
    <div class="stats stats--4">
      <div class="stat"><span class="stat__num">${count('late')}</span><span class="stat__label">Geciken teslim</span></div>
      <div class="stat"><span class="stat__num">${count('soon')}</span><span class="stat__label">Bu hafta teslim</span></div>
      <div class="stat"><span class="stat__num">${count('ok')}</span><span class="stat__label">Devam eden iş</span></div>
      <div class="stat"><span class="stat__num">${shoots.length}</span><span class="stat__label">Yaklaşan çekim</span></div>
    </div>
    <section class="panel-section" id="teslimler">
      <div class="panel-section__head"><h2 class="panel-section__title">Teslimler</h2>
        <p class="muted">En yakın teslim en üstte. Teslim tarihini çiftin sayfasındaki Bilgiler kartından değiştirebilirsiniz.</p></div>
      ${deliveries.length ? h`<ul class="jobs">${deliveries.map((r) => item(r, 'due'))}</ul>` : h`<div class="empty-box"><p>Bekleyen teslim yok.</p></div>`}
    </section>
    <section class="panel-section">
      <div class="panel-section__head"><h2 class="panel-section__title">Yaklaşan çekimler</h2></div>
      ${shoots.length ? h`<ul class="jobs">${shoots.map((r) => item(r, 'shoot'))}</ul>` : h`<div class="empty-box"><p>Planlanmış çekim yok. Çifte çekim tarihi girdiğinizde burada görünür.</p></div>`}
    </section>
    ${done.length ? h`<section class="panel-section">
      <div class="panel-section__head"><h2 class="panel-section__title">Teslim edilenler</h2></div>
      <ul class="jobs">${done.map((r) => item(r, 'done'))}</ul>
    </section>` : ''}
  </div>`;
  return panelLayout(c, { title: 'Takvim', csrf, nav: adminNav('calendar', csrf, demoAdmin), home: '/admin', tabs: adminTabs('calendar', demoAdmin), body, scripts: ['/js/takvim.js?v=1'] });
}

function portfolioAdmin(c, { items, heroId, csrf, flash: f, demoAdmin, ig = { connected: false } }) {
  const catOptions = (selected) => h`<option value="">Etiket yok</option>${c.portfolio.categories.map((k) => h`<option value="${k}"${k === selected ? raw(' selected') : ''}>${k}</option>`)}`;
  const { slugify } = require('../routes/guards');
  const count = {};
  for (const p of items) for (const t of p.tags || []) count[t] = (count[t] || 0) + 1;
  const tagLinks = c.portfolio.categories.filter((t) => count[t]);
  const body = h`
  <div class="container">
    <div class="panel-title-row">
      <h1 class="page-title">Portfolyo</h1>
      <a class="btn btn--outline btn--sm" href="/portfolyo" target="_blank" rel="noopener">Sitede gör ${icon('arrow')}</a>
    </div>
    ${flashBlock(f)}

    <section class="panel-section" aria-labelledby="pf-links">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="pf-links">Etiket bağlantıları</h2>
        <p class="muted">Çift “Sinop’tan örnek var mı?” dediğinde ilgili bağlantıyı gönderin; yalnızca o etiketin fotoğrafları açılır. <a href="/admin/portfolyo-etiketleri">Etiketleri düzenle</a></p>
      </div>
      ${tagLinks.length ? h`<ul class="taglinks">${tagLinks.map((t) => {
        const url = `${config.siteUrl}/portfolyo/${slugify(t)}`;
        const text = `${t} çekimlerimizden örnekler: ${url}`;
        return h`<li class="taglinks__row">
          <span class="taglinks__name">${t} <span class="muted">· ${count[t]}</span></span>
          <span class="taglinks__acts">
            <button type="button" class="btn btn--text btn--sm" data-copy="${url}">${icon('copy')}Kopyala</button>
            <a class="btn btn--text btn--sm" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${icon('whatsapp')}Gönder</a>
          </span>
        </li>`;
      })}</ul>` : h`<p class="muted">Fotoğraflara etiket verdiğinizde bağlantıları burada çıkar.</p>`}
    </section>

    <section class="panel-section" id="instagram" aria-labelledby="pf-ig">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="pf-ig">Instagram'dan al</h2>
        <p class="muted">Paylaştığınız gönderileri seçin; fotoğraflar tam boyutta portfolyoya kopyalanır. Instagram'dan silseniz de sitede kalır.</p>
      </div>
      ${ig.connected ? h`
      <div class="ig-box" data-ig data-max="${ig.demo ? 10 : 200}">
        <div class="ig-head">
          <div class="ig-acc"><span class="ig-av" aria-hidden="true">${icon('instagram')}</span>
            <div><strong>${ig.username ? `@${ig.username}` : 'Instagram hesabı'}</strong>
              <div class="muted ig-sub">${ig.demo ? 'Demo · örnek gönderiler' : ig.viaEnv ? 'Bağlı (sunucu ayarından)' : ig.expires && ig.expires - Date.now() < 7 * 86400000 ? 'Bağlantı yakında yenilenecek' : 'Bağlı'}</div></div>
          </div>
          <div class="ig-head__acts">
            <button class="btn btn--text btn--sm" type="button" data-ig-reload>${icon('refresh')}Yenile</button>
            ${ig.demo || ig.viaEnv ? '' : h`<form method="post" action="/admin/instagram/kaldir" data-confirm="Instagram bağlantısı kaldırılsın mı? Portfolyoya eklenen fotoğraflar silinmez.">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit">Bağlantıyı kaldır</button></form>`}
          </div>
        </div>
        <div class="ig-tabs" role="group" aria-label="Göster">
          <button type="button" class="ig-tab is-on" data-ig-filter="all" aria-pressed="true">Tümü <span data-ig-count="all"></span></button>
          <button type="button" class="ig-tab" data-ig-filter="new" aria-pressed="false">Eklenmeyenler <span data-ig-count="new"></span></button>
        </div>
        <ul class="ig-grid" data-ig-grid aria-live="polite"><li class="ig-msg muted">Gönderiler yükleniyor…</li></ul>
        <button class="btn btn--outline btn--sm ig-more" type="button" data-ig-more hidden>Daha eski gönderiler</button>
        <div class="ig-bar" data-ig-bar hidden>
          <p class="ig-bar__sum"><strong data-ig-sel></strong> <span class="muted" data-ig-photos></span></p>
          <p class="muted ig-bar__hint">Etiketler (birden fazla seçilebilir)</p>
          <fieldset class="tagpick ig-tags" data-ig-tags><legend class="sr-only">Etiketler</legend>
            ${c.portfolio.categories.map((t) => h`<label class="tagpick__c"><input type="checkbox" value="${t}"><span>${t}</span></label>`)}
            <button type="button" class="ig-newtag" data-ig-newtag>+ Yeni etiket</button>
          </fieldset>
          <div class="ig-bar__acts">
            <button class="btn btn--primary" type="button" data-ig-import>Portfolyoya ekle</button>
            <button class="btn btn--text btn--sm" type="button" data-ig-clear>Seçimi temizle</button>
          </div>
          <ul class="uploader__list" data-ig-list aria-live="polite"></ul>
        </div>
      </div>` : ig.appReady ? h`
      <div class="ig-box ig-connect">
        <span class="ig-av" aria-hidden="true">${icon('instagram')}</span>
        <div class="ig-connect__text"><strong>Instagram hesabınızı bağlayın</strong>
          <p class="muted">Bir kez Instagram'a giriş yapıp izin verirsiniz; bağlantı kendiliğinden yenilenir. Hesabın Profesyonel (İşletme veya İçerik Üreticisi) olması gerekir.</p></div>
        <a class="btn btn--primary" href="/admin/instagram/bagla">${icon('instagram')}Instagram'ı bağla</a>
      </div>` : h`
      <div class="ig-box ig-connect">
        <span class="ig-av" aria-hidden="true">${icon('instagram')}</span>
        <div class="ig-connect__text"><strong>Kurulum gerekli (bir kerelik)</strong>
          <p class="muted">Meta for Developers'da "Instagram API with Instagram Login" uygulaması oluşturulup sunucudaki .env dosyasına <code>INSTAGRAM_APP_ID</code> ve <code>INSTAGRAM_APP_SECRET</code> eklenmeli. Uygulamaya yönlendirme adresi olarak <code>${ig.redirect}</code> yazılmalı. Sonra burada "Instagram'ı bağla" düğmesi çıkar.</p></div>
      </div>`}
    </section>

    <section class="panel-section" aria-labelledby="pf-upload">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="pf-upload">Portfolyoya fotoğraf ekle</h2>
        <p class="muted">Bilgisayarınızdan ya da telefonunuzdan fotoğraf yükleyin. Bu fotoğraflar herkese açık sitede görünür.</p>
      </div>
      <form class="uploader" data-uploader data-endpoint="/admin/portfolyo">
        <div class="field field--inline">
          <label for="pf-cat">Etiket</label>
          <select id="pf-cat" data-category>${catOptions('')}</select>
        </div>
        <label class="uploader__drop">
          ${icon('upload')}
          <span><strong>Fotoğraf seçin</strong> veya buraya sürükleyin</span>
          <span class="muted">JPG, PNG veya WEBP · çoklu seçim</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple data-files>
        </label>
        <ul class="uploader__list" data-list aria-live="polite"></ul>
      </form>
    </section>

    <section class="panel-section" aria-labelledby="pf-list">
      <div class="panel-section__head">
        <h2 class="panel-section__title" id="pf-list">Yüklü fotoğraflar <span class="muted">(${items.length})</span></h2>
        <p class="muted">"Kapak yap" ile anasayfadaki büyük fotoğrafı seçin.</p>
      </div>
      ${items.length ? h`
      <ul class="pf-admin">
        ${items.map((p) => h`
        <li class="pf-admin__item${p.id === heroId ? ' is-hero' : ''}">
          <a class="pf-admin__img" href="${p.display}" data-lb><img src="${p.thumb}" alt="${p.alt || p.category || 'Portfolyo fotoğrafı'}" loading="lazy"></a>
          ${p.id === heroId ? h`<span class="badge badge--done pf-admin__badge">Kapak</span>` : ''}
          <form class="form form--compact" method="post" action="/admin/portfolyo/${p.id}">
            ${csrfField(csrf)}
            <fieldset class="tagpick"><legend class="sr-only">Etiketler</legend>
              ${c.portfolio.categories.map((t) => h`<label class="tagpick__c"><input type="checkbox" name="tags[]" value="${t}"${(p.tags || []).includes(t) ? raw(' checked') : ''}><span>${t}</span></label>`)}
            </fieldset>
            <label class="sr-only" for="alt-${p.id}">Açıklama</label>
            <input id="alt-${p.id}" name="alt" type="text" maxlength="160" placeholder="Kısa açıklama (erişilebilirlik)" value="${p.alt}">
            <button class="btn btn--outline btn--sm" type="submit">Kaydet</button>
          </form>
          <div class="pf-admin__actions">
            <form method="post" action="/admin/portfolyo/${p.id}/kapak">${csrfField(csrf)}<button class="btn btn--text btn--sm" type="submit">${icon('star')}Kapak yap</button></form>
            <form method="post" action="/admin/portfolyo/${p.id}/sil" data-confirm="Bu fotoğraf portfolyodan silinsin mi?">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit">${icon('trash')}Sil</button></form>
          </div>
        </li>`)}
      </ul>` : h`<div class="empty-box">${icon('image')}<p>Henüz portfolyo fotoğrafı yok.</p></div>`}
    </section>
  </div>`;
  return panelLayout(c, { title: 'Portfolyo', csrf, nav: adminNav('portfolio', csrf, demoAdmin), home: '/admin', tabs: adminTabs('portfolio', demoAdmin), body, scripts: ['/js/admin.js?v=9', ...(ig.connected ? ['/js/instagram.js?v=2'] : [])] });
}

// Ekip: personel ekle, düzenle, sil; her kişinin görevleri
function teamPage(c, { team, member, rates = {}, balances = {}, memberEvents, csrf, flash: f, demoAdmin }) {
  const roles = c.appointments?.teamRoles || [];
  const types = c.appointments?.eventTypes || [];
  const t = today();
  const form = (m, action, submit) => h`
    <form class="form" method="post" action="${action}">
      ${csrfField(csrf)}
      <div class="appt-row">
        <div class="field"><label for="m-name">Ad soyad</label><input id="m-name" name="name" type="text" required maxlength="60" value="${m.name || ''}"></div>
        <div class="field"><label for="m-role">Görevi</label><select id="m-role" name="role"><option value="">Seçin</option>${roles.map((r) => h`<option${r === m.role ? raw(' selected') : ''}>${r}</option>`)}</select></div>
      </div>
      <div class="field"><label for="m-phone">Telefon (WhatsApp)</label><input id="m-phone" name="phone" type="tel" inputmode="tel" maxlength="20" placeholder="05XX XXX XX XX" value="${m.phone ? displayPhone(m.phone) : ''}"></div>
      <div class="field"><label for="m-notes">Bilgiler / notlar</label><textarea id="m-notes" name="notes" rows="3" maxlength="1000" placeholder="Ekipman, ücret, IBAN, beden, uygun olmadığı günler…">${m.notes || ''}</textarea></div>
      <fieldset class="rates">
        <legend>Çekim ücretleri <span class="muted">(“Çekim yapıldı” onayıyla hesabına yazılır)</span></legend>
        <div class="rates__grid">${types.map((t, i) => h`<label class="rates__row" for="rate-${i}"><span>${t}</span><span class="rates__in"><input id="rate-${i}" name="rate_${t}" type="text" inputmode="numeric" placeholder="0" value="${(m.id && rates[t]) ? rates[t].toLocaleString('tr-TR') : ''}"><i>₺</i></span></label>`)}</div>
      </fieldset>
      <label class="check"><input type="checkbox" name="active" value="1"${m.active === 0 ? '' : raw(' checked')}><span>Aktif (görev verilebilir)</span></label>
      <label class="check"><input type="checkbox" name="waOptin" value="1"${m.wa_optin === 0 ? '' : raw(' checked')}><span>Görev verilince WhatsApp mesajı gönderilsin</span></label>
      <div class="appt-actions"><button class="btn btn--primary" type="submit">${submit}</button>${member ? h`<a class="btn btn--text" href="/admin/ekip">Vazgeç</a>` : ''}</div>
    </form>`;
  const body = h`
  <div class="container">
    <a class="back-link" href="/admin/ekip">${icon('left')}Ekip</a>
    <div class="panel-title-row"><h1 class="page-title">${member ? member.name : 'Personel ekle'}</h1></div>
    ${flashBlock(f)}
    <div class="team-grid">
      <section aria-labelledby="team-list">
        <h2 class="panel-section__title" id="team-list">Personel <span class="muted">(${team.length})</span></h2>
        ${team.length ? h`<ul class="team-list">${team.map((m) => h`
          <li class="team-row${m.active ? '' : ' is-off'}${member && member.id === m.id ? ' is-current' : ''}">
            <div class="team-row__main">
              <strong>${m.name}</strong>
              <span class="muted">${[m.role, m.phone ? displayPhone(m.phone) : 'telefon yok', m.active ? '' : 'pasif'].filter(Boolean).join(' · ')}</span>
              ${m.upcoming ? h`<span class="team-row__up">${m.upcoming} yaklaşan görev</span>` : ''}
            </div>
            <div class="team-row__actions">
              <a class="btn btn--text btn--sm" href="/admin/ekip/${m.id}">Kart</a>
              <a class="team-row__bal${balances[m.id] > 0 ? ' is-due' : ''}" href="/admin/ekip/${m.id}/hesap" title="Hesabı aç">${balances[m.id] > 0 ? `${tl(balances[m.id])} ödenecek` : 'Hesap'}</a>
              <a class="btn btn--text btn--sm" href="/admin/ekip?duzenle=${m.id}">Düzenle</a>
              <form method="post" action="/admin/ekip/${m.id}/sil" data-confirm="${m.name} ekipten silinsin mi? Verilmiş görevlerden de çıkarılır.">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit" aria-label="Sil">${icon('trash')}</button></form>
            </div>
          </li>`)}</ul>` : h`<p class="muted">Henüz personel eklenmedi.</p>`}
      </section>
      <section class="card" aria-labelledby="team-form">
        <h2 class="card__title" id="team-form">${member ? `${member.name} · düzenle` : 'Personel ekle'}</h2>
        ${member ? form(member, `/admin/ekip/${member.id}`, 'Kaydet') : form({}, '/admin/ekip', 'Ekibe ekle')}
        ${member ? h`<div class="team-tasks">
          <h3 class="appt-sub">Görevleri</h3>
          ${memberEvents.length ? h`<ul class="plain-stats">${memberEvents.map((e) => h`<li><span><a href="/admin/ciftler/${e.couple_id}">${e.couple_name}</a> · ${e.event_type || 'Etkinlik'}</span><span class="${e.event_date >= t ? '' : 'muted'}">${shortDate(e.event_date)}${e.start_time ? ' ' + e.start_time : ''}</span></li>`)}</ul>` : h`<p class="muted">Görev verilmedi.</p>`}
        </div>` : ''}
      </section>
    </div>
  </div>`;
  return panelLayout(c, { title: 'Ekip', csrf, nav: adminNav('team', csrf, demoAdmin), home: '/admin', tabs: adminTabs('team', demoAdmin), body });
}

// Ekip › kişi › hesap: hakediş (çekim günü geçen görevler), ödemeler, kalan
function staffAccount(c, { member, acc, rates, csrf, flash: f, demoAdmin }) {
  const t = today();
  const ledger = [
    ...acc.rows.filter((r) => r.done).map((r) => ({ date: r.event_date, kind: 'job', r })),
    ...acc.payments.map((p) => ({ date: p.paid_on, kind: 'pay', p })),
  ].sort((a, b) => b.date.localeCompare(a.date) || (a.kind === 'pay' ? -1 : 1));
  const upcoming = acc.rows.filter((r) => !r.done && !r.waiting).sort((a, b) => a.event_date.localeCompare(b.event_date));
  const waiting = acc.rows.filter((r) => r.waiting).sort((a, b) => a.event_date.localeCompare(b.event_date));
  const okForm = (r) => h`<form method="post" action="/admin/ekip/${member.id}/onay/${r.event_id}" class="inline-form">${csrfField(csrf)}<button class="btn btn--primary btn--sm" type="submit">${icon('check')}Çekim yapıldı</button></form>`;
  const feeForm = (r) => h`<details class="fee-edit"><summary>Ücret</summary>
    <form method="post" action="/admin/ekip/${member.id}/ucret" class="fee-edit__f">${csrfField(csrf)}<input type="hidden" name="eventId" value="${r.event_id}">
      <input name="fee" type="text" inputmode="numeric" value="${r.custom ? r.amount.toLocaleString('tr-TR') : ''}" placeholder="${r.rate ? r.rate.toLocaleString('tr-TR') : '0'}" aria-label="Bu çekimin ücreti"><span>₺</span>
      <button class="btn btn--primary btn--sm" type="submit">Kaydet</button></form>
    <p class="muted">Ekstra ya da farklı ücret için yazın; boş bırakırsanız normal ücret (${tl(r.rate)}) geçerli olur.</p>
    ${r.done ? h`<form method="post" action="/admin/ekip/${member.id}/onay/${r.event_id}/geri" data-confirm="Bu çekimin onayı geri alınsın mı? Hakediş hesaptan düşer, çekim tekrar onay bekler.">${csrfField(csrf)}<button class="btn btn--text btn--sm" type="submit">Onayı geri al</button></form>` : ''}</details>`;
  const body = h`
  <div class="container staff">
    <a class="back-link" href="/admin/ekip">${icon('left')}Ekip</a>
    <div class="panel-title-row"><div><h1 class="page-title">${member.name}</h1><p class="muted staff__role">${member.role || 'Personel'}</p></div>
      <a class="btn btn--outline btn--sm" href="/admin/ekip?duzenle=${member.id}">Ücretleri düzenle</a></div>
    <div class="tm-seg"><nav class="ac-chips" aria-label="Personel"><a href="/admin/ekip/${member.id}">Kart</a><a href="/admin/ekip/${member.id}/hesap" aria-current="page">Hesap</a></nav></div>
    ${flashBlock(f)}
    <div class="staff__hero">
      <div><small>Hakediş <span class="staff__hint">onaylı çekimler</span></small><b>${tl(acc.earned)}</b></div>
      <div><small>Ödenen</small><b>${tl(acc.paid)}</b></div>
      <div><small>${acc.balance < 0 ? 'Fazla ödenen (avans)' : 'Kalan'}</small><b class="staff__due">${tl(Math.abs(acc.balance))}</b></div>
    </div>
    ${!Object.keys(rates).length ? h`<p class="flash flash--error" role="alert">Bu kişinin çekim ücretleri girilmemiş; hakediş 0 ₺ görünür. <a href="/admin/ekip?duzenle=${member.id}">Ücretleri girin</a></p>` : ''}

    <div class="staff__grid">
      <section class="card" aria-labelledby="pay-title">
        <h2 class="card__title" id="pay-title">Ödeme yap</h2>
        <form class="form" method="post" action="/admin/ekip/${member.id}/odeme">${csrfField(csrf)}
          <div class="appt-row">
            <div class="field"><label for="sp-amount">Tutar (₺)</label><input id="sp-amount" name="amount" type="text" inputmode="numeric" required placeholder="${acc.balance > 0 ? acc.balance.toLocaleString('tr-TR') : '0'}"></div>
            <div class="field"><label for="sp-date">Tarih</label><input id="sp-date" name="paidOn" type="date" value="${t}"></div>
          </div>
          <div class="appt-row">
            <div class="field"><label for="sp-method">Yöntem</label><select id="sp-method" name="method"><option>Havale</option><option>Nakit</option><option>Diğer</option></select></div>
            <div class="field"><label for="sp-note">Not</label><input id="sp-note" name="note" type="text" maxlength="200" placeholder="Kasım çekimleri, avans…"></div>
          </div>
          <button class="btn btn--primary" type="submit">Ödemeyi kaydet</button>
        </form>
      </section>

      <section aria-labelledby="led-title" id="gorevler">
        ${waiting.length ? h`<div class="staff__wait"><h3 class="appt-sub">Onay bekleyen <span class="muted">(çekim günü geçti · onaylayınca hakedişe eklenir · ${tl(acc.waiting)})</span></h3>
          <ul class="ledger ledger--wait">${waiting.map((r) => h`<li class="ledger__row"><span class="ledger__d">${shortDate(r.event_date)}</span><span class="ledger__m"><a href="/admin/ciftler/${r.couple_id}">${r.couple_name}</a> · ${r.event_type || 'Etkinlik'}${r.custom ? h` <em class="ledger__tag">özel ücret</em>` : ''}</span><b class="ledger__a">${tl(r.amount)}</b>${okForm(r)}</li>`)}</ul></div>` : ''}
        ${acc.owed.length && acc.balance > 0 ? h`<div class="staff__owed" id="borc"><h3 class="appt-sub">Kalan ${tl(acc.balance)} şu çekimlerden <span class="muted">(ödemeler en eski çekimden düşülür)</span></h3>
          <ul class="ledger ledger--owed">${acc.owed.map((r) => h`<li class="ledger__row"><span class="ledger__d">${shortDate(r.event_date)}</span><span class="ledger__m">${r.archived ? r.couple_name : h`<a href="/admin/ciftler/${r.couple_id}">${r.couple_name}</a>`} · ${r.event_type || 'Etkinlik'}${r.partial ? h` <em class="ledger__tag">kısmen ödendi · ${tl(r.amount - r.left)} / ${tl(r.amount)}</em>` : ''}</span><b class="ledger__a">${tl(r.left)}</b></li>`)}</ul></div>` : ''}
        <h2 class="panel-section__title" id="led-title">Hesap hareketleri</h2>
        ${ledger.length ? h`<ul class="ledger">${ledger.map((x) => x.kind === 'job' ? h`
          <li class="ledger__row">
            <span class="ledger__d">${shortDate(x.r.event_date)}</span>
            <span class="ledger__m">${x.r.archived ? x.r.couple_name : h`<a href="/admin/ciftler/${x.r.couple_id}">${x.r.couple_name}</a>`} · ${x.r.event_type || 'Etkinlik'}${x.r.archived ? h` <em class="ledger__tag">silinen çift</em>` : ''}${x.r.custom ? h` <em class="ledger__tag">özel ücret</em>` : ''}${!x.r.amount ? h` <em class="ledger__tag is-warn">ücret yok</em>` : ''}</span>
            <b class="ledger__a">+${tl(x.r.amount)}</b>${x.r.archived ? '' : feeForm(x.r)}
          </li>` : h`
          <li class="ledger__row is-pay">
            <span class="ledger__d">${shortDate(x.p.paid_on)}</span>
            <span class="ledger__m">Ödeme${x.p.method ? ` · ${x.p.method}` : ''}${x.p.note ? ` · ${x.p.note}` : ''}</span>
            <b class="ledger__a">−${tl(x.p.amount)}</b>
            <form method="post" action="/admin/ekip/${member.id}/odeme/${x.p.id}/sil" data-confirm="Bu ödeme kaydı silinsin mi? Bakiye yeniden hesaplanır.">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit" aria-label="Ödemeyi sil">${icon('trash')}</button></form>
          </li>`)}</ul>` : h`<p class="muted">Henüz geçmiş görev ya da ödeme yok.</p>`}
        ${upcoming.length ? h`<h3 class="appt-sub">Planlanan görevler <span class="muted">(çekim yapılıp onaylanınca eklenir · toplam ${tl(acc.planned)})</span></h3>
          <ul class="ledger ledger--soon">${upcoming.map((r) => h`<li class="ledger__row"><span class="ledger__d">${shortDate(r.event_date)}</span><span class="ledger__m"><a href="/admin/ciftler/${r.couple_id}">${r.couple_name}</a> · ${r.event_type || 'Etkinlik'}${r.custom ? h` <em class="ledger__tag">özel ücret</em>` : ''}</span><b class="ledger__a muted">${tl(r.amount)}</b>${feeForm(r)}</li>`)}</ul>` : ''}
      </section>
    </div>
  </div>`;
  return panelLayout(c, { title: `${member.name} · hesap`, csrf, nav: adminNav('team', csrf, demoAdmin), home: '/admin', tabs: adminTabs('team', demoAdmin), body, scripts: ['/js/dashboard.js?v=25'] });
}

// Ayarlar › Mesajlar: WhatsApp mesaj metinleri
const MESSAGE_INFO = [
  ['randevu', 'Randevu oluşturuldu', 'Yeni randevu kaydedilince; panel giriş bilgileriyle birlikte.', ['ad', 'no', 'tarih', 'link', 'kod', 'sifre']],
  ['sozlesme', 'Sözleşme onaya sunuldu', 'Sözleşme çifte gönderilince.', ['ad', 'link']],
  ['gorevYarin', 'Yarınki görevler (ekip)', 'Akşam, görev verilen kişiye ertesi günün listesi.', ['ad', 'liste']],
  ['gorevYeni', 'Yeni görev (ekip)', 'Görevler sayfasında birine görev verilince ona gider.', ['ad', 'gorev', 'tarih']],
  ['kaporaGun', 'Kapora günü (elle)', 'Hatırlatmadaki “Çifte hatırlat” düğmesinin mesajı.', ['ad', 'tutar', 'gun']],
  ['kapora', 'Kapora hatırlatma', 'Kapora sözü verilen gün; kibar ödeme hatırlatması.', ['ad', 'tutar', 'tarih']],
  ['sozlesmeOnay', 'Sözleşme onaylandı', 'Çift sözleşmeyi onaylayınca; teşekkür ve bilgi mesajı.', ['ad', 'link']],
  ['plan', 'Çekim planı hatırlatması', 'Çekimden 3 gün önce, gün planı doldurulmadıysa.', ['ad', 'gun', 'link']],
  ['fotograflar', 'Seçim fotoğrafları hazır', 'Seçim fotoğrafları ilk yüklendiğinde.', ['ad', 'link']],
  ['albumModel', 'Albüm modeli seçtirme', 'Model seçmeyen çifte “WhatsApp” düğmesiyle.', ['ad', 'link']],
  ['secimDurdu', 'Seçim hatırlatması (yarım kaldı)', 'Bugün › Seçimi duran çiftler listesinde “Hatırlat” ile.', ['ad', 'secilen', 'kalan', 'link']],
  ['secimBitirmedi', 'Seçim hatırlatması (tamamlamadı)', 'Bütün kareleri seçip “Seçimi tamamladım” demeyen çifte.', ['ad', 'secilen', 'link']],
  ['secimBaslamadi', 'Seçim hatırlatması (başlamadı)', 'Fotoğrafları yüklenip hiç seçim yapmayan çifte.', ['ad', 'sinir', 'link']],
  ['teslim', 'Teslim edildi (video yok)', 'İş "Teslim" aşamasına alınınca, videosu olmayan işlerde.', ['ad', 'link']],
  ['teslimVideo', 'Teslim edildi (fotoğraf + video)', 'İş "Teslim" aşamasına alınınca, video da varsa.', ['ad', 'link']],
  ['yorum', 'Yorum isteği', 'Teslimden 7 gün sonra.', ['ad', 'link']],
  ['teklif', 'Fiyat teklifi', 'Teklif sayfasından “WhatsApp’tan gönder” ya da “Mesajı kopyala” ile.', ['ad', 'etkinlik', 'link']],
  ['albumTasarim', 'Albüm tasarımı hazır', 'Albüm sayfalarını çifte gönderdiğinizde.', ['ad', 'link']],
  ['albumRevize', 'Albüm değişiklikleri yapıldı', 'Çiftin istediği değişiklikleri yapıp düzeltilen sayfaları gönderdiğinizde.', ['ad', 'link']],
  ['indirildi', 'Fotoğraflar indirildi', 'Çift fotoğrafları toplu indirince; orijinallerin silineceği günle.', ['ad', 'tarih']],
  ['panelTeslim', 'Panel giriş bilgisi (yalnız teslim)', 'Yalnız teslim çiftini eklediğinizde giriş bilgileri.', ['ad', 'link', 'kod', 'sifre']],
  ['albumSiparis', 'Albüm siparişi onayı', 'Albüm sipariş formunu çifte onaya gönderdiğinizde.', ['ad', 'link']],
  ['yildonumu', 'Yıl dönümü kutlaması', 'Düğünden bir yıl (ve her yıl) sonra.', ['ad', 'yil', 'link']],
  ['gorev', 'Ekip görevi ve hatırlatması', 'Ekipten biri etkinliğe atanınca ve çekimden 3 gün önce.', ['ad', 'etkinlik', 'cift', 'tarih', 'saat', 'yer', 'not']],
];
const VAR_TEXT = { secilen: 'seçtiği kare', kalan: 'kalan kare', sinir: 'albüm kare sayısı', yil: 'kaçıncı yıl', ad: 'çiftin / kişinin adı', no: 'randevu no', tarih: 'tarih', link: 'bağlantı', kod: 'erişim kodu', sifre: 'şifre', gun: 'kalan gün', etkinlik: 'etkinlik türü', cift: 'çiftin adı', saat: 'saat', yer: 'mekân', not: 'not' };

// Ayarlar › Google ve şehir sayfaları
function citiesPage(c, { csrf, flash: f, demoAdmin, siteUrl }) {
  const b = c.business || {};
  const faqText = (faq) => (faq || []).map((x) => `${x.q}\n${x.a}`).join('\n\n');
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Google ve şehir sayfaları</h1>
    ${flashBlock(f)}
    <form class="form" method="post" action="/admin/sehirler">
      ${csrfField(csrf)}
      <p class="muted">Sayfaların Google’da görünen başlıkları: <a href="/admin/sayfa-basliklari">Ayarlar › Sayfa başlıkları</a>.</p>
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">İşletme bilgisi</h2></div>
        <p class="muted">Google’a “işletmemiz nerede, nerelere hizmet veriyor” diye bildirilir. Google İşletme Profilinizdeki bilgilerle aynı olmalı.</p>
        <div class="appt-row">
          <div class="field"><label for="b-loc">İlçe (adres)</label><input id="b-loc" name="locality" value="${b.locality || ''}" maxlength="60"></div>
          <div class="field"><label for="b-reg">İl (adres)</label><input id="b-reg" name="region" value="${b.region || ''}" maxlength="60"></div>
        </div>
        <div class="field"><label for="b-areas">Hizmet verilen şehirler <span class="muted">(virgülle)</span></label><input id="b-areas" name="areas" value="${(b.areas || []).join(', ')}" maxlength="200"></div>
        <div class="field"><label for="b-dg">Düğün.com profil bağlantınız <span class="muted">(isteğe bağlı)</span></label><input id="b-dg" name="dugunProfil" type="url" value="${b.dugunProfil || ''}" placeholder="https://www.dugun.com/…" maxlength="300"></div>
      </section>
      ${(c.cities || []).map((x, i) => h`
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">${x.title}</h2><a class="btn btn--text btn--sm" href="/${x.slug}" target="_blank" rel="noopener">Sayfayı aç ${icon('arrow')}</a></div>
        <p class="muted">${siteUrl}/${x.slug}</p>
        <div class="field"><label for="c${i}-t">Sayfa başlığı <span class="muted">(Google’da mavi başlık)</span></label><input id="c${i}-t" name="c${i}_title" value="${x.title}" maxlength="70"></div>
        <div class="field"><label for="c${i}-d">Google açıklaması <span class="muted">(başlığın altındaki 1–2 cümle, en fazla 160 harf)</span></label><textarea id="c${i}-d" name="c${i}_description" rows="2" maxlength="200">${x.description}</textarea></div>
        <div class="field"><label for="c${i}-l">Giriş cümlesi</label><input id="c${i}-l" name="c${i}_lead" value="${x.lead}" maxlength="200"></div>
        <div class="field"><label for="c${i}-p">Metin <span class="muted">(paragraflar arasında bir boş satır bırakın)</span></label><textarea id="c${i}-p" name="c${i}_paragraphs" rows="7" maxlength="3000">${(x.paragraphs || []).join('\n\n')}</textarea></div>
        <div class="field"><label for="c${i}-a">İlçeler ve semtler <span class="muted">(virgülle; mekân adları da yazabilirsiniz)</span></label><input id="c${i}-a" name="c${i}_areas" value="${(x.areas || []).join(', ')}" maxlength="400"></div>
        <div class="field"><label for="c${i}-f">Sık sorulan sorular <span class="muted">(ilk satır soru, alt satır cevap; sorular arasında bir boş satır)</span></label><textarea id="c${i}-f" name="c${i}_faq" rows="12" maxlength="5000">${faqText(x.faq)}</textarea></div>
      </section>`)}
      <button class="btn btn--primary" type="submit">Kaydet</button>
    </form>
  </div>`;
  return panelLayout(c, { title: 'Google ve şehir sayfaları', csrf, nav: adminNav('cities', csrf, demoAdmin), home: '/admin', tabs: adminTabs('cities', demoAdmin), body });
}

function reminderForm(c, { id, values: v = {}, action, title, errors = [], csrf, demoAdmin, today: t }) {
  const tm = addDays(t, 1);
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="${v.back || '/admin'}">${icon('left')}Geri</a>
    <h1 class="page-title">${title}</h1>
    ${errors.length ? h`<div class="flash flash--error" role="alert">${errors.map((e) => h`<div>${e}</div>`)}</div>` : ''}
    <form class="form" method="post" action="${action}">
      ${csrfField(csrf)}
      <input type="hidden" name="back" value="${v.back || '/admin'}">
      <input type="hidden" name="couple" value="${v.couple || ''}"><input type="hidden" name="lead" value="${v.lead || ''}">
      <div class="field"><label for="rm-t">Ne yapılacak?</label><input id="rm-t" name="title" required maxlength="120" placeholder="Ör. Ayşe ile tanışma görüşmesi" value="${v.title || ''}" autofocus></div>
      <div class="appt-row">
        <div class="field"><label for="rm-d">Tarih</label><input id="rm-d" name="dueDate" type="date" required value="${v.dueDate || tm}"></div>
        <div class="field"><label for="rm-h">Saat <span class="muted">(isteğe bağlı)</span></label><input id="rm-h" name="dueTime" type="time" value="${v.dueTime || ''}"></div>
      </div>
      <div class="chips" aria-label="Hızlı tarih">
        <button type="button" class="chip" data-set-date="${t}">Bugün</button><button type="button" class="chip" data-set-date="${tm}">Yarın</button><button type="button" class="chip" data-set-date="${addDays(t, 7)}">1 hafta sonra</button>
      </div>
      <div class="appt-row">
        <div class="field"><label for="rm-p">Kişi <span class="muted">(isteğe bağlı)</span></label><input id="rm-p" name="person" maxlength="80" placeholder="Ör. Ayşe Yılmaz (Instagram)" value="${v.person || ''}"></div>
        <div class="field"><label for="rm-tel">Telefon <span class="muted">(isteğe bağlı)</span></label><input id="rm-tel" name="phone" type="tel" inputmode="tel" placeholder="05xx xxx xx xx" value="${v.phone || ''}"></div>
      </div>
      <div class="field"><label for="rm-n">Not <span class="muted">(isteğe bağlı)</span></label><textarea id="rm-n" name="note" rows="3" maxlength="600" placeholder="Ör. Ağustos düğünü, dış çekim de istiyor">${v.note || ''}</textarea></div>
      <p class="muted">Saatinde telefonunuza bildirim ve Telegram’a mesaj gelir; saat girmezseniz o gün sabah 9’da. Bugün sayfasındaki Yapılacaklar’da da görünür.</p>
      <button class="btn btn--primary" type="submit">${icon('bell')}Kaydet</button>
    </form>
    ${id ? h`<div class="cd-danger-row">
      <form method="post" action="/admin/hatirlatma/${id}/sil" class="inline-form" data-confirm="Bu hatırlatma silinsin mi?">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit">${icon('trash')}Sil</button></form>
    </div>` : ''}
  </div>`;
  return panelLayout(c, { title, csrf, nav: adminNav('couples', csrf, demoAdmin), home: '/admin', tabs: adminTabs('couples', demoAdmin), body, scripts: ['/js/admin.js?v=9'] });
}


// Çekim sonrası kontrol: "bu işler yapıldı mı?" — yapıldı / görev listesine ekle / ertele
function checksBlock(checks, team, csrf) {
  if (!checks.length) return '';
  const t = today();
  const due = addDays(t, 7);
  const opts = (sel) => h`<option value="">Kişi seçin</option>${team.map((m) => h`<option value="${m.id}"${m.id === sel ? raw(' selected') : ''}>${m.name}${m.role ? ` · ${m.role}` : ''}</option>`)}`;
  return h`<section class="chk" id="kontrol" aria-labelledby="chk-title">
    <header class="sec-head"><h2 class="sec-title" id="chk-title">Bu işler yapıldı mı?</h2><span class="sec-count">${checks.reduce((n, g) => n + g.items.length, 0)}</span></header>
    ${checks.map((g) => h`
    <div class="chk__grp">
      <div class="chk__head">
        <span class="av av--cek" aria-hidden="true">${initials(g.coupleName)}</span>
        <div><a class="chk__name" href="/admin/ciftler/${g.coupleId}">${g.coupleName}</a>
          <span class="chk__when">${g.eventType || 'Çekim'} · ${formatDate(g.eventDate)}${g.items.some((x) => x.kind === 'foto') && g.albumLocked ? ' · albüm seçimi yapıldı' : ''}</span></div>
        ${g.items.length > 1 ? h`<form method="post" action="/admin/kontrol/etkinlik/${g.eventId}/yapildi" class="inline-form chk__all">${csrfField(csrf)}<button class="btn btn--text btn--sm" type="submit">Hepsi yapıldı</button></form>` : ''}
      </div>
      <ul class="chk__list">${g.items.map((k) => h`
        <li class="chk__item">
          <div class="chk__t"><b>${k.title}</b><span>${k.kind === 'video' ? 'Video' : k.kind === 'foto' ? 'Fotoğraf' : 'Hizmet'}${k.member_name ? ` · ${k.member_name}` : ''}</span></div>
          <div class="chk__acts">
            <form method="post" action="/admin/kontrol/${k.id}/yapildi" class="inline-form">${csrfField(csrf)}<button class="btn btn--outline btn--sm" type="submit">${icon('check')}Yapıldı</button></form>
            <details class="chk__pop"><summary class="btn btn--primary btn--sm">Görev listesine ekle</summary>
              <form method="post" action="/admin/kontrol/${k.id}/gorev" class="chk__form">${csrfField(csrf)}
                <label>Kime<select name="memberId">${opts(k.member_id)}</select></label>
                <label>Teslim<input type="date" name="due" value="${due}" min="${t}"></label>
                <button class="btn btn--primary btn--sm" type="submit">Ekle</button>
              </form>
            </details>
            <details class="chk__pop"><summary class="btn btn--text btn--sm">Ertele</summary>
              <div class="chk__days">${[1, 3, 5, 7].map((d) => h`<form method="post" action="/admin/kontrol/${k.id}/ertele" class="inline-form">${csrfField(csrf)}<input type="hidden" name="days" value="${d}"><button class="btn btn--outline btn--sm" type="submit">${d} gün</button></form>`)}</div>
            </details>
          </div>
        </li>`)}</ul>
    </div>`)}
  </section>`;
}

// Görevler sayfası
function tasksPage(c, { tasks, done, team, couples, who = 0, notices = [], csrf, flash: f, demoAdmin }) {
  const t = today();
  const tm = addDays(t, 1);
  const wk = addDays(t, 7);
  const list = who ? tasks.filter((x) => x.member_id === who) : tasks;
  const groups = [
    ['Gecikenler', list.filter((x) => x.due_date < t), 'late'],
    ['Bugün', list.filter((x) => x.due_date === t), ''],
    [`Yarın · ${new Date(`${tm}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}`, list.filter((x) => x.due_date === tm), ''],
    ['Bu hafta', list.filter((x) => x.due_date > tm && x.due_date <= wk), ''],
    ['Sonra', list.filter((x) => x.due_date > wk), ''],
  ].filter((g) => g[1].length);
  const row = (x) => h`<li class="task${x.due_date < t ? ' is-late' : ''}">
      <form method="post" action="/admin/gorevler/${x.id}/tamam" class="inline-form">${csrfField(csrf)}<input type="hidden" name="back" value="/admin/gorevler${who ? `?kisi=${who}` : ''}"><button class="task__cb" type="submit" aria-label="Yapıldı olarak işaretle">${icon('check')}</button></form>
      <span class="av av--pay" aria-hidden="true">${x.member_name ? initials(x.member_name) : '?'}</span>
      <span class="task__m"><b>${x.title}</b><span>${x.member_name || 'Kişi atanmadı'}</span></span>
      <span class="task__due">${x.due_date < t ? `${daysBetween(x.due_date, t)} gün gecikti` : x.due_date === t ? 'Bugün' : formatDate(x.due_date)}</span>
      <details class="chk__pop task__more"><summary class="btn btn--text btn--sm" aria-label="Diğer">${icon('dots')}</summary>
        <div class="chk__days">${[1, 3, 7].map((d) => h`<form method="post" action="/admin/gorevler/${x.id}/ertele" class="inline-form">${csrfField(csrf)}<input type="hidden" name="days" value="${d}"><button class="btn btn--outline btn--sm" type="submit">+${d} gün</button></form>`)}
        <form method="post" action="/admin/gorevler/${x.id}/sil" class="inline-form" data-confirm="Görev silinsin mi?">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit">${icon('trash')}Sil</button></form></div>
      </details>
    </li>`;
  const body = h`
  <div class="container">
    <div class="panel-title-row"><h1 class="page-title">Görevler</h1>
      <details class="chk__pop tasks__new"><summary class="btn btn--primary btn--sm">${icon('plus')}Yeni görev</summary>
        <form method="post" action="/admin/gorevler" class="chk__form chk__form--wide">${csrfField(csrf)}
          <label>Görev<input name="title" maxlength="160" required placeholder="Ör. Hikaye klip kurgusu"></label>
          <label>Çift<select name="coupleId"><option value="">—</option>${couples.map((x) => h`<option value="${x.id}">${x.name}</option>`)}</select></label>
          <label>Kime<select name="memberId"><option value="">Kişi seçin</option>${team.map((m) => h`<option value="${m.id}">${m.name}</option>`)}</select></label>
          <label>Teslim<input type="date" name="due" value="${addDays(t, 7)}"></label>
          <button class="btn btn--primary btn--sm" type="submit">Ekle</button>
        </form>
      </details>
    </div>
    ${taskNotice(notices)}
    ${require('./guide').hint('tasks')}
    ${flashBlock(f)}
    <nav class="tgf tasks__who" aria-label="Kişiye göre">
      <a class="tgf__c${who ? '' : ' is-on'}" href="/admin/gorevler">Tümü <b>${tasks.length}</b></a>
      ${team.filter((m) => tasks.some((x) => x.member_id === m.id)).map((m) => h`<a class="tgf__c${who === m.id ? ' is-on' : ''}" href="/admin/gorevler?kisi=${m.id}">${m.name.split(' ')[0]} <b>${tasks.filter((x) => x.member_id === m.id).length}</b></a>`)}
    </nav>
    <section class="tasks">
      ${groups.length ? groups.map(([title, rows, tone]) => h`<div class="tasks__grp${tone ? ` is-${tone}` : ''}"><p class="tasks__h">${title}<span>${rows.length}</span></p><ul class="tasks__list">${rows.map(row)}</ul></div>`)
        : h`<p class="sec-empty">Açık görev yok. Çekimden sonra Bugün sayfasında “Bu işler yapıldı mı?” sorusundan ya da “Yeni görev” ile ekleyebilirsiniz.</p>`}
    </section>
    ${done.length ? h`<details class="tasks__done"><summary>Tamamlananlar (${done.length})</summary><ul class="tasks__list">${done.map((x) => h`<li class="task is-done">
      <form method="post" action="/admin/gorevler/${x.id}/tamam" class="inline-form">${csrfField(csrf)}<button class="task__cb is-on" type="submit" aria-label="Geri al">${icon('check')}</button></form>
      <span class="task__m"><b>${x.title}</b><span>${x.member_name || ''}</span></span></li>`)}</ul></details>` : ''}
    <p class="muted tasks__note">Her akşam 20:00'de ertesi günün görevleri telefonunuza ve Telegram'a gelir; görev verilen kişinin mesajı “Gönderilecek mesajlar”a düşer.</p>
  </div>`;
  return panelLayout(c, { title: 'Görevler', csrf, nav: adminNav('tasks', csrf, demoAdmin), home: '/admin', tabs: adminTabs('tasks', demoAdmin), body, scripts: ['/js/admin.js?v=9', '/js/outbox.js?v=5'] });
}

// ARW Bulucu: çiftin seçtiği karelerin RAW dosyalarını bilgisayardaki klasörde bulup tek klasöre kopyalar.
// Dosyalar siteye yüklenmez; eşleştirme ve kopyalama tarayıcıda yapılır (public/js/arw.js).
function arwPage(c, { couple, names, sample, manual = false, onlyNew = false, csrf, demoAdmin }) {
  const base = manual ? '/admin/ciftler' : `/admin/ciftler/${couple.id}`;
  const notes = manual ? [] : require('../db').favNotes(couple.id);
  const body = h`
  <div class="container arw" data-arw data-names="${JSON.stringify(names)}" data-couple="${couple.name}"${manual ? raw(' data-manual') : ''}>
    <a class="back-link" href="${manual ? base : `${base}#secim`}">${icon('left')}${manual ? 'Çiftler' : couple.name}</a>
    <h1 class="page-title">ARW Bulucu${onlyNew ? h` <span class="muted arw-new">· yalnız değişen kareler (${names.length})</span>` : ''}</h1>
    ${notes.length ? h`<section class="arw-notes" aria-label="Düzenleme notları"><p class="arw-notes__h">${icon('chat')}Çiftin düzenleme notları · ${notes.length}</p>
      <ul>${notes.map((n) => h`<li><b>${require('../appointments').serialOf(n.original_name || '') || n.original_name}</b><span>${[n.fav_tag, n.fav_note].filter(Boolean).join(' · ')}</span></li>`)}</ul></section>` : ''}
    <p class="page-lead">${manual ? 'Elinizdeki seri numarası listesiyle RAW dosyalarını bulup tek klasörde toplar (eski seçimler için).' : 'Çiftin seçtiği karelerin RAW dosyalarını bulup tek klasörde toplar.'}</p>
    <ol class="arw__steps" aria-label="Adımlar">${manual ? h`<li class="is-on" data-step="0"><b>1</b>Liste</li>` : ''}<li class="${manual ? '' : 'is-on'}" data-step="1"><b>${manual ? 2 : 1}</b>Klasör</li><li data-step="2"><b>${manual ? 3 : 2}</b>Kontrol</li><li data-step="3"><b>${manual ? 4 : 3}</b>Kopyala</li></ol>
    ${manual ? h`<section class="arw__card" data-arw-list>
      <label class="arw__lbl" for="arw-name">Çift / iş adı <span class="muted">(kopyalanacak klasörün adı olur)</span></label>
      <input id="arw-name" class="arw__in" type="text" data-arw-name placeholder="ör. Ayşe & Mehmet" autocomplete="off">
      <label class="arw__lbl" for="arw-txt">Seri numaraları</label>
      <textarea id="arw-txt" class="arw__ta" rows="9" data-arw-text placeholder="Not defterinizdeki listeyi buraya yapıştırın&#10;DSC03204&#10;DSC03238&#10;HM307409&#10;…"></textarea>
      <p class="arw__note">Her satıra bir numara ya da boşluk/virgülle ayrılmış olabilir. "BÜYÜK", uzantı ve fazladan boşluklar temizlenir; aynı numara iki kez yazıldıysa bir sayılır.</p>
      <p class="arw__count" data-arw-count></p>
      <button type="button" class="btn btn--primary" data-arw-use disabled>Listeyi kullan</button>
    </section>` : ''}
    ${names.length || manual ? h`
    <section class="arw__card" data-arw-summary${manual ? raw(' hidden') : ''}>
      <div class="arw__sel"><span class="arw__n" data-arw-n>${names.length}</span><span>kare seçildi<br><span class="muted" data-arw-who>${manual ? '' : `${couple.name} · Albüm seçimi${couple.album_locked ? '' : ' (çift seçmeye devam ediyor)'}`}</span></span></div>
      ${sample ? h`<p class="arw__clean"><s>${sample.from}</s> → <b>${sample.to}</b></p>` : ''}
      <div class="arw__chips" data-arw-chips>${names.slice(0, 8).map((n) => h`<span>${n}</span>`)}${names.length > 8 ? h`<span>+${names.length - 8}</span>` : ''}</div>
    </section>

    <section data-arw-pick${manual ? raw(' hidden') : ''}>
      <div class="arw__drop">
        <span class="arw__ic">${icon('folder')}</span>
        <h2>Düğünün ARW klasörünü seçin</h2>
        <p>Harici disk de olur. Alt klasörlerin hepsine bakılır (ör. "Kamera 1", "Kamera 2").</p>
        <button type="button" class="btn btn--primary" data-arw-folder>Klasör seç</button>
        <input type="file" data-arw-input webkitdirectory directory multiple hidden>
      </div>
      <p class="arw__note">${icon('lock')}<span><b>Dosyalar internete yüklenmez.</b> Eşleştirme ve kopyalama bilgisayarınızda, tarayıcının içinde yapılır.</span></p>
    </section>

    <section data-arw-check hidden>
      <p class="arw__scanned" data-arw-scanned></p>
      <p class="arw__info">${icon('check')}<span>Dosya adlarındaki <b>BÜYÜK / ORTA / KÜÇÜK</b> ibareleri temizlendi; eşleştirme yalnızca seri numarasıyla yapıldı.</span></p>
      <div class="arw__res"><div class="is-ok"><b data-arw-found>0</b><span data-arw-size>ARW bulundu</span></div><div class="is-miss"><b data-arw-missn>0</b><span>bulunamadı</span></div></div>
      <div class="arw__card arw__miss" data-arw-misswrap hidden><h3>Bulunamayanlar</h3><ul data-arw-miss></ul>
        <p class="arw__note">Başka bir klasörde olabilirler (ör. 2. kamera kartı). <button type="button" class="arw__link" data-arw-more>Başka klasör ekle</button></p></div>
      <div class="arw__card arw__dup" data-arw-dupwrap hidden><h3>Aynı numaradan birden fazla dosya</h3><p class="muted">İki makine aynı numarayı vermiş olabilir. Hepsi kopyalanır; ikincisinin adına "(2)" eklenir.</p><ul data-arw-dup></ul></div>
      <button type="button" class="btn btn--gold btn--block" data-arw-copy>ARW'leri kopyala</button>
      <p class="arw__note" data-arw-howto></p>
    </section>

    <section data-arw-run hidden>
      <div class="arw__card"><b data-arw-runt>Kopyalanıyor…</b>
        <progress class="arw__prog" data-arw-prog max="1" value="0"></progress>
        <div class="arw__pt"><span data-arw-pt></span><span data-arw-eta></span></div>
        <p class="arw__note">Bu sekmeyi kapatmayın.</p></div>
    </section>

    <section data-arw-done hidden>
      <div class="arw__card arw__ok"><span class="arw__ck">${icon('check')}</span><h2 data-arw-donet></h2><p data-arw-donep></p>
        <div class="arw__two"><button type="button" class="btn btn--outline" data-arw-copymiss hidden>Bulunamayanları kopyala</button><a class="btn btn--primary" href="${base}#secim">Bitti</a></div></div>
    </section>
    <p class="arw__warn" data-arw-safari hidden><b>Bu tarayıcıda</b> klasöre doğrudan kopyalama yapılamıyor; dosyalar ZIP olarak indirilir (daha yavaş). En iyisi Chrome veya Edge.</p>
    ` : h`<p class="sec-empty">Çift henüz fotoğraf seçmedi.</p>`}
  </div>`;
  return panelLayout(c, { title: `ARW Bulucu · ${couple.name}`, csrf, nav: adminNav('list', csrf, demoAdmin), home: '/admin', tabs: adminTabs('list', demoAdmin), body, scripts: ['/js/arw.js?v=3'] });
}

// Ön randevular: tarihi belli olmayan çekimler
const preWhen = (p) => p.est_text || (p.est_date ? formatDate(p.est_date) : 'Tarih yok');
function preBadge(p, t) {
  if (!p.est_date) return h`<span class="pre-badge pre-badge--wait">Tarih bekleniyor</span>`;
  const d = daysBetween(t, p.est_date);
  if (d < 0) return h`<span class="pre-badge pre-badge--late">Tahmini tarih geçti</span>`;
  if (d <= 14) return h`<span class="pre-badge pre-badge--soon">${d === 0 ? 'Bugün' : `${d} gün kaldı`}</span>`;
  return h`<span class="pre-badge pre-badge--wait">Tarih bekleniyor</span>`;
}
function prebookRows(list, t) {
  return h`<ul class="pre-list">${list.map((p) => h`
    <li class="pre-item">
      <a class="pre-item__main" href="/admin/on-randevu/${p.id}">
        <b>${p.name}</b>
        <span class="muted">${p.event_type || 'Çekim'} · tahmini ${preWhen(p)}${p.deposit ? ` · kapora ${tl(p.deposit)}` : ''}</span>
      </a>
      ${preBadge(p, t)}
      <span class="pre-item__acts">
        ${p.phone ? h`<a class="btn btn--text btn--sm" href="https://wa.me/${p.phone}" target="_blank" rel="noopener" aria-label="WhatsApp">${icon('whatsapp')}</a>` : ''}
        <a class="btn btn--primary btn--sm" href="/admin/randevu/yeni?on=${p.id}">${icon('check')}Kesinleştir</a>
      </span>
    </li>`)}</ul>`;
}
function prebookBlock(list) {
  return h`<section class="pre-block" aria-labelledby="pre-title">
    <header class="sec-head"><h2 class="sec-title" id="pre-title">Ön randevular <span class="sec-count">${list.length}</span></h2>
      <a class="btn btn--text btn--sm" href="/admin/on-randevu/yeni">${icon('plus')}Ekle</a></header>
    ${list.length ? prebookRows(list.slice(0, 5), today()) : h`<p class="sec-empty">Tarihi belli olmayan çekim yok. Dış çekim gibi esnek randevuları buraya ekleyin.</p>`}
    ${list.length > 5 ? h`<a class="btn btn--text btn--sm" href="/admin/on-randevu">Tümü (${list.length})</a>` : ''}
  </section>`;
}
function prebookList(c, { list, csrf, demoAdmin, flash: f }) {
  const body = h`
  <div class="container">
    <a class="back-link" href="/admin">${icon('left')}Bugün</a>
    <div class="panel-title-row"><h1 class="page-title">Ön randevular</h1><a class="btn btn--primary btn--sm" href="/admin/on-randevu/yeni">${icon('plus')}Yeni ön randevu</a></div>
    ${flashBlock(f)}
    <p class="muted">Tarihi henüz kesinleşmemiş çekimler. Takvimde kırmızı “Ön” olarak görünür (gün belli değilse ayın üstünde), o günü dolu saymaz ve teslim süresi saymaz. Tahmini tarihten 2 hafta önce size hatırlatma gelir; tarih belli olunca “Kesinleştir” ile randevuya çevirin.</p>
    ${list.length ? prebookRows(list, today()) : h`<p class="sec-empty">Henüz ön randevu yok.</p>`}
  </div>`;
  return panelLayout(c, { title: 'Ön randevular', csrf, nav: adminNav('couples', csrf, demoAdmin), home: '/admin', tabs: adminTabs('couples', demoAdmin), body });
}
function prebookForm(c, { id, values: v = {}, action, title, errors = [], csrf, demoAdmin }) {
  const types = c.appointments?.eventTypes || [];
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/on-randevu">${icon('left')}Ön randevular</a>
    <h1 class="page-title">${title}</h1>
    ${errors.length ? h`<div class="flash flash--error" role="alert">${errors.map((e) => h`<div>${e}</div>`)}</div>` : ''}
    <form class="form" method="post" action="${action}">
      ${csrfField(csrf)}
      <div class="appt-row">
        <div class="field"><label for="pb-n">Çiftin adı</label><input id="pb-n" name="name" required maxlength="120" placeholder="Ör. Ayşe & Ali" value="${v.name || ''}" autofocus></div>
        <div class="field"><label for="pb-p">Telefon <span class="muted">(isteğe bağlı)</span></label><input id="pb-p" name="phone" type="tel" inputmode="tel" placeholder="05xx xxx xx xx" value="${v.phone || ''}"></div>
      </div>
      <div class="appt-row">
        <div class="field"><label for="pb-t">Çekim türü</label><select id="pb-t" name="eventType">${[...new Set([v.eventType, ...types].filter(Boolean))].map((x) => h`<option${x === v.eventType ? raw(' selected') : ''}>${x}</option>`)}</select></div>
        <div class="field"><label for="pb-e">Tahmini tarih</label><input id="pb-e" name="estText" maxlength="80" placeholder="Ör. 5 Temmuz, 5.7.2027, Nisan gibi, Bahar" value="${v.estText || ''}" data-pre-text>
          <p class="pre-prev" data-pre-prev aria-live="polite" hidden></p></div>
      </div>
      <div class="field"><label for="pb-d">En erken tarih <span class="muted">(isteğe bağlı, hatırlatma için)</span></label><input id="pb-d" name="estDate" type="date" value="${v.estDate || ''}" data-pre-date>
        <p class="muted">Boş bırakırsanız tahmini tarihten anlaşılır (ör. “Nisan 2027” → 1 Nisan). 2 hafta önce hatırlatma gelir.</p></div>
      <div class="appt-row">
        <div class="field"><label for="pb-pr">Fiyat (₺) <span class="muted">(isteğe bağlı)</span></label><input id="pb-pr" name="price" inputmode="numeric" placeholder="0" value="${v.price || ''}" data-money></div>
        <div class="field"><label for="pb-dp">Kapora (₺) <span class="muted">(alındıysa)</span></label><input id="pb-dp" name="deposit" inputmode="numeric" placeholder="0" value="${v.deposit || ''}" data-money></div>
      </div>
      <div class="field"><label for="pb-no">Not <span class="muted">(isteğe bağlı)</span></label><textarea id="pb-no" name="note" rows="3" maxlength="600" placeholder="Ör. Hava güzel olunca, Kastamonu'da">${v.note || ''}</textarea></div>
      <button class="btn btn--primary" type="submit">${icon('check')}Kaydet</button>
    </form>
    ${id ? h`<div class="cd-danger-row">
      <a class="btn btn--outline btn--sm" href="/admin/randevu/yeni?on=${id}">${icon('check')}Kesinleştir, randevuya çevir</a>
      <form method="post" action="/admin/on-randevu/${id}/sil" class="inline-form" data-confirm="Bu ön randevu silinsin mi?">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit">${icon('trash')}Sil</button></form>
    </div>` : ''}
  </div>`;
  return panelLayout(c, { title, csrf, nav: adminNav('couples', csrf, demoAdmin), home: '/admin', tabs: adminTabs('couples', demoAdmin), body, scripts: ['/js/admin.js?v=9', '/js/takvim.js?v=1'] });
}

// Sayfa başlıkları: her sayfanın Google'da görünen başlığı ve açıklaması, canlı önizlemeyle
function seoPages(c) {
  const b = c.brand.name;
  const host = (() => { try { return new URL(config.siteUrl).host; } catch { return 'hm4studio.com'; } })();
  return [
    { key: 'home', name: 'Ana sayfa', path: '/', defT: c.seo?.title || b, defD: c.seo?.description || '' },
    { key: 'portfolio', name: 'Portfolyo', path: '/portfolyo', defT: `${c.portfolio.title} — ${b}`, defD: c.portfolio.text || '' },
    { key: 'about', name: 'Hakkımızda', path: '/hakkimizda', defT: `${c.about.title} — ${b}`, defD: c.about.lead || '' },
    { key: 'contact', name: 'İletişim', path: '/iletisim', defT: `${c.contact.title} — ${b}`, defD: c.contact.text || '' },
    { key: 'talep', name: 'Uygunluk sorun (form)', path: '/talep', defT: `Uygunluk sorun — ${b}`, defD: c.seo?.description || '' },
    ...(c.cities || []).map((x) => ({ key: `city:${x.slug}`, name: `Şehir: ${x.title}`, path: `/${x.slug}`, defT: `${x.title} | ${b}`, defD: x.description || '' })),
  ].map((p) => ({ ...p, host, cur: p.key === 'home' ? { title: c.seo?.title || '', description: c.seo?.description || '' } : (c.pageSeo?.[p.key] || {}) }));
}
// Müşteri kaynakları: randevu formundaki seçenekler ve kaç çiftin hangi kaynaktan geldiği

function portfolioTagsPage(c, { counts = {}, csrf, flash: f, demoAdmin }) {
  const list = c.portfolio.categories || [];
  const { slugify } = require('../routes/guards');
  const row = (t, i) => h`<li class="tagrow" data-tagrow>
      <input type="hidden" name="old_${i}" value="${t}">
      <label class="sr-only" for="tg-${i}">Etiket adı</label>
      <input id="tg-${i}" name="name_${i}" maxlength="40" value="${t}" placeholder="Yeni etiket, ör. Sinop">
      <span class="tagrow__n muted">${t ? `${counts[t] || 0} foto` : ''}</span>
      <span class="tagrow__acts">
        <button type="button" class="btn btn--text btn--sm" data-tag-up aria-label="Yukarı taşı">${icon('up')}</button>
        <button type="button" class="btn btn--text btn--sm" data-tag-del aria-label="Sil">${icon('trash')}</button>
      </span>
    </li>`;
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Portfolyo etiketleri</h1>
    ${flashBlock(f)}
    <p class="muted">Sitedeki portfolyoda üstte görünen mekan ve tarz başlıkları (ör. Ankara sokak, Göksu Restoran, Sinop, Gün batımı). Her etiketin kendi bağlantısı olur: <code>${config.siteUrl}/portfolyo/${slugify(list[0] || 'sinop')}</code></p>
    <form class="form" method="post" action="/admin/portfolyo-etiketleri" data-tagform>
      ${csrfField(csrf)}
      <ul class="tagrows" data-tagrows>${list.map((t, i) => row(t, i))}${[0, 1, 2].map((k) => row('', list.length + k))}</ul>
      <p class="muted">Adı değiştirirseniz fotoğraflardaki etiket de değişir. Silerseniz fotoğraflar silinmez, yalnızca o etiketten çıkar. Fotoğrafı olmayan etiketler sitede görünmez.</p>
      <button class="btn btn--primary" type="submit">${icon('check')}Kaydet</button>
    </form>
  </div>`;
  return panelLayout(c, { title: 'Portfolyo etiketleri', csrf, nav: adminNav('account', csrf, demoAdmin), home: '/admin', tabs: adminTabs('account', demoAdmin), body, scripts: ['/js/admin.js?v=9'] });
}

function sourcesPage(c, { counts = {}, csrf, flash: f, demoAdmin }) {
  const list = c.appointments?.sources || [];
  const extra = Object.keys(counts).filter((s) => !list.includes(s));
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Müşteri kaynakları</h1>
    ${flashBlock(f)}
    <p class="muted">Randevu eklerken “Müşteri kaynağı” listesinde çıkan seçenekler. Raporda hangi kanaldan kaç çift geldiğini bu seçimlerle görürsünüz.</p>
    <form class="form" method="post" action="/admin/kaynaklar">
      ${csrfField(csrf)}
      <div class="field"><label for="src-list">Kaynaklar <span class="muted">(her satıra bir tane, sırası listedeki sıradır)</span></label>
        <textarea id="src-list" name="sources" rows="${Math.max(list.length + 2, 6)}" maxlength="700">${list.join('\n')}</textarea></div>
      <button class="btn btn--primary" type="submit">Kaydet</button>
    </form>
    <section class="panel-section">
      <div class="panel-section__head"><h2 class="panel-section__title">Şu ana kadar</h2></div>
      <ul class="plain-stats">${[...list, ...extra].map((s) => h`<li><span>${s}${extra.includes(s) ? h` <span class="muted">(listede yok)</span>` : ''}</span><strong>${counts[s] || 0} çift</strong></li>`)}</ul>
      <p class="muted">Bir kaynağı listeden çıkarırsanız eski çiftlerdeki kayıt silinmez; yalnızca yeni randevularda seçilemez.</p>
    </section>
  </div>`;
  return panelLayout(c, { title: 'Müşteri kaynakları', csrf, nav: adminNav('account', csrf, demoAdmin), home: '/admin', tabs: adminTabs('account', demoAdmin), body });
}

function seoTitlesPage(c, { csrf, flash: f, demoAdmin }) {
  const pages = seoPages(c);
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Sayfa başlıkları</h1>
    ${flashBlock(f)}
    <p class="muted">Her sayfanın Google arama sonuçlarında ve paylaşımlarda (WhatsApp, Instagram) görünen başlığı ve açıklaması. Boş bırakırsanız gri yazan varsayılan kullanılır. Başlık 60, açıklama 155 harfi geçmesin; Google fazlasını keser.</p>
    <form class="form" method="post" action="/admin/sayfa-basliklari">
      ${csrfField(csrf)}
      ${pages.map((p) => h`<section class="panel-section seo-row" data-seo-row>
        <div class="panel-section__head"><h2 class="panel-section__title">${p.name}</h2></div>
        <div class="seo-prev" aria-hidden="true">
          <span class="seo-prev__url">${p.host}${p.path === '/' ? '' : p.path.replace(/\//g, ' › ')}</span>
          <span class="seo-prev__t" data-seo-pt>${p.cur.title || p.defT}</span>
          <span class="seo-prev__d" data-seo-pd>${p.cur.description || p.defD}</span>
        </div>
        <div class="field"><label for="st-${p.key}">Başlık <span class="muted" data-seo-n></span></label>
          <input id="st-${p.key}" name="t_${p.key}" maxlength="90" value="${p.cur.title || ''}" placeholder="${p.defT}" data-seo-t data-max="60"></div>
        <div class="field"><label for="sd-${p.key}">Açıklama <span class="muted" data-seo-n></span></label>
          <textarea id="sd-${p.key}" name="d_${p.key}" rows="2" maxlength="220" placeholder="${p.defD}" data-seo-d data-max="155">${p.cur.description || ''}</textarea></div>
      </section>`)}
      <button class="btn btn--primary" type="submit">Kaydet</button>
    </form>
  </div>`;
  return panelLayout(c, { title: 'Sayfa başlıkları', csrf, nav: adminNav('account', csrf, demoAdmin), home: '/admin', tabs: adminTabs('account', demoAdmin), body, scripts: ['/js/admin.js?v=9'] });
}

function deliverySettingsPage(c, { csrf, flash: f, demoAdmin }) {
  const d = c.delivery || {};
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Teslim</h1>
    ${flashBlock(f)}
    <form class="form" method="post" action="/admin/teslim-ayarlari">
      ${csrfField(csrf)}
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Teslim tutanağındaki ürünler</h2></div>
        <p class="muted">Her satıra bir ürün. Tutanakta işaretli gelir; teslimde adet/açıklama eklenebilir.</p>
        <div class="field"><label for="dl-items" class="sr-only">Ürünler</label><textarea id="dl-items" name="items" rows="5">${(d.items || []).join('\n')}</textarea></div>
      </section>
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Tutanak metni</h2></div>
        <p class="muted">Çiftin imzaladığı cümle. <code>{ad}</code> çiftin adı, <code>{tarih}</code> teslim tarihi, <code>{firma}</code> firma adı, <code>{gun}</code> saklama süresi olarak dolar.</p>
        <div class="field"><label for="dl-st" class="sr-only">Tutanak metni</label><textarea id="dl-st" name="statement" rows="6" maxlength="1500">${d.statement || ''}</textarea></div>
      </section>
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Dosyaların saklanma süresi</h2></div>
        <p class="muted">Teslimden sonra çifte “son indirme günü” olarak gösterilir. Süre dolunca Yapılacaklar’a hatırlatma düşer; dosyaları siz silersiniz.</p>
        <div class="field field--narrow"><label for="dl-keep">Gün</label><input id="dl-keep" name="keepDays" type="number" min="7" max="730" value="${d.keepDays || 90}"></div>
      </section>
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">İndirmeden sonra orijinalleri sil</h2></div>
        <p class="muted">Çift fotoğrafları toplu indirince sistem bunu not eder ve çifte “orijinaller şu gün silinecek” bildirimi gönderir. Süre dolunca orijinal boyuttaki dosyalar sunucudan silinir; panelde küçük halleri kalır. Albüm tasarımı onaylanmadıysa düzenlenmiş orijinaller baskı için onaylanana kadar beklenir. <strong>0</strong> yazarsanız silinmez.</p>
        <div class="field field--narrow"><label for="dl-purge">Gün</label><input id="dl-purge" name="purgeDays" type="number" min="0" max="365" value="${d.purgeDays ?? 10}"></div>
      </section>
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Çekim sonrası kontrol</h2></div>
        <p class="muted">Çekimden kaç gün sonra Bugün sayfasında “Bu işler yapıldı mı?” diye sorulsun (video ve diğer hizmetler). Fotoğraf işleri çift albüm seçimini tamamlayınca sorulur.</p>
        <div class="field field--narrow"><label for="pr-days">Gün</label><input id="pr-days" name="checkDays" type="number" min="1" max="120" value="${c.production?.checkDays || 10}"></div>
      </section>
      <button class="btn btn--primary" type="submit">Kaydet</button>
    </form>
  </div>`;
  return panelLayout(c, { title: 'Teslim', csrf, nav: adminNav('account', csrf, demoAdmin), home: '/admin', tabs: adminTabs('account', demoAdmin), body });
}

function messagesPage(c, { wa: w, base, csrf, flash: f, demoAdmin }) {
  const k = w.kurallar || {};
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Mesajlar</h1>
    ${flashBlock(f)}
    <p class="muted">Çiftlere ve ekibe giden WhatsApp mesajları. Süslü parantez içindeki alanlar (örneğin <code>{ad}</code>) her mesajda kendiliğinden dolar; silmeyin. Bir metni boş bırakırsanız ilk hâline döner.</p>
    <form class="form" method="post" action="/admin/mesajlar">
      ${csrfField(csrf)}
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Google yorum bağlantısı</h2></div>
        <p class="muted">Google İşletme Profilinizde “Yorum isteyin” / “Profili paylaş” ile alınan bağlantı (https://g.page/r/… gibi). Yorum mesajında ve teslimden sonra çift panelinde kullanılır.</p>
        <div class="field"><label for="wa-yl" class="sr-only">Google yorum bağlantısı</label><input id="wa-yl" name="yorumLinki" type="url" inputmode="url" placeholder="https://g.page/r/..." value="${/^https:/.test(w.yorumLinki || '') ? w.yorumLinki : ''}"></div>
      </section>
      <section class="panel-section">
        <div class="panel-section__head"><h2 class="panel-section__title">Zamanlama</h2></div>
        <div class="appt-row">
          <div class="field"><label for="wa-h">Etkinlik hatırlatması <span class="muted">(kaç gün önce)</span></label><input id="wa-h" name="hatirlatmaGunOnce" type="number" min="1" max="30" value="${k.hatirlatmaGunOnce ?? 3}"></div>
          <div class="field"><label for="wa-y">Yorum isteği <span class="muted">(çekimden kaç gün sonra)</span></label><input id="wa-y" name="yorumIstemeGunSonra" type="number" min="1" max="60" value="${k.yorumIstemeGunSonra ?? 7}"></div>
          <div class="field"><label for="wa-a">Yıldönümü mesajı <span class="muted">(en geç kaç gün sonra)</span></label><input id="wa-a" name="yildonumuGunSonra" type="number" min="0" max="60" value="${k.yildonumuGunSonra ?? 7}"></div>
        </div>
      </section>
      ${MESSAGE_INFO.map(([key, title, when, vars]) => {
        const cur = w.sablonlar[key]?.metin || '';
        const def = base.sablonlar[key]?.metin || '';
        return h`<section class="panel-section msg-edit" id="m-${key}">
          <div class="panel-section__head"><h2 class="panel-section__title">${title}</h2>${cur !== def ? h`<span class="badge">Düzenlendi</span>` : ''}</div>
          <p class="muted">${when}</p>
          <div class="field"><label for="m-t-${key}" class="sr-only">${title}</label><textarea id="m-t-${key}" name="m_${key}" rows="${Math.min(12, cur.split('\n').length + 2)}" maxlength="1000">${cur}</textarea></div>
          <p class="msg-vars">${vars.map((v) => h`<span><code>{${v}}</code> ${VAR_TEXT[v]}</span>`)}</p>
          ${cur !== def ? h`<label class="check"><input type="checkbox" name="reset_${key}" value="1"><span>İlk hâline döndür</span></label>` : ''}
        </section>`;
      })}
      <button class="btn btn--primary" type="submit">Kaydet</button>
      <p class="muted">Not: İleride WhatsApp otomatik gönderim (Meta) kurulursa, Meta'da onaylatılan şablon metinleri buradakilerle aynı olmalıdır.</p>
    </form>
  </div>`;
  return panelLayout(c, { title: 'Mesajlar', csrf, nav: adminNav('messages', csrf, demoAdmin), home: '/admin', tabs: adminTabs('messages', demoAdmin), body });
}

function account(c, { admin, csrf, flash: f, demoAdmin }) {
  const gs = (() => { try { return require('../gifts').settings(); } catch { return {}; } })();
  const groups = [
    { title: 'İşletme', links: [
      { href: '/admin/ekip', title: 'Ekip', text: 'Personel kartları, çekim günleri, hesaplar' },
      { href: '/admin/rapor', title: 'Rapor', text: 'Ciro, tahsilat, müşteri kaynakları' },
      { href: '/admin/paketler', title: 'Paketler', text: 'Hizmetler, fiyatlar ve içerikleri' },
      { href: '/admin/kaynaklar', title: 'Müşteri kaynakları', text: 'Instagram, Düğün.com, tavsiye… randevu formundaki seçenekler' },
      { href: '/admin/sozlesme', title: 'Sözleşme ve KVKK', text: 'Sözleşme metni, firma bilgileri ve KVKK' },
      { href: '/admin/album-secenekleri', title: 'Albüm seçenekleri', text: 'Sipariş formundaki paket, boyut, sayfa, model ve renk listeleri' },
      { href: '/admin/teslim-ayarlari', title: 'Teslim', text: 'Tutanak, dosya saklama süresi, çekim sonrası kontrol günü' },
    ] },
    { title: 'Müşteriyle iletişim', links: [
      { href: '/admin/mesajlar', title: 'Mesajlar', text: 'WhatsApp metinleri, zamanlama, Google yorum bağlantısı' },
      { href: '/admin/hediye', title: 'Hediye kuponları', text: `Tavsiye programı · ${gs.active ? 'açık' : 'kapalı'}` },
    ] },
    { title: 'Web sitesi', links: [
      { href: '/admin/site', title: 'Site', text: 'Metinler, renkler, kapak, iletişim' },
      { href: '/admin/portfolyo', title: 'Portfolyo', text: 'Sitedeki fotoğraflar ve etiket bağlantıları' },
      { href: '/admin/portfolyo-etiketleri', title: 'Portfolyo etiketleri', text: 'Mekan ve tarz başlıkları: Sinop, Göksu, Gün batımı…' },
      { href: '/admin/sayfa-basliklari', title: 'Sayfa başlıkları', text: 'Her sayfanın Google’da görünen başlığı ve açıklaması' },
      { href: '/admin/sehirler', title: 'Google ve şehir sayfaları', text: 'Şehir sayfaları ve işletme bilgileri' },
    ] },
    { title: 'Hesap', links: [
      { href: '#bildirim', title: 'Telefon bildirimleri', text: 'Bu cihaza bildirim' },
      { href: '/admin/veriler', title: 'Veriler ve yedek', text: 'Sezon arşivleri ve gece yedekleri' },
      { href: '#sifre', title: 'Şifre', text: `Kullanıcı adı: ${admin.username}` },
      ...(demoAdmin ? [] : [{ href: '/admin/gorusler', title: 'Görüşler', text: 'Demo ziyaretçilerinin görüşleri' }]),
    ] },
  ];
  const body = h`
  <div class="container container--form">
    <h1 class="page-title">Ayarlar</h1>
    ${flashBlock(f)}
    ${groups.map((g) => h`<section class="set-group">
      <h2 class="set-group__title">${g.title}</h2>
      <ul class="set-links">${g.links.map((l) => h`<li><a href="${l.href}"><span class="set-links__title">${l.title}</span><span class="set-links__text">${l.text}</span>${icon('right')}</a></li>`)}</ul>
    </section>`)}

    <section class="panel-section" id="sifre">
      <div class="panel-section__head"><h2 class="panel-section__title">Şifre</h2></div>
      <p class="muted">Kullanıcı adı: ${admin.username}</p>
      <form class="form" method="post" action="/admin/hesap">
        ${csrfField(csrf)}
        <div class="appt-row">
          <div class="field"><label for="cur">Mevcut şifre</label><input id="cur" name="current" type="password" autocomplete="current-password" required></div>
          <div class="field"><label for="new">Yeni şifre (en az 10 karakter)</label><input id="new" name="next" type="password" autocomplete="new-password" minlength="10" required></div>
        </div>
        <button class="btn btn--primary" type="submit">Şifreyi değiştir</button>
      </form>
    </section>
    <section class="panel-section" id="bildirim">
      <div class="panel-section__head"><h2 class="panel-section__title">Telefon bildirimleri</h2></div>
      <div class="pushbox" data-push data-off-text="Yeni talep geldiğinde, sözleşme onaylandığında ve albüm seçimi bittiğinde bu cihaza bildirim gelsin." hidden><span class="pushbox__icon" aria-hidden="true">${icon('bell')}</span><p class="pushbox__text" data-push-text></p><button type="button" class="btn btn--primary btn--sm" data-push-btn hidden></button></div>
    </section>
    <section class="panel-section">
      <div class="panel-section__head"><h2 class="panel-section__title">Oturum</h2></div>
      ${logoutForm(csrf, 'Bu cihazda çıkış yap')}
    </section>
  </div>`;
  return panelLayout(c, { title: 'Ayarlar', csrf, nav: adminNav('account', csrf, demoAdmin), home: '/admin', tabs: adminTabs('account', demoAdmin), body, scripts: ['/js/push.js?v=2'] });
}

// Veriler: sezon arşivleri ve veritabanı yedekleri
function dataPage(c, { disk = null, storage = [], diskTotal = 0, backups, seasons, csrf, flash: f, demoAdmin }) {
  const mb = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB` : n > 1024 * 1024 ? `${Math.round(n / 1024 / 1024)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Veriler</h1>
    ${flashBlock(f)}

    <section class="panel-section">
      <div class="panel-section__head">
        <h2 class="panel-section__title">Sezon arşivleri</h2>
        <p class="muted">Bir sezonu tek dosya olarak indirin: o yılın randevuları ve ödemeleri (Excel), veritabanının kopyası ve çiftlerin tüm fotoğrafları. Sezon bitince indirip harici diske veya buluta koymanızı öneririz.</p>
      </div>
      ${seasons.length ? h`<ul class="data-list">${seasons.map((x) => h`
        <li>
          <span class="data-list__main"><span class="data-list__title">${x.year} sezonu</span><span class="data-list__meta">${x.couples} çift, ${x.events} etkinlik, ${x.photos} fotoğraf</span></span>
          <a class="btn btn--outline btn--sm" href="/admin/veriler/sezon/${x.year}" download>${icon('download')}Arşivi indir</a>
        </li>`)}</ul>` : h`<p class="sec-empty">Henüz etkinlik yok.</p>`}
      <p class="hint">Arşiv .tar biçimindedir; Mac'te çift tıklayınca, Windows'ta "Tümünü ayıkla" ile açılır. Fotoğraf sayısına göre indirme birkaç dakika sürebilir.</p>
    </section>

    <section class="panel-section" id="alan">
      <div class="panel-section__head">
        <h2 class="panel-section__title">Sunucu alanı</h2>
        ${disk ? (() => {
          const used = disk.total - disk.free;
          const pct = Math.round((used / disk.total) * 100);
          return h`<div class="disk">
            <div class="disk__nums"><span><strong>${mb(disk.free)}</strong> boş</span><span class="muted">${mb(disk.total)} diskin %${pct}'i dolu · fotoğraf ve videolar ${mb(diskTotal)}</span></div>
            <span class="disk__bar${pct >= 85 ? ' is-full' : ''}"><span data-pct="${pct}"></span></span>
            ${pct >= 85 ? h`<p class="disk__warn">Disk dolmak üzere. Teslimi biten çiftlerin dosyalarını aşağıdan silin.</p>` : ''}
          </div>`;
        })() : h`<p class="muted">Fotoğraf ve videolar: ${mb(diskTotal)}</p>`}
        <p class="muted">Teslimi biten çiftlerin fotoğraf (ve isterseniz video) dosyalarını sunucudan silin. Çift kartı, randevular, ödemeler ve albüm seçim listesi (seri numaraları) silinmez. Silmeden önce sezon arşivini indirmeyi unutmayın.</p>
      </div>
      ${storage.length ? h`<form method="post" action="/admin/veriler/temizle" data-pass data-confirm="Seçilen çiftlerin dosyaları sunucudan kalıcı olarak silinsin mi? Sezon arşivini indirdiniz mi?">
        ${csrfField(csrf)}
        <ul class="data-list store-list">${storage.map(({ k, u, done }) => h`
          <li>
            <label class="store-row">
              <input type="checkbox" name="cift[]" value="${k.id}"${done ? raw(' checked') : ''}>
              <span class="data-list__main"><span class="data-list__title">${k.name}</span><span class="data-list__meta">${c.stages[k.stage] || ''}${k.event_date ? `, ${shortDate(k.event_date)}` : ''}</span></span>
            </label>
            <span class="store-size">${mb(u.photos)} fotoğraf${u.videos ? h`<br>${mb(u.videos)} video` : ''}</span>
          </li>`)}</ul>
<div class="clear-what">
          <label class="check"><input type="radio" name="ne" value="secilmeyen" checked><span>Sadece yüklenen, seçilmeyen fotoğraflar (seçilenler ve düzenlenmişler kalsın)</span></label>
          <label class="check"><input type="radio" name="ne" value="hepsi"><span>Tüm fotoğraflar (seçim + düzenlenmiş)</span></label>
          <label class="check"><input type="radio" name="ne" value="secim"><span>Sadece seçim fotoğrafları (düzenlenmişler çiftte kalsın)</span></label>
        </div>
        <label class="check"><input type="checkbox" name="videolar" value="1"><span>Videoları da sil</span></label>
        <button class="btn btn--outline btn--sm btn--danger-text" type="submit">Seçilenlerin dosyalarını sil</button>
        <p class="hint">"Teslim" aşamasındaki çiftler önceden işaretli gelir.</p>
      </form>` : h`<p class="sec-empty">Sunucuda çift dosyası yok.</p>`}
    </section>

    <section class="panel-section">
      <div class="panel-section__head">
        <h2 class="panel-section__title">Veritabanı yedekleri</h2>
        <p class="muted">Her gece kendiliğinden alınır, son 14 gün saklanır. Bir sorun olursa bu dosyadan her şey geri yüklenebilir.</p>
      </div>
      <form method="post" action="/admin/veriler/yedek" class="data-now">${csrfField(csrf)}<button class="btn btn--primary btn--sm" type="submit">Şimdi yedek al</button></form>
      ${backups.length ? h`<ul class="data-list">${backups.map((b) => h`
        <li>
          <span class="data-list__main"><span class="data-list__title">${shortDate(b.date)}${b.manual ? ', elle alınan' : ''}</span><span class="data-list__meta">${mb(b.size)}</span></span>
          <a class="btn btn--text btn--sm" href="/admin/veriler/yedek/${b.name}" download>${icon('download')}İndir</a>
        </li>`)}</ul>` : h`<p class="sec-empty">${demoAdmin ? 'Demoda gece yedeği alınmaz; "Şimdi yedek al" ile deneyebilirsiniz.' : 'İlk gece yedeği sunucu açıldıktan kısa süre sonra alınır.'}</p>`}
    </section>
  </div>`;
  return panelLayout(c, { title: 'Veriler', csrf, nav: adminNav('data', csrf, demoAdmin), home: '/admin', tabs: adminTabs('data', demoAdmin), body });
}

// Site ayarları: sitede görünen her şey panelden
function sitePage(c, { accents, heroUrl, csrf, flash: f, demoAdmin }) {
  const b = c.brand || {}, ban = c.banner || {}, hero = c.hero || {}, intro = c.intro || {}, about = c.about || {}, k = c.contact || {};
  const svc = [...(c.services || [])];
  while (svc.length < 6) svc.push({ title: '', text: '' });
  const field = (id, label, value, opts = {}) => h`<div class="field"><label for="${id}">${label}</label>${opts.area
    ? h`<textarea id="${id}" name="${id}" rows="${opts.rows || 3}" maxlength="${opts.max || 600}" placeholder="${opts.ph || ''}">${value || ''}</textarea>`
    : h`<input id="${id}" name="${id}" type="${opts.type || 'text'}" maxlength="${opts.max || 120}" value="${value || ''}" placeholder="${opts.ph || ''}"${opts.type === 'tel' ? raw(' inputmode="tel"') : ''}>`}${opts.hint ? h`<p class="hint">${opts.hint}</p>` : ''}</div>`;
  const imageSlot = (slot, title, url, hint) => h`
    <div class="img-slot">
      <div class="img-slot__preview${slot === 'logo' ? ' is-logo' : ''}">${url ? h`<img src="${url}" alt="">` : h`<span>${slot === 'logo' ? 'Logo yok, marka adı yazıyla görünür' : 'Görsel yok'}</span>`}</div>
      <div class="img-slot__side">
        <p class="img-slot__title">${title}</p>
        <p class="hint">${hint}</p>
        <form class="uploader uploader--inline" data-uploader data-endpoint="/admin/site/gorsel">
          <input type="hidden" data-category value="${slot}">
          ${slot === 'logo' ? h`<input type="checkbox" data-keep-original checked hidden>` : ''}
          <label class="btn btn--outline btn--sm uploader__drop">${icon('upload')}${url ? 'Değiştir' : 'Yükle'}<input type="file" accept="image/jpeg,image/png,image/webp" data-files></label>
          <ul class="uploader__list" data-list aria-live="polite"></ul>
        </form>
        ${url ? h`<form method="post" action="/admin/site/gorsel-kaldir" data-confirm="Görsel kaldırılsın mı?">${csrfField(csrf)}<input type="hidden" name="slot" value="${slot}"><button class="btn btn--text btn--sm btn--danger-text" type="submit">Kaldır</button></form>` : ''}
      </div>
    </div>`;
  const body = h`
  <div class="container container--form">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <div class="panel-title-row"><h1 class="page-title">Site</h1><a class="btn btn--outline btn--sm" href="/" target="_blank" rel="noopener">Siteyi aç</a></div>
    ${flashBlock(f)}

    <section class="appt-group site-group">
      <h2 class="site-group__title">Görseller</h2>
      ${imageSlot('logo', 'Logo', b.logo, 'Şeffaf zeminli PNG önerilir, en fazla 2 MB.')}
      ${imageSlot('about', 'Hakkımızda fotoğrafı', about.image, 'Dikey bir ekip veya çalışma fotoğrafı.')}
      <div class="img-slot">
        <div class="img-slot__preview">${heroUrl ? h`<img src="${heroUrl}" alt="">` : h`<span>Kapak yok</span>`}</div>
        <div class="img-slot__side">
          <p class="img-slot__title">Anasayfa kapağı</p>
          <p class="hint">Portfolyodaki bir fotoğrafta "Kapak yap"a dokunarak değiştirilir.</p>
          <a class="btn btn--outline btn--sm" href="/admin/portfolyo">Portfolyoya git</a>
        </div>
      </div>
    </section>

    <form class="form appt-form" method="post" action="/admin/site">
      ${csrfField(csrf)}
      <fieldset class="appt-group">
        <legend>Marka</legend>
        <div class="appt-row">${field('brandName', 'Marka adı', b.name, { max: 60 })}${field('tagline', 'Kısa tanım', b.tagline, { max: 80 })}</div>
        <div class="appt-row">
          <div class="field"><label for="logoPosition">Logo konumu</label><select id="logoPosition" name="logoPosition"><option value="left"${b.logoPosition !== 'center' ? raw(' selected') : ''}>Solda, menü sağda</option><option value="center"${b.logoPosition === 'center' ? raw(' selected') : ''}>Ortada, menü altında</option></select></div>
          <div class="field"><span class="ev-team__label">Vurgu rengi</span>
            <div class="swatches">${Object.entries(accents).map(([key, a]) => h`<label class="swatch" title="${a.label}"><input type="radio" name="accent" value="${key}"${(c.theme?.accent || 'kina') === key ? raw(' checked') : ''}><span class="swatch__dot" data-sw="${key}"></span><span class="sr-only">${a.label}</span></label>`)}</div>
          </div>
        </div>
      </fieldset>

      <fieldset class="appt-group">
        <legend>Duyuru bandı</legend>
        <p class="appt-help">Sitenin en üstünde ince bir şerit. Örneğin: "2027 sezonu için tarihler açıldı."</p>
        <label class="check"><input type="checkbox" name="bannerOn" value="1"${ban.on ? raw(' checked') : ''}><span>Bandı göster</span></label>
        ${field('bannerText', 'Metin', ban.text, { max: 160 })}
        <div class="appt-row">${field('bannerLinkText', 'Bağlantı yazısı', ban.linkText, { max: 30, ph: 'Uygunluk sor' })}${field('bannerLink', 'Bağlantı', ban.link, { max: 200, ph: '/talep' })}</div>
      </fieldset>

      <fieldset class="appt-group">
        <legend>Anasayfa</legend>
        ${field('heroTitle', 'Kapak başlığı', hero.title, { max: 90 })}
        ${field('heroText', 'Kapak metni', hero.text, { area: true, max: 300 })}
        <div class="appt-row">${field('introTitle', 'Giriş başlığı', intro.title, { max: 90 })}</div>
        ${field('introText', 'Giriş metni', intro.text, { area: true, rows: 4, max: 600 })}
      </fieldset>

      <fieldset class="appt-group">
        <legend>Hizmetler</legend>
        <p class="appt-help">En fazla 6 hizmet. Başlığı boş bırakılan satır sitede görünmez.</p>
        ${svc.slice(0, 6).map((x, i) => h`<div class="svc-row">${field(`svc${i}_title`, `${i + 1}. başlık`, x.title, { max: 60 })}${field(`svc${i}_text`, 'Açıklama', x.text, { max: 240 })}</div>`)}
      </fieldset>

      <fieldset class="appt-group">
        <legend>Hakkımızda</legend>
        ${field('aboutLead', 'Giriş cümlesi', about.lead, { max: 240 })}
        ${field('aboutText', 'Metin', (about.paragraphs || []).join('\n\n'), { area: true, rows: 8, max: 3000, hint: 'Paragrafları boş bir satırla ayırın.' })}
      </fieldset>

      <fieldset class="appt-group">
        <legend>İletişim</legend>
        ${field('contactText', 'İletişim sayfası metni', k.text, { area: true, max: 300 })}
        <div class="appt-row">${field('phone', 'Telefon', k.phoneDisplay && !/X/.test(k.phoneDisplay) ? k.phoneDisplay : '', { type: 'tel', max: 20, ph: '0532 123 45 67' })}${field('whatsapp', 'WhatsApp numarası', k.whatsapp && !/X/.test(k.whatsapp) ? displayPhone(k.whatsapp) : '', { type: 'tel', max: 20, ph: '0532 123 45 67' })}</div>
        ${field('whatsappMessage', 'WhatsApp hazır mesajı', k.whatsappMessage, { max: 200 })}
        <div class="appt-row">${field('email', 'E-posta', k.email, { max: 120, ph: 'iletisim@hm4studio.com' })}${field('instagram', 'Instagram kullanıcı adı', k.instagram, { max: 60, ph: 'hm4studio' })}</div>
        ${field('regions', 'Çalışma bölgeleri', (k.regions || []).join('\n'), { area: true, rows: 3, hint: 'Her satıra bir bölge.' })}
        ${field('hours', 'Çalışma saatleri', k.hours, { max: 120 })}
      </fieldset>

      <fieldset class="appt-group">
        <legend>Talep formu ve çift paneli</legend>
        <div class="appt-row">
          ${field('dailyCapacity', 'Günde en fazla kaç çekim alırsınız?', String(c.appointments?.dailyCapacity || 2), { max: 2, hint: 'Talep formunda tarih seçilince "boş / yer olabilir / dolu" bilgisi buna göre gösterilir. Çift isimleri gösterilmez.' })}
          ${field('deliveryDays', 'Varsayılan teslim süresi (gün)', String(c.appointments?.defaultDeliveryDays || 45), { max: 3 })}
        </div>
        <label class="check"><input type="checkbox" name="showPayments" value="1"${c.couplePanel?.showPayments ? raw(' checked') : ''}><span>Çift panelinde ödeme özetini göster (toplam, ödenen, kalan)</span></label>
      </fieldset>

      <fieldset class="appt-group">
        <legend>İş akışı</legend>
        <p class="appt-help">Her satıra bir tane. Aşamaları çiftler de panelinde görür; sırası işin sırasıdır. Aşama sayısını azaltırsanız sondaki aşamadaki çiftler yeni son aşamaya geçer.</p>
        <div class="appt-row">
          ${field('stages', 'İş aşamaları', c.stages.join('\n'), { area: true, rows: 7, max: 500 })}
          ${field('eventTypes', 'Etkinlik türleri', (c.appointments?.eventTypes || []).join('\n'), { area: true, rows: 7, max: 500 })}
        </div>
        <div class="appt-row">
          <p class="appt-help">Müşteri kaynakları: <a href="/admin/kaynaklar">Ayarlar › Müşteri kaynakları</a></p>
          ${field('teamRoles', 'Ekip görevleri', (c.appointments?.teamRoles || []).join('\n'), { area: true, rows: 6, max: 500 })}
        </div>
        <div class="appt-row">
          ${field('videoStages', 'Video aşamaları', (c.appointments?.videoStages || []).join('\n'), { area: true, rows: 5, max: 400 })}
          <div></div>
        </div>
      </fieldset>

      <div class="appt-actions"><button class="btn btn--primary" type="submit">Siteyi güncelle</button></div>
    </form>
  </div>`;
  return panelLayout(c, { title: 'Site', csrf, nav: adminNav('site', csrf, demoAdmin), home: '/admin', tabs: adminTabs('site', demoAdmin), body, scripts: ['/js/admin.js?v=9'] });
}

// Paketler: ad, fiyat, içerik; randevu formunda seçilince fiyat ve içerik dolar
function packagesPage(c, { packages, pkg, csrf, flash: f, demoAdmin }) {
  const types = c.appointments?.eventTypes || [];
  const form = (x, action, submit) => h`
    <form class="form" method="post" action="${action}">
      ${csrfField(csrf)}
      <div class="field"><label for="k-name">Paket adı</label><input id="k-name" name="name" type="text" required maxlength="80" value="${x.name || ''}" placeholder="Örn. Düğün · Fotoğraf + Video"></div>
      <div class="appt-row">
        <div class="field"><label for="k-price">Fiyat (₺)</label><input id="k-price" name="price" type="text" inputmode="numeric" value="${x.price ? x.price.toLocaleString('tr-TR') : ''}" data-money></div>
        <div class="field"><label for="k-type">Etkinlik türü</label><select id="k-type" name="eventType"><option value="">Hepsi</option>${types.map((t) => h`<option${t === x.event_type ? raw(' selected') : ''}>${t}</option>`)}</select></div>
      </div>
      <div class="field"><label for="k-days">Teslim süresi <span class="muted">(çekimden sonra kaç gün · iş takibi için, boş bırakılabilir)</span></label><input id="k-days" name="days" type="text" inputmode="numeric" maxlength="3" value="${x.days || ''}" placeholder="Örn. 30"></div>
      <div class="field"><label for="k-detail">İçerik</label><textarea id="k-detail" name="detail" rows="5" maxlength="1500" placeholder="Fotoğraf sayısı, çekim süresi, klip, albüm ölçüsü…">${x.detail || ''}</textarea></div>
      <label class="check"><input type="checkbox" name="active" value="1"${x.active === 0 ? '' : raw(' checked')}><span>Randevu formunda göster</span></label>
      <div class="appt-actions"><button class="btn btn--primary" type="submit">${submit}</button>${pkg ? h`<a class="btn btn--text" href="/admin/paketler">Vazgeç</a>` : ''}</div>
    </form>`;
  const body = h`
  <div class="container">
    <a class="back-link" href="/admin/hesap">${icon('left')}Ayarlar</a>
    <h1 class="page-title">Paketler</h1>
    ${flashBlock(f)}
    <div class="team-grid">
      <section>
        <div class="panel-section__head"><h2 class="panel-section__title">Paket listesi <span class="sec-count">${packages.length}</span></h2></div>
        ${packages.length ? h`<ul class="pkg-list">${packages.map((x) => h`
          <li class="pkg${x.active ? '' : ' is-off'}${pkg && pkg.id === x.id ? ' is-current' : ''}">
            <div class="pkg__main">
              <span class="pkg__name">${x.name}</span>
              <span class="pkg__meta">${x.event_type || 'Tüm etkinlikler'}${x.days ? ` · teslim ${x.days} gün` : ''}${x.used ? `, ${x.used} randevuda kullanıldı` : ''}${x.active ? '' : ', gizli'}</span>
              ${x.detail ? h`<p class="pkg__detail">${x.detail}</p>` : ''}
            </div>
            <span class="pkg__price">${x.price ? tl(x.price) : '—'}</span>
            <div class="team-row__actions">
              <a class="btn btn--text btn--sm" href="/admin/paketler?duzenle=${x.id}">Düzenle</a>
              <form method="post" action="/admin/paketler/${x.id}/sil" data-confirm="${x.name} silinsin mi? Bu paketle yapılmış randevular etkilenmez.">${csrfField(csrf)}<button class="btn btn--text btn--sm btn--danger-text" type="submit" aria-label="Sil">${icon('trash')}</button></form>
            </div>
          </li>`)}</ul>` : h`<p class="sec-empty">Henüz paket yok. Sağdaki formdan ilk paketinizi ekleyin.</p>`}
      </section>
      <section>
        <div class="panel-section__head"><h2 class="panel-section__title">${pkg ? 'Paketi düzenle' : 'Paket ekle'}</h2></div>
        ${pkg ? form(pkg, `/admin/paketler/${pkg.id}`, 'Kaydet') : form({}, '/admin/paketler', 'Paketi ekle')}
      </section>
    </div>
  </div>`;
  return panelLayout(c, { title: 'Paketler', csrf, nav: adminNav('packages', csrf, demoAdmin), home: '/admin', tabs: adminTabs('packages', demoAdmin), body, scripts: ['/js/dashboard.js?v=25', '/js/outbox.js?v=5'] });
}

module.exports = {
  sectirActs,
  activityPage,
  panelLoginsPage,
  staffAccount,
  tasksPage,
  portfolioTagsPage,
  prebookList, prebookForm, arwPage,
  sourcesPage,
  seoTitlesPage,
  seoPages,
  reminderForm,
  initials, csrfField,
  deliverySettingsPage, giftCards, giftSettingsPage, citiesPage, messagesPage, MESSAGE_INFO, flashBlock, dataPage, sitePage, packagesPage, teamPage, appointmentPage, appointmentDoc, report, calendar, adminNav, adminTabs, dashboard, couplesPage, deliveryOnlyPage, coupleDetail, portfolioAdmin, account };
