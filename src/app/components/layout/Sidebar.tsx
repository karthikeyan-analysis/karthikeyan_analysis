import { useEffect, useState, type ElementType } from "react";
import { NavLink, useLocation } from "react-router";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  FileText,
  FolderOpen,
  GraduationCap,
  House,
  MonitorPlay,
  NotebookText,
  PenLine,
  Radio,
  Settings,
  SquarePlay,
  Users,
  UsersRound,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { db } from "../../../config/firebase";
import { subscribeAllActiveLiveTestSessions } from "../../features/liveTests/liveTestApi";
import KaLogo from "../ka/KaLogo";
import { cn } from "../ui/utils";

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

interface Item {
  to: string;
  label: string;
}

interface Entry {
  label: string;
  icon: ElementType;
  to?: string;
  items?: Item[];
}

const ADMIN_MENU: Entry[] = [
  { label: "Dashboard", icon: House, to: "/admin" },
  { label: "Batches", icon: UsersRound, to: "/admin/batches" },
  {
    label: "Students",
    icon: Users,
    items: [
      { to: "/admin/students", label: "All Students" },
      { to: "/admin/enrollments", label: "Batch Enrollment" },
      { to: "/admin/student-logins", label: "One-Time Logins" },
      { to: "/admin/access-control", label: "IP & Temp Access" },
      { to: "/admin/public-registrations", label: "Public Registrations" },
    ],
  },
  { label: "Mentors", icon: GraduationCap, to: "/admin/mentors" },
  {
    label: "Live Class",
    icon: Video,
    items: [
      { to: "/admin/class-schedule", label: "Class Schedule" },
      { to: "/admin/live-classes", label: "Live Studio" },
      { to: "/admin/live-classes?tab=recordings", label: "Recordings" },
      { to: "/admin/live-classes?tab=attendance", label: "Attendance" },
      { to: "/admin/live-tests", label: "Live Test Integration" },
      { to: "/admin/co-hosts", label: "Co-Hosts" },
    ],
  },
  {
    label: "CBT Test",
    icon: MonitorPlay,
    items: [
      { to: "/admin/test-schedule", label: "Test Schedule" },
      { to: "/admin/tests", label: "All Tests" },
      { to: "/admin/tests/new", label: "Create New Test" },
      { to: "/admin/question-bank", label: "Question Bank" },
      { to: "/admin/tests/analytics", label: "Results & Analytics" },
      { to: "/admin/reports/student-tests", label: "Student Test Reports" },
      { to: "/admin/test-feedback", label: "Test Feedback" },
    ],
  },
  {
    label: "Worksheet",
    icon: PenLine,
    items: [
      { to: "/admin/worksheets", label: "All Worksheets" },
      { to: "/admin/worksheets/new", label: "Create Worksheet" },
      { to: "/admin/worksheets?view=submissions", label: "Submissions" },
      { to: "/admin/worksheets?view=evaluation", label: "Evaluation" },
      { to: "/admin/worksheets?view=reports", label: "Reports" },
    ],
  },
  { label: "Class Notes", icon: NotebookText, to: "/admin/class-notes" },
  { label: "Recorded Sessions", icon: SquarePlay, to: "/admin/recorded-sessions" },
  { label: "Materials", icon: FolderOpen, to: "/admin/media" },
  { label: "Live Monitoring", icon: Radio, to: "/admin/tests/live-monitor" },
  { label: "Reports", icon: BarChart3, to: "/admin/reports" },
  { label: "Notifications", icon: Bell, to: "/admin/notifications" },
  { label: "Settings", icon: Settings, to: "/admin/portal-settings" },
];

const COHOST_MENU: Entry[] = [
  { label: "Live Class", icon: Video, to: "/admin/live-classes" },
  { label: "Live Test Monitor", icon: Radio, to: "/admin/live-tests" },
];

const STUDENT_MENU: Entry[] = [
  { label: "Home", icon: House, to: "/student" },
  { label: "Live Classes", icon: Video, to: "/student/live-classes" },
  { label: "Live Test", icon: Radio, to: "/student/tests?view=live" },
  { label: "CBT Test", icon: MonitorPlay, to: "/student/tests" },
  { label: "Worksheets", icon: PenLine, to: "/student/worksheets" },
  { label: "Media Library", icon: BookOpen, to: "/student/media" },
];

/** A menu link is current only when its path and (if it has one) its query match. */
function isCurrent(to: string, pathname: string, search: string): boolean {
  const [path, qs] = to.split("?");
  if (qs) return pathname === path && search === `?${qs}`;
  if (path === "/admin" || path === "/student") return pathname === path;
  if (path === "/admin/tests") return pathname === path || /^\/admin\/tests\/(?!new$|live-monitor|analytics|attendance)/.test(pathname);
  if (path === "/admin/worksheets") return pathname === path && !search;
  if (path === "/admin/live-classes") return pathname.startsWith(path) && !search;
  if (path === "/student/tests") return pathname.startsWith(path) && search !== "?view=live";
  return pathname === path || pathname.startsWith(`${path}/`);
}

