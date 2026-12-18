'use strict';
// Albümcü cari: Siparişler › Albümcü cari sayfası, Rapor'daki özet bölümü ve ortak pencereler.
const { h, raw } = require('./html');
const { panelLayout, icon } = require('./components');
const admin = require('./admin');
const { KINDS, METHODS } = require('../albumcu');

const tl = (n) => `${Number(n || 0).toLocaleString('tr-TR')} ₺`;
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const short = (iso) => { const [y, m, d] = String(iso || '').split('-'); return d ? `${Number(d)} ${AYLAR[Number(m) - 1]}${y !== String(new Date().getFullYear()) ? ` ${y}` : ''}` : '—'; };
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const titleOf = (r) => (r.kind === 'odeme' ? `Ödeme${r.method ? ` · ${r.method}` : ''}` : r.kind === 'devir' ? 'Devreden bakiye' : r.label || 'Albüm');
const subOf = (r) => (r.kind === 'odeme' ? r.note : [r.detail, r.note].filter(Boolean).join(' · '));

// Satırdaki "Düzenle" düğmesi: pencere bu verilerle dolar
const editBtn = (r, back) => h`<button type="button" class="ac-edit" aria-label="Düzenle" title="Düzenle" data-ac-open="ac-dlg-edit"
  data-action="/admin/albumcu/${r.id}" data-del="/admin/albumcu/${r.id}/sil" data-kind="${r.kind}" data-back="${back}"
  data-v-amount="${r.amount}" data-v-on_date="${r.on_date}" data-v-method="${r.method}" data-v-note="${r.note}" data-v-label="${r.label}" data-v-detail="${r.detail}"
  data-title="${titleOf(r)}">${icon('dots')}</button>`;

const pendBtn = (p, back, label = 'Tutar yaz') => h`<button type="button" class="btn btn--outline btn--sm" data-ac-open="ac-dlg-album"
  data-v-couple_id="${p.couple_id}" data-v-back="${back}" data-sub="${p.couple_name}${p.sum ? ` · ${p.sum}` : ''}">${label}</button>`;

const methodRadios = (name = 'method') => h`<div class="ac-seg" role="radiogroup">${METHODS.map((m, i) => h`<label><input type="radio" name="${name}" value="${m}"${i === 0 ? raw(' checked') : ''}><span>${m}</span></label>`)}</div>`;

