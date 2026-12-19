'use strict';
// Ekip sekmesi: sezon seçince sayfayı yenile, tür çubuklarının genişliği (CSP: satır içi stil yok)
(function () {
  document.querySelectorAll('[data-autosubmit]').forEach((s) => s.addEventListener('change', () => s.form.submit()));
  document.querySelectorAll('[data-w]').forEach((i) => { i.style.width = `${Number(i.dataset.w) || 0}%`; });
}());
