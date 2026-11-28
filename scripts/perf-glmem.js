/*
 * Injected by scripts/perf.mjs into the page before any app code runs (dev harness only).
 *
 * 1. A ledger of GPU memory the page *asks WebGL for*: every texture and renderbuffer
 *    allocation (texImage2D/3D, texStorage2D/3D, generateMipmap, renderbufferStorage[Multisample])
 *    is sized from its format and dimensions and tracked until deleted. It does not see driver
 *    overhead, alignment padding or compression, and the canvas's own drawing buffer is not
 *    allocated through these calls, so it is estimated separately from the canvas size.
 * 2. A count of animation frames that issued at least one draw call, to see idle rendering.
 *
 * Independent of the app's code, so the same numbers come out of any version of the studio.
 * Read with window.__glmem().
 */
(() => {
  if (typeof WebGL2RenderingContext === "undefined" || window.__glmem) return;
  const P = WebGL2RenderingContext.prototype;

  // bytes per texel for sized internal formats (WebGL2 constants)
  const SIZED = {
    0x8058: 4, 0x8c43: 4, 0x8051: 4, 0x8c41: 4, 0x8059: 4, 0x8c3a: 4, 0x8c3d: 4, // RGBA8, SRGB8_A8, RGB8, SRGB8, RGB10_A2, R11G11B10F, RGB9_E5
    0x881a: 8, 0x881b: 8, 0x8814: 16, 0x8815: 16, // RGBA16F, RGB16F, RGBA32F, RGB32F
    0x8229: 1, 0x822b: 2, 0x822d: 2, 0x822f: 4, 0x822e: 4, 0x8230: 8, // R8, RG8, R16F, RG16F, R32F, RG32F
    0x8d7c: 4, 0x8d70: 16, 0x8d82: 4, 0x8d88: 8, 0x8d94: 4, // RGBA8UI, RGBA32UI, RGBA32I, RGBA16I? (approx), RGBA8I
    0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x8d48: 1, // DEPTH16, DEPTH24, DEPTH32F, D24S8, D32FS8, STENCIL8
    0x8056: 2, 0x8057: 2, 0x8d62: 2, 0x80e1: 4, // RGBA4, RGB5_A1, RGB565, BGRA (ext)
  };
  const TYPE = { 0x1401: 1, 0x1400: 1, 0x1403: 2, 0x1402: 2, 0x140b: 2, 0x8d61: 2, 0x1405: 4, 0x1404: 4, 0x1406: 4, 0x84fa: 4, 0x8033: 2, 0x8034: 2, 0x8363: 2 };
  const CHANNELS = { 0x1908: 4, 0x1907: 4, 0x1903: 1, 0x8227: 2, 0x1909: 1, 0x190a: 2, 0x1906: 1, 0x1902: 1, 0x84f9: 1, 0x8d99: 4, 0x8d94: 4 };
  let unknown = 0;
  const bpp = (internal, format, type) => {
    if (SIZED[internal]) return SIZED[internal];
    if (internal === 0x84f9) return 4; // DEPTH_STENCIL
    const c = CHANNELS[internal] ?? CHANNELS[format];
    const t = TYPE[type];
    if (c && t) return Math.max(c * t, internal === 0x1902 ? t : 1);
    unknown++;
    return 4;
  };

  const ctxState = new WeakMap();
  const st = (gl) => {
    let s = ctxState.get(gl);
    if (!s) ctxState.set(gl, (s = { unit: 0, tex: new Map(), rb: null }));
    return s;
  };
  const cubeFace = (t) => t >= 0x8515 && t <= 0x851a;
  const bindTarget = (t) => (cubeFace(t) ? 0x8513 : t);
  const textures = new Map(); // WebGLTexture -> { levels: Map<key, bytes>, base: {w,h,d,bpp,faces} }
  const renderbuffers = new Map(); // WebGLRenderbuffer -> bytes
  const rbInfo = new Map(); // WebGLRenderbuffer -> "w×h fmt ×samples"
  let draws = 0;
  let framesWithDraws = 0;
  let framesSeen = 0;

  const bound = (gl, target) => st(gl).tex.get(`${st(gl).unit}:${bindTarget(target)}`);
  const rec = (gl, target) => {
    const t = bound(gl, target);
    if (!t) return null;
    let r = textures.get(t);
    if (!r) textures.set(t, (r = { levels: new Map(), base: null }));
    return r;
  };
  const wrap = (name, fn) => {
    const orig = P[name];
    if (!orig) return;
    P[name] = function (...args) {
      try { fn.call(this, ...args); } catch { /* the ledger must never break rendering */ }
      return orig.apply(this, args);
    };
  };

  wrap("activeTexture", function (unit) { st(this).unit = unit - 0x84c0; });
  wrap("bindTexture", function (target, t) { st(this).tex.set(`${st(this).unit}:${target}`, t); });
  wrap("deleteTexture", function (t) { textures.delete(t); });
  wrap("texImage2D", function (target, level, internal, ...rest) {
    let w, h, format, type;
    if (rest.length >= 6) [w, h, , format, type] = rest; // (w, h, border, format, type, pixels|offset)
    else {
      [format, type] = rest; // (format, type, source)
      const s = rest[2];
      w = s?.videoWidth || s?.naturalWidth || s?.displayWidth || s?.width || 0;
      h = s?.videoHeight || s?.naturalHeight || s?.displayHeight || s?.height || 0;
    }
    const r = rec(this, target);
    if (!r) return;
    const b = bpp(internal, format, type);
    r.levels.set(`${target}:${level}`, w * h * b);
    if (level === 0) r.base = { w, h, d: 1, bpp: b, target };
  });
  wrap("texImage3D", function (target, level, internal, w, h, d, border, format, type) {
    const r = rec(this, target);
    if (!r) return;
    r.levels.set(`${target}:${level}`, w * h * d * bpp(internal, format, type));
  });
  const storage = (gl, target, levels, internal, w, h, d) => {
    const r = rec(gl, target);
    if (!r) return;
    const b = bpp(internal);
    const faces = target === 0x8513 ? 6 : 1;
    r.levels.clear();
    r.base = { w, h, d, bpp: b, target, storage: internal.toString(16) };
    for (let l = 0; l < levels; l++) {
      r.levels.set(`s:${l}`, Math.max(1, w >> l) * Math.max(1, h >> l) * Math.max(1, d >> (target === 0x806f ? l : 0)) * b * faces);
    }
  };
  wrap("texStorage2D", function (target, levels, internal, w, h) { storage(this, target, levels, internal, w, h, 1); });
  wrap("texStorage3D", function (target, levels, internal, w, h, d) { storage(this, target, levels, internal, w, h, d); });
  wrap("generateMipmap", function (target) {
    const r = rec(this, target);
    // Textures made with texStorage already have their whole mip chain counted.
    if (!r || !r.base || r.base.storage) return;
    const faces = target === 0x8513 ? 6 : 1;
    const { w, h, bpp: b } = r.base;
    for (let l = 1; Math.max(w >> l, h >> l) >= 1; l++) {
      r.levels.set(`m:${l}`, Math.max(1, w >> l) * Math.max(1, h >> l) * b * faces);
    }
  });
  wrap("bindRenderbuffer", function (target, rb) { st(this).rb = rb; });
  wrap("deleteRenderbuffer", function (rb) { renderbuffers.delete(rb); });
  wrap("renderbufferStorage", function (target, internal, w, h) {
    const rb = st(this).rb;
    if (rb) { renderbuffers.set(rb, w * h * bpp(internal)); rbInfo.set(rb, `${w}x${h} 0x${internal.toString(16)}`); }
  });
  wrap("renderbufferStorageMultisample", function (target, samples, internal, w, h) {
    const rb = st(this).rb;
    if (rb) { renderbuffers.set(rb, w * h * bpp(internal) * Math.max(1, samples)); rbInfo.set(rb, `${w}x${h} 0x${internal.toString(16)} x${samples}`); }
  });
  for (const n of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
    wrap(n, () => { draws++; });
  }

  let lastDraws = 0;
  const tick = () => {
    framesSeen++;
    if (draws !== lastDraws) framesWithDraws++;
    lastDraws = draws;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const MB = 1048576;
  window.__glmem = (detail) => {
    if (detail) {
      // Largest allocations first, for finding what the memory is made of.
      const items = [];
      for (const r of textures.values()) {
        let b = 0;
        for (const v of r.levels.values()) b += v;
        items.push({ kind: "texture", w: r.base?.w ?? null, h: r.base?.h ?? null, levels: r.levels.size, MB: b / 1048576 });
      }
      for (const [rb, b] of renderbuffers) items.push({ kind: "renderbuffer", MB: b / 1048576, info: rbInfo.get(rb) ?? null });
      return items.sort((a, b) => b.MB - a.MB);
    }
    let tex = 0;
    for (const r of textures.values()) for (const b of r.levels.values()) tex += b;
    let rbs = 0;
    for (const b of renderbuffers.values()) rbs += b;
    // The default framebuffer (the canvas): colour + depth/stencil, times MSAA samples when antialias is on.
    let drawingBuffer = 0;
    for (const c of document.querySelectorAll("canvas")) {
      const gl = c.__glmemCtx;
      if (!gl) continue;
      const a = gl.getContextAttributes() || {};
      const px = c.width * c.height;
      const samples = a.antialias ? 4 : 1;
      drawingBuffer += px * (4 + (a.depth || a.stencil ? 4 : 0)) * samples + (a.antialias ? px * 4 : 0);
    }
    return {
      textureMB: tex / MB,
      renderbufferMB: rbs / MB,
      drawingBufferMB_estimated: drawingBuffer / MB,
      totalMB: (tex + rbs + drawingBuffer) / MB,
      textures: textures.size,
      renderbuffers: renderbuffers.size,
      unknownFormats: unknown,
      draws,
      framesWithDraws,
      framesSeen,
    };
  };

  // Remember which canvas owns which context, for the drawing-buffer estimate.
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = getContext.call(this, type, ...rest);
    if (ctx && (type === "webgl2" || type === "webgl")) this.__glmemCtx = ctx;
    return ctx;
  };
})();