export default function Sidebar({ isOpen = true, onClose }: SidebarProps) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const isAdmin = user?.role === "admin";
  const isCohost = user?.adminKind === "cohost";
  const menu = isAdmin ? (isCohost ? COHOST_MENU : ADMIN_MENU) : STUDENT_MENU;

  const activeGroup = menu.find((e) => e.items?.some((i) => isCurrent(i.to, pathname, search)))?.label ?? null;
  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup);
  useEffect(() => {
    if (activeGroup) setOpenGroup(activeGroup);
  }, [activeGroup]);

  // Students get a LIVE flag on "Live Test" while one is running for their batch.
  const [liveTests, setLiveTests] = useState(0);
  useEffect(() => {
    if (user?.role !== "student") return;
    const batch = user.batchId;
    let sessions = 0;
    let inClass = 0;
    const mine = (ids: string[]) => !batch || ids.includes(batch);
    const unsubSessions = subscribeAllActiveLiveTestSessions((rows) => {
      sessions = rows.filter((s) => s.status === "active" && mine([s.batchId, ...(s.batchIds || [])].filter(Boolean) as string[])).length;
      setLiveTests(sessions + inClass);
    });
    const unsubClasses = onSnapshot(
      query(collection(db, "liveClasses"), where("status", "==", "active")),
      (snap) => {
        inClass = snap.docs.filter((d) => {
          const data = d.data();
          return data.liveTestId && data.liveTestActive === true && mine(data.batchIds || (data.batchId ? [data.batchId] : []));
        }).length;
        setLiveTests(sessions + inClass);
      },
      () => {},
    );
    return () => {
      unsubSessions();
      unsubClasses();
    };
  }, [user?.role, user?.batchId]);

  const row = "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition";

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-60 shrink-0 flex-col bg-gradient-to-b from-ka-navy to-ka-navy-deep text-white shadow-xl transition-transform duration-300 lg:static",
          !isOpen && "-translate-x-full lg:translate-x-0",
        )}
      >
        <button onClick={onClose} aria-label="Close menu" className="absolute right-2 top-2 rounded-lg p-1.5 text-white/60 hover:bg-white/10 lg:hidden">
          <X className="h-5 w-5" />
        </button>

        <div className="px-3 pb-3 pt-4">
          <div className="flex items-center gap-2">
            <KaLogo size={46} />
            <p className="text-[12px] font-extrabold uppercase leading-4 tracking-wide">
              Karthikeyan Analysis
              <br />
              Study Circle
            </p>
          </div>
          <p className="mx-auto mt-2 w-fit rounded-lg bg-ka-gold px-5 py-1 text-[12px] font-extrabold text-ka-navy">
            {isAdmin ? (isCohost ? "Co-Host Panel" : "Admin Panel") : "KA Learning"}
          </p>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto border-t border-white/10 px-2.5 py-3">
          {menu.map((entry) => {
            const Icon = entry.icon;
            if (entry.items) {
              const expanded = openGroup === entry.label;
              const active = activeGroup === entry.label;
              return (
                <div key={entry.label}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpenGroup(expanded ? null : entry.label)}
                    className={cn(row, active ? "bg-ka-purple text-white" : "text-white/85 hover:bg-white/10")}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="flex-1 text-left">{entry.label}</span>
                    <ChevronDown className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")} />
                  </button>
                  {expanded && (
                    <div className="mb-1 mt-0.5 space-y-0.5 rounded-xl bg-white/5 p-1">
                      {entry.items.map((item) => {
                        const current = isCurrent(item.to, pathname, search);
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            end
                            onClick={onClose}
                            className={cn(
                              "flex items-center gap-2.5 rounded-lg py-2 pl-4 pr-2 text-[12px] font-medium",
                              current ? "bg-ka-violet/70 text-white" : "text-white/75 hover:bg-white/10",
                            )}
                          >
                            {item.to.endsWith("/new") ? <FileText className="h-3.5 w-3.5" /> : item.label.includes("Schedule") ? <CalendarDays className="h-3.5 w-3.5" /> : <ClipboardList className="h-3.5 w-3.5" />}
                            {item.label}
                          </NavLink>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }
            const current = isCurrent(entry.to!, pathname, search);
            return (
              <NavLink
                key={entry.label}
                to={entry.to!}
                end
                onClick={onClose}
                className={cn(row, current ? "bg-ka-purple text-white" : "text-white/85 hover:bg-white/10")}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="flex-1">{entry.label}</span>
                {entry.label === "Live Test" && liveTests > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold">LIVE</span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
