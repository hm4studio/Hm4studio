'use strict';
// "Masamda gör": çiftin seçtiği kumaş, boy ve kapak yazısıyla kapalı albümün 3D dosyasını üretir.
// Android (Scene Viewer) için GLB, iPhone (Quick Look) için USDZ. Bağımlılık yok: geometri boya göre
// burada hesaplanır (sırt solda). Kumaşın kabartması ve yaldız yazı çiftin
// tarayıcısında üretilir; yazı, kapağın hemen üstünde metalik saydam bir katmandır.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');

const SAYFA = fs.readFileSync(path.join(__dirname, 'data', 'ar-sayfa.jpg'));
const DIR = path.join(config.publicMediaDir, 'ar');
const SURUM = '2'; // model değişince artır: eski dosyalar yeniden üretilsin
const PUBLIC = path.join(__dirname, '..', 'public');
const TILE = 0.07; // kumaş fotoğrafının bir karesi kapakta ~7 cm

/** Kumaş dokusu: katalog görseli (/images/katalog/…) ya da yüklenen (/media/site/…) */
function readDoku(url) {
  const u = String(url || '');
  let m = /^\/images\/katalog\/([\w.-]+\.jpg)$/.exec(u);
  if (m) return fs.readFileSync(path.join(PUBLIC, 'images', 'katalog', m[1]));
  m = /^\/media\/site\/([a-f0-9]{32}\.jpg)$/.exec(u);
  if (m) return fs.readFileSync(path.join(config.publicMediaDir, 'site', m[1]));
  throw new Error('Doku bulunamadı');
}

// Boy: "30×30" → yükseklik (z) × genişlik (x), metre
function dims(ad) {
  const m = /^(\d{2})×(\d{2})$/.exec(String(ad));
  return m ? { h: Number(m[1]) / 100, w: Number(m[2]) / 100 } : { h: 0.3, w: 0.3 };
}

// Kapalı albüm: kumaş kaplı tek parça kapak (düz sırt, oluk, yumuşak kenar) + tek tek yapraklar + kapağın yüzeyini izleyen baskı
const KAL = 0.045;     // albümün toplam kalınlığı
const YAPRAK = 22;     // ar-sayfa.jpg'deki yaprak sayısıyla aynı olmalı
const TAHTA = 0.0016;  // kapak tahtasının yarısı
const KOSE = 0.004;    // sırt köşesi
const YUV = 0.0009;    // kenar yuvarlama
const OLUK = 0.0014;   // sırt oluğunun derinliği
const PAY = 0.0035;    // kapağın yapraklardan taşması
const YUZ = 0.013;     // kapak tasarımının başladığı yer (sırttan sonra)
const yuvar = (d, q) => (d >= q ? 0 : q - Math.sqrt(Math.max(0, q * q - (q - d) ** 2)));

