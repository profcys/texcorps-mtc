import { Router } from "express";
import { z } from "zod";
import { runAI } from "../ai/run.js";
import { HttpError, audit, getPrompt, loadTeam, nowIso } from "../context.js";
import { asData } from "../domain/privacy.js";
import { claimWarnings, createReport } from "../domain/reports.js";
import { createDocFromHtml, ensureFolder, exportPdf, uploadFile } from "../google/drive.js";
import { reportHtml } from "../google/reportHtml.js";
import { h, parse } from "../http.js";
import { COMMON_SYSTEM } from "../prompts/defaults.js";
import { evidenceRank } from "../shared/constants.js";
import type { Evidence, Report, Stage2DecisionRecord } from "../shared/types.js";

async function claimFacts(ctx: any, teamId: string) {
  const [ev, decs] = await Promise.all([ctx.deps.store.list(`teams/${teamId}/evidence`) as Promise<Evidence[]>, ctx.deps.store.list(`teams/${teamId}/decisions`) as Promise<Stage2DecisionRecord[]>]);
  const real = ev.filter((e) => e.isReal);
  return { realEvidence: real.length, finalProceed: decs.some((d) => d.status === "final" && d.decision === "proceed"), maxLevel: real.reduce((m, e) => Math.max(m, evidenceRank(e.level)), -1) };
}

