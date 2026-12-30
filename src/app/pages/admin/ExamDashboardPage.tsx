import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import {
  getExamTest,
  listAttemptsForAdmin,
  listPublicQuestions,
  pauseStudent,
  subscribeToInProgressAttempts,
  subscribeToTest,
  unpauseStudent,
} from "../../features/exams/examApi";
import { examWindowStatusLabel } from "../../features/exams/examAvailability";
import {
  allowsPasscodeGuestAccess,
  getEffectiveExamSettings,
  guestJoinUrl,
  isPasscodeGuestTestConfigured,
} from "../../features/exams/settings";
import CameraWall from "../../components/exams/CameraWall";
import PhoneMonitorCell from "../../components/exams/PhoneMonitorCell";
import { useMonitorOverview } from "../../features/monitoring/useMonitorOverview";
import { resolveAttemptParticipant } from "../../features/exams/adminTestReportUtils";
import { ExamCloseToggleButton } from "../../components/exams/ExamCloseToggleButton";
import { useData } from "../../context/DataContext";
import type { ExamAttempt, ExamTest } from "../../features/exams/types";
import { LayoutGrid, Link2, List, Loader2, Pause, Play, Radio } from "lucide-react";
import { CopyGuestLinkButton } from "../../components/exams/CopyGuestLinkButton";