function meshes(w, h) {
  const E = w / 2; const Z = h / 2; const L = -E + TAHTA;
  const oluk = (x) => { const a = Math.abs(x + E - 0.0095) / 0.0032; return a >= 1 ? 0 : (OLUK / 2) * (1 + Math.cos(Math.PI * a)); };
  const kenar = [0, 0.12, 0.35, 0.65, 1].map((k) => k * YUV);
  // Kapağın kesiti: ön kenar (üst) → sırt → ön kenar (alt)
  const path = []; const push = (x, y, dx, dy) => path.push({ x, y, dx, dy });
  const g0 = L + 0.0145; const xi = E - YUV - 0.0005;
  const xs = kenar.map((d) => E - d);
  for (let i = 0; i <= 6; i += 1) xs.push(xi - ((xi - g0) * i) / 6);
  for (let i = 1; i <= 18; i += 1) xs.push(g0 - ((g0 - (L + KOSE)) * i) / 18);
  xs.forEach((x) => push(x, KAL - TAHTA, -1, 0));
  for (let i = 1; i < 8; i += 1) { const a = (Math.PI * i) / 16; push(L + KOSE - KOSE * Math.sin(a), KAL - TAHTA - KOSE + KOSE * Math.cos(a), -Math.cos(a), -Math.sin(a)); }
  for (let i = 0; i <= 6; i += 1) push(L, KAL - TAHTA - KOSE - ((KAL - 2 * TAHTA - 2 * KOSE) * i) / 6, 0, -1);
  for (let i = 1; i < 8; i += 1) { const a = (Math.PI * i) / 16; push(L + KOSE - KOSE * Math.cos(a), TAHTA + KOSE - KOSE * Math.sin(a), Math.sin(a), -Math.cos(a)); }
  xs.slice().reverse().forEach((x) => push(x, TAHTA, 1, 0));
  let S = 0;
  path.forEach((p, i) => { if (i) S += Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y); p.s = S; const g = Math.abs(p.dy) < 0.01 ? oluk(p.x) : 0; p.g = p.y > KAL / 2 ? -g : g; });
  path.forEach((p) => { p.y += p.g; });
  const n = path.length; const C = 2 * n;
  const pt = (p, z, yon) => { const k = TAHTA - yuvar(Z - Math.abs(z), YUV) - yuvar(Math.min(p.s, S - p.s), YUV); return [p.x + p.dy * k * yon, p.y - p.dx * k * yon, z]; };

  const kap = { mat: 'kumas', P: [], N: [], U: [], I: [] };
  const zs = [...kenar.map((d) => Z - d), h / 6, -h / 6, ...kenar.slice().reverse().map((d) => d - Z)];
  for (const z of zs) for (let i = 0; i < C; i += 1) { const dis = i < n; const p = path[dis ? i : C - 1 - i]; kap.P.push(...pt(p, z, dis ? 1 : -1)); kap.U.push(p.s / TILE, -z / TILE); }
  for (let a = 0; a < zs.length - 1; a += 1) for (let i = 0; i < C; i += 1) { const p = a * C + i; const q = a * C + ((i + 1) % C); kap.I.push(p, p + C, q, q, p + C, q + C); }
  const N = new Float32Array(kap.P.length); // yüz normallerinin ortalaması
  for (let i = 0; i < kap.I.length; i += 3) {
    const v = [0, 1, 2].map((k) => kap.I[i + k] * 3); const [A, B, D] = v.map((k) => kap.P.slice(k, k + 3));
    const e = B.map((q, k) => q - A[k]); const f = D.map((q, k) => q - A[k]);
    const c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (const k of v) for (let t = 0; t < 3; t += 1) N[k + t] += c[t];
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; kap.N.push(N[i] / l, N[i + 1] / l, N[i + 2] / l); }
  for (const yon of [1, -1]) { // kesitin iki ucu
    const o = kap.P.length / 3;
    for (const p of path) for (const q of [1, -1]) { const v = pt(p, yon * Z, q); kap.P.push(...v); kap.N.push(0, 0, yon); kap.U.push(v[0] / TILE, v[1] / TILE); }
    for (let i = 0; i < n - 1; i += 1) { const a = o + i * 2; if (yon > 0) kap.I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else kap.I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }

  // Yapraklar: her biri kılpayı farklı taşar
  const yap = { mat: 'sayfa', P: [], N: [], U: [], I: [] };
  let tohum = 11; const rast = () => { tohum = (tohum * 16807) % 2147483647; return tohum / 2147483647 - 0.5; };
  const dort = (p, nn, uv) => { const o = yap.P.length / 3; p.forEach((v, i) => { yap.P.push(...v); yap.N.push(...nn); yap.U.push(...uv[i]); }); yap.I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const y0 = 2 * TAHTA; const y1 = KAL - 2 * TAHTA; const x0 = L + TAHTA;
  for (let i = 0; i < YAPRAK; i += 1) {
    const va = i / YAPRAK; const vb = (i + 1) / YAPRAK; const a = y0 + (y1 - y0) * va; const b = y0 + (y1 - y0) * vb;
    const X = E - PAY + rast() * 0.0005; const Q = Z - PAY + rast() * 0.0005; const o = rast() + 0.5;
    const uv = (boy) => [[o, va], [o + boy * 3, va], [o + boy * 3, vb], [o, vb]]; const duz = (v) => [[o, v], [o, v], [o, v], [o, v]];
    dort([[x0, a, Q], [X, a, Q], [X, b, Q], [x0, b, Q]], [0, 0, 1], uv(X - x0));
    dort([[X, a, -Q], [x0, a, -Q], [x0, b, -Q], [X, b, -Q]], [0, 0, -1], uv(X - x0));
    dort([[X, a, Q], [X, a, -Q], [X, b, -Q], [X, b, Q]], [1, 0, 0], uv(2 * Q));
    dort([[x0, b, Q], [X, b, Q], [X, b, -Q], [x0, b, -Q]], [0, 1, 0], duz(vb));
    dort([[x0, a, -Q], [X, a, -Q], [X, a, Q], [x0, a, Q]], [0, -1, 0], duz(va));
  }

  // Baskı katmanları: kapağın yüzeyini kenar yuvarlamasıyla birlikte izler
  const katman = (mat, yuk) => {
    const m = { mat, P: [], N: [], U: [], I: [] }; const ax = -E + YUZ;
    const ex = [...Array.from({ length: 9 }, (_, i) => ax + ((E - YUV - ax) * i) / 8), ...[0.6, 0.3, 0.08].map((d) => E - d * YUV)];
    const ez = [0.08, 0.3, 0.6, 1].map((d) => Z - d * YUV); ez.push(...ez.slice().reverse().map((z) => -z));
    for (const z of ez) for (const x of ex) { m.P.push(x, KAL - yuvar(Z - Math.abs(z), YUV) - yuvar(E - x, YUV) + yuk, z); m.N.push(0, 1, 0); m.U.push((x - ax) / (E - ax), 0.5 - z / h); }
    const c = ex.length;
    for (let a = 0; a < ez.length - 1; a += 1) for (let i = 0; i < c - 1; i += 1) { const p = a * c + i; m.I.push(p, p + 1, p + c, p + 1, p + c + 1, p + c); }
    return m;
  };
  return [kap, yap, katman('foto', 0.00006), katman('yaldiz', 0.00014)]
    .map((m) => ({ mat: m.mat, P: Float32Array.from(m.P), N: Float32Array.from(m.N), U: Float32Array.from(m.U), I: Uint32Array.from(m.I) }));
}

const MATS = {
  kumas: { tex: 'kumas', rough: 0.9, metal: 0 },
  sayfa: { tex: 'sayfa', rough: 0.8, metal: 0 },
  yaldiz: { tex: 'yaldiz', rough: 0.36, metal: 0.75, alpha: true, blend: true }, // blend: ince yazı kırık görünmesin
  foto: { tex: 'foto', rough: 0.3, metal: 0, alpha: true }, // kapaktaki fotoğraf (parlak baskı)
};

const tekrar = (k) => k !== 'yaldiz' && k !== 'foto'; // kumaş, kabartma ve yaprak dokusu tekrar eder

function glb(ms, tex, MATS) {
  const chunks = []; let off = 0; const views = []; const accs = [];
  const view = (buf, target) => {
    const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
    const v = { buffer: 0, byteOffset: off, byteLength: buf.length }; if (target) v.target = target;
    chunks.push(buf); off += buf.length; views.push(v); return views.length - 1;
  };
  const acc = (arr, type, ct, target, n) => {
    const d = { bufferView: view(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), target), componentType: ct, count: arr.length / n, type };
    if (type === 'VEC3') { const mn = [Infinity, Infinity, Infinity]; const mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < arr.length; i += 1) { const k = i % 3; mn[k] = Math.min(mn[k], arr[i]); mx[k] = Math.max(mx[k], arr[i]); } d.min = mn; d.max = mx; }
    accs.push(d); return accs.length - 1;
  };
  const names = Object.keys(tex);
  const images = names.map((k) => ({ bufferView: view(tex[k].buf), mimeType: tex[k].png ? 'image/png' : 'image/jpeg' }));
  const textures = names.map((k, i) => ({ source: i, sampler: tekrar(k) ? 1 : 0 }));
  const matNames = Object.keys(MATS);
  const materials = matNames.map((k) => {
    const m = MATS[k];
    const o = { name: k, pbrMetallicRoughness: { baseColorTexture: { index: names.indexOf(m.tex) }, metallicFactor: m.metal, roughnessFactor: m.rough } };
    if (m.nrm) o.normalTexture = { index: names.indexOf(m.nrm), scale: 1 };
    if (m.blend) o.alphaMode = 'BLEND'; else if (m.alpha) { o.alphaMode = 'MASK'; o.alphaCutoff = 0.5; }
    return o;
  });
  const prims = ms.map((m) => {
    const U = Float32Array.from(m.U); for (let i = 1; i < U.length; i += 2) U[i] = 1 - U[i]; // glTF: v aşağı
    return { attributes: { POSITION: acc(m.P, 'VEC3', 5126, 34962, 3), NORMAL: acc(m.N, 'VEC3', 5126, 34962, 3), TEXCOORD_0: acc(U, 'VEC2', 5126, 34962, 2) }, indices: acc(m.I, 'SCALAR', 5125, 34963, 1), material: matNames.indexOf(m.mat) };
  });
  const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
  const bin = Buffer.concat(chunks);
  const g = { asset: { version: '2.0', generator: 'HM4 Studio' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Album' }], meshes: [{ primitives: prims }],
    materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }, { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors: accs, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let js = Buffer.from(JSON.stringify(g));
  if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);
}

