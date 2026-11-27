import { describe, expect, it } from "vitest";
import { setup, teamWithBmc } from "./helpers.js";

describe("팀·권한 분리 (spec ch5, ch33)", () => {
  it("다른 팀 데이터 접근 차단 + 감사로그", async () => {
    const { as, deps } = await setup();
    const a = as("a@test.kr"), b = as("b@test.kr");
    const t = (await a.post("/teams").send({ name: "A팀", itemName: "x", businessType: "B2C" })).body;
    expect((await b.get(`/teams/${t.id}`)).status).toBe(403);
    expect((await b.get(`/teams/${t.id}/evidence`)).status).toBe(403);
    const logs = await deps.store.list("auditLogs", { where: [{ field: "action", op: "==", value: "access_denied" }] });
    expect(logs.length).toBeGreaterThan(0);
    expect((await b.get("/teams")).body.length).toBe(0);
  });
  it("관리자 아닌 사용자는 관리자 API 차단, 관리자 삭제는 사유 필수", async () => {
    const { as } = await setup();
    expect((await as("a@test.kr").get("/admin/users")).status).toBe(403);
    const admin = as("admin@test.kr");
    const t = (await admin.post("/teams").send({ name: "A", itemName: "x", businessType: "B2B" })).body;
    expect((await admin.delete(`/admin/teams/${t.id}`)).status).toBe(400);
    expect((await admin.delete(`/admin/teams/${t.id}`).send({ reason: "테스트 정리" })).status).toBe(200);
  });
  it("미인증 요청은 401", async () => {
    const { app } = await setup();
    const request = (await import("supertest")).default;
    expect((await request(app).get("/api/me")).status).toBe(401);
  });
});

describe("API 키 보안 (spec ch4)", () => {
  it("키 원문은 응답·Firestore에 저장되지 않고 마스킹만 반환", async () => {
    const { as, deps } = await setup();
    const u = as("k@test.kr");
    const raw = "sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    const put = await u.put("/me/keys/claude").send({ key: raw });
    expect(put.status).toBe(200);
    expect(JSON.stringify(put.body)).not.toContain(raw);
    const list = await u.get("/me/keys");
    expect(JSON.stringify(list.body)).not.toContain(raw);
    expect(list.body[0].masked.endsWith(raw.slice(-4))).toBe(true);
    const dump = JSON.stringify(Object.fromEntries((deps.store as any).data));
    expect(dump).not.toContain(raw);
  });
});

describe("BMC 업로드·버전 (spec ch6)", () => {
  it("업로드 → AI 분석 → V0 생성, 수정 커밋 → V1, 가설 재검증 표시", async () => {
    const { as } = await setup();
    const u = as("s@test.kr");
    const { team, up } = await teamWithBmc(u);
    expect(up.status).toBe(200);
    expect(up.body.version?.label).toBe("V0");
    const bmc = (await u.get(`/teams/${team.id}/bmc`)).body;
    const blocks = bmc.draft.blocks;
    expect(blocks.customerSegments.length).toBeGreaterThan(0);
    blocks.valuePropositions = [{ id: "x1", text: "실험 재현성을 높이는 AI 실험노트" }];
    expect((await u.put(`/teams/${team.id}/bmc/draft`).send({ blocks })).status).toBe(200);
    const c = await u.post(`/teams/${team.id}/bmc/commit`).send({ reason: "가치제안 수정" });
    expect(c.status).toBe(200);
    expect(c.body.label).toBe("V1");
    const cmp = await u.get(`/teams/${team.id}/bmc/compare?a=v0&b=v1`);
    expect(cmp.status).toBe(200);
  });
  it("허용되지 않는 파일 형식 거부", async () => {
    const { as } = await setup();
    const u = as("s2@test.kr");
    const t = (await u.post("/teams").send({ name: "B", itemName: "x", businessType: "B2B" })).body;
    const r = await u.post(`/teams/${t.id}/bmc/upload`).attach("file", Buffer.from("MZ\x90\x00"), { filename: "virus.exe" });
    expect(r.status).toBe(400);
  });
});

