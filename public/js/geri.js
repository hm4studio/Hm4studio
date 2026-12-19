'use strict';
// Panelde "Geri" düğmesi: uygulama olarak açılınca (tarayıcı düğmesi yokken) bir önceki sayfaya döner.
// Önceki sayfa panelden değilse bir üst sayfaya gider. Menüden açılan ana sayfalarda görünmez.
(function () {
  const main = document.querySelector('main.panel-main');
  if (!main) return;
  const here = location.pathname.replace(/\/+$/, '') || '/';
  const navLinks = [...document.querySelectorAll('.panel-nav a[href], .cside__nav a[href], .tabbar a[href], .oseg a[href]')];
  const roots = new Set(navLinks.map((a) => new URL(a.href, location.href).pathname.replace(/\/+$/, '') || '/'));
  if (roots.has(here) || here === '/admin' || here === '/panel') return;

  // Sayfadaki eski "‹ Üst sayfa" bağlantısı üst sayfa olarak kullanılır, yerini Geri düğmesi alır
  const old = main.querySelector('.back-link');
  const parent = old ? old.getAttribute('href') : (() => {
    const parts = here.split('/').filter(Boolean);
    while (parts.length > 1) {
      parts.pop();
      const p = `/${parts.join('/')}`;
      if (/^\/(admin|panel)$/.test(p) || roots.has(p) || /\/\d+$/.test(p)) return p;
    }
    return here.startsWith('/panel') ? '/panel' : '/admin';
  })();

  // Önceki sayfa bu paneldense tarayıcı geçmişiyle dön (kaydırma ve sekmeler korunur)
  let prev = null;
  try { prev = document.referrer ? new URL(document.referrer) : null; } catch { prev = null; }
  const prevPath = prev && prev.origin === location.origin ? prev.pathname.replace(/\/+$/, '') : '';
  const sameArea = prevPath && prevPath !== here && prevPath.split('/')[1] === here.split('/')[1] && history.length > 1;
  function go(e) {
    e.preventDefault();
    if (sameArea) history.back(); else location.href = parent;
  }

  // Nerede olduğumuz: "Çiftler › Elif & Burak"
  const cur = document.querySelector('.panel-nav a[aria-current], .cside__nav a[aria-current], .tabbar a[aria-current]');
  const section = cur ? cur.textContent.trim() : '';
  const h1 = main.querySelector('h1');
  const title = h1 ? h1.textContent.replace(/\s+/g, ' ').trim() : '';

  const mk = (cls, label) => {
    const a = document.createElement('a');
    a.className = cls; a.href = parent; a.setAttribute('aria-label', 'Geri');
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
    a.append(document.createTextNode(label));
    a.addEventListener('click', go);
    return a;
  };

  // Bilgisayar: içeriğin üstünde
  const bar = document.createElement('div');
  bar.className = 'geri';
  bar.append(mk('geri__btn', 'Geri'));
  if (section || title) {
    const s = document.createElement('span');
    s.className = 'geri__where';
    if (section && section !== title) { s.append(document.createTextNode(`${section} › `)); }
    if (title) { const b = document.createElement('b'); b.textContent = title.length > 48 ? `${title.slice(0, 46)}…` : title; s.append(b); }
    bar.append(s);
  }
  if (old) old.replaceWith(bar);
  else { const box = main.querySelector('.container') || main; box.prepend(bar); }

  // Telefon: üst şeritte logonun solunda
  const head = document.querySelector('.panel-header__inner');
  if (head) { const hb = mk('geri-head', 'Geri'); head.prepend(hb); document.body.classList.add('has-geri'); }

  // ⌘[ / Alt+← zaten tarayıcıda var; uygulama penceresinde de çalışsın
  document.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
    if ((e.metaKey && e.key === '[') || (e.altKey && e.key === 'ArrowLeft')) go(e);
  });
}());
