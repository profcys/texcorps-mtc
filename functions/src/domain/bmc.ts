import { Ctx, HttpError, audit, nowIso } from "../context.js";
import { BMC_BLOCKS, BMC_BLOCK_KEYS, BMCBlockKey } from "../shared/constants.js";
import type { BMCBlocks, BMCItem, BMCVersion, Hypothesis, Team } from "../shared/types.js";

export function emptyBlocks(): BMCBlocks {
  return Object.fromEntries(BMC_BLOCK_KEYS.map((k) => [k, []])) as unknown as BMCBlocks;
}

export function normalizeBlocks(input: any, newId: () => string): BMCBlocks {
  const out = emptyBlocks();
  for (const k of BMC_BLOCK_KEYS) {
    const arr = Array.isArray(input?.[k]) ? input[k] : [];
    out[k] = arr
      .map((it: any) => (typeof it === "string" ? { id: newId(), text: it, origin: "user" } : it))
      .filter((it: any) => it && typeof it.text === "string")
      .map((it: any): BMCItem => ({
        id: String(it.id || newId()), text: String(it.text).slice(0, 2000),
        origin: ["upload", "user", "ai_accepted", "ai_modified"].includes(it.origin) ? it.origin : "user",
        hypothesisIds: Array.isArray(it.hypothesisIds) ? it.hypothesisIds.map(String) : [],
        evidenceIds: Array.isArray(it.evidenceIds) ? it.evidenceIds.map(String) : [],
        validationIds: Array.isArray(it.validationIds) ? it.validationIds.map(String) : [],
        note: it.note ? String(it.note).slice(0, 1000) : undefined,
      }));
  }
  return out;
}

export interface BlockDiff { block: BMCBlockKey; added: BMCItem[]; removed: BMCItem[]; modified: { before: BMCItem; after: BMCItem }[] }
export function diffBlocks(a: BMCBlocks, b: BMCBlocks): BlockDiff[] {
  return BMC_BLOCK_KEYS.map((k) => {
    const A = new Map((a[k] ?? []).map((i) => [i.id, i]));
    const B = new Map((b[k] ?? []).map((i) => [i.id, i]));
    const added = [...B.values()].filter((i) => !A.has(i.id));
    const removed = [...A.values()].filter((i) => !B.has(i.id));
    const modified = [...B.values()].filter((i) => A.has(i.id) && A.get(i.id)!.text !== i.text).map((i) => ({ before: A.get(i.id)!, after: i }));
    return { block: k, added, removed, modified };
  });
}

export function blocksToText(blocks: BMCBlocks): string {
  return BMC_BLOCKS.map((b) => `■ ${b.ko} (${b.en})\n${(blocks[b.key] ?? []).map((i) => `- [${i.id}] ${i.text}${i.origin === "ai_accepted" ? " (AI 제안 수락)" : ""}`).join("\n") || "- (미작성)"}`).join("\n");
}

export async function latestVersion(ctx: Ctx, teamId: string): Promise<(BMCVersion & { id: string }) | null> {
  const vs = await ctx.deps.store.list<BMCVersion>(`teams/${teamId}/bmcVersions`, { orderBy: "versionNo", desc: true, limit: 1 });
  return vs[0] ?? null;
}

/** Saves a new immutable BMC version (V0, V1, …) and flags affected validations for re-validation (spec:ch6.4). */
export async function commitVersion(ctx: Ctx, teamId: string, blocks: BMCBlocks, opts: { reason?: string; stage?: BMCVersion["stage"]; milestone?: BMCVersion["milestone"] }) {
  const prev = await latestVersion(ctx, teamId);
  const versionNo = prev ? prev.versionNo + 1 : 0;
  const id = `v${versionNo}`;
  const v: Omit<BMCVersion, "id"> = {
    versionNo, label: `V${versionNo}`, blocks, reason: opts.reason ?? "", stage: opts.stage ?? "manual",
    milestone: opts.milestone ?? (versionNo === 0 ? "initial" : null), parentVersionId: prev?.id ?? null,
    createdAt: nowIso(ctx.deps), createdBy: ctx.uid,
  };
  await ctx.deps.store.set(`teams/${teamId}/bmcVersions/${id}`, v);
  await ctx.deps.store.update(`teams/${teamId}`, { currentBmcVersionId: id, updatedAt: nowIso(ctx.deps) });
  await ctx.deps.store.set(`teams/${teamId}/bmc/draft`, { blocks, baseVersionId: id, updatedAt: nowIso(ctx.deps), dirty: false });
  let flagged: string[] = [];
  if (prev) flagged = await flagRevalidation(ctx, teamId, prev.blocks, blocks);
  await audit(ctx, "bmc.commit", `teams/${teamId}/bmcVersions/${id}`, { teamId, reason: opts.reason, after: { label: v.label, flagged } });
  return { id, ...v, flaggedHypotheses: flagged };
}

