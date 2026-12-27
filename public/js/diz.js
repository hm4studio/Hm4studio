/* HM4 Studio — akıllı "Otomatik diz". Fotoğrafları bu bilgisayarda inceler (yüz, renk, siyah beyaz); hiçbir kare dışarı gönderilmez.
   incele(photos, onStep) → her fotoğrafa p.az yazar · oner(n, yaprak) → yaprak sayısı önerisi · plan(photos, opts) → yapraklar */
(() => {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let faceP = null;
  function faceLib() {
    if (faceP) return faceP;
    faceP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/yuz/face-api.js?v=1'; s.onload = ok; s.onerror = no; document.head.appendChild(s); })
      .then(async () => { const F = window.faceapi; await F.tf.setBackend('webgl'); await F.tf.ready(); if (F.tf.getBackend() !== 'webgl') throw new Error('webgl yok'); await F.nets.ssdMobilenetv1.loadFromUri('/yuz'); return F; });
    faceP.catch(() => { faceP = null; });
    return faceP;
  }

  // ── İnceleme ──
  async function look(p, F) {
    const im = new Image(); im.src = p.thumb; await im.decode();
    const k = Math.min(1, 640 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const t = document.createElement('canvas'); t.width = t.height = 24;
    const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, b = 0, sat = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); }
    r /= n; g /= n; b /= n;
    // renk imzası: parlaklık, sıcaklık (sarı-mavi), yeşillik
    const az = { mono: sat / n < 9, l: (r * 0.299 + g * 0.587 + b * 0.114) / 255, w: (r - b) / 255, gr: (g - (r + b) / 2) / 255, faces: [] };
    if (F) {
      const f = await F.detectAllFaces(c, new F.SsdMobilenetv1Options({ minConfidence: 0.33 }));
      az.faces = f.map((q) => ({ x: q.box.x / c.width, y: q.box.y / c.height, w: q.box.width / c.width, h: q.box.height / c.height }));
      az.yuz = true;
    }
    if (az.faces.length) {
      const F0 = az.faces;
      const box = (l, t2, rr, bb) => ({ x0: clamp(Math.min(...F0.map((q) => q.x - q.w * l)), 0, 1), y0: clamp(Math.min(...F0.map((q) => q.y - q.h * t2)), 0, 1), x1: clamp(Math.max(...F0.map((q) => q.x + q.w * (1 + rr))), 0, 1), y1: clamp(Math.max(...F0.map((q) => q.y + q.h * (1 + bb))), 0, 1) });
      az.hard = box(0.35, 0.5, 0.35, 0.3); // yüzler: asla kesilmez
      az.soft = box(1.6, 0.9, 1.6, 4);      // omuz, eş, gövde: mümkünse kalsın
      az.big = Math.max(...F0.map((q) => q.h));
    }
    return az;
  }
  async function incele(photos, onStep) {
    const todo = photos.filter((p) => !p.az || (!p.az.yuz && !p.az.yok));
    if (!todo.length) return true;
    let F = null;
    try { F = await faceLib(); } catch (e) { console.warn('Yüz bulma açılamadı:', e && e.message); }
    let i = 0;
    for (const p of todo) {
      onStep(++i, todo.length);
      try { p.az = await look(p, F); } catch { p.az = { mono: false, l: 0.5, w: 0, gr: 0, faces: [], yok: true }; }
      await new Promise((ok) => { setTimeout(ok, 0); });
    }
    return Boolean(F);
  }

  // ── Sayı öngörüsü: yaprak başına 2–5 kare rahat okunur; dışındaysa 3–4'e göre önerilir ──
  function oner(n, leaves, per) {
    if (per) return Math.max(1, Math.ceil(n / per));
    const k = n / Math.max(1, leaves);
    return k >= 2 && k <= 5 ? leaves : Math.max(1, Math.round(n / 3.5));
  }

  // ── Sıra: çekim saati korunur; uzun aralarla sahneye bölünür, sahne içinde siyah beyazlar toplanır ──
  const ms = (p) => { const t = Date.parse(String(p.shot || '').replace(' ', 'T')); return Number.isFinite(t) ? t : null; };
  const colorD = (a, b) => (a.mono !== b.mono ? 1 : Math.min(1, a.mono ? Math.abs(a.l - b.l) * 1.2 : Math.abs(a.l - b.l) * 1.1 + Math.abs(a.w - b.w) * 1.6 + Math.abs(a.gr - b.gr) * 1.6));
  function chain(list) { // saat yoksa: benzer tonlar yan yana
    const left = [...list], out = [left.shift()];
    while (left.length) { const last = out[out.length - 1].az; let bi = 0, bd = 9; left.forEach((p, i) => { const d = colorD(last, p.az); if (d < bd) { bd = d; bi = i; } }); out.push(left.splice(bi, 1)[0]); }
    return out;
  }
  function sahnele(sorted, mode) {
    const timed = mode === 'time' && sorted.filter((p) => ms(p) != null).length > sorted.length * 0.6;
    const cover = sorted[0] && sorted[0].cover ? [sorted[0]] : [];
    const rest = sorted.slice(cover.length);
    let scenes;
    if (timed) {
      const gaps = []; for (let i = 1; i < rest.length; i++) { const a = ms(rest[i - 1]), b = ms(rest[i]); if (a != null && b != null) gaps.push(b - a); }
      const med = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || 0;
      const cut = Math.max(8 * 60e3, med * 4);
      scenes = [[]];
      rest.forEach((p, i) => { const a = i ? ms(rest[i - 1]) : null, b = ms(p); if (i && a != null && b != null && b - a > cut) scenes.push([]); scenes[scenes.length - 1].push(p); });
      scenes = scenes.map((s) => { const m = s.filter((p) => p.az.mono), c = s.filter((p) => !p.az.mono); return m.length > 1 && c.length > 1 ? (m.indexOf(s[0]) === 0 ? [...m, ...c] : [...c, ...m]) : s; });
    } else if (mode === 'name') scenes = [rest];
    else {
      const c = rest.filter((p) => !p.az.mono), m = rest.filter((p) => p.az.mono);
      scenes = [c.length ? chain(c) : [], m.length ? chain(m) : []];
    }
    const out = []; let s = 0;
    [cover, ...scenes].forEach((x, k) => { if (x.length) { x.forEach((p) => { p.sc = k === 0 ? 1 : s; }); out.push(...x); if (k) s++; } });
    if (cover.length && out[1]) out[0].sc = out[1].sc;
    return out;
  }

  // ── Kare–yuva uyumu ve kadraj ──
  function fit(p, r, c, fold) {
    const az = p.az, ar = p.w / p.h, sr = r.w / r.h;
    const vw = ar > sr ? sr / ar : 1, vh = ar > sr ? 1 : ar / sr; // fotoğrafın görünen oranı
    const lost = 1 - vw * vh;
    let cx = 0.5, cy = 0.5, cost;
    if (az.hard) {
      const S = az.soft, H = az.hard;
      cx = (S.x0 + S.x1) / 2; cy = (S.y0 + S.y1) / 2;
      if (S.x1 - S.x0 > vw) cx = (H.x0 + H.x1) / 2;
      if (S.y1 - S.y0 > vh) cy = H.y0 + vh * 0.42;
      cx = clamp(cx, vw / 2, 1 - vw / 2); cy = clamp(cy, vh / 2, 1 - vh / 2);
      const out = (B) => Math.max(0, cx - vw / 2 - B.x0) + Math.max(0, B.x1 - cx - vw / 2) + Math.max(0, cy - vh / 2 - B.y0) + Math.max(0, B.y1 - cy - vh / 2);
      cost = lost * 0.55 + out(H) * 14 + out(S) * 0.5;
    } else cost = lost * 1.2 + Math.max(0, lost - 0.14) * 5; // yüz bulunamadı: çok kırpma
    if (r.x < fold - 1 && r.x + r.w > fold + 1) { // katlamadan geçen kare: yüz katlamaya gelmesin
      const at = cx - vw / 2 + ((fold - r.x) / r.w) * vw;
      if (!az.hard) cost += 0.8; else if (az.faces.some((f) => at > f.x - f.w * 0.4 && at < f.x + f.w * 1.4)) cost += 4; else cost += 0.25;
    }
    return { cost, cx, cy };
  }
  // Vitrin gücü: yüzü belirgin ama ezici olmayan, renkte öne çıkan kare
  const star = (p) => (p.cover ? 1 : 0) + (p.az.hard ? 0.35 + (p.az.big > 0.05 && p.az.big < 0.3 ? 0.3 : 0) : 0) + (p.fav ? 0.2 : 0);

  function bestLeaf(ps, tpls, c, memo) {
    const key = ps.map((p) => p.id).join(',');
    if (memo.has(key)) return memo.get(key);
    const n = ps.length, area = 2 * c.pw * c.ph, res = [];
    const st = ps.map(star), top = Math.max(...st);
    for (const t of tpls) {
      const M = t.rects.map((r) => ps.map((p) => fit(p, r, c, c.pw)));
      const vis = t.rects.map((r) => Math.max(0, Math.min(2 * c.pw, r.x + r.w) - Math.max(0, r.x)) * Math.max(0, Math.min(c.ph, r.y + r.h) - Math.max(0, r.y)));
      const big = Math.max(...vis), bi = vis.indexOf(big), hero = n > 1 && vis.filter((v) => v > big * 0.75).length === 1;
      const val = (o) => { let s = 0; for (let i = 0; i < n; i++) s += M[i][o[i]].cost + Math.abs(o[i] - i) * 0.012; if (hero) s += (top - st[o[bi]]) * 0.35; return s; };
      const o = [...Array(n).keys()]; let v = val(o), up = true;
      while (up) { up = false; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { [o[i], o[j]] = [o[j], o[i]]; const w = val(o); if (w < v - 1e-9) { v = w; up = true; } else [o[i], o[j]] = [o[j], o[i]]; } }
      const cover = vis.reduce((a, b) => a + b, 0) / area;
      const small = Math.min(...vis) / area;
      const sides = t.key.split('|').map((x) => parseInt(x, 10) || 0);
      let score = v / n * 1.6 + (1 - cover) * 0.75 - (hero ? 0.16 : 0) + Math.max(0, 0.055 - small) * 6;
      if (!t.key.startsWith('s.')) score += Math.max(0, Math.abs(sides[0] - sides[1]) - 1) * 0.06 + (sides.includes(0) ? 0.5 : 0);
      res.push({ key: t.key, order: o, score, crops: o.map((k, i) => ({ id: ps[k].id, cx: M[i][k].cx, cy: M[i][k].cy, r: t.rects[i] })) });
    }
    res.sort((a, b) => a.score - b.score);
    const out = res.slice(0, 14); memo.set(key, out); return out;
  }

  // ── Bölme: saat sırasını bozmadan bütün albüm için en iyi yaprak sınırları ──
  function plan(photos, { leaves, cfg, templatesFor, mode = 'time', max = 8 }) {
    const P = sahnele(photos, mode), N = P.length, L = Math.min(leaves, N), avg = N / L, memo = new Map();
    const lo = Math.max(1, Math.floor(avg) - (avg >= 2 ? 1 : 0)), hi = Math.min(max, Math.ceil(avg) + 1);
    const T = {}; for (let n = lo; n <= hi; n++) T[n] = templatesFor(n, cfg).filter((t) => n < 2 || !t.key.startsWith('0.') && !t.key.endsWith('|0.p0'));
    const seg = new Map();
    const cost = (i, n) => {
      const k = i * 100 + n; if (seg.has(k)) return seg.get(k);
      const ps = P.slice(i, i + n); let mix = 0, pairs = 0, cut = 0;
      for (let a = 0; a < n; a++) { for (let b = a + 1; b < n; b++) { mix += colorD(ps[a].az, ps[b].az); pairs++; } if (a && ps[a].sc !== ps[a - 1].sc) cut++; }
      const v = bestLeaf(ps, T[n], cfg, memo)[0].score + (pairs ? mix / pairs : 0) * 1.1 + cut * 0.7 + ((n - avg) ** 2) * 0.07;
      seg.set(k, v); return v;
    };
    let prev = new Array(N + 1).fill(Infinity); prev[0] = 0; const from = [];
    for (let l = 1; l <= L; l++) {
      const cur = new Array(N + 1).fill(Infinity), fr = new Array(N + 1).fill(0);
      for (let i = 0; i < N; i++) { if (prev[i] === Infinity) continue; for (let n = lo; n <= hi && i + n <= N; n++) { const rest = N - i - n; if (rest < (L - l) * lo || rest > (L - l) * hi) continue; const v = prev[i] + cost(i, n); if (v < cur[i + n]) { cur[i + n] = v; fr[i + n] = n; } } }
      from.push(fr); prev = cur;
    }
    const sizes = []; for (let l = L - 1, i = N; l >= 0; l--) { sizes.unshift(from[l][i]); i -= from[l][i]; }
    const out = []; let i = 0; const seen = [];
    for (const n of sizes) {
      const ps = P.slice(i, i + n); i += n;
      const list = bestLeaf(ps, T[n], cfg, memo);
      const pen = (x) => x.score + (seen[0] === x.key ? 0.22 : 0) + (seen[1] === x.key ? 0.08 : 0); // aynı düzen art arda gelmesin
      const t = list.reduce((a, b) => (pen(b) < pen(a) - 1e-9 ? b : a));
      seen.unshift(t.key);
      out.push({ ids: ps.map((p) => p.id), key: t.key, order: t.order, crops: t.crops });
    }
    return out;
  }
  window.hm4Diz = { incele, oner, plan };
})();
