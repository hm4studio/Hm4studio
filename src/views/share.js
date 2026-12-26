'use strict';
// Aile galerisi: misafirin gördüğü sayfa (şifre + galeri) ve çiftin paylaşım ayarları
const { h, raw, head, icon, demoBanner } = require('./components');
const { formatDate } = require('./panel');

const ver = (p) => `${p.rev || 0}.${String(p.file_key || '').slice(0, 8)}`;
const foot = (c) => h`<footer class="gst-ft">
  <b>HM4 STUDIO</b>
  <span>Ankara &amp; Kastamonu düğün fotoğrafçısı</span>
  <a href="/">Sizin düğününüz için de buradayız ${icon('right')}</a>
</footer>`;
const page = (title, body, cls = '') => `${head({ title, bodyClass: `gst-body${cls}` })}
${demoBanner()}
${body}
<script src="/js/misafir.js?v=1" defer></script>
</body>
</html>`;

function metaLine(events) {
  const first = events.map((e) => e.event_date).filter(Boolean).sort();
  return first.length ? formatDate(first[first.length - 1]) : '';
}

// Şifre ekranı
function pinPage(c, { couple, cover, events, token, error = '', closed = false }) {
  const bg = cover ? `/aile/${token}/k` : '';
  return page(`${couple.name} — ${c.brand.name}`, h`
<main class="gst-pin"${bg ? raw(` data-bg="${bg}"`) : ''}>
  <p class="gst-logo">HM4 STUDIO</p>
  <h1 class="gst-name">${couple.name}</h1>
  ${metaLine(events) ? h`<p class="gst-date">${metaLine(events)}</p>` : ''}
  ${closed ? h`<p class="gst-msg">Bu galeri şu anda paylaşıma kapalı.</p>` : h`
  <form method="post" action="/aile/${token}" class="gst-form">
    <label class="sr-only" for="gpin">Şifre</label>
    <input id="gpin" name="pin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="• • • •" required autofocus>
    ${error ? h`<p class="gst-err" role="alert">${error}</p>` : ''}
    <button type="submit" class="gst-go">Fotoğrafları aç</button>
  </form>
  <p class="gst-hint">Şifreyi ${couple.name} çiftinden alabilirsiniz.</p>`}
</main>`, ' gst-body--pin');
}

// Galeri
function galleryPage(c, { couple, cover, events, token, photos, videos, canDl }) {
  const base = `/aile/${token}`;
  const date = metaLine(events);
  return page(`${couple.name} — ${c.brand.name}`, h`
<header class="gst-hero"${cover ? raw(` data-bg="${base}/k"`) : ''}>
  <p class="gst-logo">HM4 STUDIO</p>
  <div class="gst-hero__t">
    ${date ? h`<p class="gst-date">${date}</p>` : ''}
    <h1 class="gst-name">${couple.name}</h1>
    <p class="gst-sub">Bu özel günü sizinle paylaşıyoruz ♡</p>
  </div>
</header>
<main class="gst-main">
  ${photos.length && videos.length ? h`<nav class="gst-tabs" aria-label="Bölümler">
    <a href="#foto">Fotoğraflar <span>${photos.length}</span></a>
    <a href="#video">Video <span>${videos.length}</span></a>
  </nav>` : ''}
  ${videos.length ? h`<section id="video" class="gst-vids" aria-label="Videolar">${videos.map((v) => h`
    <figure class="gst-vid">
      <video src="${base}/v/${v.id}" controls playsinline preload="metadata"${canDl ? '' : raw(' controlslist="nodownload"')}></video>
      <figcaption><span>${v.title || v.kind}</span>${canDl ? h`<a href="${base}/v/${v.id}?indir=1" download>${icon('download')}İndir</a>` : ''}</figcaption>
    </figure>`)}</section>` : ''}
  ${photos.length ? h`<section id="foto" aria-label="Fotoğraflar">
    <div class="gst-bar"><span>${photos.length} fotoğraf</span>${canDl ? h`<a class="gst-dl" href="${base}/indir" download>${icon('download')}Tümünü indir</a>` : ''}</div>
    <ul class="gst-grid" data-gst-grid${canDl ? raw(' data-dl') : ''}>${photos.map((p, i) => h`
      <li><a href="${base}/m/${p.id}/display?v=${ver(p)}" data-i="${i}" data-id="${p.id}"><img src="${base}/m/${p.id}/thumb?v=${ver(p)}" alt="" loading="lazy" decoding="async"${p.w && p.h ? raw(` width="${p.w}" height="${p.h}"`) : ''}></a></li>`)}
    </ul>
  </section>` : ''}
  ${!photos.length && !videos.length ? h`<p class="gst-empty">Fotoğraflar hazırlandığında burada görünecek.</p>` : ''}
</main>
${foot(c)}
<div class="gst-lb" data-gst-lb hidden role="dialog" aria-modal="true" aria-label="Fotoğraf">
  <div class="gst-lb__top"><span data-gst-n></span><button type="button" data-gst-close aria-label="Kapat">${icon('close')}</button></div>
  <button type="button" class="gst-lb__nav gst-lb__prev" data-gst-prev aria-label="Önceki">${icon('left')}</button>
  <img alt="" data-gst-img>
  <button type="button" class="gst-lb__nav gst-lb__next" data-gst-next aria-label="Sonraki">${icon('right')}</button>
  ${canDl ? h`<a class="gst-lb__dl" data-gst-dl href="#" download>${icon('download')}Bu fotoğrafı indir</a>` : ''}
</div>`);
}

