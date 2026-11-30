/**
 * Share links (ADR-004 §5, "Share links as built"): a setup carried in the address's fragment,
 * `…/studio#s=<code>`. The fragment never leaves the browser (it is not sent with the request for
 * the page), so a shared setup reaches no server, ours or anyone's (RULES 2).
 *
 * What a link carries is the scene document, and only that: lights, camera, backdrop, the set and
 * the product with its settings. Never pictures or models: a product the user brought appears in a
 * link only as its name, size and content key, and only when it is the one on the turntable. The
 * recipient sees it as missing until they import the same file. Quality is a setting of each
 * device, so it is not in the link either.
 *
 * Links are untrusted input (RULES 28) and are read strictly: a size limit before anything is
 * decoded, a fixed alphabet, a cap on the decompressed size (so a small link cannot inflate into a
 * large one), strict JSON, no fields beyond the document's own, and the document's full field-by-field
 * validation. Anything else is refused with a reason, and the studio carries on unchanged.
 */
import { DOC_VERSION, validateDoc, type StudioDoc } from "./doc";
import type { QualitySetting } from "./quality";

/** The fragment parameter: `#s=…`. */
export const SHARE_PARAM = "s";
/**
 * The longest code accepted, in characters (the part after `#s=`). A full setup with a product of
 * the user's own is about 700 characters; 4096 leaves room for later fields and stays well inside
 * what browsers, chat apps and mail clients keep intact.
 */
export const SHARE_MAX_CHARS = 4096;
/** The most a code may decompress to, in bytes. A setup is about 1.5 KB of JSON. */
export const SHARE_MAX_JSON = 16 * 1024;

/**
 * Formats: "1." is the setup as JSON, compressed (deflate-raw), base64url. "0." is the same JSON
 * uncompressed, written by browsers without CompressionStream. Both are read.
 */
const CODE = /^([01])\.([A-Za-z0-9_-]+)$/;

/** The shareable part of a document: everything but quality, and only the product on the turntable. */
export function shareable(doc: StudioDoc): Omit<StudioDoc, "quality"> {
  const s = doc.subject;
  return {
    v: doc.v,
    mood: doc.mood,
    identity: { flag: { country: "GH", visible: true } },
    backdrop: { color: doc.backdrop.color, kind: doc.backdrop.kind },
    subject: {
      id: s.id,
      spin: s.spin,
      bottle: { heightCm: s.bottle.heightCm, shoulder: s.bottle.shoulder, tint: s.bottle.tint, liquid: s.bottle.liquid },
      watch: { metal: s.watch.metal, dial: s.watch.dial, strap: s.watch.strap },
      ring: { metal: s.ring.metal, gem: s.ring.gem },
      // a product of the user's own: its name, size and key only, and only when it is on the turntable
      import: s.id === "import" && s.import ? { key: s.import.key, name: s.import.name, heightCm: s.import.heightCm, aspect: s.import.aspect } : null,
      picture:
        s.id === "picture" && s.picture
          ? {
              key: s.picture.key,
              name: s.picture.name,
              rung: s.picture.rung,
              suggested: s.picture.suggested,
              heightCm: s.picture.heightCm,
              aspect: s.picture.aspect,
              cardAspect: s.picture.cardAspect,
              material: s.picture.material,
              thicknessMm: s.picture.thicknessMm,
              wrap: s.picture.wrap,
              reliefDepth: s.picture.reliefDepth,
            }
          : null,
    },
    lights: {
      key: { ...doc.lights.key, pos: [...doc.lights.key.pos] },
      fill: { ...doc.lights.fill, pos: [...doc.lights.fill.pos] },
      rim: { ...doc.lights.rim, pos: [...doc.lights.rim.pos] },
    },
    preset: doc.preset,
    set: { props: doc.set.props, cards: doc.set.cards },
    camera: { ...doc.camera, pose: { ...doc.camera.pose } },
  };
}

/* ------------------------------------------------------------------ */
/* base64url, strict                                                   */
/* ------------------------------------------------------------------ */

const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const INDEX = new Map([...ALPHA].map((c, i) => [c, i]));

export function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHA[(n >> 18) & 63] + ALPHA[(n >> 12) & 63];
    if (b !== undefined) out += ALPHA[(n >> 6) & 63];
    if (c !== undefined) out += ALPHA[n & 63];
  }
  return out;
}

/** Null for anything that is not canonical unpadded base64url. */
export function fromBase64Url(s: string): Uint8Array | null {
  if (s.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (i + k < s.length ? INDEX.get(s[i + k]) : 0));
    if (v.some((x) => x === undefined)) return null;
    const n = (v[0]! << 18) | (v[1]! << 12) | (v[2]! << 6) | v[3]!;
    const left = s.length - i;
    out[o++] = (n >> 16) & 255;
    if (left > 2) out[o++] = (n >> 8) & 255;
    else if ((n >> 8) & 255) return null; // stray bits: not canonical
    if (left > 3) out[o++] = n & 255;
    else if (left > 2 && n & 255) return null;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Compression, with a hard cap on what comes out                      */
/* ------------------------------------------------------------------ */

const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Inflates, stopping as soon as the output passes `max` bytes. Null if it is not deflate data or too big. */
async function inflate(bytes: Uint8Array, max: number): Promise<Uint8Array | "too big" | null> {
  try {
    const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => undefined);
        return "too big";
      }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.byteLength;
    }
    return out;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Encode and decode                                                   */
