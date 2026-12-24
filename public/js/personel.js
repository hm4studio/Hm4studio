// Personel paneli: çift arama, takvimde tarihe gitme
(() => {
  const f = document.querySelector('[data-filter]');
  if (f) f.addEventListener('input', () => {
    const q = f.value.toLocaleLowerCase('tr-TR').trim();
    document.querySelectorAll('[data-filter-list] > li').forEach((li) => { li.hidden = q && !li.dataset.name.includes(q); });
  });
  const d = document.querySelector('[data-jump]');
  if (d) d.addEventListener('change', () => { if (d.value) location.href = `/personel/takvim?ay=${d.value.slice(0, 7)}&g=${d.value}#gun`; });
})();
