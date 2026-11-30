import * as ort from "/ort/ort.all.min.mjs";
ort.env.wasm.wasmPaths = "/ort/"; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
let sess, inMeta, inName, outName;
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "init") {
      const t0 = performance.now();
      const buf = await (await fetch(m.url)).arrayBuffer(); const tFetch = performance.now() - t0;
      const t1 = performance.now();
      sess = await ort.InferenceSession.create(buf, { executionProviders: [m.ep] });
      inName = sess.inputNames[0]; outName = sess.outputNames[0];
      inMeta = sess.inputMetadata[0] ?? sess.inputMetadata[inName];
      self.postMessage({ type: "ready", fetchMs: tFetch, createMs: performance.now() - t1, inName, outName, inType: inMeta?.type, hasF16: typeof Float16Array !== "undefined", webgpuInWorker: !!self.navigator?.gpu });
    } else if (m.type === "infer") {
      let data = m.data;
      if (inMeta?.type === "float16") data = new Float16Array(m.data);
      const t = new ort.Tensor(inMeta?.type ?? "float32", data, [1, 3, 518, 518]);
      const t0 = performance.now();
      const out = await sess.run({ [inName]: t });
      const ms = performance.now() - t0;
      const o = out[outName]; const arr = Float32Array.from(await o.getData());
      self.postMessage({ type: "done", ms, dims: o.dims, out: arr }, [arr.buffer]);
    }
  } catch (err) { self.postMessage({ type: "error", error: String(err?.message ?? err).slice(0, 600) }); }
};