// Ortak pencereler (sayfanın sonunda bir kez)
function dialogs(csrf, back) {
  return h`
  <dialog class="ac-dlg" id="ac-dlg-pay" aria-labelledby="ac-pay-t">
    <form method="post" action="/admin/albumcu/ekle" class="ac-dlg__in">
      ${admin.csrfField(csrf)}<input type="hidden" name="kind" value="odeme"><input type="hidden" name="back" value="${back}">
      <h2 id="ac-pay-t">Ödeme ekle</h2><p class="muted" data-ac-sub>Albümcüye yaptığınız ödeme</p>
      <label class="ac-l" for="ac-pay-a">Tutar</label><div class="ac-money"><input id="ac-pay-a" name="amount" inputmode="numeric" required autocomplete="off"><span>₺</span></div>
      <label class="ac-l" for="ac-pay-d">Tarih</label><input class="ac-in" id="ac-pay-d" type="date" name="on_date" value="${today()}" required>
      <p class="ac-l">Yöntem</p>${methodRadios()}
      <label class="ac-l" for="ac-pay-n">Not <span class="muted">(isteğe bağlı)</span></label><input class="ac-in" id="ac-pay-n" name="note" maxlength="120" autocomplete="off">
      <div class="ac-foot"><button type="button" class="btn btn--outline" data-ac-close>Vazgeç</button><button class="btn btn--primary">Kaydet</button></div>
    </form>
  </dialog>

  <dialog class="ac-dlg" id="ac-dlg-album" aria-labelledby="ac-alb-t">
    <form method="post" action="/admin/albumcu/ekle" class="ac-dlg__in">
      ${admin.csrfField(csrf)}<input type="hidden" name="kind" value="album"><input type="hidden" name="couple_id"><input type="hidden" name="back" value="${back}">
      <h2 id="ac-alb-t">Albümcü tutarı</h2><p class="muted" data-ac-sub></p>
      <label class="ac-l" for="ac-alb-a">Tutar</label><div class="ac-money"><input id="ac-alb-a" name="amount" inputmode="numeric" required autocomplete="off"><span>₺</span></div>
      <label class="ac-l" for="ac-alb-n">Not <span class="muted">(isteğe bağlı · ör. + kutu, 2 cep albüm)</span></label><input class="ac-in" id="ac-alb-n" name="note" maxlength="120" autocomplete="off">
      <p class="muted ac-small">Tutar albümcü cari hesabına borç olarak yazılır. Sonradan değiştirebilirsiniz.</p>
      <div class="ac-foot"><button type="button" class="btn btn--outline" data-ac-close>Vazgeç</button><button class="btn btn--primary">Kaydet</button></div>
    </form>
  </dialog>

  <dialog class="ac-dlg" id="ac-dlg-manual" aria-labelledby="ac-man-t">
    <form method="post" action="/admin/albumcu/ekle" class="ac-dlg__in">
      ${admin.csrfField(csrf)}<input type="hidden" name="back" value="${back}">
      <h2 id="ac-man-t">Elle borç ekle</h2><p class="muted">Bağımsız proje albümü ya da albümcüye önceden kalan borç</p>
      <div class="ac-seg" role="radiogroup"><label><input type="radio" name="kind" value="album" checked><span>Albüm</span></label><label><input type="radio" name="kind" value="devir"><span>Devreden bakiye</span></label></div>
      <label class="ac-l" for="ac-man-l">Açıklama</label><input class="ac-in" id="ac-man-l" name="label" maxlength="80" placeholder="ör. Demet &amp; Demir – aile albümü" autocomplete="off">
      <label class="ac-l" for="ac-man-a">Tutar</label><div class="ac-money"><input id="ac-man-a" name="amount" inputmode="numeric" required autocomplete="off"><span>₺</span></div>
      <label class="ac-l" for="ac-man-d">Tarih</label><input class="ac-in" id="ac-man-d" type="date" name="on_date" value="${today()}" required>
      <label class="ac-l" for="ac-man-n">Not <span class="muted">(isteğe bağlı)</span></label><input class="ac-in" id="ac-man-n" name="note" maxlength="120" autocomplete="off">
      <div class="ac-foot"><button type="button" class="btn btn--outline" data-ac-close>Vazgeç</button><button class="btn btn--primary">Kaydet</button></div>
    </form>
  </dialog>

  <dialog class="ac-dlg" id="ac-dlg-edit" aria-labelledby="ac-ed-t">
    <form method="post" class="ac-dlg__in">
      ${admin.csrfField(csrf)}<input type="hidden" name="back" value="${back}"><input type="hidden" name="detail">
      <h2 id="ac-ed-t" data-ac-title>Kaydı düzenle</h2>
      <div data-only="album devir"><label class="ac-l" for="ac-ed-l">Açıklama</label><input class="ac-in" id="ac-ed-l" name="label" maxlength="80" autocomplete="off"></div>
      <label class="ac-l" for="ac-ed-a">Tutar</label><div class="ac-money"><input id="ac-ed-a" name="amount" inputmode="numeric" required autocomplete="off"><span>₺</span></div>
      <label class="ac-l" for="ac-ed-d">Tarih</label><input class="ac-in" id="ac-ed-d" type="date" name="on_date" required>
      <div data-only="odeme"><p class="ac-l">Yöntem</p>${methodRadios()}</div>
      <label class="ac-l" for="ac-ed-n">Not</label><input class="ac-in" id="ac-ed-n" name="note" maxlength="120" autocomplete="off">
      <div class="ac-foot"><button type="submit" class="btn btn--text ac-del" data-ac-del formnovalidate>${icon('trash')}Sil</button><span></span><button type="button" class="btn btn--outline" data-ac-close>Vazgeç</button><button class="btn btn--primary">Kaydet</button></div>
    </form>
  </dialog>`;
}

