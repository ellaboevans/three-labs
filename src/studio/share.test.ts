/** Phase 5 (ADR-004 §5): share links carry the scene document, are read strictly, and never carry pictures or models. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mulberry32 } from "../dataviz/rng";
import { defaultDoc, reduce, validateDoc, type StudioDoc } from "./doc";
import { decodeShare, encodeShare, fromBase64Url, shareable, shareCodeIn, SHARE_MAX_CHARS, SHARE_MAX_JSON, toBase64Url } from "./share";
import type { ImportRef, PictureRef } from "./products/catalog";
import { BEFORE_SHARE_KEY, createStudioStore, STORAGE_KEY } from "./store";

const IMPORT: ImportRef = { key: "0123456789abcdef", name: "my-perfume.glb", heightCm: 9.5, aspect: 0.6 };
const PICTURE: PictureRef = {
  key: "fedcba9876543210",
  name: "Grandma's teapot.png",
  rung: "revolve",
  suggested: "card",
  heightCm: 14,
  aspect: 0.8,
  cardAspect: 1.1,
  material: "glass",
  thicknessMm: 3,
  wrap: true,
  reliefDepth: 0.35,
};

/** A setup that differs from the default in every part a link must carry. */
function busy(): StudioDoc {
  let d = defaultDoc();
  d = reduce(d, { type: "applyPreset", key: "highkey" });
  d = reduce(d, { type: "moveLight", id: "key", x: -3.3, z: 1.7 });
  d = reduce(d, { type: "setLight", id: "rim", patch: { intensity: 22.5, temp: 3200, size: 1.9, shape: "octa", y: 2.7 } });
  d = reduce(d, { type: "setBackdrop", color: "#7a2e3b" });
  d = reduce(d, { type: "setProduct", id: "watch" });
  d = reduce(d, { type: "setWatch", patch: { metal: "gold", dial: "#1d3b2a" } });
  d = reduce(d, { type: "setMode", mode: "camera" });
  d = reduce(d, { type: "goShot", shot: "low" });
  d = reduce(d, { type: "setPose", patch: { focal: 85, aperture: 2.2 } });
  d = reduce(d, { type: "setAspect", aspect: "16:9" });
  d = reduce(d, { type: "setExposure", ev: -0.7 });
  d = reduce(d, { type: "setSet", patch: { cards: false, props: false } });
  d = reduce(d, { type: "setSpin", spin: true });
  return { ...d, mood: "daylight" };
}

