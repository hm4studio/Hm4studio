'use strict';
// Albümcü cari: pencereleri açma/doldurma, "Laba gönderildi" öncesi tutar sorma, yıl süzgeci
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const fmt = (v) => { const n = String(v || '').replace(/[^\d]/g, ''); return n ? Number(n).toLocaleString('tr-TR') : ''; };

  // Tutar alanları: yazarken binlik ayraç
  document.querySelectorAll('.ac-money input').forEach((i) => i.addEventListener('input', () => { const p = i.value.length - i.selectionStart; i.value = fmt(i.value); try { const at = Math.max(0, i.value.length - p); i.setSelectionRange(at, at); } catch { /* yok */ } }));

  function open(id, btn) {
    const dlg = document.getElementById(id);
    if (!dlg) return;
    const form = dlg.querySelector('form');
    if (btn) {
      if (btn.dataset.action) form.action = btn.dataset.action;
      const sub = dlg.querySelector('[data-ac-sub]'); if (sub && btn.dataset.sub != null) sub.textContent = btn.dataset.sub;
      const t = dlg.querySelector('[data-ac-title]'); if (t && btn.dataset.title) t.textContent = btn.dataset.title;
      Object.keys(btn.dataset).filter((k) => k.startsWith('v')).forEach((k) => {
        const name = k.slice(1).replace(/^[A-Z]/, (c) => c.toLowerCase()).replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
        const v = btn.dataset[k];
        const els = form.querySelectorAll(`[name="${name}"]`);
        els.forEach((el) => { if (el.type === 'radio') el.checked = el.value === v; else el.value = el.closest('.ac-money') ? fmt(v) : v; });
      });
      const kind = btn.dataset.kind;
      dlg.querySelectorAll('[data-only]').forEach((el) => { el.hidden = Boolean(kind) && !el.dataset.only.split(' ').includes(kind); });
      const del = dlg.querySelector('[data-ac-del]'); if (del && btn.dataset.del) del.formAction = btn.dataset.del;
    }
    dlg.showModal();
    const first = dlg.querySelector('.ac-money input'); if (first) { first.focus(); first.select(); }
  }
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-ac-open]');
    if (o) { e.preventDefault(); open(o.dataset.acOpen, o); return; }
    const c = e.target.closest('[data-ac-close]');
    if (c) { c.closest('dialog').close(); return; }
    if (e.target.matches && e.target.matches('dialog.ac-dlg')) e.target.close();
  });
  document.querySelectorAll('[data-ac-del]').forEach((b) => b.addEventListener('click', (e) => { if (!window.confirm('Bu kayıt silinsin mi?')) e.preventDefault(); }));
  document.querySelectorAll('[data-ac-autosubmit]').forEach((s) => s.addEventListener('change', () => s.form.submit()));

  // Siparişler: "Laba gönderildi" önce albümcü tutarını sorar
  const lab = document.getElementById('ac-dlg-lab');
  if (lab) {
    let target = null;
    document.querySelectorAll('form[data-ac-lab]').forEach((f) => f.addEventListener('submit', (e) => {
      if (f.dataset.acAsked) return;
      e.preventDefault(); target = f;
      lab.querySelector('[data-ac-sub]').textContent = f.dataset.sub || '';
      lab.querySelector('[data-ac-lab-amount]').value = ''; lab.querySelector('[data-ac-lab-note]').value = '';
      lab.showModal(); lab.querySelector('[data-ac-lab-amount]').focus();
    }));
    lab.querySelector('[data-ac-lab-go]').addEventListener('click', (e) => {
      e.preventDefault();
      if (!target) return;
      target.querySelector('[name="tutar"]').value = lab.querySelector('[data-ac-lab-amount]').value.replace(/[^\d]/g, '');
      target.querySelector('[name="tutar_not"]').value = lab.querySelector('[data-ac-lab-note]').value;
      target.dataset.acAsked = '1'; lab.close();
      if (target.requestSubmit) target.requestSubmit(); else target.submit();
    });
  }
}());
