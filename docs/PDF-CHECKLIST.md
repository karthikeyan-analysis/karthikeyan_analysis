# PDF requirement checklist (APPLICATION DETAILS / Test portal-updates / CBT STUDENT VIEW)

Working list for the 2026-12-26 "do all the updates, exact design" pass.
Mark: [ ] to do, [x] built and type-checked/built, [~] partly (see note).

Design tokens: navy #0B1F4B, purple #4C1DB5 / #5B21B6, lavender #EFEBFF, gold #FFC81E,
green #16A34A/#DCFCE7, red #DC2626/#FEE2E2, orange #EA580C/#FFEDD5, blue #1565D8/#E3F0FF.

## Portal — shell
- [x] KA laurel logo mark (SVG)
- [x] Admin sidebar: navy, logo, gold "Admin Panel" badge, Dashboard, Batches, Students, Mentors, Live Class, CBT Test (All, Create New, Question Bank), Worksheet (All, Create, Submissions, Evaluation, Reports), Class Notes, Recorded Sessions, Materials, Live Monitoring, Reports, Notifications, Settings
- [x] Header: page icon + title, bell with count, "Admin / Super Admin" menu

## Portal — Live Class (app PDF p7)
- [x] "Live Class – Schedule": month calendar, legend (Class Scheduled / Today), day panel with edit/delete, "+ Quick Schedule"
- [x] "Schedule Live Class" form: Batch, Class Date, Class Name, Start Time, End Time, Student Video Option (Mandatory / Student Choice), Cancel, Schedule Class

## Portal — CBT Test schedule (p8)
- [x] "CBT Test – Schedule": calendar (Test Scheduled / No Test), day list with questions | minutes, time, edit, delete, "+ Schedule Test"
- [x] "Schedule CBT Test" form: Batch, Test Name, No. of Questions, Duration, Test Date, Test Time from-to, Live Monitoring (Mandatory), Student Video Optional

## Portal — Worksheets (p10)
- [x] "Worksheet Management": batch selector, search, 5 stat cards
- [x] All Worksheets: All/Active/Ongoing/Completed tabs, Subject/Batch/Status filters, table with view/edit/copy/analytics/delete
- [x] Recent Submissions with View All
- [x] Create/Edit panel 4 steps (Details, Add Questions, Settings, Publish), Save as Draft, Save & Publish
- [x] Submissions, Evaluation, Reports views

## Portal — Class Notes / Recordings admin (p10, p11)
- [x] Upload with Subject, Class No., Topic, Date; subject-wise list

## Portal — Mentor (p11, p12)
- [x] Separate username + password per mentor
- [x] Admin assigns subjects and batches
- [~] Mentor can't see another mentor's students or materials (materials, worksheets, tests and classes: yes. Student records are still publicly readable, as they were before this work, because username login depends on it)
- [x] Every upload/evaluation records mentor name, date, time
- [x] No delete of published content without admin permission (delete request + approve)
- [x] Admin activate / deactivate
- [x] Rules enforce the above

## Portal — Test wizard (test portal PDF)
- [x] Step 1 Basics card design
- [x] Step 2: "CBT Admin Portal" chip, stepper, test chip, banner with totals, Single/Multi structure, part table, totals chips
- [x] Step 2: Add Manually / Excel Upload / From Question Bank; Add to Part; Marks per Question; Question Type; rich text bar; A-D + E "Answer not known"; Correct Answer; explanation; Save / Import / Preview / Clear / Add Next
- [x] Step 2: Questions Added – Part Wise table
- [x] Question Bank page
- [x] Step 3 Settings & Schedule design
- [x] Step 4 Review & Publish design
- [x] Results: status badge, 6 tiles, Rank List / Subject Analysis / Question Analysis / Performance Report, Top 5 with response sheet download, View All Ranks, big PDF + Excel buttons

## Portal — Individual Student Report (app PDF p2-5)
- [x] Navy header "INDIVIDUAL STUDENT REPORT / Academic Session"
- [x] 01 Student Information incl. Course, Admission Date, Admission Time, Course Validity, Account Status (fields added to student record)
- [x] Class attendance table + summary
- [x] CBT date-wise register + summary
- [x] 05 Recorded class history, 06 Study material
- [x] Download Individual Student PDF "with charts"

## Portal — CBT student interface (student view PDF)
- [x] Login screen: header band, System Name, candidate name/photo/subject, Login box with virtual keyboard buttons
- [x] Instructions + Other Important Instructions + declaration, photo column
- [x] Exam screen: title bar, group/section tabs, Time Left, mandatory note, scroll button, palette shapes, footer buttons, Version footer
- [x] Feedback form, Assessment Summary, response sheet download, Yes/No, Exit screen with Tamil hint

## App — student
- [ ] Home (p6): header, KA LEARNING, greeting + temple, 5 tiles; tabs Home/Schedule/Progress/Profile; drawer; bell
- [ ] Schedule, Progress, Profile, Notifications screens
- [ ] Live Class (p6): Today's Class pill, class card, info box, locked Join button
- [ ] CBT Test list (p7): Upcoming/Completed/Missed, cards; tabs Home/Tests/Notes/Recordings/Profile
- [ ] Test detail with "Proceed to Test (Camera ON Automatically)"
- [ ] Monitoring Active and Test Completed screens; app closes at end
- [ ] Worksheet (p9): Active/All tabs, details + instructions, question with Take Photo / Gallery / Save & Next, Submitted list
- [ ] Class Notes (p10): subject list, subject screen (All/Recent/Pending, search, View Notes)
- [ ] Class Recordings (p11): same with duration + Watch Now

## App — mentor (p11)
- [ ] Mentor login
- [ ] Home tiles + tabs Home/Classes/Content/Tests/Profile
- [ ] My Schedule with date nav and All/Class/Test/Worksheet chips
- [ ] Conduct Class: Start Live Class, Join as Co-Host, Share Screen, Attendance, Live Chat, Record
- [ ] Upload Class Notes (PDF)
- [ ] Worksheet Create/Upload and Evaluate; Evaluation screen
- [ ] Test Monitoring list (Live/Not Started/Completed), Student Live View (Flag/Report), overview, Reports

## Assumptions / PDF contradictions (tell the client)
- CBT student view uses KA branding, not the Tamil Nadu government emblem/name.
- Attendance total computed from rows (PDF sample says 455, rows add to 395).
