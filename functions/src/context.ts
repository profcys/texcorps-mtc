import type { LLMProvider } from "./ai/types.js";
import type { SecretStore } from "./secrets/types.js";
import type { Store } from "./store/types.js";
import type { ProviderKey } from "./shared/constants.js";
import { AI_ACTIVITIES, DEFAULT_FIT_WEIGHTS, DEFAULT_MODELS, EVIDENCE_LEVELS, RETIRED_MODELS, FIT_TYPES } from "./shared/constants.js";
import type { Team, UserProfile } from "./shared/types.js";
import { PROMPT_DEFAULTS } from "./prompts/defaults.js";

export interface Deps {
  store: Store;
  secrets: SecretStore;
  providers: Partial<Record<ProviderKey, LLMProvider>>;
  devMode: boolean;
  adminEmails: string[];
  verifyToken: (token: string) => Promise<{ uid: string; email?: string; name?: string; picture?: string } | null>;
  fileStore: FileStore;
  now?: () => Date;
}

/** Binary file storage (Cloud Storage in production, memory in dev/tests). */
export interface FileStore {
  save(path: string, data: Buffer, contentType: string): Promise<void>;
  read(path: string): Promise<Buffer | null>;
  remove(path: string): Promise<void>;
}

export interface Ctx { uid: string; email: string; user: UserProfile; deps: Deps; ip?: string }

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) { super(message); }
}

export const nowIso = (deps: Deps) => (deps.now ? deps.now() : new Date()).toISOString();
export const isAdmin = (ctx: Ctx) => ctx.user.roles.includes("admin");
export const isInstructor = (ctx: Ctx) => ctx.user.roles.includes("instructor");

// ------------------------------------------------------------ access control (spec:ch5, ch33)
export type Access = "read" | "write" | "lead" | "instruct" | "admin";

export async function loadTeam(ctx: Ctx, teamId: string, need: Access = "read"): Promise<Team & { id: string }> {
  const team = await ctx.deps.store.get<Team>(`teams/${teamId}`);
  if (!team) throw new HttpError(404, "창업팀을 찾을 수 없습니다.");
  const member = team.members?.find((m) => m.uid === ctx.uid);
  const instructor = team.instructorUids?.includes(ctx.uid) && isInstructor(ctx);
  const admin = isAdmin(ctx);
  const ok =
    need === "read" ? Boolean(member || instructor || admin) :
    need === "write" ? Boolean(member) || admin :
    need === "lead" ? member?.role === "lead" || admin :
    need === "instruct" ? Boolean(instructor || admin) :
    admin;
  if (!ok) {
    await audit(ctx, "access_denied", `teams/${teamId}`, { teamId, after: { need } });
    throw new HttpError(403, "이 창업팀 데이터에 접근할 권한이 없습니다.", "forbidden");
  }
  return team;
}

