'use strict';
// Çift paneli › Albüm: tasarımı üç boyutlu albüm olarak gösterir. Sayfa onayı ve notlar normal listedeki aynı düğmelerle yapılır
// (açık sayfanın satırı albümün altında durur). three.js yalnızca "3D albüm"e basılınca yüklenir.
(() => {
  const box = document.querySelector('[data-alb3d]'), tabs = document.querySelector('[data-alb-tabs]'), list = document.querySelector('[data-album]');
  if (!box || !tabs || !list || !window.WebGLRenderingContext) return;
  tabs.hidden = false;
  const li = [...list.querySelectorAll('[data-alb-page]')], M = li.length;
  const q = (n) => box.querySelector(`[data-3d-${n}]`), st = q('st'), ileri = q('ileri'), geri = q('geri'), tip = document.querySelector('[data-3d-tip]'), cv = box.querySelector('canvas');
  let S = null, hedef = 0, acik = false; // hedef: 0 kapalı, k = k. sayfa açık
  const rows = () => { list.classList.toggle('is-3d', acik); li.forEach((x, i) => { x.hidden = acik && i !== hedef - 1; }); };
  const nav = () => { geri.hidden = hedef === 0; ileri.hidden = false; ileri.textContent = hedef === 0 ? 'Kapağı aç' : hedef === M ? 'Kapat' : 'Sonraki sayfa'; rows(); };
  const git = (k) => { hedef = Math.max(0, Math.min(M, k)); nav(); if (S) S.git(hedef); };
  ileri.addEventListener('click', () => git(hedef === M ? 0 : hedef + 1));
  geri.addEventListener('click', () => git(hedef - 1));
  tabs.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-alb-view]'); if (!b) return;
    acik = b.dataset.albView === 'uc';
    tabs.querySelectorAll('[data-alb-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    box.hidden = !acik; tip.hidden = !acik; rows();
    if (!acik) return;
    if (S) { S.ciz(); return; }
    st.hidden = false; st.textContent = 'Albümünüz hazırlanıyor…';
    try { const T = await import('/js/three-170.module.min.js'); S = S || await kur(T); st.hidden = true; git(hedef); }
    catch (err) { console.error(err); st.textContent = '3D albüm bu cihazda açılamadı. Albümünüzü “Sayfalar”dan inceleyebilirsiniz.'; acik = false; rows(); }
  });
  // Beğenilince kendiliğinden sıradaki sayfa
  document.addEventListener('hm4:sayfa', (e) => { if (acik && S && e.detail.status === 'onay' && li.indexOf(e.detail.page) === hedef - 1 && hedef < M) setTimeout(() => git(hedef + 1), 450); });

  async function kur(T) {
    const K0 = JSON.parse(box.dataset.kapak), az = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const resim = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const url = li.map((x) => x.querySelector('.alb-page__img img').src);
    const ilk = await resim(url[0]), D = 3, W = Math.max(1.5, Math.min(6, D * (ilk.naturalWidth / ilk.naturalHeight) / 2));
    const { parlak, kumas, kabartma } = await window.hm4Kapak.fabric(K0.doku);
    const baskiK = await window.hm4Kapak.decal(K0, K0.boy, parlak);
    const R = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 0.95; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    const sahne = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, 0.1, 80);
    { const o = new T.Scene(); o.background = new T.Color(0x9a9a9a); // stüdyo ışığı: kumaş ve yaldız yansıması
      const kutu = (x, y, z, w, h, g) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(g, g, g), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); o.add(m); };
      kutu(0, 9, 0, 7, 4, 5); kutu(-8, 4, 3, 3, 6, 4); kutu(8, 3, -4, 2, 6, 3); kutu(0, 2, -9, 9, 2, 1.5); kutu(0, -6, 0, 20, 20, 0.12);
      sahne.environment = new T.PMREMGenerator(R).fromScene(o, 0.03).texture; sahne.environmentIntensity = 0.75; }
    const isik = new T.DirectionalLight(0xfff4e6, 1.9); isik.position.set(-4, 8, 3.5); isik.castShadow = true; isik.shadow.mapSize.set(1024, 1024);
    const g0 = W + 2; Object.assign(isik.shadow.camera, { left: -g0, right: g0, top: g0, bottom: -g0, near: 1, far: 24 }); isik.shadow.radius = 7; isik.shadow.bias = -0.0004; isik.shadow.normalBias = 0.012; sahne.add(isik);
    const yer = new T.Mesh(new T.PlaneGeometry(80, 80), new T.ShadowMaterial({ opacity: 0.2 })); yer.rotation.x = -Math.PI / 2; yer.receiveShadow = true; sahne.add(yer);
    const maxA = R.capabilities.getMaxAnisotropy();
    const doku = (im, renk = true) => { const t = new T.Texture(im); if (renk) t.colorSpace = T.SRGBColorSpace; t.anisotropy = maxA; t.needsUpdate = true; return t; };

    const kd = doku(await resim(kumas)), kn = doku(await resim(kabartma), false);
    [kd, kn].forEach((t) => { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1.43, 1.43); }); // dokunun bir karesi ~7 cm
    const kumasM = new T.MeshPhysicalMaterial({ map: kd, normalMap: kn, roughness: 0.72, sheen: 0.25, sheenRoughness: 0.6 });
    const kagit = new T.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.85 });
    function levha(w, d, kal, r, bev) { // x 0..w, z ortalı, y 0..kal; kenarları yumuşak
      const s = new T.Shape(), a = bev, b = w - bev, z = d / 2 - bev;
      s.moveTo(a, -z); s.lineTo(b - r, -z); s.quadraticCurveTo(b, -z, b, -z + r); s.lineTo(b, z - r); s.quadraticCurveTo(b, z, b - r, z); s.lineTo(a, z); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: kal - 2 * bev, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 6 });
      g.translate(0, 0, bev); g.rotateX(-Math.PI / 2); return g;
    }

    // ── Sayfa görselleri: yalnızca açık sayfa ve komşuları bellekte durur (telefon yorulmasın) ──
    const enB = innerWidth < 800 ? 1600 : 2048;
    const AC = url.map((u) => ({ u, yuz: [], t: null, p: null }));
    const bos = 0xf7f5f0;
    async function yukle(a) {
      if (a.p) return; a.p = resim(a.u);
      try {
        const im = await a.p; if (!a.p) return;
        const c = document.createElement('canvas'); c.width = Math.min(enB, im.naturalWidth); c.height = Math.round(c.width * im.naturalHeight / im.naturalWidth);
        const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height);
        const o = c.width / 2, gr = g.createLinearGradient(o - o * 0.07, 0, o + o * 0.07, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); // katlama gölgesi
        a.t = [0, 1].map((k) => { const t = doku(c); t.repeat.set(0.5, 1); t.offset.set(k / 2, 0); return t; });
        a.yuz.forEach((m, k) => { m.map = a.t[k]; m.color.set(0xffffff); m.needsUpdate = true; }); ciz();
      } catch { a.p = null; }
    }
    function birak(a) { if (!a.t) { return; } a.t.forEach((t) => t.dispose()); a.t = a.p = null; a.yuz.forEach((m) => { m.map = null; m.color.set(bos); m.needsUpdate = true; }); }
    const komsu = () => { AC.forEach((a, i) => { const f = Math.abs(i - (hedef - 1)); if (f > 2) birak(a); }); [0, 1, -1].forEach((d) => { const a = AC[Math.max(0, hedef - 1) + d]; if (a) yukle(a); }); };

    // Renkler baskı dosyasıyla aynı kalsın diye sayfalar ışıktan etkilenmez
    function baski(ac, yan, y) {
      const w = W - 0.02, g = new T.PlaneGeometry(w, D); g.rotateX(yan ? -Math.PI / 2 : Math.PI / 2);
      if (!yan) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 1 - u.getX(i), 1 - u.getY(i)); }
      const m = new T.MeshBasicMaterial({ color: bos, toneMapped: false }); ac.yuz[yan] = m;
      const n = new T.Mesh(g, m); n.position.set(w / 2 + 0.002, y, 0); return n;
    }
    const album = new T.Group(); sahne.add(album);
    const KAPAK = 0.05, N = M - 1, YAP = Math.min(0.09, Math.max(0.03, 0.35 / Math.max(1, N)));
    const parca = [];
    const ekle = (kal, geo, mat, alt, ust) => { const p = new T.Group(), ic = new T.Group(), m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; ic.position.y = -kal / 2; ic.add(m); if (alt) ic.add(baski(alt, 0, -0.0015)); if (ust) ic.add(baski(ust, 1, kal + 0.0015)); p.add(ic); album.add(p); parca.push({ p, kal }); return ic; };
    const kG = levha(W + 0.05, D + 0.07, KAPAK, 0.02, 0.012), yG = levha(W - 0.01, D, YAP, 0.004, 0.003);
    ekle(KAPAK, kG, kumasM, null, AC[M - 1]);
    for (let i = N; i >= 1; i--) ekle(YAP, yG, kagit, AC[i], AC[i - 1]);
    const on = ekle(KAPAK, kG, kumasM, AC[0], null);
    const TOP = 2 * KAPAK + N * YAP, sirt = new T.Mesh(levha(TOP, D + 0.07, KAPAK, 0.004, 0.01), kumasM), sirtP = new T.Group();
    sirt.castShadow = sirt.receiveShadow = true; sirt.rotation.z = Math.PI / 2; sirtP.add(sirt); album.add(sirtP);
    // Kapak: tasarım sırttan 1,3 cm sonra başlar
    const kat = async (src, y, ek) => { if (!src) return; const w = W + 0.05 - 0.13, m = new T.Mesh(new T.PlaneGeometry(w, D + 0.07), new T.MeshStandardMaterial({ map: doku(await resim(src)), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, ...ek })); m.rotation.x = -Math.PI / 2; m.position.set(0.13 + w / 2, KAPAK + y, 0); m.receiveShadow = true; m.renderOrder = y * 1000; on.add(m); };
    await kat(baskiK.foto, 0.003, { roughness: 0.4 });
    await kat(baskiK.yaldiz, 0.006, { metalness: 1, roughness: 0.28 });

    // ── Sayfa çevirme ──
    let p = 0; const yum = (t) => t * t * (3 - 2 * t);
    function yerles() {
      let sag = 0, sol = 0; const h = parca.map((x) => { const y = sag + x.kal / 2; sag += x.kal; return y; });
      for (let n = 0; n < parca.length; n++) {
        const i = parca.length - 1 - n, x = parca[i], t = yum(Math.min(1, Math.max(0, p - n))), y = sol + x.kal / 2; sol += x.kal;
        x.p.rotation.z = Math.PI * t; x.p.position.y = h[i] * (1 - t) + y * t + (t > 0 && t < 1 ? Math.sin(Math.PI * t) * 0.03 : 0);
      }
      const a = yum(Math.min(1, p)); sirtP.scale.y = 1 - a * 0.86; sirtP.position.x = 0.012 + a * 0.008; album.position.x = -W / 2 * (1 - a);
    }

    // ── Kamera ──
    const K = { th: -0.5, ph: 0.82, z: 1.2 }, H = { th: 0.62, ph: 0.82, z: 1 }, el = new Map(); let ara = 0, yol = 0, bas = 0;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); el.set(e.pointerId, [e.clientX, e.clientY]); ara = 0; yol = el.size > 1 ? 99 : 0; bas = e.timeStamp; });
    cv.addEventListener('pointermove', (e) => {
      const o = el.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; yol += Math.abs(dx) + Math.abs(dy);
      if (el.size === 1) { H.th -= dx * 0.007; if (e.pointerType === 'mouse') H.ph = Math.min(1.4, Math.max(0.05, H.ph - dy * 0.006)); }
      el.set(e.pointerId, [e.clientX, e.clientY]);
      if (el.size === 2) { const [a, b] = [...el.values()], m = Math.hypot(a[0] - b[0], a[1] - b[1]); if (ara) H.z = Math.min(1.5, Math.max(0.4, H.z * ara / m)); ara = m; }
      ciz();
    });
    cv.addEventListener('pointerup', (e) => { // kısa dokunuş: sağ yarı ileri, sol yarı geri
      if (el.size === 1 && yol < 8 && e.timeStamp - bas < 400) { const r = cv.getBoundingClientRect(); const sag = e.clientX - r.left > r.width / 2; if (hedef === 0) git(1); else if (sag) { if (hedef < M) git(hedef + 1); } else git(hedef - 1); }
      el.delete(e.pointerId); ara = 0;
    });
    cv.addEventListener('pointercancel', (e) => { el.delete(e.pointerId); ara = 0; });
    cv.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); H.z = Math.min(1.5, Math.max(0.4, H.z * Math.exp(e.deltaY * 0.01))); ciz(); }, { passive: false });
    cv.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && hedef < M) git(hedef + 1); else if (e.key === 'ArrowLeft') git(hedef - 1); else return; e.preventDefault(); });
    function boyut() { const r = box.getBoundingClientRect(); if (!r.width) return; R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.setSize(cv.clientWidth, cv.clientHeight, false); cam.aspect = cv.clientWidth / cv.clientHeight; cam.updateProjectionMatrix(); ciz(); }
    new ResizeObserver(boyut).observe(box);

    let kare = 0, son = 0; // yalnızca hareket varken çizer
    function ciz() { if (!kare && acik) { son = performance.now(); kare = requestAnimationFrame(dongu); } }
    function dongu(t) {
      const dt = Math.min(0.05, Math.max(0.001, (t - son) / 1000)); son = t; kare = 0; const e = az ? 1 : 1 - Math.exp(-dt * 7); let har = false;
      for (const k in K) { const f = H[k] - K[k]; if (Math.abs(f) > 0.0004) { K[k] += f * e; har = true; } else K[k] = H[k]; }
      const f = hedef - p; if (Math.abs(f) > 0.0005) { const hiz = Math.max(1, Math.abs(f)) * 1.15 * dt; p = az || Math.abs(f) <= hiz ? hedef : p + Math.sign(f) * hiz; har = true; }
      yerles();
      const ac = Math.min(1, p), en = W * (1 + ac), ta = Math.tan(cam.fov * Math.PI / 360);
      const r = (Math.max((en * (1.62 - 0.52 * ac) / 2) / (ta * cam.aspect), (D * (1.6 - 0.2 * ac) / 2) / ta) + 0.7) * K.z;
      cam.position.set(Math.sin(K.th) * Math.sin(K.ph) * r, Math.cos(K.ph) * r + 0.2, Math.cos(K.th) * Math.sin(K.ph) * r); cam.lookAt(0, 0.12, 0);
      R.render(sahne, cam); if (har) ciz();
    }
    boyut(); komsu();
    // Açıkken sayfa neredeyse tepeden görünür: incelemesi kolay olsun
    return { ciz: boyut, git(k) { komsu(); if (k) { H.ph = 0.34; H.th = 0; } else { H.ph = 0.82; H.th = 0.62; } H.z = 1; ciz(); } };
  }
})();
