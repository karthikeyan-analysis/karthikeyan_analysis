# APPLICATION DETAILS.pdf — Gap Analysis & Build Plan

Source: `APPLICATION DETAILS.pdf` (12 pages) plus the two enlarged mock-up sheets
(Student CBT auto-monitoring view, Mentor app screens).
Targets: `studentportal/` (React + Vite + Firebase, admin + student web) and
`android_app-main/` (Expo SDK 58 / React Native, student app).

## 1. What already exists (do not rebuild)

| Area | Where |
|---|---|
| Student/admin/co-host auth, single-device lock, multi-batch | `AuthContext.tsx` (both projects) |
| CBT engine, palette, timer, negative marking, response sheets | `TakeExam.tsx`, `TakeExamScreen.tsx`, `examApi.ts` |
| Admin pause of one student's attempt (`pausedUids`) + pause overlay | `examApi.ts:246`, `TakeExam.tsx:984,1599` |
| Laptop-webcam proctoring, live monitor, force-submit, warnings | `liveTests/*`, `ConductLiveTest.tsx`, `LiveExamMonitor.tsx` |
| Live classes (Cloudflare realtime), attendance, recordings | `liveClasses/*`, `LiveClassManagement.tsx` |
| Notes/videos library with anti-piracy watermark | `MediaManager.tsx`, `MediaLibrary*.tsx` |
| Test analytics, per-student test reports, Excel export, PDF (jsPDF) | `StudentTestReports.tsx`, `AllTestsAnalytics.tsx` |
| Co-host role (restricted admin) | `CoHostManagement.tsx`, `coHostAccounts.ts` |

## 2. PDF requirement → status

| PDF page | Requirement | Status | Work needed |
|---|---|---|---|
| 1, 7 | Phone camera monitoring + QR pairing; laptop test starts only after server verifies phone; phone closes/disconnects → laptop test pauses + answers saved; reconnect → resume after verification; app auto-closes at test end | **Missing** (only laptop webcam + manual admin pause exist) | New `monitorSessions` collection, laptop QR gate, heartbeat, auto-pause, app Monitoring screen |
| 2–5 | Individual Student History Report (admin): student info, class attendance, CBT date-wise register, recorded-class history, study-material activity, PDF download | **Partial** (test + live attendance exist separately) | Aggregation page + PDF; **new tracking** for videos watched/duration, notes viewed, worksheets completed |
| 6 | App home tiles (Live Class, CBT Test, Worksheet, Recorded Sessions, Class Notes), tabs Home/Schedule/Progress/Profile; Join button locked until start time | **Partial** (tabs differ; no Worksheet/Progress/Profile) | Rework `StudentDashboardScreen` + tabs; Progress + Profile screens |
| 7 | Admin live-class form: **Student Video = Mandatory / Optional** | **Missing** | Field on `liveClasses`, enforce in student join |
| 8 | Admin CBT form: **Live Monitoring (Student Video ON – Mandatory)** vs optional | **Missing** | `settings.monitoringMode` on exam; admin toggle |
| 9–10 | Worksheet module: timed, image answer upload per question, auto-close, Active/All lists; admin create (4 steps), submissions, evaluation, reports | **Missing** | New `worksheets` collections, student web+app UI, admin pages |
| 10 | Class notes by subject (Class 01…N, search, Recent/Pending) | **Partial** (generic content library) | Add subject/class-no/topic fields + subject-wise screen |
| 11 | Recorded sessions by subject | **Partial** | Same as notes, on `videos` |
| 11–12 | **Mentor panel**: own login, admin assigns subjects+batches, no cross-mentor visibility, every upload/evaluation audited (name, date, time), no delete of published content without admin permission, admin activate/deactivate | **Missing** (co-host is live-class only) | `mentors` role, scoped rules, audit log, delete-request flow, mentor app screens |
| mentor sheet | Mentor app: Today's Class, My Schedule, Conduct Class (Start / Join as Co-Host, Share Screen, Attendance, Live Chat, Record), Upload Notes, Worksheet Create/Evaluate, Test Monitoring (Live/Not started/Completed, Student Live View, Flag/Report), Reports | **Missing** | Mentor role in the Android app (or a second app flavour) |

## 3. Problems found in the PDF itself (need your decision)

1. **Attendance total is wrong.** Attended minutes are 120+120+45+0+110+0 = **395**, but the report shows **455 Min**. Build computes the sum; confirm that is intended.
2. **Sections 03 and 04 are missing** (report jumps 01 → 02 → 05 → 06). What were they (worksheets? fees? assignments)?
3. **Dates contradict.** Admission date is 14.12.2026, yet attendance/tests are dated 01–12 Dec 2026. Treat as sample data, or should the report only count activity after admission?
4. **Live class times conflict.** Student screen: 05:00–07:00 **PM**; admin and mentor screens: 05:00–07:00 **AM**.
5. **Tab bars differ**: p6 = Home/Schedule/Progress/Profile; p7 = Home/Tests/Notes/Recordings/Profile. Plan uses p6 for the home shell and p7's tabs inside the CBT flow unless told otherwise.
6. **"Average Marks 106.25"** divides by attended tests only (425/4). Confirm absent tests should not count as zero.
7. Page 1 says the student *scans a QR on the laptop*; page 7 says tapping *Proceed to Test* turns the camera on automatically. Plan: Proceed → camera on → scan QR → verified.

