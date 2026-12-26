/* Albüm seçtirme: WhatsApp açılırken çiftin paneline de hatırlatma düşer */
(function () {
  'use strict';
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-sectir-wa]');
    if (!a) return;
    fetch(a.dataset.sectirWa, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'X-CSRF-Token': csrf, Accept: 'application/json' } }).catch(() => {});
    const s = a.closest('[data-sectir]')?.querySelector('[data-sectir-st]');
    if (s) s.textContent = 'WhatsApp mesajı açıldı; panelinde de hatırlatma var.';
  });
})();
