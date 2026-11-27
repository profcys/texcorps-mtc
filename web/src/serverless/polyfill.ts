// Node globals the shared API code expects (Buffer, process.env) — loaded before the in-browser backend.
import { Buffer } from "buffer";
const g = globalThis as any;
g.Buffer ??= Buffer;
g.process ??= { env: {} };
g.process.env ??= {};
export {};
