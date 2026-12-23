'use strict';
// Çift kartı › İş takibi: işi tıklayınca sayfa yenilenmeden yeşile döner
(function () {
  document.querySelectorAll('[data-w]').forEach((i) => { i.style.width = `${Number(i.dataset.w) || 0}%`; });
  const box = document.querySelector('[data-jobs]');
  if (!box) return;
  box.addEventListener('submit', async (e) => {
    const f = e.target.closest('form[data-job]');
    if (!f) return;
    e.preventDefault();
    const btn = f.querySelector('button'), on = f.querySelector('[name="on"]');
    btn.disabled = true;
    try {
      const r = await fetch(f.action, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(f)) });
      const d = await r.json();
      if (!r.ok) throw new Error();
      btn.className = `job is-${d.done ? 'done' : btn.dataset.prev || 'open'}`;
      btn.setAttribute('aria-pressed', String(d.done));
      btn.querySelector('.job__d').textContent = d.done ? 'Yapıldı' : (btn.dataset.label || '');
      on.value = d.done ? '0' : '1';
      const c = box.querySelector('[data-jobs-count]'); if (c) c.textContent = `${d.doneCount} / ${d.total} bitti`;
      const bar = box.querySelector('[data-w]'); if (bar) bar.style.width = `${d.total ? Math.round((d.doneCount / d.total) * 100) : 0}%`;
    } catch { f.submit(); } finally { btn.disabled = false; }
  });
}());
// "Görev olarak ver" penceresi
(function () {
  const dlg = document.getElementById('jt-dlg');
  if (!dlg) return;
  const add7 = () => new Date(Date.now() + (3 + 24 * 7) * 3600e3).toISOString().slice(0, 10);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-jobtask]');
    if (b) {
      const f = dlg.querySelector('form');
      f.event.value = b.dataset.event; f.job.value = b.dataset.job;
      const td = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
      f.due.value = b.dataset.due && b.dataset.due >= td ? b.dataset.due : add7();
      dlg.querySelector('[data-jt-title]').textContent = b.dataset.title;
      dlg.showModal();
      return;
    }
    if (e.target.closest('[data-jt-close]') || e.target === dlg) dlg.close();
  });
}());
