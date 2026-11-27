import { Navigate, Route, Routes } from "react-router-dom";
import { ADMIN_MENU, Layout, teamMenu } from "./components/Layout";
import { ErrorBox, Spinner } from "./components/ui";
import { useAuth } from "./lib/auth";
import { useApi } from "./lib/hooks";
import { useI18n } from "./lib/i18n";
import { TeamProvider } from "./lib/team";
import { AdminAudit, AdminDashboard, AdminInstructors, AdminKB, AdminPrograms, AdminPrompts, AdminReports, AdminRubric, AdminSettings, AdminStage, AdminStats, AdminTeams, AdminWorksheets, InstructorQueue } from "./pages/admin/Admin";
import { BmcImprove, BmcPage, Hypotheses } from "./pages/Bmc";
import { AISettings, Home, Login, Segments, TeamHome, TeamInfo } from "./pages/Common";
import { CommercializationPlan, Feedback, IntegratedAnalysis, StageCompare } from "./pages/Integrated";
import { MockInterviews } from "./pages/Mock";
import { ReportsPage, ReportView } from "./pages/Reports";
import { ExpertPage, FitsPage, MvpPage, RisksPage, Stage1Dashboard } from "./pages/Stage1";
import { EvidencePage, Experiments, Fits2, InterviewDesign, RealInterviews, Stage2Dashboard, Stakeholders } from "./pages/Stage2";
import { Lessons, OfficeHours, Practice60, PsfDecisions, Roadmap, Worksheets } from "./pages/Stage2b";

function TeamRoutes({ me }: { me: any }) {
  const { t } = useI18n();
  const roles: string[] = me.user.roles;
  return (
    <TeamProvider me={me}>
      {(ctx, error) => {
        const groups = ctx ? teamMenu(ctx.base, ctx.canInstruct) : [];
        if (roles.includes("admin")) groups.push(ADMIN_MENU);
        return (
          <Layout me={me} groups={groups}>
            {error ? <ErrorBox error={error} /> : !ctx ? <Spinner label={t("창업팀 정보를 불러오는 중…", "Loading team…")} /> : (
              <Routes>
                <Route index element={<TeamHome />} />
                <Route path="info" element={<TeamInfo />} />
                <Route path="bmc" element={<BmcPage />} />
                <Route path="segments" element={<Segments />} />
                <Route path="ai" element={<AISettings />} />
                <Route path="hypotheses" element={<Hypotheses />} />
                <Route path="feedback" element={<Feedback />} />
                <Route path="s1" element={<Stage1Dashboard />} />
                <Route path="s1/expert/:role" element={<ExpertPage />} />
                <Route path="s1/fits" element={<FitsPage />} />
                <Route path="s1/mvp" element={<MvpPage />} />
                <Route path="s1/risks" element={<RisksPage />} />
                <Route path="s1/improve" element={<BmcImprove />} />
                <Route path="mock/:stage" element={<MockInterviews />} />
                <Route path="s2" element={<Stage2Dashboard />} />
                <Route path="s2/experiments/:kind" element={<Experiments />} />
                <Route path="s2/fits" element={<Fits2 />} />
                <Route path="s2/stakeholders" element={<Stakeholders />} />
                <Route path="s2/design" element={<InterviewDesign />} />
                <Route path="s2/interviews" element={<RealInterviews />} />
                <Route path="s2/evidence" element={<EvidencePage />} />
                <Route path="s2/psf" element={<PsfDecisions />} />
                <Route path="s2/worksheets/:key" element={<Worksheets />} />
                <Route path="s2/officehours" element={<OfficeHours />} />
                <Route path="s2/lessons" element={<Lessons />} />
                <Route path="s2/roadmap" element={<Roadmap />} />
                <Route path="s2/practice" element={<Practice60 />} />
                <Route path="int/compare" element={<StageCompare />} />
                <Route path="int/final-bmc" element={<BmcPage milestone="final" />} />
                <Route path="int/analysis" element={<IntegratedAnalysis />} />
                <Route path="int/plan" element={<CommercializationPlan />} />
                <Route path="reports/:type" element={<ReportsPage />} />
                <Route path="*" element={<Navigate to="." replace />} />
              </Routes>
            )}
          </Layout>
        );
      }}
    </TeamProvider>
  );
}

export default function App() {
  const { ready, signedIn } = useAuth();
  const me = useApi<any>(signedIn ? "/me" : null, [signedIn]);
  if (!ready) return <Spinner />;
  if (!signedIn) return <Login />;
  if (!me.data) return me.error ? <div className="p-6"><ErrorBox error={me.error} onRetry={me.reload} /></div> : <Spinner />;
  const roles: string[] = me.data.user.roles;
  const top = roles.includes("admin") ? [ADMIN_MENU] : [];
  return (
    <Routes>
      <Route path="/" element={<Layout me={me.data} groups={top}><Home me={me.data} reloadMe={me.reload} /></Layout>} />
      <Route path="/settings/ai" element={<Layout me={me.data} groups={top}><AISettings /></Layout>} />
      <Route path="/instructor" element={<Layout me={me.data} groups={top}><InstructorQueue /></Layout>} />
      <Route path="/report/:teamId/:id" element={<ReportView />} />
      <Route path="/t/:teamId/*" element={<TeamRoutes me={me.data} />} />
      {roles.includes("admin") && (
        <Route path="/admin/*" element={<Layout me={me.data} groups={top}><Routes>
          <Route index element={<AdminDashboard />} />
          <Route path="programs" element={<AdminPrograms />} /><Route path="teams" element={<AdminTeams />} /><Route path="instructors" element={<AdminInstructors />} />
          <Route path="stage/:stage" element={<AdminStage />} /><Route path="kb" element={<AdminKB />} /><Route path="prompts" element={<AdminPrompts />} />
          <Route path="rubric" element={<AdminRubric />} /><Route path="worksheets" element={<AdminWorksheets />} /><Route path="reports" element={<AdminReports />} />
          <Route path="stats" element={<AdminStats />} /><Route path="audit" element={<AdminAudit />} /><Route path="settings" element={<AdminSettings />} />
        </Routes></Layout>} />
      )}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
