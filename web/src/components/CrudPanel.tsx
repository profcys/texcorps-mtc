import { useState, type ReactNode } from "react";
import type { FieldDef } from "@shared/constants";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { SchemaForm, type Lookups } from "./SchemaForm";
import { Button, Card, Empty, ErrorBox, Modal, Spinner, useAction } from "./ui";

export type Column = { key: string; label: string; render?: (row: any) => ReactNode };

/** Generic list + create/edit/delete for team sub-collections served by teamCrud(). */
export function CrudPanel({ title, path, fields, columns, defaults = {}, lookups, readOnly, rowActions, toPayload, intro, tone, onChanged }: {
  title: ReactNode; path: string; fields: FieldDef[]; columns: Column[]; defaults?: Record<string, any>; lookups?: Lookups; readOnly?: boolean;
  rowActions?: (row: any, reload: () => void) => ReactNode; toPayload?: (v: Record<string, any>) => Record<string, any>; intro?: ReactNode; tone?: "s1" | "s2" | "navy"; onChanged?: () => void;
}) {
  const { t } = useI18n();
  const { data, error, loading, reload } = useApi<any[]>(path, [path]);
  const [edit, setEdit] = useState<Record<string, any> | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const a = useAction();
  const clean = (v: Record<string, any>) => {
    const out: Record<string, any> = {};
    for (const f of fields) {
      let x = v[f.key];
      if (f.type === "list") x = (x ?? []).map((s: string) => String(s).trim()).filter(Boolean);
      if (x === "" || x === undefined) continue;
      out[f.key] = x;
    }
    return toPayload ? toPayload({ ...v, ...out }) : out;
  };
  const save = async () => {
    const body = clean(edit!);
    const r: any = await a.run("save", () => (edit!.id ? api.patch(`${path}/${edit!.id}`, body) : api.post(path, body)), t("저장되었습니다.", "Saved."));
    if (r) { setWarnings(r.warnings ?? []); setEdit(null); reload(); onChanged?.(); }
  };
  const del = async (row: any) => {
    if (!window.confirm(t("삭제하시겠습니까? 삭제 기록이 남습니다.", "Delete? This is logged."))) return;
    if (await a.run("del", () => api.del(`${path}/${row.id}`), t("삭제되었습니다.", "Deleted."))) { reload(); onChanged?.(); }
  };
  return (
    <Card title={title} tone={tone} actions={!readOnly && <Button onClick={() => { a.setError(null); setEdit({ ...defaults }); }}>+ {t("추가", "Add")}</Button>}>
      {intro}
      {warnings.length > 0 && <div className="mb-2 rounded-md bg-orange-50 p-2 text-sm text-orange-800">{warnings.map((w) => <div key={w}>⚠ {w}</div>)}</div>}
      {loading && !data ? <Spinner /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data?.length ? <Empty>{t("아직 등록된 항목이 없습니다.", "Nothing yet.")}</Empty> : (
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}<th className="w-40" /></tr></thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id}>
                  {columns.map((c) => <td key={c.key}>{c.render ? c.render(row) : Array.isArray(row[c.key]) ? row[c.key].join(", ") : String(row[c.key] ?? "")}</td>)}
                  <td className="whitespace-nowrap text-right">
                    {rowActions?.(row, reload)}
                    {!readOnly && <Button variant="ghost" onClick={() => { a.setError(null); setEdit({ ...row }); }}>{t("편집", "Edit")}</Button>}
                    {!readOnly && <Button variant="ghost" className="text-rose-600" onClick={() => del(row)}>{t("삭제", "Delete")}</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? t("편집", "Edit") : t("새 항목", "New")} wide>
        {edit && <SchemaForm fields={fields} value={edit} onChange={setEdit} lookups={lookups} />}
        <div className="mt-3"><ErrorBox error={a.error} /></div>
        <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" onClick={() => setEdit(null)}>{t("취소", "Cancel")}</Button><Button busy={a.busy === "save"} onClick={save}>{t("저장", "Save")}</Button></div>
      </Modal>
    </Card>
  );
}
