'use strict';
// Personel paneli görünümleri. Buraya fiyat / kapora / ödeme (çift tarafı) alanı hiçbir zaman eklenmez.
const { h, raw } = require('./html');
const { panelLayout, publicLayout, icon, flash } = require('./components');
const { formatDate, planView } = require('./panel');
const P = require('../personel');
const { displayPhone } = require('../whatsapp');

const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const tl = (n) => `${Number(n || 0).toLocaleString('tr-TR')} ₺`;
const d0 = (iso) => new Date(`${iso}T12:00:00Z`);
const short = (iso) => (iso ? `${d0(iso).getUTCDate()} ${AY[d0(iso).getUTCMonth()]}` : 'Tarih yok');
const long = (iso) => (iso ? `${short(iso)} ${['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'][d0(iso).getUTCDay()]}` : 'Tarih yok');
const csrfF = (me) => h`<input type="hidden" name="csrf" value="${me.csrf}">`;
const place = (me, e) => (me.can.venue ? [e.venue, e.city].filter(Boolean).join(', ') : '');

function tabsFor(me, page, extra) {
  const t = [];
  if (extra.shoots) t.push(['cekim', '/personel', 'Çekimlerim', 'camera']);
  t.push(['takvim', '/personel/takvim', 'Takvim', 'calendar']);
  if (me.can.couples) t.push(['cift', '/personel/ciftler', 'Çiftler', 'heart']);
  t.push(['gorev', '/personel/gorevler', 'Görevler', 'tasks']);
  if (extra.flash) t.push(['teslim', '/personel/teslim', 'Teslim', 'gift']);
  if (me.can.earnings) t.push(['hak', '/personel/hakedis', 'Hakediş', 'lira']);
  return t.map(([key, href, label, ic]) => ({ href, label, icon: ic, active: key === page }));
}

function shell(c, ctx, { page, title, sub = '', body }) {
  const { me, flash: f } = ctx;
  const tabs = tabsFor(me, page, ctx.extra);
  const nav = h`<div class="panel-nav">${tabs.map((t) => h`<a class="panel-nav__link panel-nav__page" href="${t.href}"${t.active ? raw(' aria-current="page"') : ''}><span>${t.label}</span></a>`)}</div>`;
  const content = h`<div class="container stf">
    <header class="stf-head"><h1 class="page-title">${title}</h1>${sub ? h`<p class="muted">${sub}</p>` : ''}</header>
    ${f ? flash(f.message, f.type) : ''}
    ${body}
    <form method="post" action="/personel/cikis" class="stf-out">${csrfF(me)}<button type="submit" class="btn btn--text btn--sm">${icon('logout')}Çıkış</button><p class="stf-info">Paneli açtığın saatler ve çevrimiçi olduğun stüdyo tarafından görülür.</p></form>
  </div>`;
  return panelLayout(c, { title, csrf: me.csrf, nav, body: content, tabs, home: '/personel', scripts: ['/js/personel.js?v=3'] });
}

const empty = (text) => h`<p class="stf-empty">${text}</p>`;
const dutyTag = (d) => (d ? h`<span class="stf-duty">Görevin: <b>${d}</b></span>` : '');

