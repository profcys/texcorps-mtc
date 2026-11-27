rules_version = '2';
// Firestore rules for the free (Spark) deployment, where the app runs without Cloud Functions.
// The browser talks to Firestore directly, so every rule that the API server enforced must hold here too.
// The first-admin list placeholder is filled in by scripts/build-rules.mjs from ADMIN_EMAILS.
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() { return request.auth != null; }
    function email() { return request.auth.token.get('email', '').lower(); }
    function me() { return /databases/$(database)/documents/users/$(request.auth.uid); }
    function bootAdmin() { return signedIn() && request.auth.token.get('email_verified', false) == true && email() in __ADMIN_EMAILS__; }
    function profile() { return get(me()).data; }
    function isAdmin() { return bootAdmin() || (signedIn() && exists(me()) && profile().get('roles', []).hasAny(['admin']) && profile().get('disabled', false) != true); }
    function isInstructorRole() { return signedIn() && exists(me()) && profile().get('roles', []).hasAny(['instructor']); }
    function changed() { return request.resource.data.diff(resource.data).affectedKeys(); }
    function unchanged(keys) { return !changed().hasAny(keys); }

    function team(t) { return get(/databases/$(database)/documents/teams/$(t)).data; }
    function isMember(t) { return signedIn() && request.auth.uid in team(t).get('memberUids', []); }
    function isLead(t) { return signedIn() && request.auth.uid in team(t).get('leadUids', []); }
    function isTeamInstructor(t) { return isInstructorRole() && request.auth.uid in team(t).get('instructorUids', []); }
    function canRead(t) { return isMember(t) || isTeamInstructor(t) || isAdmin(); }
    function canWrite(t) { return isMember(t) || isAdmin(); }
    function canInstruct(t) { return isTeamInstructor(t) || isAdmin(); }
    function invite(kind, t) { return /databases/$(database)/documents/invites/$(kind + '_' + t + '_' + email()); }

    // ---------------------------------------------------------------- users
    match /users/{uid} {
      allow read: if signedIn();
      allow create: if signedIn() && request.auth.uid == uid
        && request.resource.data.email == email()
        && (request.resource.data.roles == [] || (request.resource.data.roles == ['admin'] && bootAdmin()));
      allow update: if isAdmin()
        || (request.auth.uid == uid && unchanged(['uid', 'email', 'disabled', 'roles', 'viaInvite']))
        // instructor role granted by an admin invite (accepted on first sign-in)
        || (request.auth.uid == uid && unchanged(['uid', 'email', 'disabled'])
            && request.resource.data.roles.toSet().difference(resource.data.roles.toSet()) == ['instructor'].toSet()
            && request.resource.data.viaInvite.matches('instructor_.*')
            && exists(/databases/$(database)/documents/invites/$(request.resource.data.viaInvite))
            && get(/databases/$(database)/documents/invites/$(request.resource.data.viaInvite)).data.email == email())
        || (request.auth.uid == uid && unchanged(['uid', 'email', 'disabled']) && bootAdmin());
      allow delete: if isAdmin();
      // AI settings and masked key metadata: owner only
      match /{sub}/{doc} {
        allow read, write: if signedIn() && request.auth.uid == uid;
      }
    }
    // raw AI API keys: only the owner can read or write their own
    match /secrets/{ref} {
      allow read, write: if signedIn() && ref.matches('llm-key-' + request.auth.uid + '-[a-z]+');
    }

    // ---------------------------------------------------------------- invites
    match /invites/{id} {
      allow read: if isAdmin() || (signedIn() && resource.data.email == email()) || (signedIn() && canRead(resource.data.teamId));
      allow create: if (request.resource.data.kind == 'member' && isLead(request.resource.data.teamId)
                        && id == 'member_' + request.resource.data.teamId + '_' + request.resource.data.email)
                    || (isAdmin() && id == request.resource.data.kind + '_' + request.resource.data.teamId + '_' + request.resource.data.email);
      allow update: if isAdmin();
      allow delete: if isAdmin() || (signedIn() && resource.data.email == email()) || isLead(resource.data.teamId);
    }

    // ---------------------------------------------------------------- teams
    match /teams/{t} {
      // list queries filter on memberUids / instructorUids, so read checks the document itself
      allow read: if isAdmin() || (signedIn() && (request.auth.uid in resource.data.get('memberUids', [])
        || (isInstructorRole() && request.auth.uid in resource.data.get('instructorUids', []))));
      allow create: if signedIn()
        && request.resource.data.memberUids == [request.auth.uid]
        && request.resource.data.leadUids == [request.auth.uid]
        && request.resource.data.instructorUids == []
        && request.resource.data.submissionStatus == 'not_submitted'
        && request.resource.data.marketValidationStatus == 'not_validated';
      allow update: if isAdmin()
        // instructors: review-side fields only
        || (isTeamInstructor(t) && unchanged(['members', 'memberUids', 'leadUids', 'instructorUids', 'createdBy']))
        // team lead: anything except instructor assignment and market-validation status
        || (isLead(t) && unchanged(['instructorUids', 'marketValidationStatus', 'createdBy']) && request.resource.data.leadUids.size() > 0)
        // member: own work fields, not membership, roles, submission or validation status
        || (isMember(t) && unchanged(['members', 'memberUids', 'leadUids', 'instructorUids', 'marketValidationStatus', 'submissionStatus', 'createdBy'])
            && (!('stage1Status' in changed()) || request.resource.data.stage1Status != 'submitted')
            && (!('stage2Status' in changed()) || request.resource.data.stage2Status != 'submitted')
            && (!('integratedStatus' in changed()) || request.resource.data.integratedStatus != 'submitted'))
        // joining through a member invite
        || (signedIn() && exists(invite('member', t))
            && changed().hasOnly(['members', 'memberUids', 'leadUids'])
            && request.resource.data.memberUids.toSet().difference(resource.data.memberUids.toSet()) == [request.auth.uid].toSet()
            && (request.resource.data.leadUids == resource.data.leadUids || get(invite('member', t)).data.role == 'lead'))
        // instructor joining through an admin invite
        || (signedIn() && exists(invite('instructor', t)) && changed().hasOnly(['instructorUids'])
            && request.resource.data.instructorUids.toSet().difference(resource.data.instructorUids.toSet()) == [request.auth.uid].toSet());
      allow delete: if isAdmin();

      // instructor-only collections
      match /feedback/{id} { allow read: if canRead(t); allow write: if canInstruct(t); }
      match /tasks/{id} { allow read: if canRead(t); allow write: if canInstruct(t) || (isMember(t) && resource != null && changed().hasOnly(['status', 'updatedAt', 'updatedBy'])); }

      // evidence: only real, consented records; level confirmation is the instructor's
      match /evidence/{id} {
        allow read: if canRead(t);
        allow create: if canInstruct(t) || (isMember(t) && request.resource.data.isReal == true
          && request.resource.data.get('levelProvisional', true) == true && !('levelConfirmedBy' in request.resource.data)
          && !('aiInterviewId' in request.resource.data));
        allow update: if canInstruct(t) || (isMember(t) && unchanged(['isReal', 'levelProvisional', 'levelConfirmedBy', 'instructorComment', 'aiInterviewId'])
          && (resource.data.get('levelProvisional', true) == true || unchanged(['level'])));
        allow delete: if canWrite(t);
      }
      match /realInterviews/{id} {
        allow read: if canRead(t);
        allow create, update: if canWrite(t) && request.resource.data.isMock == false;
        allow delete: if canWrite(t);
      }
      // PSF decisions: students confirm, instructors finalize; AI suggestions never change the status
      match /decisions/{id} {
        allow read: if canRead(t);
        allow create: if canInstruct(t) || (isMember(t) && request.resource.data.status == 'draft' && request.resource.data.instructorReview.status == 'pending');
        allow update: if canInstruct(t) || (isMember(t) && resource.data.status != 'final' && unchanged(['instructorReview'])
          && (request.resource.data.status in ['draft', 'student_confirmed']
              || (request.resource.data.status == 'final' && get(/databases/$(database)/documents/system/settings).data.get('proceedRequiresInstructor', true) == false))
          && (request.resource.data.status == 'draft' || request.resource.data.decision != 'proceed' || request.resource.data.get('supportIds', []).size() > 0));
        allow delete: if canInstruct(t) || (isMember(t) && resource.data.status != 'final');
      }
      match /reports/{id} {
        function exportOnly() { return changed().hasOnly(['docsUrl', 'docsId', 'pdfDriveId', 'pdfDriveUrl', 'exportedAt']); }
        function studentEdit() {
          return unchanged(['reviewedBy', 'reviewComment', 'reviewedAt', 'snapshot'])
            && !(resource.data.status in ['approved', 'submitted'])
            && (request.resource.data.status == resource.data.status || request.resource.data.status in ['draft', 'review_requested']);
        }
        allow read: if canRead(t);
        allow create: if (isMember(t) && request.resource.data.status == 'draft') || isAdmin();
        allow update: if canInstruct(t)
          || (canRead(t) && exportOnly())
          || (isMember(t) && studentEdit())
          || (isLead(t) && resource.data.status != 'submitted' && request.resource.data.status == 'submitted'
              && changed().hasOnly(['status', 'submittedAt', 'submittedBy']));
        allow delete: if isAdmin() || (isMember(t) && !(resource.data.status in ['approved', 'submitted']));
      }
      match /officeHours/{id} {
        allow read: if canRead(t);
        allow create: if canInstruct(t) || (isMember(t) && request.resource.data.get('status', 'requested') == 'requested');
        allow update: if canInstruct(t) || (isMember(t) && unchanged(['status', 'instructorResponse']));
        allow delete: if canWrite(t);
      }
      // experiments: success/failure criteria cannot change silently once locked
      match /experiments/{id} {
        function wasLocked() { return resource.data.get('criteriaLocked', false) == true; }
        allow read: if canRead(t);
        allow create: if canWrite(t) && request.resource.data.get('criteriaLocked', false) == false;
        allow update: if isAdmin() || (canWrite(t)
          && (!wasLocked() || request.resource.data.get('criteriaLocked', false) == true)
          && (!wasLocked() || unchanged(['successCriteria', 'falsificationCriteria'])
              || request.resource.data.get('criteriaHistory', []).size() > resource.data.get('criteriaHistory', []).size()));
        allow delete: if canWrite(t);
      }
      // all other team work (BMC, hypotheses, stage1Runs, mvps, mock interviews, worksheets, lessons, ...)
      match /{col}/{id} {
        allow read: if canRead(t);
        allow write: if canWrite(t) && !(col in ['feedback', 'tasks', 'evidence', 'realInterviews', 'decisions', 'reports', 'officeHours', 'experiments']);
        match /{sub}/{subId} { allow read: if canRead(t); allow write: if canWrite(t); }
      }
    }

    // ---------------------------------------------------------------- admin views across teams
    match /{path=**}/reports/{id} { allow read: if isAdmin(); }
    match /{path=**}/stage1Runs/{id} { allow read: if isAdmin(); }
    match /{path=**}/decisions/{id} { allow read: if isAdmin(); }
    match /{path=**}/evidence/{id} { allow read: if isAdmin(); }
    match /{path=**}/realInterviews/{id} { allow read: if isAdmin(); }
    match /{path=**}/aiInterviews/{id} { allow read: if isAdmin(); }
    match /{path=**}/experiments/{id} { allow read: if isAdmin(); }
    match /{path=**}/bmcVersions/{id} { allow read: if isAdmin(); }
    match /{path=**}/worksheets/{id} { allow read: if isAdmin(); }
    match /{path=**}/hypotheses/{id} { allow read: if isAdmin(); }

    // ---------------------------------------------------------------- admin-managed, readable by everyone signed in
    match /system/{doc=**} { allow read: if signedIn(); allow write: if isAdmin(); }
    match /prompts/{doc=**} { allow read: if signedIn(); allow write: if isAdmin(); }
    match /kbDocs/{id} { allow read: if signedIn(); allow write: if isAdmin(); }
    match /kbChunks/{id} { allow read: if signedIn(); allow write: if isAdmin(); }
    match /organizations/{id} { allow read: if signedIn(); allow write: if isAdmin(); }
    match /programs/{id} { allow read: if signedIn(); allow write: if isAdmin(); }
    match /cohorts/{id} { allow read: if signedIn(); allow write: if isAdmin(); }
    match /trainingSessions/{id} { allow read: if signedIn(); allow write: if isAdmin(); }

    // ---------------------------------------------------------------- logs (append-only)
    match /auditLogs/{id} {
      allow read: if isAdmin();
      allow create: if signedIn() && request.resource.data.actorUid == request.auth.uid;
      allow update, delete: if false;
    }
    match /usageLogs/{id} {
      allow read: if isAdmin() || (signedIn() && resource.data.uid == request.auth.uid);
      allow create: if signedIn() && request.resource.data.uid == request.auth.uid;
      allow update, delete: if false;
    }
  }
}
