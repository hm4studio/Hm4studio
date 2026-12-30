'use strict';
// Albümler ekranı: bütün albüm işleri (çiftlerin albümleri ve bağımsız projeler) kart kart; yarım kalan işe dokununca kaldığı yerden açılır.
const { h } = require('./html');
const { panelLayout, icon } = require('./components');
const admin = require('./admin');

// Üç sekme: üzerinde çalışılanlar · onaylanıp baskı sürecinde olanlar · müşteriye teslim edilenler
const TABS = [['is', 'Çalışılan'], ['baski', 'Onaylanan'], ['bitti', 'Teslim edilen']];
const tabOf = (st) => (st === 'tamam' ? 'bitti' : ['ok', 'baski', 'geldi'].includes(st) ? 'baski' : 'is');
const FILTERS = [
  ['is', 'duz', 'Düzeltme istendi'], ['is', 'yarim', 'Yarım'], ['is', 'onay', 'Çift onayında'], ['is', 'yok', 'Başlanmadı'], ['is', 'proje', 'Bağımsız'],
  ['baski', 'ok', 'Baskıya hazır'], ['baski', 'baski', 'Baskıda'], ['baski', 'geldi', 'Albüm geldi'],
];
const SIZES = ['30x30', '25x35', '35x25', '30x40', '40x30', '20x30', '30x20', '25x25'];