## 4. Architecture decisions

- Keep Firebase (Firestore + Storage + Functions); no new backend.
- **Phone monitoring transport.** The Android app has no WebRTC today.
  - *Option A (recommended first):* phone sends a heartbeat every 5 s plus a compressed camera snapshot every ~5 s; admins/mentors see a refreshing live tile. Works in Expo with `expo-camera`, no native video stack, cheap.
  - *Option B:* true live video via `react-native-webrtc` joined to the existing Cloudflare realtime proxy. Needs a dev build, native config, and proxy changes; do after A is proven.
- Pause/verify logic is enforced by Firestore rules + a Cloud Function that computes `phoneAlive` from the last heartbeat (client clocks are not trusted).
- Roles: add `mentor` beside `admin`/`cohost`/`student`; rules scope reads/writes by `assignedBatchIds` + `assignedSubjects`.

## 5. Phases

1. **Monitoring core** — `monitorSessions`, laptop QR gate + auto-pause/resume, app Monitoring screen, admin toggle (pp. 1, 7, 8).
2. **Worksheets** — data model, student web + app, admin create/submissions (pp. 9–10).
3. **Mentor role** — accounts, assignment, scoped rules, audit log, delete-request, mentor app screens (pp. 11–12 + sheet).
4. **Student shell + content** — Home tiles, Progress/Profile, subject-wise notes and recordings, live-class student-video option (pp. 6, 7, 10, 11).
5. **Individual Student History Report** + PDF, with the new tracking events (pp. 2–5).

---

# Addendum — "Test portal-updates.pdf" (admin test-creation wizard + results)

## A. Requirement → status

| PDF item | Status | Where |
|---|---|---|
| Step 1 Basics: name, test type, subject, batches, "Selected: N Batches", Next | **Done** | `ExamCreatePage.tsx`, `ExamSettingsPage.tsx?step=basics` |
| Test Type dropdown | **Done** (list is assumed: Unit/Revision/Chapter/Mock/Full — PDF shows only "Unit Test") | `EXAM_TEST_TYPES` in `exams/types.ts` |
| Step 2 Test Structure: Single block / Multi block parts, questions + marks per part, totals, reorder/remove | **Done** | `TestStructurePanel.tsx` |
| Part-wise progress (Completed / Pending) | **Done** | same, `structureUtils.ts` |
| Add questions manually / import existing tests | **Existing** (kept) | `ExamQuestionsPage.tsx` |
| Excel upload of questions, Question Bank menu | **Not done** | — |
| Rich-text toolbar, "E – Answer not known", explanation field | **Not done** (the question model has no explanation or rich text; answer keys are served by the `getExamAnswerKeys` Cloud Function) | — |
| Step 3 Settings & Schedule: negative marking, passcode, date, start/end, duration | **Done / existing**; duration pill shows the schedule window with a "Use N min as time limit" button | `ExamSettingsPage.tsx` |
| Monitoring & Access: Live Video Monitoring (Mandatory/Optional), Laptop CBT Access Only, Require Passcode | **Done** (laptop-only enforced on web by device check and in the app by hiding Start; it is a soft guard, not a security boundary) | `deviceUtils.ts`, `TakeExam.tsx`, `TestScheduleScreen.tsx` |
| "Download Response Sheet with Explanation" | **Not done** (needs an explanation field first) | — |
| Step 4 Review & Publish: summary, Ready banner, Back, Save as Draft, Publish, Preview copy | **Done** | `ExamPublishPage.tsx`, `reviewUtils.ts` |
| "Download Discussion Copy" | **Not done** — undefined in the PDF | — |
| Results tiles: students, submitted, not completed, highest, average score, average % | **Done** | `ExamResults.tsx`, `resultSummary.ts` |
| Results tabs: Subject / Question / Performance analysis, Top-5 list, Result PDF | **Not done** (Excel download already exists) | — |

## B. Problems in this PDF
1. Results mock-up is inconsistent: scores such as 196.5/150, rank 1 = 128 shown as 91%, highest 136.5 vs top rank 128, 118 submitted + 4 not completed ≠ 120 students. The build computes everything from real attempts.
2. Step badges read 5 and 6 although the wizard has 4 steps.
3. The PDF derives duration from the schedule window; the existing system keeps "time limit" independent (it starts when the student presses Start). Build keeps it independent and offers a one-click copy.
4. "Discussion Copy" is not defined.
