'use strict';
// Ekip sekmesi: personel kartları, haftalık "kim nerede" ve kişinin kartı (sezon özeti, çekim günleri takvimi).
const { h, raw } = require('./html');
const { panelLayout, icon } = require('./components');
const admin = require('./admin');
const { displayPhone } = require('../whatsapp');

const tl = (n) => `${Number(n || 0).toLocaleString('tr-TR')} ₺`;
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const GUN = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
const d0 = (iso) => new Date(`${iso}T12:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const addD = (s, n) => { const d = d0(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const mondayOf = (s) => { const d = d0(s); const w = (d.getUTCDay() + 6) % 7; return addD(s, -w); };
const shortDay = (s) => { const d = d0(s); return `${d.getUTCDate()} ${AYK[d.getUTCMonth()]} ${GUN[d.getUTCDay()]}`; };
const stateOf = (r) => (r.done ? 'done' : r.waiting ? 'wait' : 'plan');

// Bir kişinin sezon verisi (account satırlarından)
function season(acc, year, today) {
  const y = String(year);
  const rows = acc.rows.filter((r) => r.event_date && r.event_date.startsWith(y)).sort((a, b) => b.event_date.localeCompare(a.event_date));
  const done = rows.filter((r) => r.done);
  const byType = new Map();
  for (const r of rows) byType.set(r.event_type || 'Diğer', (byType.get(r.event_type || 'Diğer') || 0) + 1);
  const types = [...byType.entries()].sort((a, b) => b[1] - a[1]);
  const next = acc.rows.filter((r) => r.event_date >= today && !r.archived).sort((a, b) => a.event_date.localeCompare(b.event_date))[0] || null;
  return { rows, count: rows.length, doneCount: done.length, openCount: rows.length - done.length, earned: done.reduce((s, r) => s + r.amount, 0), types, next };
}

// Kart şeridi: geçen 9 hafta + gelecek 5 hafta, her kutu bir hafta
function strip(acc, today) {
  const start = addD(mondayOf(today), -63);
  return Array.from({ length: 14 }, (_, i) => {
    const a = addD(start, i * 7), b = addD(a, 6);
    const ws = acc.rows.filter((r) => r.event_date >= a && r.event_date <= b);
    const cls = ws.some((r) => r.done) ? 'is-b' : ws.length ? 'is-p' : '';
    return { cls, title: `${shortDay(a)} haftası${ws.length ? ` · ${ws.length} çekim` : ''}`, now: today >= a && today <= b };
  });
}

function seasonSelect(years, year, base) {
  return h`<form method="get" action="${base}" class="tm-year"><select name="sezon" aria-label="Sezon" data-autosubmit>${years.map((y) => h`<option value="${y}"${String(y) === String(year) ? raw(' selected') : ''}>${y} sezonu</option>`)}</select><noscript><button class="btn btn--outline btn--sm">Göster</button></noscript></form>`;
}

// ── Oturum: personel bugün panelini kaçta açtı ──
const GEC = 5; // dakika: bu kadar gecikme geç sayılmaz
const dk = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const works = (m, day) => Boolean(m.shift_at) && String(m.shift_days).split(',').includes(String(d0(day).getUTCDay()));
const lateMin = (m, day, at) => { const g = works(m, day) ? dk(at) - dk(m.shift_at) : 0; return g > GEC ? g : 0; };
const gecT = (n) => (n >= 60 ? `${Math.floor(n / 60)} sa${n % 60 ? ` ${n % 60} dk` : ''}` : `${n} dk`);
function sessionBox(team, rows, today, now) {
  const P = require('../personel');
  const by = new Map(rows.map((r) => [r.member_id, r]));
  const list = team.filter((m) => m.active && m.access_token).map((m) => {
    const r = by.get(m.id), w = works(m, today);
    if (r) { const g = lateMin(m, today, r.first_at); return { m, cls: g ? 'late' : 'ok', t: r.first_at, s: g ? `${gecT(g)} geç açtı` : w ? 'Zamanında açtı' : 'Açtı', x: r.last_at !== r.first_at ? `son ${r.last_at}` : '', o: g ? 1 : 2 }; }
    if (!m.shift_at) return { m, cls: 'off', t: '—', s: 'Bugün açmadı', x: 'mesai saati girilmedi', o: 3 };
    if (!w) return { m, cls: 'off', t: '—', s: 'Bugün izinli', x: '', o: 4 };
    return dk(now) > dk(m.shift_at) + GEC ? { m, cls: 'no', t: '—', s: 'Henüz açmadı', x: `mesai ${m.shift_at}`, o: 0 } : { m, cls: 'off', t: '—', s: `Mesai ${m.shift_at}`, x: 'henüz başlamadı', o: 2.5 };
  }).sort((a, b) => a.o - b.o || a.m.name.localeCompare(b.m.name, 'tr'));
  if (!list.length) return '';
  list.forEach((x) => { x.on = P.isOnline(x.m.id); if (x.on) x.x = 'çevrimiçi'; });
  const n = list.filter((x) => x.cls === 'ok' || x.cls === 'late').length, on = list.filter((x) => x.on).length;
  return h`<section class="tm-w tm-on" aria-labelledby="tm-on-t"><div class="tm-wh"><h2 id="tm-on-t">Bugün oturum açanlar</h2><span class="muted">${on ? h`<b class="tm-on__c">${on} çevrimiçi</b> · ` : ''}${n} / ${list.length} açtı · ${now}</span></div>
    <ul>${list.map((x) => h`<li class="is-${x.cls}${x.on ? ' is-on' : ''}"><a href="/admin/ekip/${x.m.id}#oturum"><span class="tm-av" aria-hidden="true">${admin.initials(x.m.name)}</span><span class="tm-on__n"><b>${x.m.name}</b><small>${x.m.role || 'Personel'}</small></span><span class="tm-on__s"><b>${x.s}</b><small>${x.x}</small></span><strong>${x.t}</strong></a></li>`)}</ul></section>`;
}
// ── Ekipman onayı: bugünden iki gün sonrasına kadar olan çekimler ──
function gearBox(rows, csrf, today) {
  const G = require('../ekipman'), P = require('../personel'), db = require('../db');
  const evs = new Map(); rows.forEach((r) => { if (!evs.has(r.event_id)) evs.set(r.event_id, []); evs.get(r.event_id).push(r); });
  const when = (d) => (d === today ? 'Bugün' : d === addD(today, 1) ? 'Yarın' : shortDay(d));
  return h`<section class="tm-w tm-gear" id="ekipman" aria-labelledby="tm-ge-t"><div class="tm-wh"><h2 id="tm-ge-t">Ekipman onayı</h2><a class="tm-today" href="/admin/ekip/ekipman">Listeleri düzenle</a></div>
    ${evs.size ? [...evs.values()].map((l) => h`<div class="tm-gear__e"><p><b>${when(l[0].event_date)}${l[0].start_time ? ` ${l[0].start_time}` : ''}</b> · <a href="/admin/ciftler/${l[0].couple_id}">${l[0].couple_name}</a> · ${l[0].event_type || 'Etkinlik'}</p>
      <ul>${l.map((r) => { const s = G.state(r, r.role); const msg = `Merhaba ${r.member_name.split(' ')[0]}, ${when(r.event_date).toLocaleLowerCase('tr-TR')} ${r.couple_name} çekimi için ekipmanını kontrol edip panelden onaylar mısın?${r.access_token ? `\n${P.link(r)}` : ''}`;
        const push = r.access_token && db.listPushSubs('staff', r.member_id).length > 0;
        return h`<li class="is-${s.key}"><span><b>${r.member_name}</b><small>${G.kindOf(r.duty, r.role)}</small></span><span class="tm-gear__s"><b>${!r.access_token ? 'Paneli kapalı' : { ok: 'Onayladı', eksik: 'Eksik var', yarim: `${s.n} / ${s.total} işaretli`, yok: 'Henüz bakmadı' }[s.key]}</b><small>${s.key === 'ok' ? G.at(r.gear_at) : s.key === 'eksik' ? r.gear_missing : ''}</small></span>
          ${s.key === 'ok' || s.key === 'eksik' ? '' : push ? h`<form method="post" action="/admin/ekip/ekipman/hatirlat"><input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="etkinlik" value="${r.event_id}"><input type="hidden" name="kisi" value="${r.member_id}"><button class="btn btn--outline btn--sm" type="submit">Hatırlat</button></form>` : r.phone ? h`<a class="btn btn--outline btn--sm" href="https://wa.me/${r.phone}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icon('whatsapp')}Hatırlat</a>` : ''}</li>`; })}</ul></div>`)
    : h`<p class="muted tm-none">Bugün ve önümüzdeki iki gün için ekip atanmış çekim yok.</p>`}</section>`;
}
function gearListsPage(c, { lists, csrf, flash: f, demoAdmin }) {
  const body = h`<div class="container tm"><a class="back-link" href="/admin/ekip#ekipman">${icon('left')}Ekip</a><h1 class="page-title">Ekipman listeleri</h1>
    <p class="muted">Her satıra bir ekipman yazın. Personel, çekimdeki görevine göre bu listeyi görür.</p>${admin.flashBlock(f)}
    <form method="post" action="/admin/ekip/ekipman" class="tm-gl"><input type="hidden" name="csrf" value="${csrf}">
      ${Object.entries(lists).map(([k, l], i) => h`<label class="tmk-box"><b>${k}</b><textarea class="input" name="l${i}" rows="9" maxlength="2500">${l.join('\n')}</textarea></label>`)}
      <button class="btn btn--primary" type="submit">Kaydet</button></form></div>`;
  return panelLayout(c, { title: 'Ekipman listeleri', csrf, nav: admin.adminNav('team', csrf, demoAdmin), home: '/admin', tabs: admin.adminTabs('team', demoAdmin), body });
}
// Kişinin kartında: mesai saati ve son günler
function sessionCard(member, days, csrf, today) {
  if (!member.access_token) return '';
  const on = new Set(String(member.shift_days).split(','));
  const by = new Map(days.map((r) => [r.day, r]));
  const L = Array.from({ length: 14 }, (_, i) => addD(today, -i)).filter((d) => by.has(d) || (works(member, d) && days.length && d >= days[days.length - 1].day));
  return h`<section class="tmk-box tmk-ses" id="oturum" aria-labelledby="ses-t"><h2 id="ses-t">Oturum saatleri${require('../personel').isOnline(member.id) ? h` <span class="tm-on__c">· çevrimiçi</span>` : ''}</h2>
    <form method="post" action="/admin/ekip/${member.id}/mesai" class="tmk-shift"><input type="hidden" name="csrf" value="${csrf}">
      <label>Mesai başlangıcı<input class="input" type="time" name="saat" value="${member.shift_at}"></label>
      <fieldset><legend>Çalıştığı günler</legend>${[[1, 'Pt'], [2, 'Sa'], [3, 'Ça'], [4, 'Pe'], [5, 'Cu'], [6, 'Ct'], [0, 'Pz']].map(([k, l]) => h`<label><input type="checkbox" name="gun[]" value="${k}"${on.has(String(k)) ? raw(' checked') : ''}><span>${l}</span></label>`)}</fieldset>
      <button class="btn btn--outline btn--sm" type="submit">Kaydet</button></form>
    ${L.length ? h`<ul class="tmk-l">${L.map((d) => { const r = by.get(d), g = r ? lateMin(member, d, r.first_at) : 0; return h`<li class="${g ? 'is-late' : r ? '' : 'is-no'}"><b>${d === today ? 'Bugün' : shortDay(d)}</b><span>${r ? h`ilk açılış <b>${r.first_at}</b>${r.last_at !== r.first_at ? ` · son ${r.last_at}` : ''}` : 'açmadı'}</span><em>${g ? `${gecT(g)} geç` : ''}</em></li>`; })}</ul>` : h`<p class="muted">Kayıt bugünden itibaren tutulur; paneli açınca burada görünür.</p>`}
  </section>`;
}

function gridPage(c, { sessions = '', gear = '', people, week, year, years, today, csrf, flash: f, demoAdmin }) {
  const days = Array.from({ length: 7 }, (_, i) => addD(week.start, i));
  const body = h`
  <div class="container tm" data-tm>
    <div class="tm-h"><div><h1 class="page-title">Ekip</h1><p class="muted">${people.filter((p) => p.m.active).length} kişi · ${year} sezonu</p></div>
      <div class="tm-acts">${seasonSelect(years, year, '/admin/ekip')}<a class="btn btn--primary btn--sm" href="/admin/ekip?yeni=1">${icon('plus')}Personel ekle</a></div></div>
    ${admin.flashBlock(f)}
    ${sessions}
    ${gear}
    ${people.length ? h`<div class="tm-g">${people.map((p) => h`
      <a class="tm-c${p.m.active ? '' : ' is-off'}" href="/admin/ekip/${p.m.id}${String(year) !== today.slice(0, 4) ? `?sezon=${year}` : ''}">
        <div class="tm-t"><span class="tm-av" aria-hidden="true">${admin.initials(p.m.name)}</span><div><b>${p.m.name}</b><span>${p.m.role || 'Personel'}${p.m.active ? '' : ' · pasif'}</span></div>
          ${p.balance > 0 ? h`<em class="is-due">${tl(p.balance)} ödenecek</em>` : p.balance < 0 ? h`<em>${tl(-p.balance)} avans</em>` : h`<em>hesap kapalı</em>`}</div>
        <div class="tm-s"><div><b>${p.s.count}</b><span>çekim</span></div><div><b>${p.s.types[0] ? p.s.types[0][1] : 0}</b><span>${p.s.types[0] ? p.s.types[0][0].toLocaleLowerCase('tr-TR') : 'çekim türü'}</span></div><div><b>${tl(p.s.earned)}</b><span>hakediş</span></div></div>
        <div class="tm-strip" aria-label="Son haftalar">${p.strip.map((w) => h`<i class="${w.cls}${w.now ? ' is-now' : ''}" title="${w.title}"></i>`)}</div>
        <p class="tm-n">${p.s.next ? h`Sıradaki: <b>${shortDay(p.s.next.event_date)}</b> · ${p.s.next.couple_name} · ${p.s.next.event_type || 'Etkinlik'}` : h`<span class="muted">Planlı çekimi yok</span>`}</p>
      </a>`)}</div>` : h`<div class="tm-empty"><p>Henüz personel eklenmedi.</p><a class="btn btn--primary" href="/admin/ekip?yeni=1">${icon('plus')}Personel ekle</a></div>`}

    <section class="tm-w" aria-labelledby="tm-w-t">
      <div class="tm-wh"><h2 id="tm-w-t">${week.offset === 0 ? 'Bu hafta' : week.offset === 1 ? 'Gelecek hafta' : `${shortDay(week.start)} haftası`} kim nerede</h2>
        <div class="tm-wn"><a class="cal__btn" href="/admin/ekip?hafta=${week.offset - 1}${String(year) !== today.slice(0, 4) ? `&sezon=${year}` : ''}" aria-label="Önceki hafta">${icon('left')}</a>${week.offset ? h`<a class="tm-today" href="/admin/ekip">Bugün</a>` : ''}<a class="cal__btn" href="/admin/ekip?hafta=${week.offset + 1}${String(year) !== today.slice(0, 4) ? `&sezon=${year}` : ''}" aria-label="Sonraki hafta">${icon('right')}</a></div></div>
      <div class="tm-wk">${days.map((d) => { const evs = week.events.filter((e) => e.event_date === d); return h`
        <div class="tm-d${evs.length ? ' on' : ''}${d === today ? ' today' : ''}"><span>${GUN[d0(d).getUTCDay()]} ${d0(d).getUTCDate()}</span>
          ${evs.map((e) => h`<a class="tm-e" href="/admin/ciftler/${e.couple_id}"><span class="tm-avs">${e.members.length ? e.members.map((m) => h`<b title="${m.name}">${admin.initials(m.name)}</b>`) : h`<b class="none" title="Ekip atanmadı">?</b>`}</span>${e.couple_name} · ${e.event_type || 'Etkinlik'}${e.start_time ? ` · ${e.start_time}` : ''}</a>`)}</div>`; })}</div>
      ${week.events.length ? '' : h`<p class="muted tm-none">Bu hafta çekim yok.</p>`}
    </section>
  </div>`;
  return panelLayout(c, { title: 'Ekip', csrf, nav: admin.adminNav('team', csrf, demoAdmin), home: '/admin', tabs: admin.adminTabs('team', demoAdmin), body, scripts: ['/js/ekip.js?v=2'] });
}

// Personel paneli: giriş linki ve yetkiler
function panelBox(member, csrf) {
  const P = require('../personel');
  const can = P.permsOf(member);
  const url = member.access_token ? P.link(member) : '';
  const role = P.TEMPLATES[member.access_role] ? member.access_role : 'cekim';
  const msg = url ? `Merhaba ${member.name.split(' ')[0]}, HM4 Studio personel panelin hazır. Bu linke dokununca giriş yaparsın (kimseyle paylaşma):\n${url}` : '';
  const hidden = h`<input type="hidden" name="csrf" value="${csrf}">`;
  const last = member.last_seen ? new Date(`${member.last_seen.replace(' ', 'T')}Z`).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  return h`<details class="tmk-box tmk-panel" id="panel"${url ? '' : raw(' open')}>
    <summary><b>${icon('lock')}Personel paneli</b><span class="muted">${!url ? 'kapalı' : `${P.TEMPLATES[role].label} · ${last ? `son giriş ${last}` : 'henüz giriş yapmadı'}`}</span></summary>
    ${url ? h`<div class="tm-acts"><a class="btn btn--wa btn--sm" href="https://wa.me/${member.phone || ''}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icon('whatsapp')}Giriş linkini gönder</a>
      <button type="button" class="btn btn--outline btn--sm" data-copy="${url}">${icon('copy')}Linki kopyala</button></div>
    <p class="muted tmk-url">${url}</p>
    <form method="post" action="/admin/ekip/${member.id}/panel" class="tmk-perms">${hidden}<input type="hidden" name="what" value="perms">
      ${P.PERMS.map(([k, label, sub]) => h`<label class="shr-opt"><span><strong>${label}</strong>${sub ? h`<small>${sub}</small>` : ''}</span><input type="checkbox" name="perms[]" value="${k}"${can[k] ? raw(' checked') : ''}></label>`)}
      <p class="muted">${icon('lock')} Paket fiyatı, kapora, çiftin ödemeleri ve alacaklar hiçbir yetkiyle görünmez.</p>
      <button class="btn btn--primary btn--sm" type="submit">Yetkileri kaydet</button>
    </form>` : ''}
    <div class="tmk-tpl">
      <span class="muted">${url ? 'Hazır şablon uygula:' : 'Hangi yetkiyle açılsın?'}</span>
      ${Object.entries(P.TEMPLATES).map(([k, t]) => h`<form method="post" action="/admin/ekip/${member.id}/panel">${hidden}<input type="hidden" name="what" value="${k}"><button class="btn btn--outline btn--sm" type="submit">${t.label}</button></form>`)}
      ${url ? h`<form method="post" action="/admin/ekip/${member.id}/panel" data-confirm="Yeni link oluşturulsun mu? Eski link ve açık oturumlar kapanır.">${hidden}<input type="hidden" name="what" value="yenile"><button class="btn btn--text btn--sm" type="submit">${icon('refresh')}Linki yenile</button></form>
      <form method="post" action="/admin/ekip/${member.id}/panel" data-confirm="${member.name} personel panelinden çıkarılsın mı?">${hidden}<input type="hidden" name="what" value="kapat"><button class="btn btn--text btn--sm btn--danger-text" type="submit">Paneli kapat</button></form>` : ''}
    </div>
  </details>`;
}

// Kişinin kartı: sezon özeti, çekim günleri, liste, türler
function cardPage(c, { sessions = '', member, acc, year, years, today, csrf, flash: f, demoAdmin }) {
  const s = season(acc, year, today);
  const busy = new Map();
  for (const r of acc.rows) if (r.event_date) busy.set(r.event_date, [...(busy.get(r.event_date) || []), r]);
  // Takvim: sezonda çekimi olan aylar (yoksa içinde bulunulan ay), en fazla 12
  let months = [...new Set(s.rows.map((r) => r.event_date.slice(0, 7)))].sort();
  if (!months.length) months = [String(year) === today.slice(0, 4) ? today.slice(0, 7) : `${year}-01`];
  const monthGrid = (ym) => {
    const [yy, mm] = ym.split('-').map(Number);
    const first = new Date(Date.UTC(yy, mm - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const n = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const cells = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
    return h`<div class="tm-m"><p>${AY[mm - 1]} ${yy}</p><div class="tm-cal">${['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'].map((x) => h`<s>${x}</s>`)}${cells.map((d) => {
      if (!d) return h`<i></i>`;
      const rs = busy.get(d);
      const cls = rs ? (rs.some((r) => r.done) ? 'b' : rs.some((r) => r.waiting) ? 'w' : 'p') : '';
      return rs ? h`<a class="${cls}${d === today ? ' today' : ''}" href="/admin/ciftler/${rs[0].couple_id || ''}" title="${rs.map((r) => `${r.couple_name} · ${r.event_type || 'Etkinlik'}`).join(', ')}">${Number(d.slice(8))}</a>` : h`<i class="${d === today ? 'today' : ''}">${Number(d.slice(8))}</i>`;
    })}</div></div>`;
  };
  const maxT = Math.max(1, ...s.types.map((x) => x[1]));
  const qs = String(year) !== today.slice(0, 4) ? `?sezon=${year}` : '';
  const body = h`
  <div class="container tm tmk">
    <a class="back-link" href="/admin/ekip">${icon('left')}Ekip</a>
    <div class="tmk-top"><span class="tm-av tm-av--lg" aria-hidden="true">${admin.initials(member.name)}</span>
      <div class="tmk-who"><h1 class="page-title">${member.name}</h1><p class="muted">${[member.role || 'Personel', member.phone ? displayPhone(member.phone) : '', member.active ? '' : 'pasif'].filter(Boolean).join(' · ')}</p>
        ${member.notes ? h`<p class="tmk-notes">${member.notes}</p>` : ''}</div>
      <div class="tm-acts">${member.phone ? h`<a class="btn btn--wa btn--sm" href="https://wa.me/${member.phone}" target="_blank" rel="noopener">${icon('whatsapp')}WhatsApp</a>` : ''}<a class="btn btn--outline btn--sm" href="/admin/ekip?duzenle=${member.id}">Düzenle</a></div></div>
    ${admin.flashBlock(f)}
    ${sessions}
    ${panelBox(member, csrf)}
    <div class="tm-seg"><nav class="ac-chips" aria-label="Personel"><a href="/admin/ekip/${member.id}${qs}" aria-current="page">Kart</a><a href="/admin/ekip/${member.id}/hesap">Hesap${acc.balance > 0 ? h` <b class="tm-due">${tl(acc.balance)}</b>` : ''}</a></nav>${seasonSelect(years, year, `/admin/ekip/${member.id}`)}</div>
    <div class="ac-k ac-k--4 tm-k">
      <div><small>${year} sezonu çekim</small><b>${s.count}</b><i>${s.doneCount} yapıldı${s.openCount ? ` · ${s.openCount} planlı` : ''}</i></div>
      <div><small>${year} hakediş</small><b>${tl(s.earned)}</b><i>${acc.balance > 0 ? `şu an ödenecek ${tl(acc.balance)}` : acc.balance < 0 ? `${tl(-acc.balance)} avans` : 'hesap kapalı'}</i></div>
      <div><small>En çok</small><b>${s.types[0] ? s.types[0][0] : '—'}</b><i>${s.types.map(([t, n]) => `${n} ${t.toLocaleLowerCase('tr-TR')}`).join(' · ') || 'bu sezon çekim yok'}</i></div>
      <div><small>Sıradaki çekim</small><b>${s.next ? shortDay(s.next.event_date).split(' ').slice(0, 2).join(' ') : '—'}</b><i>${s.next ? `${s.next.couple_name} · ${s.next.event_type || 'Etkinlik'}` : 'planlı çekimi yok'}</i></div>
    </div>
    ${acc.owed.length && acc.balance > 0 ? h`<section class="tmk-box tmk-owed" aria-labelledby="tmk-o-t"><div class="tmk-oh"><h2 id="tmk-o-t">Ona borcun: <b>${tl(acc.balance)}</b> <span class="muted">· şu çekimlerden</span></h2><a class="btn btn--outline btn--sm" href="/admin/ekip/${member.id}/hesap">Ödeme yap</a></div>
      <ul class="tmk-l">${acc.owed.map((r) => h`<li class="is-owed"><b>${shortDay(r.event_date)} ${r.event_date.slice(0, 4) !== today.slice(0, 4) ? r.event_date.slice(0, 4) : ''}</b><span>${r.couple_name} · ${r.event_type || 'Etkinlik'}${r.partial ? ` · kısmen ödendi (${tl(r.amount - r.left)} / ${tl(r.amount)})` : ''}</span><em>${tl(r.left)}</em></li>`)}</ul></section>` : ''}
    <div class="tmk-two">
      <section class="tmk-box" aria-labelledby="tmk-cal-t"><h2 id="tmk-cal-t">Çekim günleri</h2>
        <p class="tm-lg"><span class="b"></span>yapıldı <span class="w"></span>onay bekliyor <span class="p"></span>planlı</p>
        <div class="tmk-cals">${months.slice(-12).map(monthGrid)}</div></section>
      <section class="tmk-box" aria-labelledby="tmk-l-t"><h2 id="tmk-l-t">Çekimler <span class="muted">· ${year}</span></h2>
        ${s.rows.length ? h`<ul class="tmk-l">${s.rows.map((r) => h`<li class="is-${stateOf(r)}"><b>${shortDay(r.event_date)}</b>
          <span>${r.archived ? r.couple_name : h`<a href="/admin/ciftler/${r.couple_id}">${r.couple_name}</a>`} · ${r.event_type || 'Etkinlik'}</span>
          <em>${r.done ? tl(r.amount) : r.waiting ? 'onay bekliyor' : 'planlı'}</em></li>`)}</ul>` : h`<p class="muted">Bu sezon çekim yok.</p>`}
        ${s.types.length ? h`<h2 class="tmk-sub">Türlere göre</h2><ul class="tmk-t">${s.types.map(([t, n]) => h`<li><span>${t}</span><i data-w="${Math.round((n / maxT) * 100)}"></i><b>${n}</b></li>`)}</ul>` : ''}
      </section>
    </div>
  </div>`;
  return panelLayout(c, { title: `${member.name} · Ekip`, csrf, nav: admin.adminNav('team', csrf, demoAdmin), home: '/admin', tabs: admin.adminTabs('team', demoAdmin), body, scripts: ['/js/ekip.js?v=2', '/js/admin.js?v=9'] });
}

module.exports = { gearBox, gearListsPage, sessionBox, sessionCard, gridPage, cardPage, season, strip, mondayOf, addD };
