/**
 * Mentor web panel. Mentors teach from a laptop when they need screen share;
 * everything else (notes, worksheets, test monitoring) is in the KA Learning app.
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { CalendarDays, LogOut, MonitorPlay, Users, Video } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import KaLogo from "../../components/ka/KaLogo";
import BrandBanner from "../../components/ka/BrandBanner";
import { KaBadge, KaButton, KaEmpty, KaPanel, KaStatCard } from "../../components/ka/ui";
import { subscribeToLiveClassesForAdmin } from "../../features/liveClasses/liveClassApi";
import { getLiveClassBatchIds } from "../../features/liveClasses/liveClassBatchUtils";
import { formatClassWindow } from "../../features/liveClasses/classSchedule";
import type { LiveClass } from "../../features/liveClasses/types";
import { dayKey } from "../../features/portal/calendarUtils";

export default function MentorHome() {
  const { user, logout } = useAuth();
  const { batches } = useData();
  const navigate = useNavigate();
  const [classes, setClasses] = useState<LiveClass[]>([]);

  useEffect(() => subscribeToLiveClassesForAdmin(setClasses, (e) => toast.error(e.message)), []);

  const subjects = user?.mentorSubjects || [];
  const batchIds = user?.mentorBatchIds || [];
  const batchName = (id: string) => batches.find((b) => b.id === id)?.name || id;

  const mine = useMemo(
    () =>
      classes
        .filter((c) => subjects.includes(c.subject) && getLiveClassBatchIds(c).some((b) => batchIds.includes(b)))
        .sort((a, b) => (a.scheduledAt || a.createdAt).localeCompare(b.scheduledAt || b.createdAt)),
    [classes, subjects, batchIds],
  );

  const today = dayKey(new Date());
  const dayOf = (c: LiveClass) => (c.scheduledAt ? dayKey(new Date(c.scheduledAt)) : "");
  const todays = mine.filter((c) => c.status === "active" || (c.status !== "ended" && dayOf(c) === today));
  const upcoming = mine.filter((c) => c.status === "scheduled" && dayOf(c) > today).slice(0, 20);

  const row = (c: LiveClass) => (
    <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E6E2F6] p-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ka-lav text-ka-purple">
        <Video className="h-5 w-5" />
      </span>
      <div className="min-w-48 flex-1">
        <p className="text-sm font-extrabold text-ka-ink">
          {c.subject}
          {c.name && c.name !== c.subject ? <span className="font-medium text-slate-500"> · {c.name}</span> : null}
        </p>
        <p className="text-xs text-slate-600">{c.scheduledAt ? formatClassWindow(c.scheduledAt, c.scheduledEndAt) : "Instant class"}</p>
        <p className="text-[11px] text-slate-400">{getLiveClassBatchIds(c).map(batchName).join(", ")}</p>
      </div>
      {c.status === "active" && <KaBadge tone="red">LIVE</KaBadge>}
      <KaButton size="sm" variant={c.status === "active" ? "outline" : "primary"} icon={c.status === "active" ? Users : MonitorPlay} onClick={() => navigate(`/mentor/live-classes/${c.id}/room`)}>
        {c.status === "active" ? "Join Live Class" : "Start Live Class"}
      </KaButton>
    </li>
  );

  return (
    <div className="min-h-screen bg-[#F6F5FB]">
      <header className="flex items-center justify-between gap-3 bg-ka-navy px-4 py-3 text-white sm:px-8">
        <div className="flex items-center gap-3">
          <KaLogo size={40} />
          <div className="leading-tight">
            <p className="text-sm font-extrabold">KARTHIKEYAN ANALYSIS</p>
            <p className="text-[11px] font-semibold text-ka-gold">STUDY CIRCLE · Mentor</p>
          </div>
        </div>
        <KaButton size="sm" variant="soft" icon={LogOut} onClick={() => void logout()}>
          Logout
        </KaButton>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 p-4">
        <BrandBanner />
        <div className="rounded-2xl bg-ka-lav p-5">
          <p className="text-lg font-extrabold text-ka-ink">Welcome, {user?.name}</p>
          <p className="text-sm text-slate-600">
            {subjects.join(", ") || "No subject assigned"} · {batchIds.map(batchName).join(", ") || "No batch assigned"}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <KaStatCard icon={Video} label="Today's Classes" value={todays.length} />
          <KaStatCard icon={CalendarDays} label="Upcoming" value={upcoming.length} tone="blue" />
          <KaStatCard icon={Users} label="My Batches" value={batchIds.length} tone="green" />
        </div>

        <KaPanel title="Today's Class" icon={Video} tone="tint">
          {todays.length === 0 ? <KaEmpty icon={Video} title="No class for you today" /> : <ul className="space-y-2">{todays.map(row)}</ul>}
        </KaPanel>

        <KaPanel title="My Schedule" icon={CalendarDays}>
          {upcoming.length === 0 ? <KaEmpty icon={CalendarDays} title="Nothing scheduled yet" /> : <ul className="space-y-2">{upcoming.map(row)}</ul>}
        </KaPanel>

        <p className="text-center text-xs text-slate-500">Upload class notes, create and evaluate worksheets and monitor tests from the KA Learning app.</p>
      </main>
    </div>
  );
}