/* ------------------------------------------------------------------ */

/** The code for a setup: the part after `#s=`. Deterministic: the same setup gives the same code. */
export async function encodeShare(doc: StudioDoc): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(shareable(doc)));
  if (!canCompress()) return `0.${toBase64Url(json)}`;
  return `1.${toBase64Url(await deflate(json))}`;
}

/** The share code in an address fragment (`#s=…`), or null if the fragment has none. */
export function shareCodeIn(hash: string): string | null {
  if (typeof hash !== "string" || !hash.startsWith("#")) return null;
  const params = new URLSearchParams(hash.slice(1));
  return params.get(SHARE_PARAM);
}

/** What a shared link turned out to be. `local`: the product on its turntable is one the sender brought. */
export type ShareResult =
  | { ok: true; doc: StudioDoc; local: { kind: "import" | "picture"; name: string } | null }
  | { ok: false; error: string };

/** No control characters, line or paragraph separators, or bidirectional overrides in a product's name. */
const NAME_OK = /^[^\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]+$/;

/** The first key in `raw` that the clean document does not have, as a path; null if none. */
function extraKey(raw: unknown, clean: unknown, at: string): string | null {
  if (raw === null || typeof raw !== "object") return null;
  if (Array.isArray(raw)) {
    if (!Array.isArray(clean) || raw.length !== clean.length) return at;
    for (let i = 0; i < raw.length; i++) {
      const e = extraKey(raw[i], clean[i], `${at}[${i}]`);
      if (e) return e;
    }
    return null;
  }
  if (clean === null || typeof clean !== "object") return at;
  for (const k of Object.keys(raw)) {
    const path = at ? `${at}.${k}` : k;
    if (!Object.prototype.hasOwnProperty.call(clean, k)) return path;
    const e = extraKey((raw as Record<string, unknown>)[k], (clean as Record<string, unknown>)[k], path);
    if (e) return e;
  }
  return null;
}

/**
 * Reads a share code. `quality` is this device's own setting, which the setup takes on. Never
 * throws; the error says what was wrong, in words a user can act on.
 */
export async function decodeShare(code: unknown, quality: QualitySetting): Promise<ShareResult> {
  const bad = (why: string): ShareResult => ({ ok: false, error: why });
  if (typeof code !== "string" || code.length === 0) return bad("the link has no setup in it");
  if (code.length > SHARE_MAX_CHARS) return bad(`the link is too long (${code.length} characters; the most a studio link can be is ${SHARE_MAX_CHARS})`);
  const m = CODE.exec(code);
  if (!m) return bad("the link is not a studio link, or it was cut short or changed");
  const bytes = fromBase64Url(m[2]);
  if (!bytes) return bad("the link was cut short or changed");
  let json: Uint8Array;
  if (m[1] === "1") {
    if (!canCompress()) return bad("this browser cannot read compressed links");
    const r = await inflate(bytes, SHARE_MAX_JSON);
    if (r === "too big") return bad(`the setup in the link is larger than ${SHARE_MAX_JSON / 1024} KB`);
    if (!r) return bad("the link was cut short or changed");
    json = r;
  } else {
    if (bytes.byteLength > SHARE_MAX_JSON) return bad(`the setup in the link is larger than ${SHARE_MAX_JSON / 1024} KB`);
    json = bytes;
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(json);
  } catch {
    return bad("the setup in the link is not readable text");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return bad("the setup in the link is damaged");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return bad("the setup in the link is damaged");
  const r = raw as Record<string, unknown>;
  if (r.v !== DOC_VERSION) return bad(`the link was made by a ${typeof r.v === "number" && r.v > DOC_VERSION ? "newer" : "different"} version of the studio (setup version ${JSON.stringify(r.v)}, this studio reads ${DOC_VERSION})`);
  if ("quality" in r) return bad("the link carries a field a studio link never has (quality)");
  const v = validateDoc({ ...r, quality });
  if (!v.ok) return bad(`the setup in the link is not valid: ${v.error}`);
  const doc = v.doc;
  // nothing beyond the document's own fields, anywhere
  const extra = extraKey(raw, shareable(doc), "");
  if (extra) return bad(`the link carries a field a studio setup does not have (${extra})`);
  // a link carries a product of the sender's own only when it is on the turntable
  const s = doc.subject;
  if ((s.import && s.id !== "import") || (s.picture && s.id !== "picture")) return bad("the link carries a product that is not on the turntable");
  const local = s.id === "import" && s.import ? { kind: "import" as const, name: s.import.name } : s.id === "picture" && s.picture ? { kind: "picture" as const, name: s.picture.name } : null;
  if (local && !NAME_OK.test(local.name)) return bad("the product's name in the link has characters a name cannot have");
  return { ok: true, doc, local };
}
