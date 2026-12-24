/* HM4 Studio — albüm seçiminde nazik kare uyarısı: bulanık görünen kareler. Her şey çiftin telefonunda yapılır. */
(() => {
  const image = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });

  function draw(img, edge) {
    const k = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // Siyah beyaz kareler sanatsal çalışmadır: hiç uyarılmaz
  function isMono(c) {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let sum = 0; let n = 0;
    for (let i = 0; i < d.length; i += 4 * 7) { sum += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); n++; }
    return sum / n < 9;
  }

  // Netlik: karedeki en keskin bölümlerin kenar gücü (arka planı bilerek flu olan net portre uyarılmaz)
  function sharpness(c) {
    const w = c.width; const h = c.height;
    const d = c.getContext('2d').getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    const T = 48; const scores = [];
    for (let ty = 0; ty + T <= h; ty += T) {
      for (let tx = 0; tx + T <= w; tx += T) {
        let s = 0; let s2 = 0; let n = 0; let lo = 255; let hi = 0;
        for (let y = ty + 1; y < ty + T - 1; y++) {
          for (let x = tx + 1; x < tx + T - 1; x++) {
            const i = y * w + x;
            const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
            s += v; s2 += v * v; n++;
            if (g[i] < lo) lo = g[i];
            if (g[i] > hi) hi = g[i];
          }
        }
        if (hi - lo > 40) scores.push(Math.sqrt(s2 / n - (s / n) ** 2) / (hi - lo));
      }
    }
    if (scores.length < 6) return 1;
    scores.sort((a, b) => b - a);
    return scores[Math.floor(scores.length * 0.05)];
  }

  async function check(url) {
    const img = await image(url);
    if (isMono(draw(img, 200))) return [];
    const out = [];
    if (sharpness(draw(img, 1200)) < window.hm4Kontrol.BLUR) out.push('bulanik');
    return out;
  }

  window.hm4Kontrol = { check, BLUR: 0.055 };
})();