function usda(ms, files, MATS) {
  const n = (v) => String(Math.round(v * 1e6) / 1e6);
  const tup = (a, k) => { const o = []; for (let i = 0; i < a.length; i += k) o.push(`(${Array.from(a.subarray(i, i + k), n).join(', ')})`); return `[${o.join(', ')}]`; };
  const body = ms.map((m, k) => `    def Mesh "m${k}" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        uniform bool doubleSided = 0
        int[] faceVertexCounts = [${new Array(m.I.length / 3).fill(3).join(', ')}]
        int[] faceVertexIndices = [${Array.from(m.I).join(', ')}]
        point3f[] points = ${tup(m.P, 3)}
        normal3f[] normals = ${tup(m.N, 3)} (
            interpolation = "vertex"
        )
        texCoord2f[] primvars:st = ${tup(m.U, 2)} (
            interpolation = "vertex"
        )
        uniform token subdivisionScheme = "none"
        rel material:binding = </Album/Mat/${m.mat}>
    }
`).join('');
  const mats = Object.entries(MATS).map(([k, m]) => `        def Material "${k}"
        {
            token outputs:surface.connect = </Album/Mat/${k}/PBR.outputs:surface>
            def Shader "PBR"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor.connect = </Album/Mat/${k}/TX.outputs:rgb>
                float inputs:roughness = ${m.rough}
                float inputs:metallic = ${m.metal}
${m.alpha ? `                float inputs:opacity.connect = </Album/Mat/${k}/TX.outputs:a>
${m.blend ? '' : '                float inputs:opacityThreshold = 0.5\n'}` : ''}${m.nrm ? `                normal3f inputs:normal.connect = </Album/Mat/${k}/NM.outputs:rgb>
` : ''}                token outputs:surface
            }${m.nrm ? `
            def Shader "NM"
            {
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @${files[m.nrm]}@
                float2 inputs:st.connect = </Album/Mat/${k}/ST.outputs:result>
                token inputs:wrapS = "repeat"
                token inputs:wrapT = "repeat"
                token inputs:sourceColorSpace = "raw"
                float4 inputs:scale = (2, 2, 2, 1)
                float4 inputs:bias = (-1, -1, -1, 0)
                float3 outputs:rgb
            }` : ''}
            def Shader "ST"
            {
                uniform token info:id = "UsdPrimvarReader_float2"
                token inputs:varname = "st"
                float2 outputs:result
            }
            def Shader "TX"
            {
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @${files[m.tex]}@
                float2 inputs:st.connect = </Album/Mat/${k}/ST.outputs:result>
                token inputs:wrapS = "${tekrar(k) ? 'repeat' : 'clamp'}"
                token inputs:wrapT = "${tekrar(k) ? 'repeat' : 'clamp'}"
                token inputs:sourceColorSpace = "sRGB"
                float3 outputs:rgb
${m.alpha ? '                float outputs:a\n' : ''}            }
        }
`).join('');
  return `#usda 1.0
(
    defaultPrim = "Album"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Album" (
    kind = "component"
)
{
${body}    def Scope "Mat"
    {
${mats}    }
}
`;
}