// Sıradaki çekim kartı
function shootCard(me, e, { today, crew, couple }) {
  const where = place(me, e);
  const mapq = encodeURIComponent(where);
  return h`<article class="stf-card">
    <p class="stf-k">${long(e.event_date)}${e.start_time ? ` · ${e.start_time}` : ''}</p>
    <h2 class="stf-t">${e.couple_name} · ${e.event_type || 'Etkinlik'}</h2>
    ${dutyTag(e.duty)}
    ${where ? h`<p class="stf-m">${icon('pin')}${where}</p>` : ''}
    ${me.can.crew && crew.length > 1 ? h`<p class="stf-m">${icon('users')}${crew.map((x) => `${x.id === me.id ? 'Sen' : x.name}${x.duty ? ` (${x.duty})` : ''}`).join(', ')}</p>` : ''}
    ${e.package ? h`<p class="stf-m">${icon('camera')}${e.package}</p>` : ''}
    ${gearLink(me, e)}
    <div class="stf-btns">
      ${me.can.couples ? h`<a class="btn btn--outline btn--sm" href="/personel/ciftler/${e.couple_id}">Çift kartı</a>` : me.can.plan ? h`<a class="btn btn--outline btn--sm" href="/personel/cekim/${e.id}">Çekim planı</a>` : ''}
      ${where ? h`<a class="btn btn--outline btn--sm" href="https://www.google.com/maps/search/?api=1&query=${mapq}" target="_blank" rel="noopener">${icon('pin')}Yol tarifi</a>` : ''}
      ${me.can.phone && couple?.phone ? h`<a class="btn btn--outline btn--sm" href="tel:+${couple.phone}">${icon('phone')}Çifti ara</a>` : ''}
    </div>
  </article>`;
}

// Ekipman kontrolü: çekim yaklaşınca kartta tek düğme
function gearLink(me, e) {
  const G = require('../ekipman');
  if (!G.open(e.event_date) || e.done_at || e.duty === undefined) return '';
  const s = G.state(e, me.role), url = `/personel/cekim/${e.id}/ekipman`;
  if (s.key === 'ok') return h`<a class="stf-gear is-ok" href="${url}">${icon('check')}<span>Ekipmanın tamam<small>${G.at(e.gear_at)} onayladın</small></span></a>`;
  if (s.key === 'eksik') return h`<a class="stf-gear is-no" href="${url}">${icon('alert')}<span>Eksik bildirdin<small>${e.gear_missing}</small></span></a>`;
  return h`<a class="stf-gear" href="${url}">${icon('tasks')}<span>Ekipmanını kontrol et<small>${s.n ? `${s.n} / ${s.total} işaretli` : 'Yola çıkmadan önce onayla'}</small></span>${icon('right')}</a>`;
}
function gearPage(c, ctx, { event: e, state: s, on }) {
  const { me } = ctx, set = new Set(on);
  const body = h`<a class="back-link" href="/personel">${icon('left')}Çekimlerim</a>
    ${s.key === 'ok' ? h`<p class="stf-ok">${icon('check')}Onayladın. Bir şey değiştiyse yeniden işaretleyip bildirebilirsin.</p>` : s.key === 'eksik' ? h`<p class="stf-note">${icon('alert')}<span>Bildirdiğin eksik: <b>${e.gear_missing}</b>. Tamamlanınca hepsini işaretleyip onayla.</span></p>` : ''}
    <form method="post" action="/personel/cekim/${e.id}/ekipman" class="stf-gl" data-gear>${csrfF(me)}
      <p class="stf-gl__n"><b data-gear-n>${s.n}</b> / ${s.total} hazır</p>
      <ul>${s.items.map((k) => h`<li><label><input type="checkbox" name="kalem[]" value="${k}"${set.has(k) ? raw(' checked') : ''}><span>${k}</span></label></li>`)}</ul>
      <button class="btn btn--primary btn--block" type="submit" name="ne" value="onay" data-gear-ok>${icon('check')}Hepsi tamam, onaylıyorum</button>
      <details class="stf-gl__e"${s.key === 'eksik' ? raw(' open') : ''}><summary>Eksik var</summary>
        <p>İşaretlemediklerin eksik olarak gider. İstersen not ekle.</p>
        <input class="input" name="not" maxlength="200" placeholder="ör. 2. pil dolmuyor" aria-label="Not"><button class="btn btn--outline btn--block" type="submit" name="ne" value="eksik">Stüdyoya bildir</button></details>
    </form>`;
  return shell(c, ctx, { page: 'cekim', title: 'Ekipman kontrolü', sub: `${e.couple_name} · ${e.event_type || 'Etkinlik'} · ${long(e.event_date)}${e.start_time ? ` · ${e.start_time}` : ''}`, body });
}

