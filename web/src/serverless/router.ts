/**
 * Minimal Express-compatible router so the API route modules in functions/src run unchanged in the browser
 * (free Spark plan: no Cloud Functions). Supports get/post/put/patch/delete/use, :params, middleware chains.
 */
type Handler = (req: any, res: any, next: (err?: unknown) => void) => unknown;
interface Layer { method: string | null; keys: string[]; re: RegExp | null; handlers: Handler[] }

function compile(path: string) {
  const keys: string[] = [];
  const src = path.replace(/\/:([A-Za-z0-9_]+)/g, (_m, k) => { keys.push(k); return "/([^/]+)"; });
  return { keys, re: new RegExp(`^${src}/?$`) };
}

export class MiniRouter {
  layers: Layer[] = [];
  private add(method: string | null, path: string | Handler, handlers: Handler[]) {
    if (typeof path === "function") { this.layers.push({ method, keys: [], re: null, handlers: [path, ...handlers] }); return this; }
    const { keys, re } = compile(path);
    this.layers.push({ method, keys, re, handlers });
    return this;
  }
  get(p: any, ...h: Handler[]) { return this.add("GET", p, h); }
  post(p: any, ...h: Handler[]) { return this.add("POST", p, h); }
  put(p: any, ...h: Handler[]) { return this.add("PUT", p, h); }
  patch(p: any, ...h: Handler[]) { return this.add("PATCH", p, h); }
  delete(p: any, ...h: Handler[]) { return this.add("DELETE", p, h); }
  use(p: any, ...h: Handler[]) { return this.add(null, p, h); }
}

export interface MiniResponse {
  statusCode: number; headers: Record<string, string>; body: unknown; headersSent: boolean;
  status(n: number): MiniResponse; json(v: unknown): MiniResponse; send(v: unknown): MiniResponse;
  setHeader(k: string, v: string): void; type(t: string): MiniResponse;
}

export function makeRes(done: () => void): MiniResponse {
  const res: MiniResponse = {
    statusCode: 200, headers: {}, body: undefined, headersSent: false,
    status(n) { res.statusCode = n; return res; },
    json(v) { res.headers["content-type"] ??= "application/json"; res.body = v; res.headersSent = true; done(); return res; },
    send(v) { res.body = v; res.headersSent = true; done(); return res; },
    setHeader(k, v) { res.headers[k.toLowerCase()] = v; },
    type(t) { res.headers["content-type"] = t === "html" ? "text/html" : t; return res; },
  };
  return res;
}

/** Runs the router like Express: layers in order, next() advances, next(err) jumps to the error handler. */
export function run(router: MiniRouter, req: any, res: MiniResponse, onError: (e: unknown) => void, onEnd: () => void) {
  const matching: { layer: Layer; params: Record<string, string> }[] = [];
  for (const layer of router.layers) {
    if (layer.method && layer.method !== req.method) continue;
    if (!layer.re) { matching.push({ layer, params: {} }); continue; }
    const m = layer.re.exec(req.path);
    if (!m) continue;
    matching.push({ layer, params: Object.fromEntries(layer.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) });
  }
  const stack: { fn: Handler; params: Record<string, string> }[] = matching.flatMap(({ layer, params }) => layer.handlers.map((fn) => ({ fn, params })));
  let i = 0;
  const next = (err?: unknown) => {
    if (err) return onError(err);
    if (res.headersSent) return;
    const item = stack[i++];
    if (!item) return onEnd();
    req.params = item.params;
    try {
      const out = item.fn(req, res, next) as any;
      if (out && typeof out.catch === "function") out.catch(next);
    } catch (e) { next(e); }
  };
  next();
}