// "bugün 13:40" · "dün" · "28 Kas"
function when(sqlUtc) {
  if (!sqlUtc) return '';
  const d = new Date(`${String(sqlUtc).replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  const tz = { timeZone: 'Europe/Istanbul' };
  const day = (x) => x.toLocaleDateString('en-CA', tz);
  const now = new Date();
  if (day(d) === day(now)) return `bugün ${d.toLocaleTimeString('tr-TR', { ...tz, hour: '2-digit', minute: '2-digit' })}`;
  if (day(d) === day(new Date(now.getTime() - 864e5))) return 'dün';
  return d.toLocaleDateString('tr-TR', { ...tz, day: 'numeric', month: 'short' });
}

function card(it) {
  const meta = [it.ref, it.size ? it.size.replace('x', '×') : '', it.leaves ? `${it.leaves} yaprak` : it.kind === 'proje' ? `${it.photos} fotoğraf` : ''].filter(Boolean).join(' · ');
  const pct = it.st === 'yarim' && it.planned ? Math.min(100, Math.round((it.leaves / it.planned) * 100)) : 0;
  const search = `${it.name} ${it.ref}`.toLocaleLowerCase('tr-TR');
  return h`<a class="al-card" href="${it.href}" data-st="${it.st}" data-tab="${tabOf(it.st)}" data-id="${it.kind === 'cift' ? it.id : ''}" data-kind="${it.kind}" data-q="${search}" data-at="${it.at}" data-title="${it.name}">
    ${it.cover.length ? h`<span class="al-cover">${it.cover.map((u) => h`<img src="${u}" alt="" loading="lazy" decoding="async">`)}</span>`
    : h`<span class="al-cover al-cover--empty">${it.st === 'yok' ? 'Henüz yaprak yok · başlamak için dokunun' : 'Kapak yok'}</span>`}
    <span class="al-badge al-badge--${it.st}"><i></i>${it.label}</span>
    ${it.kind === 'proje' ? h`<span class="al-ind">Bağımsız</span>` : ''}
    <span class="al-body">
      <span class="al-name">${it.name}</span>
      <span class="al-meta">${meta}</span>
      ${it.choice ? h`<span class="al-choice">${icon('book')}${it.choice}</span>` : ''}
      ${pct ? h`<span class="al-bar"><i data-pct="${pct}"></i></span>` : ''}
      <span class="al-row"><span>${it.note}</span><span class="al-row__r"><span class="muted">${when(it.at)}</span>${it.kind === 'proje' ? h`<button type="button" class="al-del" data-del="${it.id}" data-dname="${it.name}" title="Projeyi sil" aria-label="${it.name} projesini sil">${icon('trash')}</button>` : ''}</span></span>
      ${tabOf(it.st) === 'baski' ? h`<span class="al-acts al-acts--one"><button type="button" class="btn btn--primary btn--sm" data-done="1">${icon('check')}Teslim edildi</button></span>`
      : it.st === 'tamam' ? h`<span class="al-acts"><button type="button" class="btn btn--outline btn--sm" data-clean>${icon('trash')}Temizle</button><button type="button" class="btn btn--text btn--sm" data-done="0">Geri al</button></span>` : ''}
    </span>
  </a>`;
}

function albumsPage(c, { items, starters = [], csrf, demoAdmin }) {
  const inTab = (t) => items.filter((i) => tabOf(i.st) === t);
  const count = (t, k) => inTab(t).filter((i) => (k === 'proje' ? i.kind === 'proje' : i.st === k)).length;
  const half = items.filter((i) => i.st === 'yarim').length, fix = items.filter((i) => i.st === 'duz').length;
  const body = h`
  <div class="container al" data-albums>
    <div class="al-head">
      <div>
        <h1 class="page-title">Albümler</h1>
        <p class="muted">${inTab('is').length} albüm üzerinde çalışılıyor${half ? ` · ${half} yarım` : ''}${fix ? ` · ${fix} düzeltme bekliyor` : ''}</p>
      </div>
      <button type="button" class="btn btn--primary" data-new>${icon('plus')}Yeni albüm</button>
    </div>
    <div class="oseg al-tabs" role="group" aria-label="Albüm grubu">${TABS.map(([k, l], n) => h`<button type="button" data-tab-btn="${k}" aria-pressed="${n ? 'false' : 'true'}">${l}<b>${inTab(k).length}</b></button>`)}</div>
    <p class="al-moved" data-moved role="status" hidden></p>
    <label class="al-search">${icon('search')}<input type="search" placeholder="Çift adı ya da referans no (bütün sekmelerde arar)" aria-label="Albüm ara" data-q></label>
    <div class="al-tools">
      <div class="al-chips" role="group" aria-label="Duruma göre süz">
        ${FILTERS.filter(([t, k]) => count(t, k)).map(([t, k, l]) => h`<button type="button" class="al-chip" data-f="${k}" data-in="${t}" aria-pressed="false">${l}<b>${count(t, k)}</b></button>`)}
        ${inTab('bitti').length > 1 ? h`<button type="button" class="btn btn--outline btn--sm" data-clean-all data-in="bitti">${icon('trash')}Hepsini temizle</button>` : ''}
      </div>
      <label class="al-sort">Sırala <select data-sort><option value="at">Son düzenlenen</option><option value="name">Ada göre</option></select></label>
    </div>
    ${items.length ? h`<div class="al-grid" data-grid>${items.map(card)}</div><p class="muted al-empty" data-empty hidden></p>`
    : h`<div class="al-none"><p>Henüz albüm işi yok.</p><p class="muted">Bir çiftin fotoğraf seçimi bittiğinde ya da düzenlenmiş fotoğraflar yüklendiğinde burada görünür. Çift olmadan başlamak için “Yeni albüm”e dokunun.</p></div>`}
  </div>

  <dialog class="al-dlg al-clean" data-cdlg aria-labelledby="al-c-t"><div class="al-dlg__in">
    <h2 id="al-c-t">Sunucudan temizle</h2>
    <p class="muted" data-c-who></p>
    <label class="al-clean__o"><input type="radio" name="ne" value="hafif" checked><span><b>Hafiflet</b><em data-c-light></em><small>Çiftin seçmediği kareler ve büyük dosyalar silinir. Çift, seçtiklerini, düzenlenmişleri ve albümünü panelinde görmeye devam eder.</small></span></label>
    <label class="al-clean__o"><input type="radio" name="ne" value="hepsi"><span><b>Tümünü sil</b><em data-c-all></em><small>Bütün fotoğraflar ve albüm tasarımı silinir, çift panelinde göremez. Albüm bu listeden kalkar.</small></span></label>
    <p class="al-clean__w" data-c-warn hidden></p>
    <p class="muted al-small">Her iki durumda da çift kartı, ödemeler, sipariş, seçim listesi ve videolar kalır. Silinen dosya geri gelmez.</p>
    <label class="al-lbl" for="al-pass">Admin şifreniz</label><input class="al-in" id="al-pass" type="password" autocomplete="current-password" data-c-pass>
    <p class="al-err" data-c-err role="alert" hidden></p>
    <div class="al-foot"><button type="button" class="btn btn--outline" data-c-close>Vazgeç</button><button type="button" class="btn btn--primary" data-c-go disabled>Temizle</button></div>
  </div></dialog>

  <dialog class="al-dlg" data-dlg aria-labelledby="al-dlg-t">
    <form method="dialog" class="al-dlg__in" data-form>
      <h2 id="al-dlg-t">Yeni albüm</h2>
      <p class="muted">Nereden başlamak istersiniz?</p>
      <div class="al-opts">
        <section class="al-opt" data-opt="cift">
          <h3>Çiftten başla</h3>
          <p class="muted">Çiftin seçtiği fotoğraflarla. Bittiğinde çiftin onayına gönderilir.</p>
          <p class="al-lbl">Fotoğrafları hazır olan çiftler</p>
          ${starters.length ? h`<div class="al-starters">${starters.map((s) => h`<a class="al-starter" href="/admin/album?cift=${s.id}"><span>${s.name}</span><span class="muted">${s.n} ${s.what}</span></a>`)}</div>`
          : h`<p class="muted al-small">Albümü başlamamış çift yok. Başlamış olanlar listede; kartına dokunarak devam edin.</p>`}
        </section>
        <section class="al-opt al-opt--on" data-opt="proje">
          <h3>Boş proje</h3>
          <p class="muted">Çift olmadan, kendi fotoğraflarınızla. Otomatik kaydedilir; istediğiniz cihazdan devam edersiniz.</p>
          <label class="al-lbl" for="al-name">Proje adı</label>
          <input id="al-name" class="al-in" maxlength="80" placeholder="ör. Demet &amp; Demir – aile albümü" data-name required>
          <label class="al-lbl" for="al-size">Ölçü (cm)</label>
          <select id="al-size" class="al-in" data-size>${SIZES.map((s) => h`<option value="${s}">${s.replace('x', ' × ')}</option>`)}</select>
          <p class="muted al-small">Fotoğrafları bir sonraki ekranda eklersiniz. Sunucuya ekran boyunda kopya gider; orijinaller cihazınızda kalır.</p>
        </section>
      </div>
      <p class="al-err" data-err role="alert" hidden></p>
      <div class="al-foot">
        <button type="button" class="btn btn--outline" data-close>Vazgeç</button>
        <button type="button" class="btn btn--primary" data-create>Projeyi oluştur</button>
      </div>
    </form>
  </dialog>`;
  return panelLayout(c, { title: 'Albümler', csrf, nav: admin.adminNav('album', csrf, demoAdmin), home: '/admin', tabs: admin.adminTabs('album', demoAdmin), body, scripts: ['/js/albums.js?v=4'] });
}

module.exports = { albumsPage, when };