// ------------------------------------------------------------ audit (spec:ch5.4, ch33)
export async function audit(ctx: Ctx, action: string, target: string, extra: { teamId?: string; reason?: string; before?: unknown; after?: unknown } = {}) {
  await ctx.deps.store.add("auditLogs", {
    at: nowIso(ctx.deps), actorUid: ctx.uid, actorEmail: ctx.email, action, target, ip: ctx.ip ?? null,
    teamId: extra.teamId ?? null, reason: extra.reason ?? null,
    before: redactSecrets(extra.before ?? null), after: redactSecrets(extra.after ?? null),
  });
}
function redactSecrets(v: unknown): unknown {
  if (v == null) return v;
  const s = JSON.stringify(v);
  return JSON.parse(s.replace(/"(apiKey|key|secret|token)"\s*:\s*"[^"]*"/gi, '"$1":"[REDACTED]"'));
}

// ------------------------------------------------------------ settings, rubric, policy, prompts (admin-managed, versioned)
export interface SystemSettings {
  models: typeof DEFAULT_MODELS;
  maxDailyCallsPerUser: number; maxMonthlyCostPerUserUsd: number;
  minProceedEvidenceLevel: string; proceedRequiresInstructor: boolean;
  requiredInterviews: number; gates: Record<string, string>;
  allowMockProvider: boolean; institutionName: string; logoUrl?: string;
  retentionDays: number;
}
export const DEFAULT_SETTINGS: SystemSettings = {
  models: DEFAULT_MODELS, maxDailyCallsPerUser: 200, maxMonthlyCostPerUserUsd: 30,
  minProceedEvidenceLevel: "E2", proceedRequiresInstructor: true,
  requiredInterviews: 0, // 교육기관 지침에 따름 (lecture:p9 "본 강의는 의무 기준을 새로 만들지 않음")
  gates: { G2: "PSF 판단(Proceed/Revise/Pivot/Insufficient) + 실제 증거 목록 제출", OH: "Office Hours 제출물 10항", MP: "Midpoint Presentation 8항", FP: "Final Presentation 8항 + Lessons Learned" },
  allowMockProvider: false, institutionName: "TeX-Corps 실험실창업탐색교육", retentionDays: 1825,
};
export async function getSettings(deps: Deps): Promise<SystemSettings> {
  const s = await deps.store.get<SystemSettings>("system/settings");
  const saved = (s?.models ?? DEFAULT_MODELS).filter((m) => !RETIRED_MODELS.includes(m.id));
  const models = [...saved, ...DEFAULT_MODELS.filter((d) => !saved.some((m) => m.id === d.id))];
  return { ...DEFAULT_SETTINGS, ...(s ?? {}), models, allowMockProvider: deps.devMode || Boolean(s?.allowMockProvider && deps.devMode) };
}

export interface Rubric { version: string; weights: Record<string, number>; items: Record<string, string[]>; approved: boolean; note?: string }
export async function getRubric(deps: Deps): Promise<Rubric> {
  const r = await deps.store.get<Rubric>("system/rubric");
  return r ?? {
    version: "app-default-1", weights: { ...DEFAULT_FIT_WEIGHTS },
    items: Object.fromEntries(FIT_TYPES.map((f) => [f.key, [...f.stage1Items]])), approved: true,
    note: "교육용 진단기준 (Steve Blank / TeX-Corps 공식 점수체계 아님)",
  };
}

export interface PolicySet { version: string; approved: boolean; activities: { key: string; ko: string; stage1: string; stage2: string }[]; note?: string }
export async function getPolicy(deps: Deps): Promise<PolicySet> {
  const p = await deps.store.get<PolicySet>("system/aiPolicy");
  return p ?? { version: "lecture-default-1", approved: false, activities: AI_ACTIVITIES.map((a) => ({ ...a })), note: "첨부 강의자료 기반 기본값 — 관리자 승인 필요" };
}

export interface EvidenceRubric { version: string; levels: { key: string; ko: string; source: string; confirmed: boolean }[]; official: boolean }
export async function getEvidenceRubric(deps: Deps): Promise<EvidenceRubric> {
  const r = await deps.store.get<EvidenceRubric>("system/evidenceRubric");
  return r ?? { version: "lecture-examples-1", official: false, levels: EVIDENCE_LEVELS.map((l) => ({ key: l.key, ko: l.ko, source: l.source, confirmed: l.confirmed })) };
}

export interface PromptDoc { key: string; title: string; activeVersion: number; versions: { version: number; text: string; status: "draft" | "approved"; by: string; at: string; note?: string }[] }
export async function getPrompt(deps: Deps, key: string): Promise<{ text: string; version: string }> {
  const p = await deps.store.get<PromptDoc>(`prompts/${key}`);
  if (p) {
    const v = p.versions.find((x) => x.version === p.activeVersion && x.status === "approved");
    if (v) return { text: v.text, version: `${key}@v${v.version}` };
  }
  const d = PROMPT_DEFAULTS[key];
  if (!d) throw new Error(`unknown prompt ${key}`);
  return { text: d.text, version: `${key}@default` };
}

export function fill(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? "");
}

/** Deterministic invite id so Firestore rules can check an invite exists for the signed-in email (serverless mode). */
export const inviteId = (kind: "member" | "instructor", teamId: string, email: string) => `invites/${kind}_${teamId}_${email.toLowerCase()}`;