/** When linked items change, related hypotheses / validation results get "needs revalidation" (spec:ch6.4). */
export async function flagRevalidation(ctx: Ctx, teamId: string, before: BMCBlocks, after: BMCBlocks): Promise<string[]> {
  const diffs = diffBlocks(before, after);
  const hyIds = new Set<string>();
  const changedBlocks = new Set<string>();
  for (const d of diffs) {
    for (const it of [...d.removed, ...d.modified.map((m) => m.before)]) (it.hypothesisIds ?? []).forEach((h) => hyIds.add(h));
    if (d.removed.length || d.modified.length) changedBlocks.add(d.block);
  }
  const hyps = await ctx.deps.store.list<Hypothesis>(`teams/${teamId}/hypotheses`);
  for (const h of hyps) if (h.block && changedBlocks.has(h.block) && (h.linkedItemIds?.length ?? 0) > 0) hyIds.add(h.id);
  for (const id of hyIds) {
    const h = hyps.find((x) => x.id === id);
    if (h && h.status !== "needs_revalidation") await ctx.deps.store.update(`teams/${teamId}/hypotheses/${id}`, { status: "needs_revalidation", updatedAt: nowIso(ctx.deps) });
  }
  if (changedBlocks.size) {
    const runs = await ctx.deps.store.list(`teams/${teamId}/stage1Runs`);
    for (const r of runs) if (!r.needsRevalidation) await ctx.deps.store.update(`teams/${teamId}/stage1Runs/${r.id}`, { needsRevalidation: true });
    const exps = await ctx.deps.store.list(`teams/${teamId}/experiments`);
    for (const e of exps) if (e.hypothesisId && hyIds.has(e.hypothesisId)) await ctx.deps.store.update(`teams/${teamId}/experiments/${e.id}`, { needsRevalidation: true });
  }
  return [...hyIds];
}

export async function getCurrentBlocks(ctx: Ctx, team: Team & { id: string }): Promise<{ blocks: BMCBlocks; versionId?: string; label?: string }> {
  if (!team.currentBmcVersionId) {
    const draft = await ctx.deps.store.get<{ blocks: BMCBlocks }>(`teams/${team.id}/bmc/draft`);
    return { blocks: draft?.blocks ?? emptyBlocks() };
  }
  const v = await ctx.deps.store.get<BMCVersion>(`teams/${team.id}/bmcVersions/${team.currentBmcVersionId}`);
  if (!v) throw new HttpError(404, "BMC 버전을 찾을 수 없습니다.");
  return { blocks: v.blocks, versionId: v.id, label: v.label };
}

export function teamProfileText(team: Team): string {
  // confidentialNotes / IP details are never sent to external AI (spec:ch33 기술기밀 보호)
  const f = (k: string, v?: string) => (v ? `${k}: ${v}` : "");
  return [
    f("창업팀명", team.name), f("창업 아이템", team.itemName), f("핵심기술", team.coreTech), f("기술개요", team.techSummary), f("기술 차별성", team.techDiff),
    f("TRL", team.trl), f("목표시장", team.targetMarket), f("목표산업", team.targetIndustry), f("목표국가", team.targetCountry),
    f("고객 세그먼트", team.customerSegments), f("사업 유형", team.businessType), f("MVP 개발 현황", team.mvpStatus), f("기존 고객검증 현황", team.priorValidation),
  ].filter(Boolean).join("\n");
}
