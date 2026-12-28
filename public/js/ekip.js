'use strict';
// Ekip sekmesi: sezon seçince sayfayı yenile, tür çubuklarının genişliği (CSP: satır içi stil yok)
(function () {
  document.querySelectorAll('[data-autosubmit]').forEach((s) => s.addEventListener('change', () => s.form.submit()));
  document.querySelectorAll('[data-w]').forEach((i) => { i.style.width = `${Number(i.dataset.w) || 0}%`; });
}());

// "Bugün oturum açanlar" açık sayfada 30 saniyede bir tazelenir
(() => {
  if (!document.querySelector('.tm-on')) return;
  const yenile = async () => {
    if (document.hidden) return;
    try {
      const r = await fetch(window.location.href, { credentials: 'same-origin' }); if (!r.ok) return;
      const yeni = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('.tm-on'), eski = document.querySelector('.tm-on');
      if (yeni && eski && !eski.contains(document.activeElement)) eski.replaceWith(yeni);
    } catch { /* bir sonraki turda yeniden denenir */ }
  };
  setInterval(yenile, 30e3);
  document.addEventListener('visibilitychange', yenile);
})();
