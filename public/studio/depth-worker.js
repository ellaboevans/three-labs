/*
 * Relief's depth worker (PHASES "Phase 8a"). Runs the depth model off the main thread.
 * A classic worker served by the studio itself. It is given the already-checked bytes of the
 * model and the runtime (the page verified every file against its pinned SHA-256), so it never
 * fetches anything. One estimate per worker: the page ends the worker afterwards, which frees
 * the model's memory.
 */
self.onmessage = async (e) => {
  const m = e.data;
  if (!m || m.type !== "estimate") return;
  const say = (stage) => self.postMessage({ type: "stage", stage });
  try {
    say("preparing");
    const ort = await import(m.ortUrl);
    ort.env.wasm.wasmPaths = { mjs: m.loaderUrl, wasm: m.wasmUrl };
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    const model = new Uint8Array(m.model);
    let session = null, used = null;
    const t0 = performance.now();
    for (const ep of m.useGpu ? ["webgpu", "wasm"] : ["wasm"]) {
      try {
        session = await ort.InferenceSession.create(model, { executionProviders: [ep] });
        used = ep;
        break;
      } catch (err) {
        if (ep === "wasm") throw err;
      }
    }
    const createMs = performance.now() - t0;
    say("estimating");
    const input = new ort.Tensor("float32", new Float32Array(m.input), [1, 3, m.size, m.size]);
    const t1 = performance.now();
    const out = await session.run({ [session.inputNames[0]]: input });
    const runMs = performance.now() - t1;
    const o = out[session.outputNames[0]];
    const depth = Float32Array.from(await o.getData());
    await session.release();
    self.postMessage({ type: "done", depth, dims: Array.from(o.dims), ep: used, createMs, runMs }, [depth.buffer]);
  } catch (err) {
    self.postMessage({ type: "error", error: String((err && err.message) || err).slice(0, 400) });
  }
};