// Çiftin paylaşım sayfası
function couplePage(c, { couple, share, url, counts, nodl, csrf, flash: f }) {
  const { coupleShell } = require('./panel');
  const wa = `https://wa.me/?text=${encodeURIComponent(`Düğün fotoğraflarımızı sizinle paylaşıyoruz ♡\n${url}\nŞifre: ${share.pin}`)}`;
  const last = share.last_view ? new Date(`${share.last_view.replace(' ', 'T')}Z`).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  const chk = (name, on, label, sub) => h`<label class="shr-opt"><span><strong>${label}</strong>${sub ? h`<small>${sub}</small>` : ''}</span><input type="checkbox" name="${name}" value="1"${on ? raw(' checked') : ''}></label>`;
  const body = h`
  <section class="panel-section cpage shr" aria-labelledby="shr-t">
    <div class="panel-section__head">
      <h1 class="panel-section__title" id="shr-t">Ailenizle paylaşın</h1>
      <p class="muted">Bu link ve şifreyle aileniz ve arkadaşlarınız düzenlenmiş fotoğraflarınızı ve videonuzu görebilir. Paneliniz, ödeme ve seçim bilgileriniz görünmez.</p>
    </div>
    ${share.blocked ? h`<p class="shr-off">${icon('lock')}Paylaşım stüdyo tarafından kapatıldı. Bilgi için bize yazın.</p>` : h`
    <div class="shr-card${share.active ? '' : ' is-off'}">
      <p class="shr-k">Paylaşım linki</p>
      <p class="shr-url" data-shr-url>${url}</p>
      <p class="shr-k">Şifre</p>
      <p class="shr-pin">${share.pin}</p>
      <div class="shr-btns">
        <a class="btn btn--primary" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')}WhatsApp'tan gönder</a>
        <button type="button" class="btn btn--outline" data-shr-copy="${`${url}\nŞifre: ${share.pin}`}">${icon('copy')}Kopyala</button>
      </div>
      <p class="shr-stat">${share.views ? `${share.views} kez açıldı${last ? ` · son ${last}` : ''}` : 'Henüz açılmadı'}</p>
    </div>
    <form method="post" action="/panel/paylas" class="shr-form">
      <input type="hidden" name="csrf" value="${csrf}">
      ${chk('active', share.active, 'Paylaşım açık', 'Kapatırsanız link çalışmaz; istediğiniz zaman yeniden açabilirsiniz.')}
      ${chk('photos', share.photos, `Fotoğraflar (${counts.photos})`, '')}
      ${chk('videos', share.videos, `Video (${counts.videos})`, '')}
      ${nodl ? '' : chk('allowDl', share.allow_dl, 'İndirmeye izin ver', 'Kapatırsanız misafirler yalnızca bakabilir.')}
      <button class="btn btn--primary" type="submit">Kaydet</button>
    </form>
    <form method="post" action="/panel/paylas/yenile" class="shr-renew" data-confirm="Yeni link ve şifre oluşturulsun mu? Eski link çalışmaz olur.">
      <input type="hidden" name="csrf" value="${csrf}">
      <button class="btn btn--text btn--sm" type="submit">${icon('refresh')}Linki ve şifreyi yenile</button>
    </form>`}
  </section>`;
  return coupleShell(c, { couple, page: 'durum', csrf, flash: f, body, scripts: ['/js/kontrol.js?v=1', '/js/panel.js?v=10', '/js/misafir.js?v=1'] });
}

module.exports = { pinPage, galleryPage, couplePage };
