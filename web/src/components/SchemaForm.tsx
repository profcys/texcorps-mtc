import { BMC_BLOCKS, EVIDENCE_LEVELS, stakeholderRolesFor, type FieldDef } from "@shared/constants";
import { useI18n } from "../lib/i18n";
import { Field, cx } from "./ui";

export type Lookups = { hypotheses?: any[]; evidence?: any[]; businessType?: string };

/** Renders any FieldDef[] (worksheets A–H, CRUD forms). Lists are edited one item per line. */
export function SchemaForm({ fields, value, onChange, lookups = {}, disabled, cols = 2 }: { fields: FieldDef[]; value: Record<string, any>; onChange: (v: Record<string, any>) => void; lookups?: Lookups; disabled?: boolean; cols?: 1 | 2 }) {
  const { t, locale } = useI18n();
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  return (
    <div className={cx("grid gap-3", cols === 2 && "md:grid-cols-2")}>
      {fields.map((f) => {
        const v = value[f.key];
        const label = locale === "en" && f.en ? f.en : f.ko;
        const wide = ["textarea", "list", "evidenceRefs"].includes(f.type);
        let input;
        switch (f.type) {
          case "textarea": input = <textarea className="input min-h-[88px]" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.hint} />; break;
          case "number": input = <input type="number" className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value === "" ? undefined : Number(e.target.value))} />; break;
          case "date": input = <input type="date" className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)} />; break;
          case "datetime": input = <input type="datetime-local" className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)} />; break;
          case "checkbox": input = <input type="checkbox" className="h-4 w-4" disabled={disabled} checked={Boolean(v)} onChange={(e) => set(f.key, e.target.checked)} />; break;
          case "select": input = <select className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)}><option value="">{t("선택", "Select")}</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</select>; break;
          case "list": input = <textarea className="input min-h-[88px]" disabled={disabled} value={(Array.isArray(v) ? v : []).join("\n")} onChange={(e) => set(f.key, e.target.value.split("\n"))} placeholder={t("한 줄에 하나씩 입력", "One item per line")} />; break;
          case "evidenceLevel": input = <select className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)}><option value="">{t("미분류", "Unclassified")}</option>{EVIDENCE_LEVELS.map((l) => <option key={l.key} value={l.key}>{l.key} · {locale === "en" ? l.en : l.ko}</option>)}</select>; break;
          case "bmcBlock": input = <select className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)}><option value="">-</option>{BMC_BLOCKS.map((b) => <option key={b.key} value={b.key}>{locale === "en" ? b.en : b.ko}</option>)}</select>; break;
          case "role": input = <><input list={`roles-${f.key}`} className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)} /><datalist id={`roles-${f.key}`}>{stakeholderRolesFor(lookups.businessType as any).map((r) => <option key={r.key} value={r.ko} />)}</datalist></>; break;
          case "hypothesis": input = <select className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)}><option value="">-</option>{(lookups.hypotheses ?? []).map((h) => <option key={h.id} value={h.id}>{h.code ? `${h.code} ` : ""}{String(h.statement).slice(0, 80)}</option>)}</select>; break;
          case "evidenceRefs": input = <EvidencePicker value={Array.isArray(v) ? v : []} onChange={(x) => set(f.key, x)} evidence={lookups.evidence ?? []} disabled={disabled} />; break;
          default: input = <input className="input" disabled={disabled} value={v ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.hint} />;
        }
        return <div key={f.key} className={cx(wide && "md:col-span-2")}><Field label={label} hint={f.type !== "textarea" && f.type !== "text" ? f.hint : undefined} required={f.required}>{input}</Field></div>;
      })}
    </div>
  );
}

/** Only registered real evidence can be referenced (spec ch17.2). */
export function EvidencePicker({ value, onChange, evidence, disabled }: { value: string[]; onChange: (v: string[]) => void; evidence: any[]; disabled?: boolean }) {
  const { t } = useI18n();
  if (!evidence.length) return <div className="text-sm text-slate-500">{t("등록된 실제 증거가 없습니다. '증거 관리'에서 먼저 등록하세요.", "No registered real evidence yet.")}</div>;
  return (
    <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2">
      {evidence.map((e) => (
        <label key={e.id} className="flex items-start gap-2 text-sm">
          <input type="checkbox" disabled={disabled} checked={value.includes(e.id)} onChange={(ev) => onChange(ev.target.checked ? [...value, e.id] : value.filter((x) => x !== e.id))} className="mt-1" />
          <span><b>{e.code ?? e.id}</b> [{e.level}] {e.direction === "support" ? "지지" : e.direction === "refute" ? "반증" : "중립"} · {String(e.quote ?? e.observedBehavior ?? e.pastBehavior ?? e.source ?? "").slice(0, 70)}</span>
        </label>
      ))}
    </div>
  );
}
