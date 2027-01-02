import React, { lazy, Suspense } from "react";
import type { ReactElement } from "react";
import { createBrowserRouter, Navigate, useLocation } from "react-router";
import { useAuth } from "./context/AuthContext";
import { usePublicAuth } from "./context/PublicAuthContext";
import DashboardLayout from "./components/layout/DashboardLayout";
import Login from "./pages/Login";
import AdminSignup from "./pages/AdminSignup";
import StudentDashboard from "./pages/student/Dashboard";
import MediaLibrary from "./pages/student/MediaLibrary";
import TestSchedule from "./pages/student/TestSchedule";
import TakeExam from "./pages/student/TakeExam";
import ExamResult from "./pages/student/ExamResult";
import ExamCompletion from "./pages/student/ExamCompletion";
import ResponseSheetPage from "./pages/student/ResponseSheetPage";
import GuestExamJoin from "./pages/student/GuestExamJoin";
import VideoPlayer from "./pages/student/VideoPlayer";
import PdfViewer from "./pages/student/PdfViewer";
import EnrollmentFormPage from "./pages/student/EnrollmentFormPage";
import EnrollmentSuccessPage from "./pages/student/EnrollmentSuccessPage";
import PublicRegistration from "./pages/public/PublicRegistration";
import PublicLogin from "./pages/public/PublicLogin";
import PublicHallTicketPG564 from "./pages/public/PublicHallTicketPG564";
import PublicDashboard from "./pages/public/PublicDashboard";
import PublicHallTicket from "./pages/public/PublicHallTicket";
import AdmissionFormPage from "./pages/public/AdmissionFormPage";
import AdmissionSuccessPage from "./pages/public/AdmissionSuccessPage";
import SelectBatchPage from "./pages/student/SelectBatchPage";
import LiveClasses from "./pages/student/LiveClasses";
import LiveClassJoin from "./pages/student/LiveClassJoin";
import LiveClassRecording from "./pages/student/LiveClassRecording";
import StudentWorksheets from "./pages/student/Worksheets";
import WorksheetTake from "./pages/student/WorksheetTake";

const LiveClassRoom = lazy(() => import("./pages/admin/LiveClassRoom"));

/** Route whose page code is downloaded only when it is visited. */
function page(load: () => Promise<{ default: React.ComponentType }>) {
  return { lazy: async () => ({ Component: (await load()).default }) };
}

function studentNeedsBatchPicker(
  user: {
    role: string;
    batchId?: string;
    batchIds?: string[];
    isGuestExamParticipant?: boolean;
  } | null,
) {
  if (!user || user.role !== "student") return false;
  if (user.isGuestExamParticipant) return false;
  const ids = user.batchIds?.length
    ? user.batchIds
    : user.batchId
      ? [user.batchId]
      : [];
  if (ids.length <= 1) return false;
  return !user.batchId || !ids.includes(user.batchId);
}

function staffHome(user: { role: string; adminKind?: string }) {
  if (user.role === "mentor") return "/mentor";
  return user.adminKind === "cohost" ? "/admin/live-classes" : "/admin";
}

function StudentOnlyRoute({ children }: { children: ReactElement }) {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "student") {
    return <Navigate to={staffHome(user)} replace />;
  }
  if (studentNeedsBatchPicker(user)) {
    return <Navigate to="/student/select-batch" replace />;
  }

  return children;
}

function StudentBatchSelectRoute({ children }: { children: ReactElement }) {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "student") {
    return <Navigate to={staffHome(user)} replace />;
  }
  const ids = user.batchIds?.length
    ? user.batchIds
    : user.batchId
      ? [user.batchId]
      : [];
  // If they only have one batch (or already have a valid active one), go to dashboard.
  if (ids.length <= 1) return <Navigate to="/student" replace />;
  if (user.batchId && ids.includes(user.batchId)) {
    // Still allow opening the picker to switch (user navigated intentionally).
  }

  return children;
}

function GuestJoinRoute({ children }: { children: ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user && user.role !== "student") {
    return <Navigate to={staffHome(user)} replace />;
  }
  return children;
}

function PublicProtectedRoute({ children }: { children: ReactElement }) {
  const { publicStudent, loading } = usePublicAuth();
  if (loading) return null;
  if (!publicStudent) return <Navigate to="/public/login" replace />;
  return children;
}