describe("share links", () => {
  it("reproduce the setup exactly, taking quality from the device that opens them", async () => {
    for (const d of [defaultDoc(), busy(), { ...busy(), quality: "cinema" as const }]) {
      const code = await encodeShare(d);
      const r = await decodeShare(code, "low");
      assert.ok(r.ok, r.ok ? "" : r.error);
      assert.deepEqual(r.doc, { ...d, quality: "low" });
      assert.equal(r.local, null);
    }
  });

  it("are the same for the same setup", async () => {
    assert.equal(await encodeShare(busy()), await encodeShare(busy()));
  });

  it("carry a product of the user's own only as its name, size and key, and only when it is on the turntable", async () => {
    const withImport = reduce(defaultDoc(), { type: "setImport", ref: IMPORT });
    const withPicture = reduce(withImport, { type: "setPicture", ref: PICTURE });
    // the picture is on the turntable: the import is left out
    const sp = shareable(withPicture);
    assert.equal(sp.subject.import, null);
    assert.deepEqual(sp.subject.picture, PICTURE);
    const r = await decodeShare(await encodeShare(withPicture), "auto");
    assert.ok(r.ok);
    assert.deepEqual(r.local, { kind: "picture", name: PICTURE.name });
    assert.equal(r.doc.subject.import, null);
    // the bottle on the turntable: neither of the user's products is in the link
    const back = reduce(withPicture, { type: "setProduct", id: "bottle" });
    const rb = await decodeShare(await encodeShare(back), "auto");
    assert.ok(rb.ok && rb.doc.subject.import === null && rb.doc.subject.picture === null && rb.local === null);
    const ri = await decodeShare(await encodeShare(reduce(withPicture, { type: "setProduct", id: "import" })), "auto");
    assert.ok(ri.ok);
    assert.deepEqual(ri.local, { kind: "import", name: IMPORT.name });
  });

  it("never hold image or model data: every value is a short scalar", async () => {
    const d = reduce(reduce(defaultDoc(), { type: "setImport", ref: IMPORT }), { type: "setPicture", ref: { ...PICTURE, name: "x".repeat(80) } });
    const json = JSON.stringify(shareable(d));
    const walk = (v: unknown): void => {
      if (typeof v === "string") assert.ok(v.length <= 80 && !/^data:|base64|blob:|https?:/i.test(v), `string ${v.slice(0, 20)}`);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(JSON.parse(json));
    assert.ok(json.length < 2000, `${json.length} bytes of JSON`);
  });

  it("fit well inside the size limit, even at their largest", async () => {
    const big = reduce(defaultDoc(), { type: "setPicture", ref: { ...PICTURE, name: "é".repeat(80) } });
    const code = await encodeShare(big);
    assert.ok(code.length < SHARE_MAX_CHARS / 4, `${code.length} characters`);
    const plain = `0.${toBase64Url(new TextEncoder().encode(JSON.stringify(shareable(big))))}`;
    assert.ok(plain.length < SHARE_MAX_CHARS, `uncompressed: ${plain.length} characters`);
    const r = await decodeShare(plain, "auto");
    assert.ok(r.ok, "the uncompressed format is read too");
  });

  it("are found in the address fragment", () => {
    assert.equal(shareCodeIn("#s=1.abc"), "1.abc");
    assert.equal(shareCodeIn("#x=2&s=0.zz"), "0.zz");
    assert.equal(shareCodeIn("#hello"), null);
    assert.equal(shareCodeIn(""), null);
  });

  it("base64url is strict and round-trips", () => {
    const rnd = mulberry32(3);
    for (let n = 0; n < 40; n++) {
      const b = Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256));
      assert.deepEqual(fromBase64Url(toBase64Url(b)), b);
    }
    assert.equal(fromBase64Url("A"), null, "impossible length");
    assert.equal(fromBase64Url("AB"), null, "stray bits");
    assert.equal(fromBase64Url("AA=="), null, "padding");
    assert.equal(fromBase64Url("AA+/"), null, "standard base64 alphabet");
  });
});

/** A code from raw JSON text, compressed or not, to build bad links with. */
const plainCode = (text: string) => `0.${toBase64Url(new TextEncoder().encode(text))}`;
async function deflatedCode(bytes: Uint8Array): Promise<string> {
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return `1.${toBase64Url(new Uint8Array(await new Response(s).arrayBuffer()))}`;
}
const json = (o: unknown) => JSON.stringify(o);
const base = () => shareable(busy()) as unknown as Record<string, unknown>;
const tweak = (f: (d: Record<string, unknown> & { lights: { key: Record<string, unknown> }; subject: Record<string, unknown>; camera: Record<string, unknown> }) => void) => {
  const d = JSON.parse(json(base()));
  f(d);
  return plainCode(json(d));
};

