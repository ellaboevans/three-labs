import list from "./files.json";

export interface DepthFile {
  role: "model" | "ort" | "loader" | "wasm";
  name: string;
  from: string;
  revision?: string;
  path: string;
  bytes: number;
  sha256: string;
}
export const MODEL_SOURCE: string = list.source;
export const DEPTH_BASE_URL: string = list.baseUrl;
export const DEPTH_FILES = list.files as DepthFile[];
export const DEPTH_TOTAL_BYTES = DEPTH_FILES.reduce((n, f) => n + f.bytes, 0);