// USDZ: sıkıştırmasız ZIP, her dosyanın verisi 64 bayta hizalı
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i += 1) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const parts = []; const central = []; let off = 0;
  for (const [name, data] of files) {
    const nm = Buffer.from(name);
    const pad = (64 - ((off + 30 + nm.length + 4) % 64)) % 64;
    const extra = Buffer.alloc(4 + pad); extra.writeUInt16LE(0x1986, 0); extra.writeUInt16LE(pad, 2);
    const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(0, 8); lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x5c21, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(extra.length, 28);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(0, 10); ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x5c21, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, extra, data); central.push(ch, nm);
    off += 30 + nm.length + extra.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

function isPng(b) { return b && b.length > 100 && b.readUInt32BE(0) === 0x89504e47; }

/**
 * Dosyaları üretir (aynı girdi için önceden üretilmişse yeniden kullanır).
 * @returns {{glb: string, usdz: string}} herkese açık adresler (/media/ar/…)
 */
const jpg = (b, max) => (b && b.length > 1000 && b.length < max && b[0] === 0xff && b[1] === 0xd8 ? b : null);
function build({ doku, kumas: hazir, kabartma: kab, boy, yaldiz, foto }) {
  if (!isPng(yaldiz) || yaldiz.length > 1.5 * 1024 * 1024) throw new Error('Kapak yazısı görseli geçersiz.');
  if (foto && (!isPng(foto) || foto.length > 3 * 1024 * 1024)) throw new Error('Kapak fotoğrafı geçersiz.');
  // Tarayıcı dokuyu tekrar etmeye uygun hâle getirip gönderir; gelmezse katalogdaki görsel kullanılır
  const kumas = jpg(hazir, 700 * 1024) || readDoku(doku);
  const kabartma = jpg(kab, 900 * 1024); // yoksa kumaş düz görünür
  const key = crypto.createHash('sha256').update(SURUM).update(kumas).update('\0').update(kabartma || '').update('\0').update(boy).update('\0').update(yaldiz).update('\0').update(foto || '').digest('hex').slice(0, 32);
  fs.mkdirSync(DIR, { recursive: true });
  const out = { glb: `/media/ar/${key}.glb`, usdz: `/media/ar/${key}.usdz` };
  if (fs.existsSync(path.join(DIR, `${key}.usdz`))) return out;
  const { w, h } = dims(boy);
  const ms = meshes(w, h).filter((m) => foto || m.mat !== 'foto');
  const mats = Object.fromEntries(Object.entries(MATS).filter(([k]) => foto || k !== 'foto').map(([k, m]) => [k, k === 'kumas' && kabartma ? { ...m, nrm: 'kabartma' } : m]));
  const tex = { kumas: { buf: kumas }, ...(kabartma ? { kabartma: { buf: kabartma } } : {}), sayfa: { buf: SAYFA }, yaldiz: { buf: yaldiz, png: true }, ...(foto ? { foto: { buf: foto, png: true } } : {}) };
  fs.writeFileSync(path.join(DIR, `${key}.glb`), glb(ms, tex, mats));
  const files = { kumas: 'kumas.jpg', kabartma: 'kabartma.jpg', sayfa: 'sayfa.jpg', yaldiz: 'yaldiz.png', foto: 'foto.png' };
  fs.writeFileSync(path.join(DIR, `${key}.usdz`), zip([['album.usda', Buffer.from(usda(ms, files, mats))], ['kumas.jpg', kumas], ...(kabartma ? [['kabartma.jpg', kabartma]] : []), ['sayfa.jpg', SAYFA], ['yaldiz.png', yaldiz], ...(foto ? [['foto.png', foto]] : [])]));
  prune();
  return out;
}

// Klasör büyümesin: 400 albümden fazlası olursa en eskiler silinir
function prune() {
  try {
    const fl = fs.readdirSync(DIR).filter((f) => f.endsWith('.usdz')).map((f) => ({ f, t: fs.statSync(path.join(DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const { f } of fl.slice(400)) { const k = f.slice(0, -5); for (const e of ['.usdz', '.glb']) fs.rmSync(path.join(DIR, k + e), { force: true }); }
  } catch { /* önemli değil */ }
}

module.exports = { build, dims, DIR };