function shootsPage(c, ctx, { upcoming, waiting, today, info }) {
  const { me } = ctx;
  const [next, ...rest] = upcoming;
  const body = h`
    <p class="stf-h">Sıradaki çekim</p>
    ${next ? shootCard(me, next, { today, ...info(next) }) : empty('Sana atanmış yaklaşan çekim yok.')}
    ${rest.length ? h`<p class="stf-h">Yaklaşanlar</p><ul class="stf-list">${rest.slice(0, 30).map((e) => h`<li><a href="/personel/cekim/${e.id}">
      <span><b>${e.couple_name} · ${e.event_type || 'Etkinlik'}</b><small>${[e.start_time, place(me, e), e.duty].filter(Boolean).join(' · ')}</small></span><em>${short(e.event_date)}</em></a>${gearLink(me, e)}</li>`)}</ul>` : ''}
    ${waiting.length ? h`<p class="stf-h">Onay bekleyen</p>${waiting.map((e) => h`<article class="stf-card">
      <p class="stf-k">${long(e.event_date)}</p><h2 class="stf-t">${e.couple_name} · ${e.event_type || 'Etkinlik'}</h2>
      ${e.claimed_at ? h`<p class="stf-ok">${icon('check')}Bildirdin, stüdyo onayı bekleniyor</p>` : me.can.confirm ? h`<form method="post" action="/personel/cekim/${e.id}/yaptim">${csrfF(me)}<button class="btn btn--primary btn--sm" type="submit">${icon('check')}Çekimi yaptım</button></form>` : h`<p class="stf-m">Stüdyo onayı bekleniyor</p>`}
    </article>`)}` : ''}`;
  return shell(c, ctx, { page: 'cekim', title: `Merhaba ${me.name.split(' ')[0]}`, sub: `${upcoming.length} yaklaşan çekim`, body });
}

function shootPage(c, ctx, { event: e, crew, couple, today }) {
  const { me } = ctx;
  const body = h`<a class="back-link" href="/personel">${icon('left')}Çekimlerim</a>
    ${shootCard(me, e, { today, crew, couple })}
    ${e.done_at || !e.event_date || e.event_date > today ? '' : e.claimed_at ? h`<p class="stf-ok">${icon('check')}Bildirdin, stüdyo onayı bekleniyor</p>` : me.can.confirm ? h`<form method="post" action="/personel/cekim/${e.id}/yaptim">${csrfF(me)}<button class="btn btn--primary btn--block" type="submit">${icon('check')}Çekimi yaptım</button></form>` : ''}
    ${me.can.plan ? planView(couple) : ''}`;
  return shell(c, ctx, { page: 'cekim', title: e.couple_name, sub: e.event_type || 'Etkinlik', body });
}

