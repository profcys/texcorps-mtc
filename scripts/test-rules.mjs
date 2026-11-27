// Run with the emulators up: firebase emulators:start --only auth,firestore --project demo-texcorps --config firebase.spark.json
// (after ADMIN_EMAILS=admin@example.com node scripts/build-rules.mjs), then: node scripts/test-rules.mjs
// Direct Firestore writes that bypass the app UI: the security rules alone must block them.
const AUTH = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key";
const FS = "http://127.0.0.1:8080/v1/projects/demo-texcorps/databases/(default)/documents";
async function login(email) {
  const r = await fetch(AUTH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestUri: "http://localhost", returnSecureToken: true, postBody: "id_token=" + encodeURIComponent(JSON.stringify({ sub: email.replace(/\W/g, "_"), email, email_verified: true })) + "&providerId=google.com" }) });
  const j = await r.json(); return { token: j.idToken, uid: j.localId, email };
}
const val = (v) => v === null ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? { integerValue: v } : typeof v === "string" ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x)])) } };
const fields = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) });
async function req(u, method, path, body, mask) {
  const q = mask ? "?" + mask.map((m) => "updateMask.fieldPaths=" + m).join("&") : "";
  const r = await fetch(`${FS}/${path}${q}`, { method, headers: { authorization: "Bearer " + u.token, "content-type": "application/json" }, body: body ? JSON.stringify(fields(body)) : undefined });
  return r.status;
}
const results = []; const expect = (name, got, want) => results.push(`${got === want ? "PASS" : "FAIL"} ${name} (got ${got}, want ${want})`);
const a = await login("lead@example.com"), b = await login("outsider@example.com");
await req(a, "PATCH", `users/${a.uid}`, { uid: a.uid, email: a.email, roles: [] });
await req(b, "PATCH", `users/${b.uid}`, { uid: b.uid, email: b.email, roles: [] });
const t = "rt_team_" + Date.now();
expect("lead creates own team", await req(a, "PATCH", `teams/${t}`, { name: "T", memberUids: [a.uid], leadUids: [a.uid], instructorUids: [], members: [{ uid: a.uid, role: "lead" }], submissionStatus: "not_submitted", marketValidationStatus: "not_validated" }), 200);
expect("outsider cannot read team", await req(b, "GET", `teams/${t}`), 403);
expect("outsider cannot write team data", await req(b, "PATCH", `teams/${t}/hypotheses/h1`, { statement: "x" }), 403);
expect("student cannot make self admin", await req(a, "PATCH", `users/${a.uid}`, { uid: a.uid, email: a.email, roles: ["admin"] }), 403);
expect("student cannot make self instructor without invite", await req(a, "PATCH", `users/${a.uid}`, { uid: a.uid, email: a.email, roles: ["instructor"], viaInvite: "instructor_x_lead@example.com" }), 403);
expect("student cannot assign instructors", await req(a, "PATCH", `teams/${t}`, { instructorUids: [a.uid] }, ["instructorUids"]), 403);
expect("student cannot set market validation", await req(a, "PATCH", `teams/${t}`, { marketValidationStatus: "validated" }, ["marketValidationStatus"]), 403);
expect("AI/mock output cannot be evidence (isReal false)", await req(a, "PATCH", `teams/${t}/evidence/e0`, { isReal: false, levelProvisional: true }), 403);
expect("mock interview link cannot be evidence", await req(a, "PATCH", `teams/${t}/evidence/e1`, { isReal: true, levelProvisional: true, aiInterviewId: "m1" }), 403);
expect("student cannot self-confirm evidence level", await req(a, "PATCH", `teams/${t}/evidence/e2`, { isReal: true, levelProvisional: false, level: "E5" }), 403);
expect("real evidence can be registered", await req(a, "PATCH", `teams/${t}/evidence/e3`, { isReal: true, levelProvisional: true, level: "E2" }), 200);
expect("mock interview cannot be stored as real interview", await req(a, "PATCH", `teams/${t}/realInterviews/r1`, { isMock: true }), 403);
expect("student cannot create final decision", await req(a, "PATCH", `teams/${t}/decisions/d1`, { status: "final", decision: "proceed", instructorReview: { status: "approved" } }), 403);
expect("student creates draft decision", await req(a, "PATCH", `teams/${t}/decisions/d2`, { status: "draft", decision: "proceed", instructorReview: { status: "pending" }, supportIds: [] }), 200);
expect("Proceed needs supporting evidence", await req(a, "PATCH", `teams/${t}/decisions/d2`, { status: "student_confirmed", decision: "proceed", instructorReview: { status: "pending" }, supportIds: [] }), 403);
expect("student cannot approve own decision", await req(a, "PATCH", `teams/${t}/decisions/d2`, { status: "draft", decision: "proceed", instructorReview: { status: "approved" }, supportIds: [] }), 403);
expect("student cannot create approved report", await req(a, "PATCH", `teams/${t}/reports/r1`, { status: "approved" }), 403);
expect("student creates draft report", await req(a, "PATCH", `teams/${t}/reports/r2`, { status: "draft" }), 200);
expect("student cannot approve report", await req(a, "PATCH", `teams/${t}/reports/r2`, { status: "approved" }, ["status"]), 403);
expect("student cannot write instructor feedback", await req(a, "PATCH", `teams/${t}/feedback/f1`, { text: "great" }), 403);
expect("student cannot set office hours status", await req(a, "PATCH", `teams/${t}/officeHours/o1`, { status: "approved" }), 403);
expect("student cannot change system settings", await req(a, "PATCH", `system/settings`, { proceedRequiresInstructor: false }), 403);
expect("student cannot edit prompts", await req(a, "PATCH", `prompts/x`, { activeVersion: 1 }), 403);
expect("student cannot forge audit log", await req(a, "POST", `auditLogs`, { actorUid: b.uid, action: "x" }), 403);
expect("audit logs cannot be read by students", await req(a, "GET", `auditLogs/any`), 403);
expect("own API key secret writable", await req(a, "PATCH", `secrets/llm-key-${a.uid}-claude`, { value: "sk-test" }), 200);
expect("other user's API key unreadable", await req(b, "GET", `secrets/llm-key-${a.uid}-claude`), 403);
expect("other user's AI settings unreadable", await req(b, "GET", `users/${a.uid}/private/aiSettings`), 403);
expect("outsider cannot join without invite", await req(b, "PATCH", `teams/${t}`, { memberUids: [a.uid, b.uid] }, ["memberUids"]), 403);
expect("lead invites member", await req(a, "PATCH", `invites/member_${t}_${b.email}`, { email: b.email, teamId: t, role: "member", kind: "member" }), 200);
expect("invitee cannot join as lead", await req(b, "PATCH", `teams/${t}`, { memberUids: [a.uid, b.uid], leadUids: [a.uid, b.uid], members: [] }, ["memberUids", "leadUids", "members"]), 403);
expect("invitee joins team", await req(b, "PATCH", `teams/${t}`, { memberUids: [a.uid, b.uid], members: [{ uid: a.uid, role: "lead" }, { uid: b.uid, role: "member" }], leadUids: [a.uid] }, ["memberUids", "members", "leadUids"]), 200);
expect("member cannot submit for team", await req(b, "PATCH", `teams/${t}`, { submissionStatus: "submitted" }, ["submissionStatus"]), 403);
const ad = await login("admin@example.com"); await req(ad, "PATCH", `users/${ad.uid}`, { uid: ad.uid, email: ad.email, roles: ["admin"] });
const ins = await login(`coach${Date.now()}@example.com`); await req(ins, "PATCH", `users/${ins.uid}`, { uid: ins.uid, email: ins.email, roles: [] });
expect("admin invites instructor", await req(ad, "PATCH", `invites/instructor_${t}_${ins.email}`, { email: ins.email, teamId: t, kind: "instructor" }), 200);
expect("instructor joins via invite", await req(ins, "PATCH", `teams/${t}`, { instructorUids: [ins.uid] }, ["instructorUids"]), 200);
expect("instructor role via invite", await req(ins, "PATCH", `users/${ins.uid}`, { roles: ["instructor"], viaInvite: `instructor_${t}_${ins.email}` }, ["roles", "viaInvite"]), 200);
expect("instructor approves decision", await req(ins, "PATCH", `teams/${t}/decisions/d2`, { status: "final", instructorReview: { status: "approved" } }, ["status", "instructorReview"]), 200);
expect("student cannot edit finalized decision", await req(a, "PATCH", `teams/${t}/decisions/d2`, { rationale: "x" }, ["rationale"]), 403);
console.log(results.join("\n")); const failed = results.filter((r) => r.startsWith("FAIL")).length; console.log(failed, "failed of", results.length); process.exit(failed ? 1 : 0);
