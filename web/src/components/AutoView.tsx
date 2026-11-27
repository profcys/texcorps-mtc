import { labelOf, valueOf } from "@shared/labels";
import { List } from "./ui";

const HIDE = ["id", "_path", "teamId", "createdBy", "updatedBy", "updatedAt"];
const cell = (v: unknown): string => (v == null ? "-" : Array.isArray(v) ? v.map((x) => (typeof x === "object" ? Object.values(x ?? {}).map(valueOf).join(" ") : valueOf(x))).join("; ") : typeof v === "object" ? Object.entries(v as object).map(([k, x]) => `${labelOf(k)}: ${typeof x === "object" ? JSON.stringify(x) : valueOf(x)}`).join(", ") : valueOf(v));

/** Generic report data renderer — readable tables instead of raw JSON. */
export function AutoView({ data, depth = 0 }: { data: unknown; depth?: number }) {
  if (data == null || data === "") return <span className="text-slate-400">-</span>;
  if (typeof data !== "object") return <span>{valueOf(data)}</span>;
  if (Array.isArray(data)) {
    if (!data.length) return <span className="text-slate-400">-</span>;
    if (data.every((x) => x == null || typeof x !== "object")) return <List items={data.map(valueOf)} />;
    const cols = [...new Set(data.flatMap((x) => Object.keys(x ?? {})))].filter((k) => !HIDE.includes(k)).slice(0, 7);
    return <div className="overflow-x-auto"><table className="tbl text-xs"><thead><tr>{cols.map((c) => <th key={c}>{labelOf(c)}</th>)}</tr></thead><tbody>{data.map((x: any, i) => <tr key={i}>{cols.map((c) => <td key={c}>{cell(x?.[c])}</td>)}</tr>)}</tbody></table></div>;
  }
  const entries = Object.entries(data as Record<string, unknown>).filter(([k, v]) => v != null && v !== "" && !HIDE.includes(k));
  if (depth > 1) return <span>{entries.map(([k, v]) => `${labelOf(k)}: ${cell(v)}`).join(" · ")}</span>;
  return <table className="tbl text-sm"><tbody>{entries.map(([k, v]) => <tr key={k}><td className="w-48 font-medium">{labelOf(k)}</td><td>{v && typeof v === "object" ? <AutoView data={v} depth={depth + 1} /> : valueOf(v)}</td></tr>)}</tbody></table>;
}
