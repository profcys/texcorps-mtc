import { useState, type ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { ErrorBoundary } from "./ErrorBoundary";
import { connectGoogle, DEV_LOGIN, getGoogleToken, useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { cx, useToast } from "./ui";

type Item = { to: string; ko: string; en: string };
type Group = { ko: string; en: string; tone: "common" | "s1" | "s2" | "navy" | "admin"; items: Item[] };

/** Student menus (spec ch32.2). */
export function teamMenu(base: string, staff: boolean): Group[] {
  const g: Group[] = [
    { ko: "공통", en: "Common", tone: "common", items: [
      { to: base, ko: "홈", en: "Home" }, { to: `${base}/info`, ko: "창업팀 정보", en: "Team info" }, { to: `${base}/bmc`, ko: "BMC 등록 및 편집", en: "BMC" },
      { to: `${base}/segments`, ko: "고객 세그먼트", en: "Customer segments" }, { to: `${base}/hypotheses`, ko: "가설 관리", en: "Hypotheses" }, { to: "/settings/ai", ko: "AI 및 API 설정", en: "AI & API settings" },
    ] },
    { ko: "MTC 1단계 · AI 사전검토", en: "MTC Stage 1 · AI pre-review", tone: "s1", items: [
      { to: `${base}/s1`, ko: "기본검증 대시보드", en: "Stage 1 dashboard" }, { to: `${base}/s1/expert/market`, ko: "AI 시장 전문가", en: "AI market expert" },
      { to: `${base}/s1/expert/industry`, ko: "AI 산업 전문가", en: "AI industry expert" }, { to: `${base}/s1/expert/customer`, ko: "AI 고객 전문가", en: "AI customer expert" },
      { to: `${base}/s1/expert/falsification`, ko: "AI 반증 전문가", en: "AI falsification expert" }, { to: `${base}/s1/fits`, ko: "4대 Fit 평가", en: "4 Fit assessment" },
      { to: `${base}/s1/mvp`, ko: "MVP 검토", en: "MVP review" }, { to: `${base}/mock/1`, ko: "AI 고객 인터뷰", en: "AI customer interview" },
      { to: `${base}/s1/risks`, ko: "핵심 위험가설", en: "Key risk hypotheses" }, { to: `${base}/s1/improve`, ko: "BMC 개선", en: "BMC improvement" },
      { to: `${base}/reports/stage1`, ko: "1단계 보고서", en: "Stage 1 report" },
    ] },
    { ko: "MTC 2단계 · 증거 기반 심화검증", en: "MTC Stage 2 · evidence-based", tone: "s2", items: [
      { to: `${base}/s2`, ko: "심화검증 대시보드", en: "Stage 2 dashboard" }, { to: `${base}/s2/experiments/MTC`, ko: "MTC 실험", en: "MTC experiments" },
      { to: `${base}/s2/experiments/IUP_SNIPPET`, ko: "IUP Snippet", en: "IUP Snippet" }, { to: `${base}/s2/fits`, ko: "4대 Fit 심화검증", en: "4 Fit deep validation" },
      { to: `${base}/s2/stakeholders`, ko: "이해관계자 지도", en: "Stakeholder map" }, { to: `${base}/s2/design`, ko: "인터뷰 설계", en: "Interview design" },
      { to: `${base}/mock/2`, ko: "AI 모의 인터뷰", en: "AI mock interview" }, { to: `${base}/s2/interviews`, ko: "실제 고객 인터뷰", en: "Real interviews" },
      { to: `${base}/s2/evidence`, ko: "증거관리", en: "Evidence" }, { to: `${base}/s2/psf`, ko: "PSF 판단", en: "PSF decision" },
      { to: `${base}/s2/worksheets/A`, ko: "워크시트 A~H", en: "Worksheets A–H" }, { to: `${base}/s2/officehours`, ko: "Office Hours", en: "Office Hours" },
      { to: `${base}/s2/lessons`, ko: "Lessons Learned", en: "Lessons Learned" }, { to: `${base}/s2/roadmap`, ko: "PMF/POF 로드맵", en: "PMF/POF roadmap" },
      { to: `${base}/s2/practice`, ko: "60분 실습 모드", en: "60-min practice" }, { to: `${base}/reports/stage2`, ko: "2단계 보고서", en: "Stage 2 report" },
    ] },
    { ko: "종합검증", en: "Integrated", tone: "navy", items: [
      { to: `${base}/int/compare`, ko: "단계별 결과 비교", en: "Stage comparison" }, { to: `${base}/int/final-bmc`, ko: "최종 BMC", en: "Final BMC" },
      { to: `${base}/int/analysis`, ko: "종합 분석", en: "Integrated analysis" }, { to: `${base}/int/plan`, ko: "사업화 실행계획", en: "Commercialization plan" },
      { to: `${base}/reports/integrated`, ko: "종합보고서", en: "Integrated report" },
    ] },
  ];
  g[0].items.push({ to: `${base}/feedback`, ko: staff ? "피드백·과제 관리" : "인스트럭터 피드백", en: staff ? "Feedback & tasks" : "Instructor feedback" });
  return g;
}

/** Admin menus (spec ch32.3). */
export const ADMIN_MENU: Group = { ko: "관리자", en: "Admin", tone: "admin", items: [
  { to: "/admin", ko: "관리자 대시보드", en: "Admin dashboard" }, { to: "/admin/programs", ko: "교육기관 및 과정", en: "Institutions & programs" },
  { to: "/admin/teams", ko: "교육생 및 창업팀", en: "Students & teams" }, { to: "/admin/instructors", ko: "인스트럭터", en: "Instructors" },
  { to: "/admin/stage/1", ko: "1단계 검증관리", en: "Stage 1 management" }, { to: "/admin/stage/2", ko: "2단계 검증관리", en: "Stage 2 management" },
  { to: "/admin/stage/integrated", ko: "종합검증 관리", en: "Integrated management" }, { to: "/admin/kb", ko: "교육자료·지식베이스", en: "Materials & knowledge base" },
  { to: "/admin/prompts", ko: "AI 및 프롬프트", en: "AI & prompts" }, { to: "/admin/rubric", ko: "평가기준·AI 정책", en: "Rubric & AI policy" },
  { to: "/admin/worksheets", ko: "워크시트", en: "Worksheets" }, { to: "/admin/reports", ko: "보고서", en: "Reports" },
  { to: "/admin/stats", ko: "통계", en: "Statistics" }, { to: "/admin/audit", ko: "감사로그", en: "Audit log" }, { to: "/admin/settings", ko: "시스템 설정", en: "System settings" },
] };

const toneCls = { common: "text-slate-500", s1: "text-s1-600", s2: "text-s2-600", navy: "text-navy-700", admin: "text-rose-700" };

export function Layout({ me, groups, children }: { me: any; groups: Group[]; children: ReactNode }) {
  const { t, L, locale, setLocale } = useI18n();
  const { logout } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const roles: string[] = me?.user?.roles ?? [];
  const reconnect = async () => { try { await connectGoogle(); toast(t("Google 계정이 연결되었습니다.", "Google connected.")); } catch (e: any) { toast(e.message, "error"); } };
  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-40 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <button className="rounded p-2 lg:hidden" aria-label="menu" onClick={() => setOpen(!open)}>☰</button>
        <Link to="/" className="flex items-center gap-2">
          <span className="rounded bg-navy-800 px-2 py-1 text-xs font-bold text-white">TeX-Corps</span>
          <span className="hidden text-sm font-semibold text-navy-800 sm:inline">AI MTC Validation Platform</span>
        </Link>
        <div className="ml-auto flex items-center gap-2 text-sm">
          {roles.includes("instructor") && <Link className="hidden rounded px-2 py-1 hover:bg-slate-100 md:inline" to="/instructor">{t("인스트럭터", "Instructor")}</Link>}
          {roles.includes("admin") && <Link className="hidden rounded px-2 py-1 text-rose-700 hover:bg-slate-100 md:inline" to="/admin">{t("관리자", "Admin")}</Link>}
          {!DEV_LOGIN && <button className="hidden rounded px-2 py-1 hover:bg-slate-100 md:inline" onClick={reconnect} title="drive.file">{getGoogleToken() ? "Google ✓" : t("Google 계정 다시 연결", "Reconnect Google")}</button>}
          <button className="rounded border px-2 py-1" onClick={() => setLocale(locale === "ko" ? "en" : "ko")} aria-label="language">{locale === "ko" ? "EN" : "한국어"}</button>
          <span className="hidden max-w-[160px] truncate text-slate-500 md:inline">{me?.user?.displayName}</span>
          <button className="rounded px-2 py-1 hover:bg-slate-100" onClick={logout}>{t("로그아웃", "Sign out")}</button>
        </div>
      </header>
      <div className="flex">
        <nav className={cx("no-print fixed inset-y-0 left-0 top-[49px] z-30 w-64 overflow-y-auto border-r border-slate-200 bg-white p-3 transition-transform lg:sticky lg:h-[calc(100vh-49px)] lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
          {groups.map((g) => (
            <div key={g.ko} className="mb-4">
              <div className={cx("mb-1 px-2 text-xs font-bold uppercase tracking-wide", toneCls[g.tone])}>{L(g)}</div>
              {g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end onClick={() => setOpen(false)}
                  className={({ isActive }) => cx("block rounded px-2 py-1.5 text-sm", isActive ? (g.tone === "s2" ? "bg-s2-50 font-semibold text-s2-700" : g.tone === "navy" ? "bg-navy-50 font-semibold text-navy-700" : "bg-s1-50 font-semibold text-s1-700") : "text-slate-700 hover:bg-slate-50")}>
                  {L(i)}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <main className="min-w-0 flex-1 p-4 md:p-6"><ErrorBoundary resetKey={loc.pathname}>{children}</ErrorBoundary></main>
      </div>
    </div>
  );
}

export function PageHeader({ title, tone, sub, actions }: { title: ReactNode; tone?: "s1" | "s2" | "navy"; sub?: ReactNode; actions?: ReactNode }) {
  const { t } = useI18n();
  const tag = tone === "s1" ? <span className="rounded bg-s1-100 px-2 py-0.5 text-xs font-semibold text-s1-700">MTC 1단계 · {t("AI 사전검토", "AI pre-review")}</span>
    : tone === "s2" ? <span className="rounded bg-s2-100 px-2 py-0.5 text-xs font-semibold text-s2-700">MTC 2단계 · {t("실제 증거 기반", "Real evidence")}</span>
    : tone === "navy" ? <span className="rounded bg-navy-100 px-2 py-0.5 text-xs font-semibold text-navy-700">{t("종합검증", "Integrated")}</span> : null;
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>{tag}<h1 className="mt-1">{title}</h1>{sub && <p className="mt-1 max-w-3xl text-sm text-slate-600">{sub}</p>}</div>
      {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