function MentorOnlyRoute({ children }: { children: ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/mentor/login" replace />;
  if (user.role !== "mentor") return <Navigate to="/login" replace />;
  return children;
}

function AdminOnlyRoute({ children }: { children: ReactElement }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return null;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (user.role === "mentor") return <Navigate to="/mentor" replace />;
  if (user.role !== "admin") return <Navigate to="/student" replace />;

  // Co-hosts may use Live Classes and Live Tests modules.
  if (user.adminKind === "cohost") {
    const path = location.pathname;
    const allowed =
      path === "/admin/live-classes" ||
      path.startsWith("/admin/live-classes/") ||
      path === "/admin/live-tests" ||
      path.startsWith("/admin/live-tests/");
    if (!allowed) return <Navigate to="/admin/live-classes" replace />;
  }

  return children;
}

export const router = createBrowserRouter([
  {
    path: "/login",
    element: <Login role="student" />,
  },
  {
    path: "/student/join-test",
    element: (
      <GuestJoinRoute>
        <GuestExamJoin />
      </GuestJoinRoute>
    ),
  },
  {
    path: "/student/join-test/:testId",
    element: (
      <GuestJoinRoute>
        <GuestExamJoin />
      </GuestJoinRoute>
    ),
  },
  {
    path: "/enroll/:batchId",
    element: <EnrollmentFormPage />,
  },
  {
    path: "/enrollment-form/:token",
    element: <EnrollmentFormPage />,
  },
  {
    path: "/enrollment-success",
    element: <EnrollmentSuccessPage />,
  },
  // ── Public CBT Portal ──────────────────────────────────────────────────────
  { path: "/public/register", element: <PublicRegistration /> },
  { path: "/public/register-pg564", element: <PublicRegistration variant="pg564" /> },
  { path: "/public/pg564-hall-ticket/:id", element: <PublicHallTicketPG564 /> },
  { path: "/public/login", element: <PublicLogin /> },
  {
    path: "/public/dashboard",
    element: (
      <PublicProtectedRoute>
        <PublicDashboard />
      </PublicProtectedRoute>
    ),
  },
  {
    path: "/public/hall-ticket",
    element: (
      <PublicProtectedRoute>
        <PublicHallTicket />
      </PublicProtectedRoute>
    ),
  },
  // ── Admission Form Portal ──────────────────────────────────────────────────
  { path: "/public/admission", element: <AdmissionFormPage /> },
  { path: "/public/admission-success", element: <AdmissionSuccessPage /> },
  {
    path: "/admin/login",
    element: <Login role="admin" />,
  },
  {
    path: "/admin/signup",
    element: <AdminSignup />,
  },
  {
    path: "/mentor/login",
    element: <Login role="mentor" />,
  },
  {
    path: "/mentor",
    HydrateFallback: () => null,
    lazy: async () => {
      const MentorHome = (await import("./pages/mentor/MentorHome")).default;
      return {
        Component: () => (
          <MentorOnlyRoute>
            <MentorHome />
          </MentorOnlyRoute>
        ),
      };
    },
  },
  {
    path: "/mentor/live-classes/:id/room",
    element: (
      <MentorOnlyRoute>
        <Suspense fallback={null}>
          <LiveClassRoom />
        </Suspense>
      </MentorOnlyRoute>
    ),
  },
  {
    path: "/admin",
    HydrateFallback: () => null,
    element: (
      <AdminOnlyRoute>
        <DashboardLayout />
      </AdminOnlyRoute>
    ),
    children: [
      { index: true, ...page(() => import("./pages/admin/Dashboard")) },
      { path: "batches", ...page(() => import("./pages/admin/BatchManagement")) },
      { path: "students", ...page(() => import("./pages/admin/StudentManagement")) },
      { path: "students/:id/report", ...page(() => import("./pages/admin/StudentReportPage")) },
      { path: "enrollments", ...page(() => import("./pages/admin/EnrollmentManagement")) },
      { path: "student-logins", ...page(() => import("./pages/admin/StudentLogins")) },
      { path: "access-control", ...page(() => import("./pages/admin/AccessControlPage")) },
      { path: "media", ...page(() => import("./pages/admin/MediaManager")) },
      { path: "tests", ...page(() => import("./pages/admin/ExamManagement")) },
      { path: "tests/live-monitor", ...page(() => import("./pages/admin/LiveExamMonitor")) },
      { path: "tests/analytics", ...page(() => import("./pages/admin/AllTestsAnalytics")) },
      { path: "tests/attendance", ...page(() => import("./pages/admin/TestAttendanceAnalytics")) },
      { path: "reports/student-tests", ...page(() => import("./pages/admin/StudentTestReports")) },
      { path: "public-registrations", ...page(() => import("./pages/admin/PublicRegistrationsPage")) },
      { path: "test-feedback", ...page(() => import("./pages/admin/TestFeedbackPage")) },
      { path: "portal-settings", ...page(() => import("./pages/admin/PortalSettingsPage")) },
      { path: "co-hosts", ...page(() => import("./pages/admin/CoHostManagement")) },
      { path: "mentors", ...page(() => import("./pages/admin/MentorsPage")) },
      { path: "class-schedule", ...page(() => import("./pages/admin/ClassSchedulePage")) },
      { path: "test-schedule", ...page(() => import("./pages/admin/TestSchedulePage")) },
      { path: "class-notes", ...page(() => import("./pages/admin/ClassNotesPage")) },
      { path: "recorded-sessions", ...page(() => import("./pages/admin/RecordedSessionsPage")) },
      { path: "question-bank", ...page(() => import("./pages/admin/QuestionBankPage")) },
      { path: "reports", ...page(() => import("./pages/admin/ReportsHubPage")) },
      { path: "notifications", ...page(() => import("./pages/admin/NotificationsPage")) },
      { path: "live-classes", ...page(() => import("./pages/admin/LiveClassManagement")) },
      { path: "live-tests", ...page(() => import("./pages/admin/ConductLiveTest")) },
      { path: "live-classes/:id/attendance", ...page(() => import("./pages/admin/LiveClassAttendance")) },
      { path: "live-classes/:id/recording", element: <LiveClassRecording /> },
      { path: "worksheets", ...page(() => import("./pages/admin/WorksheetManagement")) },
      { path: "worksheets/new", ...page(() => import("./pages/admin/WorksheetManagement")) },
      { path: "worksheets/:id/edit", ...page(() => import("./pages/admin/WorksheetManagement")) },
      { path: "worksheets/:id/submissions", ...page(() => import("./pages/admin/WorksheetSubmissions")) },
      { path: "tests/new", ...page(() => import("./pages/admin/ExamCreatePage")) },
      {
        path: "tests/:id",
        ...page(() => import("./pages/admin/ExamStudioLayout")),
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: "dashboard", ...page(() => import("./pages/admin/ExamDashboardPage")) },
          { path: "settings", ...page(() => import("./pages/admin/ExamSettingsPage")) },
          { path: "questions", ...page(() => import("./pages/admin/ExamQuestionsPage")) },
          { path: "publish", ...page(() => import("./pages/admin/ExamPublishPage")) },
          { path: "results", ...page(() => import("./pages/admin/ExamResults")) },
          { path: "response-sheets", ...page(() => import("./pages/admin/ExamResponseSheets")) },
        ],
      },
    ],
  },
  {
    // Full-screen like the exam room — a video call benefits from the full viewport.
    path: "/admin/live-classes/:id/room",
    element: (
      <AdminOnlyRoute>
        <Suspense fallback={null}>
          <LiveClassRoom />
        </Suspense>
      </AdminOnlyRoute>
    ),
  },
  {
    path: "/student/select-batch",
    element: (
      <StudentBatchSelectRoute>
        <SelectBatchPage />
      </StudentBatchSelectRoute>
    ),
  },
  {
    // Exam pages are full-screen (no sidebar/header) for proctoring-style UX.
    path: "/student/tests/:id",
    element: (
      <StudentOnlyRoute>
        <TakeExam />
      </StudentOnlyRoute>
    ),
  },
  {
    // Feedback → assessment summary → exit, shown right after submission.
    path: "/student/tests/:id/complete",
    element: (
      <StudentOnlyRoute>
        <ExamCompletion />
      </StudentOnlyRoute>
    ),
  },
  {
    path: "/student/tests/:id/result",
    element: (
      <StudentOnlyRoute>
        <ExamResult />
      </StudentOnlyRoute>
    ),
  },
  {
    path: "/student/tests/:id/response-sheet",
    element: (
      <StudentOnlyRoute>
        <ResponseSheetPage />
      </StudentOnlyRoute>
    ),
  },
  {
    // Full-screen — same reasoning as the exam room.
    path: "/student/live-classes/:id",
    element: (
      <StudentOnlyRoute>
        <LiveClassJoin />
      </StudentOnlyRoute>
    ),
  },
  {
    path: "/student",
    element: (
      <StudentOnlyRoute>
        <DashboardLayout />
      </StudentOnlyRoute>
    ),
    children: [
      { index: true, element: <StudentDashboard /> },
      { path: "media", element: <MediaLibrary /> },
      { path: "pdf/:id", element: <PdfViewer /> },
      { path: "video/:id", element: <VideoPlayer /> },
      { path: "tests", element: <TestSchedule /> },
      { path: "live-classes", element: <LiveClasses /> },
      { path: "worksheets", element: <StudentWorksheets /> },
      { path: "worksheets/:id", element: <WorksheetTake /> },
      { path: "live-classes/:id/recording", element: <LiveClassRecording /> },
    ],
  },
  {
    path: "/",
    element: <Navigate to="/login" replace />,
  },
  {
    path: "*",
    element: <Navigate to="/login" replace />,
  },
]);