// Siparişlerdeki "Laba gönderildi" düğmesinden önce tutar soran pencere
function labDialog() {
  return h`<dialog class="ac-dlg" id="ac-dlg-lab" aria-labelledby="ac-lab-t">
    <form method="dialog" class="ac-dlg__in" data-ac-lab-form>
      <h2 id="ac-lab-t">Albümcüye gönder</h2><p class="muted" data-ac-sub></p>
      <label class="ac-l" for="ac-lab-a">Albümcü tutarı <span class="muted">(bilmiyorsanız boş bırakın, sonra yazarsınız)</span></label>
      <div class="ac-money"><input id="ac-lab-a" inputmode="numeric" autocomplete="off" data-ac-lab-amount><span>₺</span></div>
      <label class="ac-l" for="ac-lab-n">Not <span class="muted">(isteğe bağlı)</span></label><input class="ac-in" id="ac-lab-n" maxlength="120" autocomplete="off" data-ac-lab-note>
      <p class="muted ac-small">Tutar albümcü cari hesabına borç olarak yazılır.</p>
      <div class="ac-foot"><button type="button" class="btn btn--outline" data-ac-close>Vazgeç</button><button class="btn btn--primary" data-ac-lab-go>Laba gönder</button></div>
    </form>
  </dialog>`;
}

const kpis = (o, { year, ratio }) => h`<div class="ac-k${ratio != null ? ' ac-k--4' : ''}">
  <div><small>${year ? `${year} albüm borcu` : 'Toplam borç'}</small><b>${tl(o.debt)}</b><i>${o.albumCount} albüm</i></div>
  <div><small>${year ? `${year} ödenen` : 'Ödenen'}</small><b>${tl(o.paid)}</b><i>${o.payCount} ödeme</i></div>
  <div class="is-due${o.balance < 0 ? ' is-plus' : ''}"><small>Kalan bakiye</small><b>${tl(Math.abs(o.balance))}</b><i>${o.balance < 0 ? 'albümcüde alacağınız' : o.balance ? 'albümcüye borcunuz' : 'hesap kapalı'}</i></div>
  ${ratio != null ? h`<div><small>Albüm gideri / ciro</small><b>%${ratio}</b><i>${year} ciroya oranı</i></div>` : ''}
</div>`;

function page(c, { o, year, years, kind, csrf, flash: f, demoAdmin }) {
  const back = `/admin/albumcu${year ? `?yil=${year}` : ''}`;
  const list = [...o.rows].reverse().filter((r) => !kind || (kind === 'odeme' ? r.kind === 'odeme' : r.kind !== 'odeme'));
  const q = (k) => `/admin/albumcu?${new URLSearchParams({ ...(year ? { yil: year } : {}), ...(k ? { tur: k } : {}) })}`;
  const body = h`
  <div class="container ac" data-ac>
    ${require('./orders').seg('albumcu')}
    <div class="panel-title-row"><h1 class="page-title">Albümcü cari</h1>
      <div class="ac-acts">
        <a class="btn btn--text btn--sm" href="/admin/albumcu.csv${year ? `?yil=${year}` : ''}">${icon('download')}Excel</a>
        <button type="button" class="btn btn--outline btn--sm" data-ac-open="ac-dlg-manual">${icon('plus')}Elle borç</button>
        <button type="button" class="btn btn--primary btn--sm" data-ac-open="ac-dlg-pay">${icon('plus')}Ödeme ekle</button>
      </div></div>
    <p class="muted ac-lead">Laba gönderdiğiniz her albüm borç olarak yazılır; yaptığınız ödemeler düşer.</p>
    ${admin.flashBlock(f)}
    ${kpis(o, { year })}
    ${o.pending.length ? h`<section class="ac-pend"><p class="ac-st">Tutar bekleyen <span>${o.pending.length}</span></p>
      ${o.pending.map((p) => h`<div class="ac-prow"><div><b>${p.couple_name}</b><span>Labda · ${p.sum || 'sipariş'}</span></div>${pendBtn(p, back)}</div>`)}</section>` : ''}
    <div class="ac-f">
      <nav class="ac-chips">${[['', 'Tümü'], ['album', 'Albümler'], ['odeme', 'Ödemeler']].map(([k, l]) => h`<a href="${q(k)}"${(kind || '') === k ? raw(' aria-current="page"') : ''}>${l}</a>`)}</nav>
      <form method="get" action="/admin/albumcu" class="ac-year">${kind ? h`<input type="hidden" name="tur" value="${kind}">` : ''}
        <select name="yil" data-ac-autosubmit aria-label="Yıl"><option value="">Tüm yıllar</option>${years.map((y) => h`<option value="${y}"${String(y) === String(year) ? raw(' selected') : ''}>${y}</option>`)}</select></form>
    </div>
    ${list.length ? h`<div class="ac-tw"><table class="ac-t">
      <thead><tr><th>Tarih</th><th>Açıklama</th><th class="r">Borç</th><th class="r">Ödeme</th><th class="r">Bakiye</th><th><span class="sr-only">Düzenle</span></th></tr></thead>
      <tbody>${list.map((r) => h`<tr class="ac-${r.kind}">
        <td class="ac-d">${short(r.on_date)}</td>
        <td><b>${titleOf(r)}</b>${subOf(r) ? h`<span>${subOf(r)}</span>` : ''}</td>
        <td class="r">${r.debt ? tl(r.debt) : ''}</td>
        <td class="r g">${r.paid ? `−${tl(r.paid)}` : ''}</td>
        <td class="r b">${tl(r.balance)}</td>
        <td class="e">${editBtn(r, back)}</td></tr>`)}</tbody></table></div>`
    : h`<div class="ac-empty"><p>Henüz kayıt yok.</p><p class="muted">Siparişlerde bir albümü “Laba gönderildi” yaptığınızda tutarı sorulur ve buraya yazılır. Albümcüye önceden kalan borcunuz varsa “Elle borç › Devreden bakiye” ile girin.</p></div>`}
  </div>
  ${dialogs(csrf, back)}`;
  return panelLayout(c, { title: 'Albümcü cari', csrf, nav: admin.adminNav('orders', csrf, demoAdmin), home: '/admin', tabs: admin.adminTabs('list', demoAdmin), body, scripts: ['/js/albumcu.js?v=1'] });
}