describe("malformed and oversized links", () => {
  it("are refused with a reason, never thrown", async () => {
    const good = await encodeShare(busy());
    const cases: [string, unknown][] = [
      ["not text", 42],
      ["empty", ""],
      ["too long", "1." + "A".repeat(SHARE_MAX_CHARS)],
      ["unknown format", "2." + good.slice(2)],
      ["no format", good.slice(2)],
      ["characters outside base64url", good.slice(0, 10) + "$" + good.slice(11)],
      ["standard base64", good.replace(/-/g, "+")],
      ["padding", good + "=="],
      ["cut short", good.slice(0, good.length - 7)],
      ["one character changed", good.slice(0, 20) + (good[20] === "A" ? "B" : "A") + good.slice(21)],
      ["not deflate data", "1." + toBase64Url(new TextEncoder().encode("hello, this is not compressed"))],
      ["not UTF-8", "0." + toBase64Url(Uint8Array.of(0xff, 0xfe, 0x7b, 0x7d))],
      ["not JSON", plainCode("{v:4}")],
      ["JSON array", plainCode("[1,2,3]")],
      ["JSON null", plainCode("null")],
      ["deeply nested", plainCode("[".repeat(3000) + "]".repeat(3000))],
      ["older version", tweak((d) => (d.v = 3))],
      ["newer version", tweak((d) => (d.v = 99))],
      ["version as text", tweak((d) => (d.v = "4"))],
      ["carries quality", tweak((d) => (d.quality = "cinema"))],
      ["extra top-level field", tweak((d) => (d.script = "alert(1)"))],
      ["extra nested field", tweak((d) => (d.lights.key.url = "https://example.com/x.png"))],
      ["prototype key", plainCode(json(base()).replace("{", '{"__proto__":{"polluted":1},'))],
      ["a light out of range", tweak((d) => (d.lights.key.intensity = 41))],
      ["a huge number", plainCode(json(base()).replace(/"intensity":[0-9.]+/, '"intensity":1e999'))],
      ["a light position with four numbers", tweak((d) => (d.lights.key.pos = [1, 2, 3, 4]))],
      ["a colour that is not a colour", tweak((d) => (d.backdrop = { color: "red", kind: "cyc" }))],
      ["an unknown mood", tweak((d) => (d.mood = "dusk"))],
      ["a different flag", tweak((d) => (d.identity = { flag: { country: "US", visible: true } }))],
      ["a hidden flag", tweak((d) => (d.identity = { flag: { country: "GH", visible: false } }))],
      ["an unknown shot", tweak((d) => (d.camera.shot = "dutch"))],
      ["an import that is not on the turntable", tweak((d) => (d.subject.import = { ...IMPORT }))],
      ["a picture that is not on the turntable", tweak((d) => (d.subject.picture = { ...PICTURE }))],
      ["an import with a bad key", tweak((d) => ((d.subject.id = "import"), (d.subject.import = { ...IMPORT, key: "../../etc/passwd" })))],
      ["a name with a line break", tweak((d) => ((d.subject.id = "import"), (d.subject.import = { ...IMPORT, name: "a\nb" })))],
      ["a name with a bidi override", tweak((d) => ((d.subject.id = "import"), (d.subject.import = { ...IMPORT, name: "evil‮gnp.exe" })))],
      ["a name too long", tweak((d) => ((d.subject.id = "import"), (d.subject.import = { ...IMPORT, name: "x".repeat(81) })))],
      ["a picture with image data", tweak((d) => ((d.subject.id = "picture"), (d.subject.picture = { ...PICTURE, data: "data:image/png;base64,iVBORw0KGgo=" })))],
    ];
    for (const [what, code] of cases) {
      const r = await decodeShare(code, "auto");
      assert.equal(r.ok, false, `${what} should be refused`);
      assert.ok(!r.ok && r.error.length > 10, `${what} has a reason`);
    }
    // a well-formed link still works after all that
    assert.ok((await decodeShare(good, "auto")).ok);
  });

  it("cannot inflate into something large (a small link that unpacks to megabytes)", async () => {
    const bomb = new TextEncoder().encode(json({ v: 4, pad: " ".repeat(2 * 1024 * 1024) }));
    const code = await deflatedCode(bomb);
    assert.ok(code.length < SHARE_MAX_CHARS, `the bomb's link is only ${code.length} characters`);
    const r = await decodeShare(code, "auto");
    assert.ok(!r.ok && r.error.includes(`${SHARE_MAX_JSON / 1024} KB`), !r.ok ? r.error : "");
  });

  it("survive random damage: thousands of mutated links never throw, and anything accepted is a valid setup", async () => {
    const rnd = mulberry32(11);
    const good = await encodeShare(busy());
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.=+/$ ";
    let accepted = 0;
    for (let i = 0; i < 3000; i++) {
      let s = good;
      const edits = 1 + Math.floor(rnd() * 4);
      for (let e = 0; e < edits; e++) {
        const at = Math.floor(rnd() * s.length);
        const op = rnd();
        const ch = alphabet[Math.floor(rnd() * alphabet.length)];
        s = op < 0.4 ? s.slice(0, at) + ch + s.slice(at + 1) : op < 0.7 ? s.slice(0, at) + s.slice(at + 1) : s.slice(0, at) + ch + s.slice(at);
      }
      const r = await decodeShare(s, "auto");
      if (r.ok) {
        accepted++;
        const again = validateDoc(r.doc);
        assert.ok(again.ok, "anything accepted validates again");
      } else assert.ok(r.error.length > 0);
    }
    // deflate has no checksum, so a damaged link can still decode to a valid setup; that is fine:
    // it is then an ordinary valid setup. The point is that nothing invalid gets through.
    assert.ok(accepted < 3000);
  });
});

