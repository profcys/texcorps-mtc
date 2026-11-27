import { createContext, useContext, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { useApi } from "./hooks";

export type TeamCtx = { teamId: string; team: any; reload: () => Promise<void>; base: string; canInstruct: boolean; isMember: boolean; isLead: boolean };
const C = createContext<TeamCtx>(null as any);

export function TeamProvider({ me, children }: { me: any; children: (ctx: TeamCtx | null, error: any) => ReactNode }) {
  const { teamId } = useParams();
  const { data, error, reload } = useApi(teamId ? `/teams/${teamId}` : null, [teamId]);
  if (!teamId) return <>{children(null, null)}</>;
  const uid = me?.user?.uid;
  const member = data?.members?.find((m: any) => m.uid === uid);
  const ctx: TeamCtx | null = data ? {
    teamId, team: data, reload, base: `/t/${teamId}`,
    isMember: Boolean(member), isLead: member?.role === "lead" || me?.user?.roles?.includes("admin"),
    canInstruct: me?.user?.roles?.includes("admin") || (me?.user?.roles?.includes("instructor") && data.instructorUids?.includes(uid)),
  } : null;
  return <C.Provider value={ctx as TeamCtx}>{children(ctx, error)}</C.Provider>;
}
export const useTeam = () => useContext(C);

/** Lightweight lookups used by select fields. */
export function useTeamLookups(teamId: string) {
  const hyps = useApi<any[]>(`/teams/${teamId}/hypotheses`, [teamId]);
  const ev = useApi<any[]>(`/teams/${teamId}/evidence`, [teamId]);
  return { hypotheses: hyps.data ?? [], evidence: ev.data ?? [], reload: () => { hyps.reload(); ev.reload(); } };
}