// Rapor sayfasındaki bölüm
function reportSection(o, { year, revenue }) {
  const back = `/admin/rapor?yil=${year}#albumcu`;
  const ratio = revenue ? Math.round((o.albumCost / revenue) * 100) : 0;
  const last = o.all.slice(-3).reverse();
  return h`<section class="panel-section ac-rep" id="albumcu" aria-labelledby="ac-rep-t" data-ac>
    <div class="panel-section__head"><h2 class="panel-section__title" id="ac-rep-t">Albümcü</h2>
      <div class="ac-acts"><a class="btn btn--outline btn--sm" href="/admin/albumcu?yil=${year}">Hareketlerin tamamı</a><button type="button" class="btn btn--primary btn--sm" data-ac-open="ac-dlg-pay">${icon('plus')}Ödeme ekle</button></div></div>
    ${kpis(o, { year, ratio })}
    <div class="ac-two">
      <div><p class="ac-st">Tutar bekleyen${o.pending.length ? h` <span>${o.pending.length}</span>` : ''}</p>
        ${o.pending.length ? o.pending.slice(0, 5).map((p) => h`<div class="ac-prow"><div><b>${p.couple_name}</b><span>Labda · ${p.sum || 'sipariş'}</span></div>${pendBtn(p, back)}</div>`)
        : h`<p class="muted ac-small">Labdaki bütün albümlerin tutarı yazılı.</p>`}
        ${o.pending.length > 5 ? h`<a class="ac-more" href="/admin/albumcu">+${o.pending.length - 5} albüm daha</a>` : ''}</div>
      <div><p class="ac-st">Son hareketler</p>
        ${last.length ? last.map((r) => h`<div class="ac-lrow ac-${r.kind}"><div><b>${titleOf(r)}</b><span>${short(r.on_date)}${r.detail ? ` · ${r.detail}` : r.note ? ` · ${r.note}` : ''}</span></div><em class="${r.kind === 'odeme' ? 'g' : ''}">${r.kind === 'odeme' ? '−' : ''}${tl(r.amount)}</em></div>`)
        : h`<p class="muted ac-small">Henüz hareket yok. Albümü laba gönderirken tutarı yazın ya da “Ödeme ekle” ile başlayın.</p>`}</div>
    </div>
  </section>`;
}

module.exports = { page, reportSection, dialogs, labDialog, tl };