describe("1단계 AI 사전검토 (spec ch9)", () => {
  it("전문가·블록·Fit·멘토 실행, 가중 점수와 AI 사전검토 표시", async () => {
    const { as } = await setup();
    const u = as("s3@test.kr");
    const { team } = await teamWithBmc(u);
    const run = (await u.post(`/teams/${team.id}/stage1/runs`).send({})).body;
    for (const role of ["market", "industry", "customer", "falsification"]) {
      const r = await u.post(`/teams/${team.id}/stage1/runs/${run.id}/expert/${role}`).send({});
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    expect((await u.post(`/teams/${team.id}/stage1/runs/${run.id}/blocks`).send({})).status).toBe(200);
    const fits = await u.post(`/teams/${team.id}/stage1/runs/${run.id}/fits`).send({});
    expect(fits.status, JSON.stringify(fits.body)).toBe(200);
    const m = await u.post(`/teams/${team.id}/stage1/runs/${run.id}/mentor`).send({});
    expect(m.status, JSON.stringify(m.body)).toBe(200);
    const rep = await u.post(`/teams/${team.id}/reports`).send({ type: "stage1" });
    expect(rep.status, JSON.stringify(rep.body)).toBe(200);
    expect(rep.body.fileName).toMatch(/^TeXCorps_MTC_Stage1_알파랩_v1_\d{8}\.pdf$/);
    const html = await u.get(`/teams/${team.id}/reports/${rep.body.id}/html`);
    expect(html.text).toContain("AI 기반 사전검토보고서");
  });
  it("미수행 단계 보고서는 생성 거부", async () => {
    const { as } = await setup();
    const u = as("s4@test.kr");
    const { team } = await teamWithBmc(u);
    const r = await u.post(`/teams/${team.id}/reports`).send({ type: "stage1" });
    expect(r.status).toBe(400);
  });
});

describe("2단계 증거 규칙 (spec ch17, ch31, ch35)", () => {
  it("AI 모의 인터뷰는 실제 증거로 전환 불가", async () => {
    const { as } = await setup();
    const u = as("e1@test.kr");
    const { team } = await teamWithBmc(u);
    const iv = (await u.post(`/teams/${team.id}/ai-interviews`).send({ stage: 2 })).body;
    expect((await u.post(`/teams/${team.id}/ai-interviews/${iv.id}/to-evidence`).send({})).status).toBe(400);
    const ev = await u.post(`/teams/${team.id}/evidence`).send({ type: "interview_quote", direction: "support", interviewId: iv.id, quote: "좋아요", consent: true });
    expect(ev.status).toBe(400);
    const ev2 = await u.post(`/teams/${team.id}/evidence`).send({ type: "interview_quote", direction: "support", sourceType: "ai_mock_interview", source: "AI", quote: "좋아요", consent: true });
    expect(ev2.status).toBe(400);
  });
  it("동의 없는 고객 발언, 출처 없는 증거 거부", async () => {
    const { as } = await setup();
    const u = as("e2@test.kr");
    const { team } = await teamWithBmc(u);
    expect((await u.post(`/teams/${team.id}/evidence`).send({ type: "interview_quote", direction: "support", source: "현장 인터뷰", quote: "불편합니다" })).status).toBe(400);
    expect((await u.post(`/teams/${team.id}/evidence`).send({ type: "interview_quote", direction: "support" })).status).toBe(400);
  });
  it("실제 증거 없이 Proceed 확정 불가, 증거 등록 후 확정 → 인스트럭터 승인 필요", async () => {
    const { as, deps } = await setup();
    const u = as("e3@test.kr");
    const { team } = await teamWithBmc(u);
    const d = (await u.post(`/teams/${team.id}/decisions`).send({ decision: "proceed", rationale: "AI 점수가 높음" })).body;
    const c1 = await u.post(`/teams/${team.id}/decisions/${d.id}/confirm`).send({});
    expect(c1.status).toBe(400);
    const iv = (await u.post(`/teams/${team.id}/realInterviews`).send({ date: "2026-11-20", role: "연구실 책임자", consent: true, quotes: ["매주 3시간을 노트 정리에 씁니다"], pastBehaviors: ["지난달 엑셀 템플릿을 직접 만들었다"] })).body;
    const ev = await u.post(`/teams/${team.id}/evidence`).send({ type: "past_behavior", direction: "support", interviewId: iv.id, pastBehavior: "지난달 엑셀 템플릿 제작", consent: true, level: "E3" });
    expect(ev.status, JSON.stringify(ev.body)).toBe(200);
    await u.patch(`/teams/${team.id}/decisions/${d.id}`).send({ supportIds: [ev.body.id] });
    const c2 = await u.post(`/teams/${team.id}/decisions/${d.id}/confirm`).send({});
    expect(c2.status, JSON.stringify(c2.body)).toBe(200);
    expect(c2.body.status).toBe("student_confirmed");
    // the team member cannot self-approve as instructor
    expect((await u.post(`/teams/${team.id}/decisions/${d.id}/review`).send({ status: "approved" })).status).toBe(403);
    // AI P5 may only suggest; status stays as-is
    const p5 = await u.post(`/teams/${team.id}/decisions/${d.id}/p5`).send({});
    expect([200, 403, 422]).toContain(p5.status);
    const after: any = await deps.store.get(`teams/${team.id}/decisions/${d.id}`);
    expect(after.status).toBe("student_confirmed");
    expect(after.decision).toBe("proceed");
  });
  it("AI가 존재하지 않는 증거 ID를 참조하면 거부", async () => {
    const { setup: _s } = { setup };
    const { deps } = await setup();
    const { assertEvidenceIds } = await import("../src/domain/evidence.js");
    await expect(assertEvidenceIds({ deps, uid: "x", email: "", user: { roles: [] } as any }, "t1", ["EV-999"])).rejects.toMatchObject({ code: "invalid_reference" });
  });
  it("적색 정책: AI가 시연 전 질문 작성 불가", async () => {
    const { as } = await setup();
    const u = as("e4@test.kr");
    const { team } = await teamWithBmc(u);
    const r = await u.post(`/teams/${team.id}/stage2/ai-write-pre-questions`).send({});
    expect(r.status).toBe(403);
    expect(r.body.code).toBe("policy_blocked");
  });
  it("실험 시작 후 판단기준 변경은 사유 필수, 이력 기록", async () => {
    const { as } = await setup();
    const u = as("e5@test.kr");
    const { team } = await teamWithBmc(u);
    const e = (await u.post(`/teams/${team.id}/experiments`).send({ kind: "MTC", successCriteria: "10명 중 4명 데이터 제공", falsificationCriteria: "10명 중 1명 이하" })).body;
    expect((await u.patch(`/teams/${team.id}/experiments/${e.id}`).send({ status: "running" })).status).toBe(200);
    expect((await u.patch(`/teams/${team.id}/experiments/${e.id}`).send({ successCriteria: "10명 중 2명" })).status).toBe(400);
    const ok = await u.patch(`/teams/${team.id}/experiments/${e.id}`).send({ successCriteria: "10명 중 2명", criteriaChangeReason: "대상 세그먼트 축소로 재설정" });
    expect(ok.status).toBe(200);
    const got = (await u.get(`/teams/${team.id}/experiments/${e.id}`)).body;
    expect(got.criteriaHistory.length).toBe(1);
  });
});

describe("지식베이스 (spec ch3)", () => {
  it("강의자료 27페이지 검색과 출처 표시", async () => {
    const { as } = await setup();
    const r = await as("kb@test.kr").get(`/kb/search?q=${encodeURIComponent("과거 행동 증거 E2 의사결정자")}`);
    expect(r.status).toBe(200);
    expect(r.body.length).toBeGreaterThan(0);
    expect(r.body[0].citation).toMatch(/p\.\d+/);
  });
});

describe("승인 상태 위조 방지", () => {
  it("교육생은 PATCH로 Office Hours 승인 상태를 바꿀 수 없다", async () => {
    const { as, deps } = await setup();
    const u = as("oh@test.kr");
    const { team } = await teamWithBmc(u);
    const oh = (await u.post(`/teams/${team.id}/officeHours`).send({ session: "1회차" })).body;
    await u.patch(`/teams/${team.id}/officeHours/${oh.id}`).send({ status: "approved", session: "1회차 수정" });
    const got: any = await deps.store.get(`teams/${team.id}/officeHours/${oh.id}`);
    expect(got.status).toBe("submitted");
    expect(got.session).toBe("1회차 수정");
  });
});