export default function ExamDashboardPage() {
  const { id } = useParams();
  const testId = id || "";
  const { students } = useData();
  const [test, setTest] = useState<ExamTest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [questions, setQuestions] = useState(0);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);

  // Live monitor state
  const [liveAttempts, setLiveAttempts] = useState<ExamAttempt[]>([]);
  const [pausedUids, setPausedUids] = useState<string[]>([]);
  const [pausingUid, setPausingUid] = useState<string | null>(null);
  const [showWall, setShowWall] = useState(false);

  const patchTest = (updated: ExamTest) => setTest(updated);

  const loadDashboard = async () => {
    if (!testId) return;
    setLoading(true);
    setLoadError("");
    try {
      const t = await getExamTest(testId);
      setTest(t);
      if (t) {
        const [qsRes, aRes] = await Promise.allSettled([
          listPublicQuestions(testId),
          listAttemptsForAdmin(testId),
        ]);
        setQuestions(qsRes.status === "fulfilled" ? qsRes.value.length : t.totalQuestions || 0);
        setAttempts(aRes.status === "fulfilled" ? aRes.value : []);
      }
    } catch (e: any) {
      console.error(e);
      setLoadError(e?.message || "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!testId) return;
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testId]);

  // Subscribe to in-progress attempts and test's pausedUids in real time
  useEffect(() => {
    if (!testId) return;
    const unsubAttempts = subscribeToInProgressAttempts(testId, setLiveAttempts);
    const unsubTest = subscribeToTest(testId, (data) => {
      setPausedUids(Array.isArray(data.pausedUids) ? data.pausedUids : []);
    });
    return () => { unsubAttempts(); unsubTest(); };
  }, [testId]);

  const togglePause = async (uid: string) => {
    if (pausingUid) return;
    setPausingUid(uid);
    try {
      if (pausedUids.includes(uid)) {
        await unpauseStudent(testId, uid);
      } else {
        await pauseStudent(testId, uid);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setPausingUid(null);
    }
  };

  const submitted = useMemo(() => attempts.filter((a) => a.status === "submitted").length, [attempts]);

  const monitoringOn = test
    ? getEffectiveExamSettings(test).mobileMonitoring !== "off"
    : false;
  const monitorByUid = useMonitorOverview(testId, monitoringOn);

  if (loading) return <div className="text-sm text-slate-500">Loading dashboard...</div>;
  if (loadError) {
    return (
      <Card>
        <CardContent className="pt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-700">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => void loadDashboard()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!test) return null;

  const showGuestLink = isPasscodeGuestTestConfigured(test);
  const guestLinkLive = allowsPasscodeGuestAccess(test);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <StatCard label="Questions" value={String(questions)} />
            <StatCard label="Attempts" value={String(attempts.length)} />
            <StatCard label="Submissions" value={String(submitted)} />
            <StatCard label="Publish" value={test.status === "published" ? "Published" : "Draft"} />
            <StatCard label="Availability" value={examWindowStatusLabel(test)} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2 items-center">
            <ExamCloseToggleButton test={test} onUpdated={patchTest} />
            <Button className="bg-indigo-600 hover:bg-indigo-700" asChild>
              <Link to={`/admin/tests/${testId}/settings`}>Setup Test</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/admin/tests/${testId}/questions`}>Manage Questions</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/admin/tests/${testId}/publish`}>Publish</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/admin/tests/${testId}/response-sheets`}>Response PDFs</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {liveAttempts.length > 0 && (
        <Card className="border-green-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Radio className="w-4 h-4 text-green-600 animate-pulse" />
              Live Monitor
              <Badge className="bg-green-100 text-green-800 ml-1">{liveAttempts.length} active</Badge>
              {monitoringOn && (
                <Button size="sm" className="ml-auto bg-indigo-600 hover:bg-indigo-700" onClick={() => setShowWall((v) => !v)}>
                  {showWall
                    ? <><List className="w-3.5 h-3.5 mr-1" />Show list</>
                    : <><LayoutGrid className="w-3.5 h-3.5 mr-1" />View all cameras</>
                  }
                </Button>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-slate-500 mb-3">
              Pause a student to temporarily block their exam screen. Their answers are saved and the timer keeps running.
            </p>
            {monitoringOn && showWall ? (
              <CameraWall
                students={liveAttempts.map((a) => ({
                  uid: a.uid,
                  name: resolveAttemptParticipant(a, students).name || "Unknown",
                }))}
                monitorByUid={monitorByUid}
                pausedUids={pausedUids}
                busyUid={pausingUid}
                onTogglePause={(uid) => void togglePause(uid)}
              />
            ) : (
            <div className="space-y-2">
              {liveAttempts.map((attempt) => {
                const p = resolveAttemptParticipant(attempt, students);
                const paused = pausedUids.includes(attempt.uid);
                const isLoading = pausingUid === attempt.uid;
                return (
                  <div
                    key={attempt.uid}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${paused ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {p.name || "Unknown"}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {p.email || p.studentId || attempt.uid}
                        {attempt.isGuest && <span className="ml-1 text-violet-600">(guest)</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {monitoringOn && <PhoneMonitorCell entry={monitorByUid[attempt.uid]} />}
                      {paused && <Badge className="bg-amber-100 text-amber-800 border-amber-200">Paused</Badge>}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isLoading || pausingUid !== null}
                        className={paused
                          ? "text-green-700 border-green-300 hover:bg-green-50"
                          : "text-amber-700 border-amber-300 hover:bg-amber-50"
                        }
                        onClick={() => void togglePause(attempt.uid)}
                      >
                        {isLoading
                          ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : paused
                          ? <><Play className="w-3.5 h-3.5 mr-1" />Resume</>
                          : <><Pause className="w-3.5 h-3.5 mr-1" />Pause</>
                        }
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </CardContent>
        </Card>
      )}

      {showGuestLink ? (
        <GuestLinkCard test={test} isLive={guestLinkLive} />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Tasks</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <TaskRow
            index={1}
            title="Adjust settings"
            description="Change test name, description, timer, access, and review behavior."
            href={`/admin/tests/${testId}/settings`}
          />
          <TaskRow
            index={2}
            title="Add questions"
            description="Build a complete question bank with options, marks, and keys."
            href={`/admin/tests/${testId}/questions`}
          />
          <TaskRow
            index={3}
            title="Publish & distribute"
            description="Review readiness and publish the test for your students."
            href={`/admin/tests/${testId}/publish`}
          />
          <TaskRow
            index={4}
            title="View results"
            description="Track student performance and export score sheets."
            href={`/admin/tests/${testId}/results`}
          />
          <TaskRow
            index={5}
            title="Download response PDFs"
            description="Download each submitted student response sheet individually."
            href={`/admin/tests/${testId}/response-sheets`}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function TaskRow(props: { index: number; title: string; description: string; href: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4 flex items-start justify-between gap-3">
      <div>
        <div className="text-sm font-semibold text-slate-900">
          {props.index}. {props.title}
        </div>
        <div className="text-sm text-slate-600 mt-1">{props.description}</div>
      </div>
      <Button variant="outline" asChild>
        <Link to={props.href}>Open</Link>
      </Button>
    </div>
  );
}

function StatCard(props: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3 bg-white">
      <div className="text-xs text-slate-500">{props.label}</div>
      <div className="text-lg font-semibold text-slate-900 mt-0.5">{props.value}</div>
    </div>
  );
}

function GuestLinkCard(props: { test: ExamTest; isLive: boolean }) {
  const url = guestJoinUrl(props.test.id);

  return (
    <Card className="border-indigo-200 bg-indigo-50/30">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Link2 className="w-4 h-4 text-indigo-600" />
          Guest passcode link
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-slate-600">
          Share this link with unenrolled students. They enter the passcode, name, and email before
          starting the test.
        </p>
        {!props.isLive ? (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            Publish this test before guests can join from this link.
          </p>
        ) : (
          <Badge className="bg-emerald-100 text-emerald-800">Live for guests</Badge>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            readOnly
            value={url}
            className="font-mono text-xs bg-white"
            onFocus={(e) => e.target.select()}
          />
          <CopyGuestLinkButton test={props.test} variant="outline" className="shrink-0" />
        </div>
      </CardContent>
    </Card>
  );
}

