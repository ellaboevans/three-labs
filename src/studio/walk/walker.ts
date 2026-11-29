/**
 * The first-person walker (ADR-005 item 7, PRD-004 stage A): a capsule moved by Rapier's kinematic
 * character controller through the collision proxies (`proxies.ts`). No React and no three.js, so
 * the same code runs in the browser and in the Node tests (walk.test.ts).
 *
 * Rapier is passed in rather than imported, so loading this module costs nothing: the studio loads
 * Rapier (about 2 MB with its WebAssembly inlined, never fetched from anywhere else) only when the
 * user first walks.
 *
 * The floor is flat everywhere, so the walker moves in x and z only: no gravity, no climbing, no
 * steps. Anything with a proxy stops it; it slides along what it touches.
 */
import type RAPIER from "@dimforge/rapier3d-compat";
import { WALKABLE, type Proxy } from "./proxies";

export type Rapier = typeof RAPIER;

/**
 * The walker's body: a capsule 0.3 m in radius, 1.82 m tall standing on the floor, eye at 1.6 m
 * (PRD-004). The controller keeps `skin` metres between the capsule and anything it touches.
 */
export const BODY = { radius: 0.3, half: 0.6, skin: 0.02, eye: 1.6 } as const;
/** Height of the capsule's centre: its bottom is `skin` above the floor. */
export const CENTRE_Y = BODY.skin + BODY.radius + BODY.half;
/** Walking and hurrying (Shift), metres per second. */
export const SPEED = { walk: 1.4, hurry: 3.0 } as const;

export interface Walk {
  /** The walker's position on the floor (the capsule's axis). Read-only; changes with `move` and `place`. */
  readonly pos: { readonly x: number; readonly z: number };
  /** Replace the proxies that come from the scene document (lights, camera, cards, props). */
  setDynamic: (proxies: Proxy[]) => void;
  /** Move by (dx, dz) metres, stopping at and sliding along whatever is in the way. */
  move: (dx: number, dz: number) => void;
  /** The nearest free spot to (x, z), searched outward in rings; the walker is put there. */
  placeNear: (x: number, z: number) => { x: number; z: number };
  /** Put the walker exactly at (x, z) if it fits there; false (and no move) if it does not. */
  placeAt: (x: number, z: number) => boolean;
  /** Proxies the capsule overlaps now, by tag. Always empty unless something moved onto the walker. */
  overlapping: () => string[];
  /** The tag of the proxy the last `move` was stopped or deflected by, if any. */
  lastHit: () => string | null;
  free: () => void;
}

function colliderFor(R: Rapier, p: Proxy) {
  const d =
    p.kind === "box"
      ? R.ColliderDesc.cuboid(p.h[0], p.h[1], p.h[2]).setRotation({ x: p.q[0], y: p.q[1], z: p.q[2], w: p.q[3] })
      : p.kind === "cyl"
        ? R.ColliderDesc.cylinder(p.hh, p.r)
        : R.ColliderDesc.ball(p.r);
  return d.setTranslation(p.c[0], p.c[1], p.c[2]);
}

/** The walkable floor, inset by the walker's radius: where its axis may be. */
const clampX = (x: number) => Math.min(WALKABLE.x1 - BODY.radius - BODY.skin, Math.max(WALKABLE.x0 + BODY.radius + BODY.skin, x));
const clampZ = (z: number) => Math.min(WALKABLE.z1 - BODY.radius - BODY.skin, Math.max(WALKABLE.z0 + BODY.radius + BODY.skin, z));