/* ------------------------------------------------------------------ */
/* Opening a link: the store                                           */
/* ------------------------------------------------------------------ */

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}
/** A device that has used the studio in `mood`, with a setup of its own (the ring, Cinema quality). */
function device(mood: "noir" | "daylight") {
  const s = memory();
  const own = { ...reduce(defaultDoc(), { type: "setProduct", id: "ring" }), mood, quality: "cinema" as const };
  s.setItem(STORAGE_KEY, JSON.stringify(own));
  return { s, own };
}

describe("opening a shared link", () => {
  it("in the same room: replaces the setup as one undo step, keeps this device's quality, and keeps the user's own aside", async () => {
    const { s, own } = device("daylight");
    const r = await decodeShare(await encodeShare(busy()), "auto");
    assert.ok(r.ok);
    const store = createStudioStore({ storage: s, sharedMood: r.doc.mood, now: () => 0 });
    assert.equal(store.get().mood, "daylight", "straight in: the link was made in the remembered room");
    store.openShared(r.doc, r);
    const st = store.get();
    assert.deepEqual(st.history.present, { ...busy(), quality: "cinema" });
    assert.deepEqual(st.beforeShare, own);
    assert.ok(st.shareNotice?.ok && /Undo/.test(st.shareNotice.text));
    assert.ok(s.getItem(BEFORE_SHARE_KEY), "kept on the device, not only in memory");
    store.undo();
    assert.deepEqual(store.get().history.present, own, "undo puts the user's setup back");
  });

  it("made in the other room: the entry screen shows first, and whatever room is chosen, the setup opens in it", async () => {
    const { s } = device("noir");
    const r = await decodeShare(await encodeShare(busy()), "auto"); // made in Daylight
    assert.ok(r.ok);
    const store = createStudioStore({ storage: s, sharedMood: r.doc.mood });
    assert.equal(store.get().mood, null, "no room yet: the entry screen asks");
    store.openShared(r.doc, r); // ignored until a room is chosen
    assert.equal(store.get().history.present.subject.id, "ring");
    store.chooseMood("noir");
    store.openShared(r.doc, r);
    const st = store.get();
    assert.equal(st.history.present.mood, "noir", "the session's room, never the link's (RULES 9)");
    assert.equal(st.history.present.subject.id, "watch");
    assert.ok(st.shareNotice && /Daylight/.test(st.shareNotice.text) && /Change mood/.test(st.shareNotice.text));
  });

  it("names a product the user brought as missing, and says how to restore it", async () => {
    const { s } = device("noir");
    const withPic = { ...reduce(defaultDoc(), { type: "setPicture", ref: PICTURE }), mood: "noir" as const };
    const r = await decodeShare(await encodeShare(withPic), "auto");
    assert.ok(r.ok && r.local);
    const store = createStudioStore({ storage: s, sharedMood: "noir" });
    store.openShared(r.doc, r);
    assert.match(store.get().shareNotice!.text, /Grandma's teapot\.png.*missing until you upload the same picture/);
  });

  it("put back and forget: the kept setup returns as one undo step, and is then let go", async () => {
    const { s, own } = device("noir");
    const store = createStudioStore({ storage: s, sharedMood: "noir" });
    const r = await decodeShare(await encodeShare({ ...busy(), mood: "noir" }), "auto");
    assert.ok(r.ok);
    store.openShared(r.doc, r);
    // a second link does not replace what was kept: that is still the user's own
    const r2 = await decodeShare(await encodeShare({ ...defaultDoc(), mood: "noir" }), "auto");
    assert.ok(r2.ok);
    store.openShared(r2.doc, r2);
    assert.deepEqual(store.get().beforeShare, own);
    store.restoreBeforeShare();
    assert.deepEqual(store.get().history.present, own);
    assert.equal(store.get().beforeShare, null);
    assert.equal(s.getItem(BEFORE_SHARE_KEY), null);
    // a fresh store on the same device still has nothing kept
    assert.equal(createStudioStore({ storage: s }).get().beforeShare, null);
  });

  it("a link that cannot be read changes nothing and says why", () => {
    const { s, own } = device("noir");
    const store = createStudioStore({ storage: s });
    store.shareFailed("the link was cut short or changed");
    assert.deepEqual(store.get().history.present, own);
    assert.ok(store.get().shareNotice && !store.get().shareNotice!.ok && /unchanged/.test(store.get().shareNotice!.text));
  });
});
