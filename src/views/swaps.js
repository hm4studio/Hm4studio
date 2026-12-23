'use strict';
// Kare değişimi: çiftin "yeni kare seçin" ekranı, ana sayfa kartı ve fotoğrafçının Özet kutusu
const { h, raw } = require('./html');
const { icon } = require('./components');

const v = (p) => `?v=${p.rev || 0}.${String(p.file_key || '').slice(0, 8)}`;
const thumb = (p) => `/m/${p.id}/thumb${v(p)}`;
const disp = (p) => `/m/${p.id}/display${v(p)}`;

function couplePage(c, { couple, swap, old, near, index, total, csrf }) {
  const { coupleShell } = require('./panel');
  const body = h`
  <div class="container sw" data-sw>
    <a class="back-link" href="/panel">${icon('left')}Ana sayfa</a>
    <p class="sw-step">${total > 1 ? `${index} / ${total}` : ''}</p>
    <h1 class="page-title">Yeni kare seçin</h1>
    <p class="muted sw-lead">Bu karenin yerine benzerlerinden birini seçin; albümünüzde aynı yere geçecek.</p>
    <div class="sw-old">
      <a href="${disp(old)}" data-lb data-caption="${old.original_name || ''}"><img src="${thumb(old)}" alt="Değiştirilecek kare"></a>
      <div><b>${swap.reason}</b>${swap.note ? h`<p>“${swap.note}”</p>` : ''}</div>
    </div>
    <form method="post" action="/panel/degistir/${swap.id}" data-sw-form>
      <input type="hidden" name="csrf" value="${csrf}">
      <h2 class="sw-h">Aynı anın diğer kareleri</h2>
      ${near.length ? h`<ul class="sw-g" role="radiogroup" aria-label="Benzer kareler">${near.map((p) => h`
        <li><label class="sw-pick"><input type="radio" name="photo" value="${p.id}" required>
          <img src="${thumb(p)}" alt="${p.original_name || 'Fotoğraf'}" loading="lazy"><span class="sw-heart" aria-hidden="true">${icon('heart')}</span></label>
          <a class="sw-zoom" href="${disp(p)}" data-lb data-caption="${p.original_name || ''}" aria-label="Büyüt">${icon('search')}</a></li>`)}</ul>`
      : h`<p class="muted">Bu karenin yakınında seçilebilecek başka kare yok. Tüm fotoğraflarınızdan birini seçebilirsiniz.</p>`}
      <p class="sw-all"><a href="/panel/fotograflar">Tüm fotoğraflara bak</a> <span class="muted">· oradan kalple seçtiğiniz kare de bunun yerine geçer</span></p>
      <div class="sw-bar"><span data-sw-count>Bir kare seçin</span><button class="btn btn--gold" type="submit" disabled data-sw-go>Değiştir ›</button></div>
    </form>
  </div>`;
  return coupleShell(c, { couple, page: 'fotograflar', csrf, body, scripts: ['/js/degisim.js?v=1'] });
}

// Çiftin ana sayfasındaki kart (bekleyen değişim varken)
function homeCard(pending) {
  if (!pending.length) return '';
  return h`<a class="swc" href="/panel/degistir/${pending[0].id}">
    <span class="swc__k">Fotoğrafçınızdan rica</span>
    <span class="swc__t">${pending.length} kare için yeni seçim yapın</span>
    <span class="swc__p">Seçtiğiniz bazı kareler baskıya uygun değil. Yanlarındaki benzer karelerden birini seçmeniz yeterli.</span>
    <span class="swc__th">${pending.slice(0, 4).map((s) => h`<span><img src="/m/${s.old_photo_id}/thumb?v=${s.old_rev || 0}.${String(s.old_key || '').slice(0, 8)}" alt=""><em>${s.reason.split(' /')[0]}</em></span>`)}</span>
    <span class="swc__b">Yeni kareleri seç ›</span>
  </a>`;
}

// Fotoğrafçı: Özet'te değişim durumu
function adminBox(couple, swaps, csrf) {
  if (!swaps.length) return '';
  const wait = swaps.filter((s) => !s.new_photo_id), done = swaps.filter((s) => s.new_photo_id);
  return h`<section class="panel-section swa" id="degisim" aria-labelledby="swa-t">
    <div class="panel-section__head"><h2 class="panel-section__title" id="swa-t">Kare değişimi ${wait.length ? h`<span class="swa__n">${wait.length} bekliyor</span>` : h`<span class="swa__n is-ok">${done.length} yeni kare</span>`}</h2>
      ${done.length ? h`<div class="swa__acts"><a class="btn btn--outline btn--sm" href="/admin/ciftler/${couple.id}/yeni-kareler.zip">${icon('download')}Sadece yenileri indir</a><a class="btn btn--outline btn--sm" href="/admin/ciftler/${couple.id}/arw?yeni=1">ARW bul (yeniler)</a>
        <form method="post" action="/admin/ciftler/${couple.id}/degisim/islendi" class="inline-form">${raw(`<input type="hidden" name="csrf" value="${csrf}">`)}<button class="btn btn--primary btn--sm" type="submit">${icon('check')}Tamam, işlendi</button></form></div>` : ''}</div>
    <ul class="swa__l">${swaps.map((s) => h`<li class="${s.new_photo_id ? 'is-done' : ''}">
      <span class="swa__ph"><img src="/m/${s.old_photo_id}/thumb?v=${s.old_rev || 0}.${String(s.old_key || '').slice(0, 8)}" alt="Eski kare"><em>${s.old_name || ''}</em></span>
      <span class="swa__arrow" aria-hidden="true">→</span>
      ${s.new_photo_id ? h`<span class="swa__ph is-new"><img src="/m/${s.new_photo_id}/thumb?v=${s.new_rev || 0}.${String(s.new_key || '').slice(0, 8)}" alt="Yeni kare"><em>${s.new_name || ''}</em></span>`
      : h`<span class="swa__wait">${icon('clock')}Çiftin seçimi bekleniyor</span>`}
      <span class="swa__why"><b>${s.reason}</b>${s.note ? ` · ${s.note}` : ''}</span>
      ${s.new_photo_id ? '' : h`<form method="post" action="/admin/ciftler/${couple.id}/degisim/${s.id}/iptal" class="inline-form">${raw(`<input type="hidden" name="csrf" value="${csrf}">`)}<button class="btn btn--text btn--sm" type="submit">İsteği geri al</button></form>`}
    </li>`)}</ul>
  </section>`;
}

module.exports = { couplePage, homeCard, adminBox };