// Doluluk takvimi
function calendarPage(c, ctx, { ym, sel, today, events, pre }) {
  const { me } = ctx;
  const [y, m] = ym.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (k) => new Date(Date.UTC(y, m - 1 + k, 15)).toISOString().slice(0, 7);
  const on = (d) => [...events.filter((e) => e.event_date === d), ...pre.filter((p) => p.est_date === d)];
  const list = on(sel);
  const loose = pre.filter((p) => p.est_date === ym);
  const cells = Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const body = h`
    <div class="stf-card stf-cal">
      <div class="stf-cal__nav"><a href="/personel/takvim?ay=${shift(-1)}" aria-label="Önceki ay">${icon('left')}</a><b>${AY[m - 1]} ${y}</b><a href="/personel/takvim?ay=${shift(1)}" aria-label="Sonraki ay">${icon('right')}</a></div>
      <div class="stf-grid">${['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'].map((x) => h`<s>${x}</s>`)}${Array.from({ length: lead }, () => h`<i></i>`)}${cells.map((d) => {
        const k = on(d).length;
        return h`<a class="${k > 1 ? 'two' : k ? 'one' : ''}${d === sel ? ' is-sel' : ''}${d === today ? ' is-today' : ''}" href="/personel/takvim?ay=${ym}&g=${d}#gun">${Number(d.slice(8))}</a>`;
      })}</div>
      <p class="stf-lg"><span class="one"></span>1 çekim <span class="two"></span>2+ çekim <span></span>boş</p>
      <form method="get" action="/personel/takvim" class="stf-jump"><label for="stf-d">Tarihe git</label><input id="stf-d" type="date" name="g" data-jump></form>
    </div>
    <p class="stf-h" id="gun">${long(sel)}${list.length ? ` · ${list.length} çekim` : ''}</p>
    ${list.length ? h`<ul class="stf-list">${list.map((e) => (e.est_date ? h`<li><span class="stf-row"><span><b>${e.name} · ${e.event_type || 'Etkinlik'}</b><small>Ön kayıt${me.can.phone && e.phone ? ` · ${displayPhone(e.phone)}` : ''}</small></span><em class="is-pre">Ön kayıt</em></span></li>`
      : h`<li><a href="${me.can.couples ? `/personel/ciftler/${e.couple_id}` : `/personel/cekim/${e.id}`}"><span><b>${e.couple_name} · ${e.event_type || 'Etkinlik'}</b><small>${[e.start_time, place(me, e), me.can.crew ? e.team : ''].filter(Boolean).join(' · ')}</small></span>${icon('right')}</a></li>`))}</ul>`
      : h`<div class="stf-card"><h2 class="stf-t stf-free">${icon('check')}${me.can.all ? 'Bu tarih boş' : 'Bu tarihte çekimin yok'}</h2></div>`}
    ${loose.length ? h`<p class="stf-h">Bu ay, günü belli olmayan ön kayıtlar</p><ul class="stf-list">${loose.map((p) => h`<li><span class="stf-row"><span><b>${p.name}</b><small>${p.event_type || ''} ${p.est_text || ''}</small></span></span></li>`)}</ul>` : ''}
    ${me.can.prebook ? h`<details class="stf-card stf-pre"><summary>${icon('plus')}Ön kayıt al</summary>
      <form method="post" action="/personel/on-kayit">${csrfF(me)}
        <label>Çiftin adı<input name="name" required maxlength="80" placeholder="Ayşe &amp; Mehmet"></label>
        <label>Telefon<input name="phone" type="tel" maxlength="20" placeholder="05xx xxx xx xx"></label>
        <label>Çekim türü<select name="type">${['Düğün', 'Kına', 'Nişan', 'Dış çekim'].map((t) => h`<option>${t}</option>`)}</select></label>
        <label>Tarih<input name="date" type="date" value="${sel}" required></label>
        <label>Not<input name="note" maxlength="200"></label>
        <button class="btn btn--primary" type="submit">Ön kaydı gönder</button>
      </form></details>` : ''}`;
  return shell(c, ctx, { page: 'takvim', title: 'Takvim', sub: me.can.all ? 'Stüdyonun doluluk durumu' : 'Senin çekimlerin', body });
}

function couplesPage(c, ctx, { rows, today }) {
  const body = h`<input class="stf-search" type="search" placeholder="Çift adı ara" data-filter aria-label="Çift adı ara">
    ${rows.length ? h`<ul class="stf-list" data-filter-list>${rows.map((r) => h`<li data-name="${r.name.toLocaleLowerCase('tr-TR')}"><a href="/personel/ciftler/${r.id}"><span><b>${r.name}</b><small>${r.next ? `${r.next.event_type || 'Etkinlik'} · ${short(r.next.event_date)}` : 'Çekimler tamamlandı'}</small></span>${r.delivered ? h`<em class="is-ok">Teslim edildi</em>` : icon('right')}</a></li>`)}</ul>` : empty('Henüz çift yok.')}`;
  return shell(c, ctx, { page: 'cift', title: 'Çiftler', sub: `${rows.length} çift`, body });
}

