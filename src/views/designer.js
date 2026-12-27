'use strict';
// Albüm tasarımcısı sayfası (iskelet; çalışma alanını public/js/designer.js kurar).
const { h } = require('./html');
const { panelLayout, icon } = require('./components');
const admin = require('./admin');

const num = (id, label, value, attrs = {}) => h`<div class="field"><label for="${id}">${label}</label><input id="${id}" type="number" inputmode="decimal" value="${value}" step="${attrs.step || 1}" min="${attrs.min ?? 0}" data-cfg></div>`;

function designerPage(c, { selected: couple = null, project = null, couples = [], csrf, demoAdmin }) {
  let choice = null;
  try { choice = couple && couple.album_choice ? JSON.parse(couple.album_choice) : null; } catch { choice = null; }
  const base = couple ? `/admin/ciftler/${couple.id}` : project ? `/admin/projeler/${project.id}` : '';
  const body = h`
  <div class="container dz" data-designer data-base="${base}" data-kind="${project ? 'proje' : 'cift'}">
    <div class="dz-head">
      <div>
        <h1 class="page-title">Albüm</h1>
        <p class="muted dz-sub">${couple ? h`<a href="${base}#album">${couple.name} sayfasına git ${icon('right')}</a>` : 'Bağımsız albüm projesi · otomatik kaydedilir'}</p>
      </div>
      <div class="dz-head__act">
        <span class="dz-save muted" data-save aria-live="polite"></span>
        <span class="dz-hist" role="group" aria-label="Geçmiş"><button type="button" class="btn btn--outline btn--sm dz-hist__b" data-undo disabled title="Geri al (⌘Z / Ctrl+Z)" aria-label="Geri al">${icon('undo')}<span>Geri al</span></button><button type="button" class="btn btn--outline btn--sm dz-hist__b" data-redo disabled title="Yinele (⇧⌘Z / Ctrl+Y)" aria-label="Yinele">${icon('redo')}</button></span>
        ${couple ? h`<a class="btn btn--text btn--sm" href="/admin/photoshop">Photoshop bağlantısı</a>` : ''}
        <button type="button" class="btn btn--outline btn--sm" data-toggle-settings aria-expanded="false" aria-controls="dz-settings">${icon('settings')}Ayarlar</button>
        <button type="button" class="btn btn--primary btn--sm" data-auto>${icon('sparkle')}Otomatik diz</button>
      </div>
    </div>

    <div class="dz-album">
      <div><span class="dz-album__name" data-pname>${couple ? couple.name : project.name}</span>${project ? h`<span class="dz-album__tag">Bağımsız</span>` : couple.ref_no ? h`<span class="dz-album__tag">${couple.ref_no}</span>` : ''}
        ${couple ? h`<div class="dz-album__choice">${choice && choice.model ? h`${icon('book')}<span>Çiftin seçimi: <b>${[choice.model, choice.renk, choice.boy].filter(Boolean).join(' · ')}</b>${choice.isim ? ` · kapak: ${choice.isim}${choice.tarih ? ` ${choice.tarih}` : ''}` : ''}</span><a href="/admin/album/onizle?cift=${couple.id}">${icon('camera')}Masamda gör</a>` : h`<span class="muted">Çift henüz katalogdan model seçmedi.</span>`}</div>` : ''}</div>
      <div class="dz-album__act">
        <div class="dz-set" data-set hidden>
          <button type="button" data-set-btn="secim">Albüm seçimi <span data-n="secim"></span></button>
          <button type="button" data-set-btn="duzenli">Tüm düzenlenmiş <span data-n="duzenli"></span></button>
        </div>
        ${project ? h`<label class="btn btn--outline btn--sm dz-files">${icon('upload')}Fotoğraf ekle<input type="file" accept="image/jpeg,image/png,image/webp" multiple data-files></label>
        <button type="button" class="btn btn--outline btn--sm" data-link>Bir çifte bağla</button>
        <button type="button" class="btn btn--text btn--sm" data-rename>Adı değiştir</button>
        <form method="post" action="${base}/sil" data-del><input type="hidden" name="csrf" value="${csrf}"><button type="submit" class="btn btn--text btn--sm">Projeyi sil</button></form>` : ''}
        <a class="btn btn--outline btn--sm" href="/admin/album">${icon('left')}Albümler</a>
      </div>
    </div>

    ${project ? h`<dialog class="al-dlg dz-link" data-link-dlg aria-labelledby="dz-link-t"><div class="al-dlg__in">
      <h2 id="dz-link-t">Bir çifte bağla</h2>
      <p class="muted">Albüm, seçtiğiniz çiftin albümüne taşınır. Projedeki fotoğraflar çiftin yüklü fotoğraflarıyla dosya adından eşleştirilir (ör. DSC04412). Hepsi eşleşirse proje listeden kalkar; eşleşmeyen olursa proje yerinde kalır.</p>
      <label class="al-lbl" for="dz-link-q">Çift</label>
      <input id="dz-link-q" class="al-in" type="search" placeholder="Çift adı ya da referans no" data-link-q autocomplete="off">
      <div class="al-starters dz-link__list" data-link-list>${couples.map((k) => h`<button type="button" class="al-starter" data-cid="${k.id}" data-q="${`${k.name} ${k.ref}`.toLocaleLowerCase('tr-TR')}"><span>${k.name}</span><span class="muted">${k.ref || ''}</span></button>`)}</div>
      <p class="al-err" data-link-err role="alert" hidden></p>
      <div class="al-foot"><button type="button" class="btn btn--outline" data-link-close>Vazgeç</button><button type="button" class="btn btn--primary" data-link-go disabled>Bağla</button></div>
    </div></dialog>` : ''}

    <dialog class="al-dlg dz-diz" data-diz aria-labelledby="dz-diz-t"><div class="al-dlg__in">
      <h2 id="dz-diz-t">Otomatik diz</h2>
      <p class="dz-diz__sum"><span><b data-diz-n></b>fotoğraf</span>${icon('right')}<span class="dz-diz__l"><button type="button" data-diz-less aria-label="Yaprak azalt">−</button><span><b data-diz-l></b>yaprak</span><button type="button" data-diz-more aria-label="Yaprak ekle">+</button></span></p>
      <p class="dz-diz__per">Yaprak başına <b data-diz-leaf></b>, sayfa başına <b data-diz-page></b> fotoğraf</p>
      <p class="muted" data-diz-note aria-live="polite"></p>
      <label class="check" data-diz-outrow hidden><input type="checkbox" data-diz-out checked><span>“Kenarda” bekleyen <span data-diz-outn></span> fotoğrafı da diz</span></label>
      <p class="dz-diz__warn" data-diz-warn hidden>Şu anki yerleşim ve kadrajlar yeniden yapılır. “Geri al” ile dönebilirsiniz.</p>
      <div class="al-foot"><button type="button" class="btn btn--outline" data-diz-close>Vazgeç</button><button type="button" class="btn btn--primary" data-diz-go>${icon('sparkle')}Diz</button></div>
    </div></dialog>

    <section class="dz-settings" id="dz-settings" hidden>
      <div class="dz-settings__grid">
        ${num('pw', 'Sayfa genişliği (cm)', 30, { step: 0.5, min: 10 })}
        ${num('ph', 'Sayfa yüksekliği (cm)', 30, { step: 0.5, min: 10 })}
        ${num('leaves', 'Yaprak sayısı (otomatik diz)', 10, { min: 1 })}
        <div class="field"><label for="perPage">Yaprak başına fotoğraf</label><select id="perPage" data-cfg><option value="mix">Fotoğraf sayısına göre</option><option value="3">3</option><option value="4">4</option></select></div>
        ${num('gapPx', 'Fotoğraf arası (px, 300 DPI)', 30)}
        ${num('cut', 'Kesme / taşma payı (mm)', 5)}
        ${num('safe', 'Güvenli alan (mm)', 15)}
        ${num('foldM', 'Katlama payı (mm)', 10)}
        <div class="field"><label for="sortMode">Otomatik sıralama</label><select id="sortMode" data-cfg><option value="time">Çekim saatine göre</option><option value="name">Dosya adına göre</option><option value="color">Renk ve tona göre</option></select></div>
        <div class="field"><label for="dpi">Dışa aktarma</label><select id="dpi" data-cfg><option value="150">150 DPI</option><option value="200">200 DPI</option><option value="250">250 DPI</option><option value="300" selected>300 DPI</option></select></div>
      </div>
      <label class="check dz-bleed"><input type="checkbox" id="fullBleed" data-cfg><span>Kenara kadar doldur (taşma payıyla)</span></label>
      <p class="muted dz-note">Güvenli alan ve katlama payı varsayılandır; baskı firmasının önerisine göre değiştirin.</p>
      <div class="dz-def">
        <div><p class="dz-def__t">Stüdyo varsayılanı <span class="dz-def__st" data-def-state></span></p>
          <p class="muted">Yeni açılan her albüm bu ayarlarla başlar. Ölçü ve yaprak sayısı, çiftin siparişinde yazıyorsa oradan gelir.</p></div>
        <div class="dz-def__a"><button type="button" class="btn btn--primary btn--sm" data-def-save>Bu ayarları varsayılan yap</button><button type="button" class="btn btn--outline btn--sm" data-def-reset hidden>Varsayılana dön</button></div>
      </div>
    </section>

    <section class="dz-tpl" aria-label="Şablonlar">
      <div class="dz-tpl__head"><span data-tpl-head></span><span class="muted" data-tpl-count></span></div>
      <div class="dz-tpl__row"><span class="dz-tpl__lbl">Tam uyan</span><div class="dz-tpl__list" data-tpl-exact></div></div>
      <div class="dz-tpl__row"><span class="dz-tpl__lbl">Yakın</span><div class="dz-tpl__list" data-tpl-near></div></div>
    </section>

    <section class="dz-stage" aria-label="Yaprak">
      <div class="dz-note" data-note hidden></div>
      <div class="dz-canvas" data-wrap>
        <div class="dz-peek dz-peek--prev" data-peek="-1"></div>
        <div class="dz-spread" data-spread></div>
        <div class="dz-peek dz-peek--next" data-peek="1"></div>
      </div>
      <div class="dz-nav">
        <button type="button" class="dz-ic" data-go="-1" aria-label="Önceki yaprak">${icon('left')}</button>
        <strong data-sheet-label></strong>
        <button type="button" class="dz-ic" data-go="1" aria-label="Sonraki yaprak">${icon('right')}</button>
      </div>
      <div class="dz-tools">
        <button type="button" class="dz-tool" data-variant>${icon('grid')}Düzeni değiştir</button>
        <button type="button" class="dz-tool" data-select-all aria-pressed="false" title="Kısayol: ⌘A">${icon('check')}<span>Tümünü seç</span></button>
        <div class="dz-gapctl"><label for="dz-gap">Boşluk</label><input id="dz-gap" type="range" min="0" max="120" step="2" value="30" data-gap><output data-gap-out>30 px</output>
          <span class="dz-gapseg"><button type="button" data-gap-scope="leaf" aria-pressed="true">Bu yaprak</button><button type="button" data-gap-scope="all" aria-pressed="false">Tüm albüm</button></span></div>
        <button type="button" class="dz-tool dz-tool--side" data-out-jump hidden>${icon('image')}<span data-out-count></span></button>
        <button type="button" class="dz-tool" data-crop aria-pressed="false">${icon('move')}Kadraj</button>
        <div class="dz-crop" data-crop-panel hidden>
          <span class="dz-crop__lbl muted" data-crop-label></span>
          <label class="dz-zoom"><span class="sr-only">Yakınlık</span><input type="range" min="0.3" max="3" step="0.05" value="1" data-zoom></label>
          <div class="dz-pad">
            <button type="button" class="dz-ic" data-nudge="0,-1" aria-label="Yukarı">${icon('up')}</button>
            <button type="button" class="dz-ic" data-nudge="-1,0" aria-label="Sola">${icon('left')}</button>
            <button type="button" class="dz-ic" data-nudge="1,0" aria-label="Sağa">${icon('right')}</button>
            <button type="button" class="dz-ic" data-nudge="0,1" aria-label="Aşağı">${icon('down')}</button>
          </div>
          <button type="button" class="dz-tool" data-fit>Tam sığdır</button>
          <button type="button" class="dz-tool" data-replace title="Tasarım değişmeden bu çerçeveye başka kare koyar (sağ tık › Değiştir)">${icon('copy')}Değiştir</button>
          ${couple ? h`<button type="button" class="dz-tool dz-tool--ps" data-ps title="Kısayol: E"><i>Ps</i>Photoshop'ta düzenle <kbd>E</kbd></button>` : ''}
          <button type="button" class="dz-tool dz-tool--out" data-remove title="Fotoğraf silinmez; şeridin sonundaki “Kenarda” kutusunda bekler">${icon('down')}Kenara al</button>
        </div>
      </div>
      <div class="dz-versions" data-versions hidden></div>
    </section>

    <section class="dz-tl" aria-label="Hikâye şeridi">
      <div class="dz-tl__head"><span><strong>Hikâye şeridi</strong> <span class="muted" data-sort-label></span></span><span class="dz-tl__right"><span class="muted dz-tl__hint">İki fotoğrafın arasına dokunun: yeni yaprak başlar · çizgiye dokunun: yapraklar birleşir</span><button type="button" class="dz-tool dz-tool--sm" data-pool-toggle hidden aria-expanded="false">${icon('plus')}Seçim dışından ekle</button></span></div>
      <div class="dz-pool" data-pool hidden><p class="muted">Çiftin seçmediği fotoğraflar. Dokunduğunuz fotoğraf açık yaprağa eklenir; yerleşim bozulmaz.</p><div class="dz-pool__grid" data-pool-grid></div></div>
      <div class="dz-strip" data-strip></div>
    </section>

    <div class="dz-foot">
      <p class="muted" data-status>Yükleniyor…</p>
      <div class="dz-foot__act">
        <button type="button" class="btn btn--outline" data-export="one">${icon('download')}Bu yaprağı kaydet</button>
        <button type="button" class="btn btn--outline" data-export="all">${icon('download')}Tümünü klasöre kaydet</button>
        ${couple ? h`<button type="button" class="btn btn--primary" data-send>${icon('send')}Çiftin albüm onayına aktar</button>` : ''}
      </div>
    </div>
  </div>`;
  return panelLayout(c, { title: `Albüm · ${couple ? couple.name : project.name}`, csrf, nav: admin.adminNav('album', csrf, demoAdmin), home: '/admin', tabs: admin.adminTabs('list', demoAdmin), body, scripts: ['/js/diz.js?v=1', '/js/designer.js?v=31'] });
}

module.exports = { designerPage };
