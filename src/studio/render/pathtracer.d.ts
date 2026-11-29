/**
 * The path tracer's classes, imported one file at a time (session.ts) so that each tracer's chunk
 * holds only what it uses. The package's own types describe them; these point at those.
 */
declare module "three-gpu-pathtracer/src/core/WebGLPathTracer.js" {
  export { WebGLPathTracer } from "three-gpu-pathtracer";
}
declare module "three-gpu-pathtracer/src/objects/PhysicalCamera.js" {
  export { PhysicalCamera } from "three-gpu-pathtracer";
}
declare module "three-gpu-pathtracer/src/objects/ShapedAreaLight.js" {
  export { ShapedAreaLight } from "three-gpu-pathtracer";
}