function couplePage(c, ctx, { couple, events, jobs, today }) {
  const { me } = ctx;
  const body = h`<a class="back-link" href="/personel/ciftler">${icon('left')}Çiftler</a>
    ${me.can.phone && couple.phone ? h`<div class="stf-btns"><a class="btn btn--outline btn--sm" href="tel:+${couple.phone}">${icon('phone')}${displayPhone(couple.phone)}</a><a class="btn btn--outline btn--sm" href="https://wa.me/${couple.phone}" target="_blank" rel="noopener">${icon('whatsapp')}WhatsApp</a></div>` : ''}
    <p class="stf-h">Etkinlikler</p>
    ${events.length ? h`<ul class="stf-list">${events.map((e) => h`<li><span class="stf-row"><span><b>${e.event_type || 'Etkinlik'}</b><small>${[short(e.event_date), e.start_time, place(me, e), e.package, me.can.crew ? e.team : ''].filter(Boolean).join(' · ')}</small></span>
      <em class="${e.event_date && e.event_date < today ? 'is-ok' : ''}">${e.event_date && e.event_date < today ? '✓ Çekildi' : 'Bekliyor'}</em></span></li>`)}</ul>` : empty('Etkinlik yok.')}
    ${jobs.total ? h`<p class="stf-h">İş durumu · ${jobs.doneCount}/${jobs.total}</p><ul class="stf-list">${jobs.groups.flatMap((g) => g.jobs.map((j) => h`<li><span class="stf-row"><span><b>${j.name}</b><small>${g.event.event_type || 'Etkinlik'}</small></span><em class="${j.done ? 'is-ok' : ''}">${j.done ? '✓ Hazır' : 'Hazırlanıyor'}</em></span></li>`))}</ul>` : ''}
    ${me.can.plan ? planView(couple) : ''}`;
  return shell(c, ctx, { page: 'cift', title: couple.name, sub: 'Yalnızca görüntüleme', body });
}

function tasksPage(c, ctx, { tasks, today }) {
  const { me } = ctx;
  const open = tasks.filter((t) => !t.done_at), done = tasks.filter((t) => t.done_at);
  const body = h`
    <p class="stf-h">Bekleyen</p>
    ${open.length ? open.map((t) => h`<article class="stf-card">
      <p class="stf-k${t.due_date < today ? ' is-late' : ''}">Son gün: ${short(t.due_date)}</p><h2 class="stf-t">${t.title}</h2>
      <form method="post" action="/personel/gorevler/${t.id}/tamam">${csrfF(me)}<button class="btn btn--primary btn--sm" type="submit">${icon('check')}Tamamladım</button></form>
    </article>`) : empty('Bekleyen görevin yok.')}
    ${done.length ? h`<p class="stf-h">Tamamlanan</p><ul class="stf-list">${done.map((t) => h`<li><span class="stf-row"><span><b>${t.title}</b></span><em class="is-ok">✓ ${short(String(t.done_at).slice(0, 10))}</em></span></li>`)}</ul>` : ''}`;
  return shell(c, ctx, { page: 'gorev', title: 'Görevlerim', body });
}

const FLASH = { istendi: 'Hazırlanacak', kontrol: 'Stüdyo kontrolünde', cift: 'Çiftin onayında', teslim: 'Teslim edildi' };

function flashListPage(c, ctx, { jobs }) {
  const body = jobs.length ? h`<ul class="stf-list">${jobs.map((j) => { const it = P.itemsOf(j); return h`<li><a href="/personel/teslim/${j.id}"><span><b>${j.couple_name}</b><small>${it.filter((x) => x.done).length}/${it.length} atıldı</small></span><em class="${j.status === 'teslim' ? 'is-ok' : j.status === 'istendi' ? 'is-pre' : ''}">${FLASH[j.status]}</em></a></li>`; })}</ul>` : empty('Hazırlaman istenen flash bellek yok.');
  return shell(c, ctx, { page: 'teslim', title: 'Teslim', sub: 'Flash bellek hazırlığı', body });
}