export function createWalk(R: Rapier, statics: Proxy[], start: { x: number; z: number } = { x: 0, z: 11 }): Walk {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  const tags = new Map<number, string>();
  const add = (p: Proxy) => {
    const c = world.createCollider(colliderFor(R, p));
    tags.set(c.handle, p.tag);
    return c;
  };
  for (const p of statics) add(p);
  let dynamic: ReturnType<typeof add>[] = [];

  const shape = new R.Capsule(BODY.half, BODY.radius);
  // where to put the walker: somewhere with a hand's width to spare all round, not wedged in a gap
  const roomy = new R.Capsule(BODY.half, BODY.radius + 0.15);
  const body = world.createCollider(R.ColliderDesc.capsule(BODY.half, BODY.radius).setTranslation(start.x, CENTRE_Y, start.z));
  const ctrl = world.createCharacterController(BODY.skin);
  ctrl.setUp({ x: 0, y: 1, z: 0 });
  ctrl.setSlideEnabled(true);
  ctrl.setMaxSlopeClimbAngle(0);
  ctrl.setMinSlopeSlideAngle(Math.PI / 2);
  ctrl.disableAutostep();
  ctrl.disableSnapToGround();
  ctrl.setApplyImpulsesToDynamicBodies(false);
  world.step(); // builds the broad phase the controller's queries use

  // Reused every frame (RULES 22): no objects made per step on our side.
  const pos = { x: start.x, z: start.z };
  const at = { x: start.x, y: CENTRE_Y, z: start.z };
  const want = { x: 0, y: 0, z: 0 };
  const rot = { x: 0, y: 0, z: 0, w: 1 };
  const collision = new R.CharacterCollision();
  let hit: string | null = null;

  const setAt = (x: number, z: number) => {
    pos.x = at.x = x;
    pos.z = at.z = z;
    body.setTranslation(at);
  };
  const blocked = (x: number, z: number, s = shape) => {
    at.x = x;
    at.z = z;
    const c = world.intersectionWithShape(at, rot, s, undefined, undefined, body);
    at.x = pos.x;
    at.z = pos.z;
    return c !== null;
  };

  // Per step, Rapier itself still makes one small object (`computedMovement()` returns a new
  // vector); nothing else is allocated on our side.
  const walk: Walk = {
    pos,
    setDynamic: (proxies) => {
      for (const c of dynamic) {
        tags.delete(c.handle);
        world.removeCollider(c, false);
      }
      dynamic = proxies.map(add);
      world.step();
      // something may have been moved onto the walker (undo, a preset): step aside
      if (blocked(pos.x, pos.z)) walk.placeNear(pos.x, pos.z);
    },
    move: (dx, dz) => {
      want.x = dx;
      want.z = dz;
      ctrl.computeColliderMovement(body, want);
      const m = ctrl.computedMovement();
      hit = null;
      const n = ctrl.numComputedCollisions();
      if (n > 0) {
        const c = ctrl.computedCollision(n - 1, collision);
        hit = c?.collider ? (tags.get(c.collider.handle) ?? null) : null;
      }
      // The controller keeps a skin's width from everything, but wedged into a sharp corner it
      // can creep in by a fraction of a millimetre. A step that would overlap anything is refused,
      // halved once, and otherwise not taken: the walker never ends a step inside a proxy.
      const nx = clampX(pos.x + m.x), nz = clampZ(pos.z + m.z);
      if (!blocked(nx, nz)) setAt(nx, nz);
      else {
        const hx = clampX(pos.x + m.x / 2), hz = clampZ(pos.z + m.z / 2);
        if (!blocked(hx, hz)) setAt(hx, hz);
      }
    },
    placeNear: (x0, z0) => {
      const x = clampX(x0), z = clampZ(z0);
      if (!blocked(x, z, roomy)) {
        setAt(x, z);
        return { x, z };
      }
      for (let ring = 1; ring <= 40; ring++) {
        const r = ring * 0.25;
        const n = 8 * ring;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          const cx = clampX(x + Math.cos(a) * r), cz = clampZ(z + Math.sin(a) * r);
          if (!blocked(cx, cz, roomy)) {
            setAt(cx, cz);
            return { x: cx, z: cz };
          }
        }
      }
      setAt(x, z); // nowhere free within 10 m: stay put (cannot happen in this room)
      return { x, z };
    },
    placeAt: (x, z) => {
      if (blocked(x, z)) return false;
      setAt(x, z);
      return true;
    },
    overlapping: () => {
      const out: string[] = [];
      world.intersectionsWithShape(at, rot, shape, (c) => {
        out.push(tags.get(c.handle) ?? "?");
        return true;
      }, undefined, undefined, body);
      return out;
    },
    lastHit: () => hit,
    free: () => {
      world.removeCharacterController(ctrl);
      world.free();
    },
  };
  walk.placeNear(start.x, start.z);
  return walk;
}

/** Load Rapier once. Its WebAssembly is inlined in the module; nothing is fetched. */
let loading: Promise<Rapier> | null = null;
export function loadRapier(): Promise<Rapier> {
  loading ??= import("@dimforge/rapier3d-compat").then(async (m) => {
    const R = (m as unknown as { default?: Rapier }).default ?? (m as unknown as Rapier);
    await R.init();
    return R;
  });
  return loading;
}
