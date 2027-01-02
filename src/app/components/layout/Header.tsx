import { useEffect, useMemo, useState, type ElementType } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  FileText,
  GraduationCap,
  House,
  LogOut,
  Menu,
  MonitorPlay,
  NotebookText,
  PenLine,
  Settings,
  Shield,
  SquarePlay,
  Users,
  Video,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { useStudentPhoto } from "../../features/students/useStudentPhoto";
import { subscribePendingDeleteRequests, type DeleteRequest } from "../../features/mentors/mentorApi";
import { subscribeNotifications, visibleNotifications, type AppNotification } from "../../features/notifications/notificationApi";

interface HeaderProps {
  onMenuClick?: () => void;
}

/** First match wins, so longer paths are listed before their parents. */
const TITLES: [string, string, ElementType][] = [
  ["/admin/class-schedule", "Live Class – Schedule", Video],
  ["/admin/test-schedule", "CBT Test – Schedule", MonitorPlay],
  ["/admin/live-classes", "Live Classes", Video],
  ["/admin/live-tests", "Live Test Engine", Video],
  ["/admin/co-hosts", "Co-Host Management", Users],
  ["/admin/mentors", "Mentor Management", GraduationCap],
  ["/admin/worksheets", "Worksheet Management", FileText],
  ["/admin/class-notes", "Class Notes", NotebookText],
  ["/admin/recorded-sessions", "Recorded Sessions", SquarePlay],
  ["/admin/question-bank", "Question Bank", PenLine],
  ["/admin/reports/student-tests", "Student Test Reports", BarChart3],
  ["/admin/reports", "Reports", BarChart3],
  ["/admin/notifications", "Notifications", Bell],
  ["/admin/tests/live-monitor", "Live Monitoring", MonitorPlay],
  ["/admin/tests/analytics", "Results & Analytics", BarChart3],
  ["/admin/tests/attendance", "Test Attendance", CalendarDays],
  ["/admin/tests", "CBT Test", MonitorPlay],
  ["/admin/batches", "Batch Management", Users],
  ["/admin/students", "Students", Users],
  ["/admin/enrollments", "Enrollments", Users],
  ["/admin/student-logins", "One-Time Logins", Users],
  ["/admin/access-control", "IP & Temp Access", Shield],
  ["/admin/media", "Materials", NotebookText],
  ["/admin/public-registrations", "Public Registrations", Users],
  ["/admin/test-feedback", "Test Feedback", FileText],
  ["/admin/portal-settings", "Settings", Settings],
  ["/admin", "Dashboard", House],
  ["/student/live-classes", "Live Classes", Video],
  ["/student/media", "Media Library", NotebookText],
  ["/student/tests", "CBT Test", MonitorPlay],
  ["/student/worksheets", "Worksheets", PenLine],
  ["/student", "Dashboard", House],
];

export default function Header({ onMenuClick }: HeaderProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { displaySrc } = useStudentPhoto();
  const isAdmin = user?.role === "admin";
  const isCohost = user?.adminKind === "cohost";

  const [, title, TitleIcon] = TITLES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`)) ?? ["", "KA Learning", House];

  // The bell: admins see mentor requests waiting for them; students see notices for their batch.
  const [requests, setRequests] = useState<DeleteRequest[]>([]);
  const [notices, setNotices] = useState<AppNotification[]>([]);
  const seenKey = `ka_notices_seen_${user?.id}`;
  const [seenAt, setSeenAt] = useState(() => localStorage.getItem(seenKey) || "");

  useEffect(() => {
    if (isAdmin && !isCohost) return subscribePendingDeleteRequests(setRequests);
    if (user?.role === "student") return subscribeNotifications(setNotices);
  }, [isAdmin, isCohost, user?.role]);

  const myNotices = useMemo(
    () => visibleNotifications(notices, user?.batchIds?.length ? user.batchIds : user?.batchId ? [user.batchId] : []),
    [notices, user?.batchIds, user?.batchId],
  );
  const bell = isAdmin
    ? requests.map((r) => ({ id: r.id, title: `${r.mentorName} asks to delete`, body: r.itemTitle }))
    : myNotices.slice(0, 6).map((n) => ({ id: n.id, title: n.title, body: n.body }));
  const unread = isAdmin ? requests.length : myNotices.filter((n) => n.createdAt > seenAt).length;

  const markSeen = (open: boolean) => {
    if (!open || isAdmin) return;
    const now = new Date().toISOString();
    localStorage.setItem(seenKey, now);
    setSeenAt(now);
  };

  const handleLogout = () => {
    logout();
    navigate(isAdmin ? "/admin/login" : "/login");
  };

  const initials = (user?.name || "U")
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E6E2F6] bg-white px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button type="button" aria-label="Open menu" className="rounded-lg p-2 hover:bg-ka-lav lg:hidden" onClick={onMenuClick}>
          <Menu className="h-5 w-5" />
        </button>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ka-lav text-ka-purple">
          <TitleIcon className="h-5 w-5" />
        </span>
        <h1 className="truncate text-lg font-extrabold text-ka-ink md:text-xl">{title}</h1>
      </div>

      <div className="flex items-center gap-2">
        {!isCohost && (
          <DropdownMenu onOpenChange={markSeen}>
            <DropdownMenuTrigger aria-label="Notifications" className="relative rounded-xl p-2.5 text-ka-ink hover:bg-ka-lav">
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unread}
                </span>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuLabel>Notifications</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {bell.length === 0 && <p className="px-2 py-3 text-center text-xs text-slate-500">Nothing new</p>}
              {bell.map((b) => (
                <DropdownMenuItem key={b.id} onClick={() => isAdmin && navigate("/admin/mentors?tab=requests")} className="block">
                  <p className="text-xs font-bold text-slate-900">{b.title}</p>
                  <p className="line-clamp-2 text-xs text-slate-500">{b.body}</p>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-ka-lav">
            <Avatar className="h-9 w-9">
              {!isAdmin && displaySrc ? <AvatarImage src={displaySrc} alt="" className="object-cover" referrerPolicy="no-referrer" /> : null}
              <AvatarFallback className="bg-ka-purple text-xs font-bold text-white">{initials}</AvatarFallback>
            </Avatar>
            <span className="hidden text-left leading-tight md:block">
              <span className="block max-w-[140px] truncate text-[13px] font-bold text-ka-ink">{isAdmin && !isCohost ? "Admin" : user?.name}</span>
              <span className="block text-[11px] text-slate-500">{isAdmin ? (isCohost ? "Co-Host" : "Super Admin") : "Student"}</span>
            </span>
            <ChevronDown className="hidden h-4 w-4 text-slate-400 md:block" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="text-sm font-medium text-slate-900">{user?.name}</p>
              <p className="truncate text-xs text-slate-500">{user?.email}</p>
              {user?.role === "student" && user?.studentId ? <p className="mt-1 text-xs text-slate-400">ID: {user.studentId}</p> : null}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="text-red-600 focus:text-red-600">
              <LogOut className="mr-2 h-4 w-4" />
              Logout
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