function flashPage(c, ctx, { job }) {
  const { me } = ctx;
  const items = P.itemsOf(job);
  const n = items.filter((x) => x.done).length;
  const edit = job.status === 'istendi';
  const body = h`<a class="back-link" href="/personel/teslim">${icon('left')}Teslim</a>
    ${job.note && edit ? h`<p class="stf-note">${icon('alert')}${job.note}</p>` : ''}
    <p class="stf-h">Flash belleğin içine atılanlar</p>
    <ul class="stf-checks">${items.map((x, i) => h`<li>${edit ? h`<form method="post" action="/personel/teslim/${job.id}/isaret">${csrfF(me)}<input type="hidden" name="i" value="${i}">
        <button type="submit" class="stf-check${x.done ? ' on' : ''}" aria-pressed="${x.done}"><span><b>${x.label}</b><small>${x.sub}</small></span><i>${x.done ? icon('check') : ''}</i></button></form>`
      : h`<span class="stf-check${x.done ? ' on' : ''}"><span><b>${x.label}</b><small>${x.sub}</small></span><i>${x.done ? icon('check') : ''}</i></span>`}</li>`)}</ul>
    <div class="stf-card"><p class="stf-m"><b>${n} / ${items.length}</b>&nbsp;hazır</p>
      ${edit ? h`<form method="post" action="/personel/teslim/${job.id}/gonder">${csrfF(me)}<button class="btn btn--primary" type="submit"${n === items.length ? '' : raw(' disabled')}>Hazırladım, kontrole gönder</button></form>` : h`<p class="stf-ok">${icon('check')}${FLASH[job.status]}</p>`}
    </div>`;
  return shell(c, ctx, { page: 'teslim', title: job.couple_name, sub: 'Flash bellek', body });
}

function earningsPage(c, ctx, { acc, year, today }) {
  const rows = acc.rows.filter((r) => r.done && r.event_date.startsWith(String(year))).sort((a, b) => b.event_date.localeCompare(a.event_date));
  const body = h`
    <div class="stf-sum"><div><small>Alacağım</small><b>${tl(Math.max(0, acc.balance))}</b></div><div><small>Aldığım</small><b>${tl(acc.paid)}</b></div></div>
    ${acc.balance > 0 && acc.owed.length ? h`<p class="stf-h">Alacağım çekimler</p><ul class="stf-list">${acc.owed.map((r) => h`<li><span class="stf-row"><span><b>${r.couple_name} · ${r.event_type || 'Etkinlik'}</b><small>${short(r.event_date)}${r.partial ? ' · kısmen ödendi' : ''}</small></span><em>${tl(r.left)}</em></span></li>`)}</ul>` : ''}
    <p class="stf-h">Ödemeler</p>
    ${acc.payments.length ? h`<ul class="stf-list">${[...acc.payments].sort((a, b) => b.paid_on.localeCompare(a.paid_on)).map((p) => h`<li><span class="stf-row"><span><b>${p.method || 'Ödeme'}</b><small>${short(p.paid_on)}</small></span><em>${tl(p.amount)}</em></span></li>`)}</ul>` : empty('Henüz ödeme kaydı yok.')}
    <p class="stf-h">${year} çekimlerim</p>
    ${rows.length ? h`<ul class="stf-list">${rows.map((r) => h`<li><span class="stf-row"><span><b>${r.couple_name} · ${r.event_type || 'Etkinlik'}</b><small>${short(r.event_date)}</small></span><em>${tl(r.amount)}</em></span></li>`)}</ul>` : empty('Bu yıl onaylanmış çekim yok.')}`;
  return shell(c, ctx, { page: 'hak', title: 'Hakedişim', body });
}

function loginFail(c) {
  return publicLayout(c, { title: 'Personel girişi', description: 'Personel paneli', body: h`<section class="section"><div class="container"><h1 class="page-title">Personel girişi</h1><p class="page-lead">Panele, stüdyonun WhatsApp’tan gönderdiği bağlantıyla girilir. Bağlantınız çalışmıyorsa stüdyodan yenisini isteyin.</p></div></section>` });
}

module.exports = { gearPage, shootsPage, shootPage, calendarPage, couplesPage, couplePage, tasksPage, flashListPage, flashPage, earningsPage, loginFail, FLASH };
