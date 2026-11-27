import request from "supertest";
import { mockProvider } from "../src/ai/mock.js";
import { createApp } from "../src/app.js";
import type { Deps } from "../src/context.js";
import { LocalFileStore } from "../src/files/store.js";
import { seedKnowledgeBase } from "../src/rag/index.js";
import { MemorySecretStore } from "../src/secrets/memory.js";
import { MemoryStore } from "../src/store/memory.js";

export async function setup() {
  const secrets = new MemorySecretStore("test");
  const deps: Deps = {
    store: new MemoryStore(), secrets, providers: { mock: mockProvider } as Deps["providers"], devMode: true,
    adminEmails: ["admin@test.kr"], verifyToken: async () => null, fileStore: new LocalFileStore(),
  };
  await seedKnowledgeBase(deps);
  const app = createApp(deps);
  const as = (email: string) => {
    const wrap = (m: "get" | "post" | "put" | "patch" | "delete") => (url: string) => request(app)[m](`/api${url}`).set("x-dev-user", email);
    return { get: wrap("get"), post: wrap("post"), put: wrap("put"), patch: wrap("patch"), delete: wrap("delete") };
  };
  return { deps, app, as, secrets };
}

export const BMC_TEXT = `비즈니스 모델 캔버스
고객 세그먼트: 대학 연구실의 박사후연구원과 실험실 책임자
가치 제안: 실험 노트 작성 시간을 50% 줄이는 AI 실험노트
채널: 학회 부스, 연구실 직접 방문
고객 관계: 무료 체험 후 연간 구독
수익원: 연구실 단위 연간 구독료
핵심 자원: 실험 데이터 구조화 모델
핵심 활동: 연구실 파일럿 운영
핵심 파트너: 대학 산학협력단
비용 구조: 클라우드 비용, 영업 인건비`;

export async function teamWithBmc(as: ReturnType<Awaited<ReturnType<typeof setup>>["as"]>) {
  const team = (await as.post("/teams").send({ name: "알파랩", itemName: "AI 실험노트", businessType: "B2B" })).body;
  const up = await as.post(`/teams/${team.id}/bmc/upload`).attach("file", Buffer.from(BMC_TEXT, "utf8"), { filename: "bmc.txt", contentType: "text/plain" });
  return { team, up };
}