export function reportRoutes(r: Router) {
  const P = (t: string, id: string) => `teams/${t}/reports/${id}`;

  r.get("/teams/:teamId/reports", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    const list = await req.ctx.deps.store.list<Report>(`teams/${req.params.teamId}/reports`, { orderBy: "createdAt" });
    return list.map(({ sections, snapshot, ...rest }) => rest);
  }));
  r.post("/teams/:teamId/reports", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ type: z.enum(["stage1", "stage2", "integrated"]), options: z.object({ stage1RunId: z.string().optional(), decisionIds: z.array(z.string()).optional(), segment: z.string().optional(), mode: z.enum(["all", "selected", "segment", "latestApproved", "history"]).optional() }).default({}) }), req.body);
    const opts: any = { ...b.options };
    if (b.options.mode === "latestApproved") {
      const decs = await req.ctx.deps.store.list<Stage2DecisionRecord>(`teams/${teamId}/decisions`);
      opts.decisionIds = decs.filter((d) => d.status === "final").map((d) => d.id);
      const runs = await req.ctx.deps.store.list(`teams/${teamId}/stage1Runs`, { orderBy: "createdAt" });
      opts.stage1RunId = [...runs].reverse().find((x) => x.confirmed)?.id ?? opts.stage1RunId;
    }
    const rep = await createReport(req.ctx, teamId, b.type, opts);
    await audit(req.ctx, "report.create", P(teamId, rep.id), { teamId });
    return rep;
  }));
  r.get("/teams/:teamId/reports/:id", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    const rep = await req.ctx.deps.store.get(P(String(req.params.teamId), String(req.params.id)));
    if (!rep) throw new HttpError(404, "보고서를 찾을 수 없습니다.");
    return rep;
  }));
  /** Edit title / section text. Claims that contradict registered evidence produce warnings (spec:ch27.4). */
  r.patch("/teams/:teamId/reports/:id", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const path = P(teamId, String(req.params.id));
    const rep = await req.ctx.deps.store.get<Report>(path);
    if (!rep) throw new HttpError(404, "보고서를 찾을 수 없습니다.");
    if (["approved", "submitted"].includes(rep.status)) throw new HttpError(400, "승인·제출된 보고서는 수정할 수 없습니다. 새 버전을 생성하세요.");
    const b = parse(z.object({ title: z.string().min(1).max(200).optional(), sections: z.record(z.string(), z.string().max(20000)).optional() }), req.body);
    const sections = rep.sections.map((s) => (b.sections && s.id in b.sections ? { ...s, userText: b.sections[s.id] || undefined } : s));
    const facts = await claimFacts(req.ctx, teamId);
    const warnings = sections.flatMap((s) => (s.userText ? claimWarnings(s.userText, facts).map((w) => `[${s.title}] ${w}`) : []));
    await req.ctx.deps.store.update(path, { ...(b.title ? { title: b.title } : {}), sections, warnings, updatedAt: nowIso(req.ctx.deps), updatedBy: req.ctx.uid });
    return { ok: true, warnings };
  }));
  r.post("/teams/:teamId/reports/:id/narrative", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const path = P(teamId, String(req.params.id));
    const rep = await req.ctx.deps.store.get<Report>(path);
    if (!rep) throw new HttpError(404, "보고서를 찾을 수 없습니다.");
    const p = await getPrompt(req.ctx.deps, "narrative");
    const digest = rep.sections.map((s) => `## ${s.title}${s.notPerformed ? " [미수행]" : ""}\n${s.text ?? ""}\n${JSON.stringify(s.data ?? "").slice(0, 1500)}`).join("\n").slice(0, 50000);
    const res = await runAI(req.ctx, { schema: "narrative", purpose: "report.narrative", teamId, stage: rep.type === "stage2" ? "stage2" : "stage1", system: `${COMMON_SYSTEM}\n\n${p.text}`, messages: [{ role: "user", content: asData("report_snapshot", digest) }] });
    const facts = await claimFacts(req.ctx, teamId);
    const warnings = [...claimWarnings(res.data.executiveSummary, facts), ...claimWarnings(res.data.conclusion, facts)];
    const narrative = { executiveSummary: `[AI 작성 지원] ${res.data.executiveSummary}`, conclusion: `[AI 작성 지원] ${res.data.conclusion}`, provider: res.provider, model: res.model };
    await req.ctx.deps.store.update(path, { aiNarrative: narrative, warnings: [...(rep.warnings ?? []), ...warnings] });
    return { ...narrative, warnings };
  }));
  r.post("/teams/:teamId/reports/:id/request-review", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    await req.ctx.deps.store.update(P(teamId, String(req.params.id)), { status: "review_requested", reviewRequestedAt: nowIso(req.ctx.deps) });
    return { ok: true };
  }));
  r.post("/teams/:teamId/reports/:id/review", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "instruct");
    const b = parse(z.object({ status: z.enum(["approved", "rejected"]), comment: z.string().max(5000).default("") }), req.body);
    const path = P(teamId, String(req.params.id));
    await req.ctx.deps.store.update(path, { status: b.status, reviewComment: b.comment, reviewedBy: req.ctx.uid, reviewedAt: nowIso(req.ctx.deps), "snapshot.approvalStatus": b.status });
    await audit(req.ctx, `report.${b.status}`, path, { teamId, reason: b.comment });
    return { ok: true };
  }));
  r.post("/teams/:teamId/reports/:id/submit", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "lead");
    const path = P(teamId, String(req.params.id));
    const rep = await req.ctx.deps.store.get<Report>(path);
    if (!rep) throw new HttpError(404, "보고서를 찾을 수 없습니다.");
    await req.ctx.deps.store.update(path, { status: "submitted", submittedAt: nowIso(req.ctx.deps), submittedBy: req.ctx.uid });
    const field = rep.type === "stage1" ? "stage1Status" : rep.type === "stage2" ? "stage2Status" : "integratedStatus";
    await req.ctx.deps.store.update(`teams/${teamId}`, { [field]: "submitted", submissionStatus: "submitted" });
    await audit(req.ctx, "report.submit", path, { teamId });
    return { ok: true, notice: "교육과정 제출 완료 상태는 실제 시장검증 성공 여부와 별도로 관리됩니다." };
  }));
  r.delete("/teams/:teamId/reports/:id", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const path = P(teamId, String(req.params.id));
    const rep = await req.ctx.deps.store.get<Report>(path);
    if (rep && ["approved", "submitted"].includes(rep.status)) throw new HttpError(400, "승인·제출된 보고서는 삭제할 수 없습니다.");
    await req.ctx.deps.store.delete(path);
    await audit(req.ctx, "report.delete", path, { teamId });
    return { ok: true };
  }));

  /** Google Docs → PDF → Google Drive (spec:ch27.1). Requires the user's Google OAuth token (drive.file). */
  r.post("/teams/:teamId/reports/:id/google", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "read");
    const token = req.header("x-google-access-token");
    if (!token) throw new HttpError(400, "Google 계정 연결이 필요합니다. 'Google 계정 다시 연결' 후 다시 시도하세요.", "google_token_required");
    const path = P(teamId, String(req.params.id));
    const rep = await req.ctx.deps.store.get<Report>(path);
    if (!rep) throw new HttpError(404, "보고서를 찾을 수 없습니다.");
    try {
      const folder = await ensureFolder(token, "TeX-Corps MTC Reports");
      const html = reportHtml(rep, team.name);
      const doc = await createDocFromHtml(token, rep.fileName.replace(/\.pdf$/, ""), html, folder);
      const pdf = await exportPdf(token, doc.id);
      const up = await uploadFile(token, rep.fileName, "application/pdf", pdf, folder);
      await req.ctx.deps.store.update(path, { docsUrl: doc.webViewLink, docsId: doc.id, pdfDriveId: up.id, pdfDriveUrl: up.webViewLink, exportedAt: nowIso(req.ctx.deps) });
      await req.ctx.deps.fileStore.save(`teams/${teamId}/reports/${rep.fileName}`, pdf, "application/pdf");
      return { docsUrl: doc.webViewLink, pdfDriveUrl: up.webViewLink, fileName: rep.fileName };
    } catch (e: any) {
      throw new HttpError(e.status ?? 502, `보고서 생성 실패: ${e.message} 웹 화면의 'PDF 다운로드(인쇄)'로도 저장할 수 있습니다.`, "report_export_failed");
    }
  }));
  r.get("/teams/:teamId/reports/:id/pdf", async (req, res, next) => {
    try {
      const teamId = String(req.params.teamId);
      await loadTeam(req.ctx, teamId, "read");
      const rep = await req.ctx.deps.store.get<Report>(P(teamId, String(req.params.id)));
      if (!rep) throw new HttpError(404, "보고서를 찾을 수 없습니다.");
      const buf = await req.ctx.deps.fileStore.read(`teams/${teamId}/reports/${rep.fileName}`);
      if (!buf) throw new HttpError(404, "아직 PDF가 생성되지 않았습니다. 'Google Docs·PDF 생성'을 먼저 실행하세요.");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(rep.fileName)}`);
      res.send(buf);
    } catch (e) { next(e); }
  });
  r.get("/teams/:teamId/reports/:id/html", async (req, res, next) => {
    try {
      const teamId = String(req.params.teamId);
      const team = await loadTeam(req.ctx, teamId, "read");
      const rep = await req.ctx.deps.store.get<Report>(P(teamId, String(req.params.id)));
      if (!rep) throw new HttpError(404, "보고서를 찾을 수 없습니다.");
      res.type("html").send(reportHtml(rep, team.name));
    } catch (e) { next(e); }
  });
}
