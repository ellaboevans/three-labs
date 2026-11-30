import * as THREE from "three";
const q = new URLSearchParams(location.search);
const SIZE = 518;
const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
// Known-geometry scenes: colour picture + exact depth. Synthetic, not the studio's own renders.
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), antialias: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE, SIZE, false); renderer.setPixelRatio(1);
function build(name) {
  const g = new THREE.Group();
  const std1 = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  if (name === "bottle") {
    const pts = [[0,0],[3.4,0],[3.6,1],[3.6,12],[3.2,15],[1.5,18],[1.3,22],[1.5,23],[0,23]].map(([x,y]) => new THREE.Vector2(x, y - 11.5));
    g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 48), std1(0x2f5d3a, 0.35, 0.05)));
  } else if (name === "watch") {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.1, 48), std1(0x9a9fa6, 0.3, 0.9)); c.rotation.x = Math.PI / 2; g.add(c);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.2, 48), std1(0x1a1d24, 0.2, 0.2)); f.rotation.x = Math.PI / 2; f.position.z = 0.6; g.add(f);
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.8, 9, 0.35), std1(0x5a3a22, 0.7, 0)); s.position.z = -0.35; g.add(s);
  } else {
    const t = new THREE.Mesh(new THREE.TorusGeometry(3, 0.55, 24, 64), std1(0xd4af37, 0.25, 1)); t.rotation.x = 1.0; g.add(t);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.95), std1(0xcfe8ff, 0.1, 0.1)); gem.position.set(0, 2.2, 1.6); g.add(gem);
  }
  return g;
}
function scene(name) {
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0xe9e6df);
  sc.add(build(name)); sc.add(new THREE.AmbientLight(0xffffff, 0.8));
  const k = new THREE.DirectionalLight(0xffffff, 2.2); k.position.set(5, 8, 10); sc.add(k);
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 200); cam.position.set(0, 0, 70); cam.lookAt(0, 0, 0);
  return { sc, cam };
}
function groundTruth(sc, cam) { // linear view depth in cm, 0 where background
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.FloatType, format: THREE.RGBAFormat });
  const mat = new THREE.ShaderMaterial({ vertexShader: "varying float d; void main(){ vec4 v = modelViewMatrix*vec4(position,1.); d=-v.z; gl_Position=projectionMatrix*v; }", fragmentShader: "varying float d; void main(){ gl_FragColor=vec4(d,1.,0.,1.); }" });
  const old = sc.background; sc.background = new THREE.Color(0, 0, 0); sc.overrideMaterial = mat;
  renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(null);
  sc.overrideMaterial = null; sc.background = old;
  const px = new Float32Array(SIZE * SIZE * 4); renderer.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, px);
  const d = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) d[y * SIZE + x] = px[((SIZE - 1 - y) * SIZE + x) * 4 + 1] > 0.5 ? px[((SIZE - 1 - y) * SIZE + x) * 4] : 0;
  return d;
}
function chw() {
  const c = document.createElement("canvas"); c.width = c.height = SIZE; const g = c.getContext("2d"); g.drawImage(renderer.domElement, 0, 0);
  const id = g.getImageData(0, 0, SIZE, SIZE).data; const out = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) for (let k = 0; k < 3; k++) out[k * SIZE * SIZE + i] = (id[i * 4 + k] / 255 - mean[k]) / std[k];
  return out;
}
function score(pred, gt) { // fit gt inverse depth = a*pred + b on the object mask; report errors after the fit
  const idx = []; for (let i = 0; i < gt.length; i++) if (gt[i] > 0) idx.push(i);
  let sx = 0, sy = 0, sxx = 0, sxy = 0; const n = idx.length;
  for (const i of idx) { const x = pred[i], y = 1 / gt[i]; sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const a = (n * sxy - sx * sy) / (n * sxx - sx * sx), b = (sy - a * sx) / n;
  let abs = 0, sq = 0, dmin = 1e9, dmax = 0, absCm = 0;
  for (const i of idx) { const inv = a * pred[i] + b, est = 1 / Math.max(inv, 1e-6), t = gt[i]; abs += Math.abs(est - t) / t; sq += (inv - 1 / t) ** 2; absCm += Math.abs(est - t); dmin = Math.min(dmin, t); dmax = Math.max(dmax, t); }
  // Pearson correlation between prediction and truth (inverse depth)
  let my = sy / n, mx = sx / n, cxy = 0, cxx = 0, cyy = 0; for (const i of idx) { const x = pred[i] - mx, y = 1 / gt[i] - my; cxy += x * y; cxx += x * x; cyy += y * y; }
  return { maskPx: n, depthRangeCm: +(dmax - dmin).toFixed(2), absRelPct: +(100 * abs / n).toFixed(3), meanAbsErrCm: +(absCm / n).toFixed(3), errAsPctOfObjectDepthRange: +(100 * (absCm / n) / (dmax - dmin)).toFixed(1), pearsonR: +(cxy / Math.sqrt(cxx * cyy)).toFixed(4) };
}
window.run = async (model, ep, warm = 4) => {
  const longTasks = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (window.__inferring) longTasks.push(e.duration); })).observe({ entryTypes: ["longtask"] }); } catch {}
  const w = new Worker("/web/worker.js", { type: "module" });
  const wait = () => new Promise((res) => { w.onmessage = (e) => res(e.data); });
  const res = { model, ep, scenes: {} };
  w.postMessage({ type: "init", url: `/models/${model}.onnx`, ep }); const ready = await wait(); Object.assign(res, ready);
  if (ready.type === "error") { w.terminate(); return res; }
  for (const name of ["bottle", "watch", "ring"]) {
    const { sc, cam } = scene(name); renderer.render(sc, cam); const input = chw(); const gt = groundTruth(sc, cam);
    renderer.render(sc, cam);
    const times = []; let last;
    for (let i = 0; i < warm + 1; i++) { window.__inferring = true; w.postMessage({ type: "infer", data: input.slice() }); const d = await wait(); await new Promise((r) => setTimeout(r, 120)); window.__inferring = false; if (d.type === "error") { res.scenes[name] = { error: d.error }; break; } times.push(d.ms); last = d; }
    if (last) res.scenes[name] = { firstMs: +times[0].toFixed(1), warmMedianMs: +[...times.slice(1)].sort((a, b) => a - b)[Math.floor((times.length - 1) / 2)].toFixed(1), score: score(last.out, gt), dims: last.dims };
  }
  res.mainThreadLongTasksMs = longTasks.map((x) => +x.toFixed(0)); w.terminate(); return res;
};
window.ready = true;
