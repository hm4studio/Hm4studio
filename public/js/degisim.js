'use strict';
// Kare değişimi: fotoğrafçının "Değiştirsin" penceresi ve çiftin yeni kare seçimi
(function () {
  const dlg = document.getElementById('sw-dlg');
  if (dlg) {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-swap-open]');
      if (b) {
        e.preventDefault();
        dlg.querySelector('form').action = b.dataset.swapOpen;
        dlg.querySelector('[data-sw-name]').textContent = b.dataset.swapName || '';
        dlg.showModal();
        return;
      }
      if (e.target.closest('[data-sw-close]') || e.target === dlg) dlg.close();
    });
  }
  const form = document.querySelector('[data-sw-form]');
  if (form) {
    const go = form.querySelector('[data-sw-go]'), count = form.querySelector('[data-sw-count]');
    form.addEventListener('change', () => {
      const on = form.querySelector('input[name="photo"]:checked');
      go.disabled = !on;
      count.textContent = on ? '1 kare seçildi' : 'Bir kare seçin';
    });
    form.addEventListener('submit', () => { go.disabled = true; });
  }
}());
