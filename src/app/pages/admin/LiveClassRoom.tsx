import { ClassComments } from "../../components/liveClasses/ClassParticipation";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useObservableAsValue } from "partytracks/react";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../../components/ui/dialog";
import ParticipantVideoTile from "../../components/liveClasses/ParticipantVideoTile";
import {
  MeetButton,
  MeetInfo,
  MeetRoom,
  meetTileClass,
  panelStartsOpen,
} from "../../components/liveClasses/MeetLayout";
import { useLiveClassPresence } from "../../features/liveClasses/useLiveClassPresence";
import {
  startRecordingCapture,
  type RecordingCaptureHandle,
} from "../../features/liveClasses/recordingCapture";
import {
  deactivateLiveClass,
  endLiveClass,
  launchLiveTest,
  replyToDoubt,
  resolveDoubt,
  setHostControlFlag,
  setSpotlight,
  stopLiveTest,
  activateLiveClass,
  subscribeToDoubts,
  subscribeToLiveClass,
  updateLiveClass,
} from "../../features/liveClasses/liveClassApi";
import { getLiveClassBatchIds } from "../../features/liveClasses/liveClassBatchUtils";
import { examIncludesBatch } from "../../features/exams/examBatchUtils";
import { listExamTestsForAdmin } from "../../features/exams/examApi";
import type {
  LiveClass,
  LiveClassDoubt,
  LiveClassPresence,
  LiveClassRecordingItem,
  ParticipantRole,
} from "../../features/liveClasses/types";
import type { ExamTest } from "../../features/exams/types";
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  ScreenShare,
  ScreenShareOff,
  Circle,
  Square,
  PhoneOff,
  LogOut,
  UserX,
  Sparkles,
  ClipboardList,
  MessageCircleQuestion,
  CheckCircle2,
  Loader2,
  Send,
  MessageSquare,
} from "lucide-react";

function LiveClassRoomInner({
  classId,
  cls,
  role,
  uid,
  name,
}: {
  classId: string;
  cls: LiveClass;
  role: ParticipantRole;
  uid: string;
  name: string;
}) {
  const navigate = useNavigate();
  const { user: signedIn } = useAuth();
  const isMentor = signedIn?.role === "mentor";
  const exitPath = isMentor ? "/mentor" : "/admin/live-classes";
  const {
    partyTracks,
    connectError,
    deviceError,
    dismissDeviceError,
    reconnect,
    isConnected,
    isReconnecting,
    wasEverConnected,
    mic,
    camera,
    screenshare,
    roster,
  } = useLiveClassPresence({
    classId,
    uid,
    name,
    role,
  });

  const [panelOpen, setPanelOpen] = useState(panelStartsOpen);
  const [doubts, setDoubts] = useState<LiveClassDoubt[]>([]);
  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [testPickerOpen, setTestPickerOpen] = useState(false);
  const [availableTests, setAvailableTests] = useState<ExamTest[]>([]);
  const [recordingHandle, setRecordingHandle] =
    useState<RecordingCaptureHandle | null>(null);
  const [notificationToast, setNotificationToast] = useState<string | null>(
    null,
  );

  const submitDoubtReply = async (doubtId: string) => {
    const text = replyTextMap[doubtId]?.trim();
    if (!text) return;
    try {
      await replyToDoubt({
        classId,
        doubtId,
        replyText: text,
        repliedByUid: uid,
        repliedByName: name || "Instructor",
      });
      setReplyTextMap((prev) => ({ ...prev, [doubtId]: "" }));
    } catch (e) {
      console.error(e);
      alert("Could not send reply.");
    }
  };

  const isMicOn = useObservableAsValue(mic.isBroadcasting$, false);
  const isCameraOn = useObservableAsValue(camera.isBroadcasting$, false);
  const isScreenOn = useObservableAsValue(screenshare.isBroadcasting$, false);
  const isHost = role === "host";

  useEffect(() => subscribeToDoubts(classId, setDoubts), [classId]);

  // Mark the class live as soon as a host/co-host opens the room so students
  // are not stuck on "Waiting for host" while WebRTC is still negotiating.
  useEffect(() => {
    if (cls.status === "ended" || cls.status === "active") return;
    void activateLiveClass(classId).catch((err) => {
      console.error("Failed to activate live class", err);
    });
  }, [classId, cls.status]);

  const openTestPicker = async () => {
    const all = await listExamTestsForAdmin();
    const batchIds = getLiveClassBatchIds(cls);
    const matching = all.filter((t) => {
      if (t.status && t.status !== "published") return false;
      if (!batchIds.length) return true;
      const testBatches = t.batchIds?.length
        ? t.batchIds
        : t.batchId
          ? [t.batchId]
          : [];
      if (!testBatches.length) return true;
      return batchIds.some((b) => examIncludesBatch(t, b));
    });
    setAvailableTests(
      matching.length > 0
        ? matching
        : all.filter((t) => t.status === "published"),
    );
    setTestPickerOpen(true);
  };

  useEffect(() => {
    if (!recordingHandle) return;
    try {
      const getTrack = (obs: any) =>
        obs?.value?.track || obs?._value?.track || obs?.track;
      const activeVideoTrack = isScreenOn
        ? getTrack(screenshare.video.broadcastTrack$) ||
          (isCameraOn ? getTrack(camera.broadcastTrack$) : null)
        : isCameraOn
          ? getTrack(camera.broadcastTrack$)
          : null;

      if (typeof recordingHandle.updateVideoTrack === "function") {
        recordingHandle.updateVideoTrack(activeVideoTrack || null);
      }
    } catch (e) {
      console.warn("Error syncing video track to recorder:", e);
    }
  }, [isScreenOn, isCameraOn, recordingHandle, screenshare, camera]);

  useEffect(() => {
    if (!recordingHandle) return;
    const subCam = camera.broadcastTrack$.subscribe((bt: any) => {
      if (!isScreenOn) {
        const track =
          bt && typeof bt === "object" && "track" in bt ? bt.track : bt;
        recordingHandle.updateVideoTrack?.(
          isCameraOn && track instanceof MediaStreamTrack ? track : null,
        );
      }
    });
    const subMic = mic.broadcastTrack$.subscribe((bt: any) => {
      const track =
        bt && typeof bt === "object" && "track" in bt ? bt.track : bt;
      recordingHandle.updateAudioTrack?.(
        isMicOn && track instanceof MediaStreamTrack ? track : null,
      );
    });
    return () => {
      subCam.unsubscribe();
      subMic.unsubscribe();
    };
  }, [recordingHandle, camera, mic, isScreenOn, isCameraOn, isMicOn]);

  useEffect(() => {
    const sub = screenshare?.video?.broadcastTrack$?.subscribe((bt: any) => {
      const track =
        bt && typeof bt === "object" && "track" in bt ? (bt as any).track : bt;
      if (track && track instanceof MediaStreamTrack) {
        track.onended = () => {
          screenshare.stopBroadcasting();
          screenshare.disableSource();
        };
      }
    });
    return () => sub?.unsubscribe?.();
  }, [screenshare]);

  const toggleRecording = async () => {
    if (recordingHandle) {
      const handle = recordingHandle;
      setRecordingHandle(null);
      void updateLiveClass(classId, { recordingStatus: "uploading" });
      await handle.stop();
      return;
    }
    try {
      const getTrack = (obs: any) =>
        obs?.value?.track || obs?._value?.track || obs?.track;
      const activeVideoTrack = isScreenOn
        ? getTrack(screenshare.video.broadcastTrack$) ||
          (isCameraOn ? getTrack(camera.broadcastTrack$) : null)
        : isCameraOn
          ? getTrack(camera.broadcastTrack$)
          : null;
      const activeAudioTrack = isMicOn ? getTrack(mic.broadcastTrack$) : null;

      const handle = await startRecordingCapture({
        classId,
        className: cls.name,
        initialVideoTrack: activeVideoTrack || null,
        initialAudioTrack: activeAudioTrack || null,
        onUploading: () => {
          setRecordingHandle(null);
          void updateLiveClass(classId, { recordingStatus: "uploading" });
        },
        onUploaded: async (result) => {
          setRecordingHandle(null);
          try {
            const newRecordingItem: LiveClassRecordingItem = {
              id: `rec_${Date.now()}`,
              key: result.key,
              durationSec: result.durationSec || 0,
              sizeBytes: result.sizeBytes || 0,
              createdAt: new Date().toISOString(),
              ...(result.downloadUrl
                ? { downloadUrl: result.downloadUrl }
                : {}),
            };

            const existingRecordings: LiveClassRecordingItem[] = Array.isArray(
              cls.recordings,
            )
              ? [...cls.recordings]
              : [];
            if (
              cls.recordingKey &&
              !existingRecordings.some((r) => r.key === cls.recordingKey)
            ) {
              existingRecordings.unshift({
                id: "rec_legacy",
                key: cls.recordingKey,
                durationSec: cls.recordingDurationSec || 0,
                sizeBytes: cls.recordingSizeBytes || 0,
                createdAt:
                  cls.activeSince || cls.createdAt || new Date().toISOString(),
                ...(cls.recordingDownloadUrl
                  ? { downloadUrl: cls.recordingDownloadUrl }
                  : {}),
              });
            }

            const updatedRecordings = [...existingRecordings, newRecordingItem];

            const updatePayload: Record<string, any> = {
              recordingStatus: "ready",
              recordingKey: result.key,
              recordingDurationSec: result.durationSec || 0,
              recordingSizeBytes: result.sizeBytes || 0,
              recordings: updatedRecordings,
            };
            if (result.downloadUrl) {
              updatePayload.recordingDownloadUrl = result.downloadUrl;
            }
            await updateLiveClass(classId, updatePayload);
          } catch (uploadErr) {
            console.error(
              "Error saving recording data to Firestore:",
              uploadErr,
            );
            await updateLiveClass(classId, { recordingStatus: "ready" });
          }
        },
        onError: async (err) => {
          setRecordingHandle(null);
          console.warn("Recording failed:", err);
          const hasEarlier = !!(cls.recordingKey || cls.recordings?.length);
          try {
            await updateLiveClass(classId, {
              recordingStatus: hasEarlier ? "ready" : "failed",
            });
          } catch {}
          alert(`The recording was not saved. ${err.message}`);
        },
      });
      setRecordingHandle(handle);
      await updateLiveClass(classId, { recordingStatus: "recording" });
    } catch (err) {
      console.error(err);
      alert("Could not start recording.");
    }
  };

  const removeParticipant = (targetUid: string, targetName: string) => {
    if (!confirm(`Remove ${targetName} from the class?`)) return;
    void setHostControlFlag(classId, targetUid, "kicked", true);
  };

  const launchTest = async (testId: string) => {
    await launchLiveTest(classId, testId);
    setTestPickerOpen(false);
    const targetTest = availableTests.find((t) => t.id === testId);
    const testTitle = targetTest?.title ? `"${targetTest.title}"` : "Live Exam";
    setNotificationToast(
      `🚀 ${testTitle} launched successfully! All students in the live class have been notified.`,
    );
    setTimeout(() => setNotificationToast(null), 5000);
  };

  const [confirmEndRecordingOpen, setConfirmEndRecordingOpen] = useState(false);
  const [confirmActionType, setConfirmActionType] = useState<
    "end" | "leave" | null
  >(null);
  const [isUploadingAndEnding, setIsUploadingAndEnding] = useState(false);

  const leaveRoom = async () => {
    if (
      recordingHandle ||
      cls.recordingStatus === "recording" ||
      cls.recordingStatus === "uploading"
    ) {
      setConfirmActionType("leave");
      setConfirmEndRecordingOpen(true);
      return;
    }
    await performLeaveRoom();
  };

  const performLeaveRoom = async () => {
    const otherHosts = roster.filter(
      (p) => p.id !== uid && (p.role === "host" || p.role === "co-host"),
    );
    if (cls.status === "active" && otherHosts.length === 0) {
      try {
        await deactivateLiveClass(classId);
      } catch (e) {
        console.error(e);
      }
    }
    navigate(exitPath);
  };

  const endForEveryone = async () => {
    if (
      recordingHandle ||
      cls.recordingStatus === "recording" ||
      cls.recordingStatus === "uploading"
    ) {
      setConfirmActionType("end");
      setConfirmEndRecordingOpen(true);
      return;
    }

    if (!confirm("End this class for everyone? This will stop the meeting."))
      return;
    await endLiveClass(classId);
    navigate(exitPath);
  };

  const executeConfirmedEndOrLeave = async (backgroundUpload = false) => {
    const action = confirmActionType;
    setConfirmEndRecordingOpen(false);

    if (backgroundUpload) {
      if (recordingHandle) {
        const handle = recordingHandle;
        setRecordingHandle(null);
        void updateLiveClass(classId, { recordingStatus: "uploading" });
        void handle.stop();
      }
      if (action === "end") {
        void endLiveClass(classId);
      } else {
        void performLeaveRoom();
      }
      navigate(exitPath);
      return;
    }

    setIsUploadingAndEnding(true);

    try {
      if (recordingHandle) {
        const handle = recordingHandle;
        setRecordingHandle(null);
        await updateLiveClass(classId, { recordingStatus: "uploading" });
        await handle.stop();
      }
    } catch (err) {
      console.error("Error finalizing recording before ending class:", err);
    }

    if (action === "end") {
      await endLiveClass(classId);
    } else {
      await performLeaveRoom();
    }
    setIsUploadingAndEnding(false);
    navigate(exitPath);
  };

  if (connectError && !wasEverConnected) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
        <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-xl max-w-md w-full space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <PhoneOff className="h-7 w-7" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Live Studio Connection Issue
            </h3>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              {connectError}
            </p>
          </div>
          <div className="pt-2 flex flex-col gap-2">
            <Button
              className="bg-indigo-600 hover:bg-indigo-700 font-bold text-xs h-9 w-full shadow-md"
              onClick={() => reconnect()}
            >
              🔄 Reconnect Studio Now
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-8"
              onClick={() => navigate(exitPath)}
            >
              Back to Live Classes
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const toggleScreenshare = async () => {
    try {
      if (!isScreenOn) {
        try {
          await screenshare.enableSource();
        } catch (e) {
          console.warn("Screenshare enableSource fallback:", e);
          if (
            navigator.mediaDevices &&
            typeof navigator.mediaDevices.getDisplayMedia === "function"
          ) {
            const stream = await navigator.mediaDevices.getDisplayMedia({
              video: true,
            });
            const track = stream.getVideoTracks()[0];
            if (track) {
              track.onended = () => {
                screenshare.stopBroadcasting();
                screenshare.disableSource();
              };
              (screenshare.video as any).broadcastTrack$.next(track);
            }
          } else {
            throw e;
          }
        }
        screenshare.startBroadcasting();
      } else {
        screenshare.stopBroadcasting();
        screenshare.disableSource();
      }
    } catch (err) {
      console.warn("Screenshare toggle error", err);
      alert(
        "Could not start screen share — please ensure screen share permissions are granted in your browser.",
      );
    }
  };

  const localPresence: LiveClassPresence = roster.find((p) => p.id === uid) || {
    id: uid,
    name,
    role,
    sessionId: classId,
    mutedByHost: false,
    videoDisabledByHost: false,
    updatedAt: new Date().toISOString(),
  };

  const remoteSpotlightPresence = cls.spotlightUid
    ? roster.find((p) => p.id === cls.spotlightUid)
    : roster.find((p) => p.id !== uid && !!p.screenshareVideoTrack) || null;

  const otherRoster = roster.filter((p) => p.id !== uid);
  const isRecording = !!recordingHandle || cls.recordingStatus === "recording";
  const isUploading = cls.recordingStatus === "uploading";

  const renderTile = (
    p: LiveClassPresence,
    spotlighted?: boolean,
    className: string = meetTileClass,
  ) => {
    const isLocal = p.id === uid;
    return (
      <ParticipantVideoTile
        key={p.id}
        presence={p}
        partyTracks={partyTracks}
        isLocal={isLocal}
        mediaReady={isConnected}
        receiveAudio={(isHost || p.role !== "student")}
        localVideoTrack$={isLocal ? camera.broadcastTrack$ : undefined}
        localAudioTrack$={isLocal ? mic.broadcastTrack$ : undefined}
        spotlighted={spotlighted}
        className={className}
        actions={
          !isLocal ? (
            <>
              <button
                type="button"
                title={p.mutedByHost ? "Unmute" : "Mute"}
                className="rounded bg-black/60 p-1 text-white hover:bg-black/80"
                onClick={() =>
                  void setHostControlFlag(
                    classId,
                    p.id,
                    "mutedByHost",
                    !p.mutedByHost,
                  )
                }
              >
                <MicOff
                  className={`h-3 w-3 ${p.mutedByHost ? "text-red-400" : ""}`}
                />
              </button>
              <button
                type="button"
                title={p.videoDisabledByHost ? "Enable video" : "Disable video"}
                className="rounded bg-black/60 p-1 text-white hover:bg-black/80"
                onClick={() =>
                  void setHostControlFlag(
                    classId,
                    p.id,
                    "videoDisabledByHost",
                    !p.videoDisabledByHost,
                  )
                }
              >
                <VideoOff
                  className={`h-3 w-3 ${p.videoDisabledByHost ? "text-red-400" : ""}`}
                />
              </button>
              <button
                type="button"
                title={
                  cls.spotlightUid === p.id ? "Clear spotlight" : "Spotlight"
                }
                className="rounded bg-black/60 p-1 text-white hover:bg-black/80"
                onClick={() =>
                  void setSpotlight(
                    classId,
                    cls.spotlightUid === p.id ? null : p.id,
                  )
                }
              >
                <Sparkles
                  className={`h-3 w-3 ${cls.spotlightUid === p.id ? "text-amber-300" : ""}`}
                />
              </button>
              <button
                type="button"
                title="Remove"
                className="rounded bg-black/60 p-1 text-red-400 hover:bg-black/80"
                onClick={() => removeParticipant(p.id, p.name)}
              >
                <UserX className="h-3 w-3" />
              </button>
            </>
          ) : null
        }
      />
    );
  };

  const stagePresence = remoteSpotlightPresence || localPresence;
  const sideRoster = isScreenOn
    ? [localPresence, ...otherRoster]
    : [localPresence, ...otherRoster].filter((p) => p.id !== stagePresence.id);
  const openDoubts = doubts.filter((d) => !d.resolved).length;

  const toggleMic = () => {
    if (isMicOn) {
      mic.stopBroadcasting();
      mic.disableSource();
    } else {
      try {
        mic.enableSource();
      } catch {}
      mic.startBroadcasting();
    }
  };
  const toggleCamera = () => {
    if (isCameraOn) {
      camera.stopBroadcasting();
      camera.disableSource();
    } else {
      try {
        camera.enableSource();
      } catch {}
      camera.startBroadcasting();
    }
  };

  const notices = (
    <>
      {deviceError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-rose-800">
          <span>{deviceError}</span>
          <Button
            size="sm"
            variant="outline"
            className="bg-white font-bold text-xs h-7 shrink-0"
            onClick={dismissDeviceError}
          >
            OK
          </Button>
        </div>
      )}

      {(!isConnected ||
        isReconnecting ||
        (connectError && wasEverConnected)) && (
        <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs sm:text-sm font-semibold text-amber-900">
          <div className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 text-amber-600 animate-spin shrink-0" />
            <span>
              {connectError ||
                "Live studio connection interrupted. Auto-reconnecting in background…"}
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="border-amber-400 bg-white hover:bg-amber-100 text-amber-950 font-bold text-xs h-7 ml-2 shrink-0"
            onClick={() => reconnect()}
          >
            Rejoin
          </Button>
        </div>
      )}

      {notificationToast ? (
        <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-900">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            <span>{notificationToast}</span>
          </div>
          <button
            onClick={() => setNotificationToast(null)}
            className="text-emerald-700 hover:text-emerald-950 font-bold text-xs"
          >
            ✕
          </button>
        </div>
      ) : null}
    </>
  );

  const stage = (
    <div className="relative h-full">
      {isScreenOn ? (
        <div className="flex h-full flex-col items-center justify-center gap-4 rounded-xl bg-[#3c4043] p-6 text-center">
          <ScreenShare className="h-12 w-12 text-[#8ab4f8]" />
          <div>
            <h3 className="font-bold text-base sm:text-lg">
              You are sharing your screen
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Students can see your shared screen or window.
            </p>
          </div>
          <Button
            size="sm"
            className="rounded-full bg-[#ea4335] hover:bg-[#d93025] text-white font-semibold"
            onClick={() => void toggleScreenshare()}
          >
            <ScreenShareOff className="mr-1.5 h-4 w-4" />
            Stop Sharing Screen
          </Button>
        </div>
      ) : (
        renderTile(stagePresence, false, "h-full w-full bg-[#3c4043]")
      )}
      {(isRecording || isUploading) && (
        <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs font-bold">
          <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
          {isUploading ? "Uploading recording…" : "REC"}
        </span>
      )}
    </div>
  );

  const panel = (
    <>
      <div className="shrink-0">
        <ClassComments classId={classId} user={{ uid, name }} />
      </div>
          <div className="shrink-0 rounded-2xl bg-white p-3 text-slate-900">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <MessageCircleQuestion className="h-4 w-4 text-indigo-600" />
              Doubts
            </p>
            <div className="max-h-[40vh] space-y-2 overflow-y-auto">
              {doubts.length === 0 ? (
                <p className="text-xs text-slate-400">No doubts raised yet.</p>
              ) : (
                doubts.map((d) => (
                  <div
                    key={d.id}
                    className={`rounded-lg border p-2.5 text-xs space-y-1.5 ${
                      d.resolved
                        ? "border-slate-200 bg-slate-50 text-slate-600"
                        : "border-indigo-200 bg-indigo-50/60"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-slate-800">
                        {d.studentName}
                      </p>
                      <span className="text-[10px] text-slate-400">
                        {d.createdAt
                          ? new Date(d.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : ""}
                      </span>
                    </div>
                    <p className="text-slate-900">{d.text}</p>

                    {d.replyText ? (
                      <div className="mt-1.5 rounded-md border border-indigo-200 bg-white p-2 text-indigo-950 font-medium">
                        <p className="text-[10px] font-bold text-indigo-600 flex items-center gap-1">
                          <MessageSquare className="h-3 w-3" />
                          {d.repliedByName || "Instructor"}'s Reply:
                        </p>
                        <p className="mt-0.5 text-xs text-slate-800">
                          {d.replyText}
                        </p>
                      </div>
                    ) : null}

                    <div className="pt-1 flex items-center gap-1.5">
                      <input
                        type="text"
                        className="flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        placeholder="Type reply..."
                        value={replyTextMap[d.id] || ""}
                        onChange={(e) =>
                          setReplyTextMap((prev) => ({
                            ...prev,
                            [d.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void submitDoubtReply(d.id);
                        }}
                      />
                      <button
                        type="button"
                        className="rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1"
                        disabled={!replyTextMap[d.id]?.trim()}
                        onClick={() => void submitDoubtReply(d.id)}
                      >
                        <Send className="h-3 w-3" />
                        Reply
                      </button>
                      {!d.resolved ? (
                        <button
                          type="button"
                          className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                          onClick={() => void resolveDoubt(classId, d.id, uid)}
                          title="Mark resolved without replying"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
    </>
  );

  const controls = (
    <>
      {isHost && (
        <>
          <MeetButton
            label={isMicOn ? "Mute microphone" : "Unmute microphone"}
            off={!isMicOn}
            onClick={toggleMic}
          >
            {isMicOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </MeetButton>
          <MeetButton
            label={isCameraOn ? "Turn camera off" : "Turn camera on"}
            off={!isCameraOn}
            onClick={toggleCamera}
          >
            {isCameraOn ? <VideoIcon className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </MeetButton>
          <MeetButton
            label={isScreenOn ? "Stop sharing screen" : "Share screen"}
            active={isScreenOn}
            onClick={() => void toggleScreenshare()}
          >
            {isScreenOn ? <ScreenShareOff className="h-5 w-5" /> : <ScreenShare className="h-5 w-5" />}
          </MeetButton>
          <MeetButton
            label={isUploading ? "Uploading…" : isRecording ? "Stop Recording" : "Record"}
            off={isRecording}
            disabled={isUploading}
            onClick={() => void toggleRecording()}
          >
            {isUploading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : isRecording ? (
              <Square className="h-5 w-5" />
            ) : (
              <Circle className="h-5 w-5" />
            )}
          </MeetButton>
        </>
      )}
      <MeetButton
        label="Comments and doubts"
        active={panelOpen}
        badge={openDoubts}
        onClick={() => setPanelOpen((open) => !open)}
      >
        <MessageSquare className="h-5 w-5" />
      </MeetButton>
      <MeetButton label="Leave" onClick={() => void leaveRoom()}>
        <LogOut className="h-5 w-5" />
      </MeetButton>
      {isHost && (
        <MeetButton label="End Class" wide danger onClick={() => void endForEveryone()}>
          <PhoneOff className="h-6 w-6" />
        </MeetButton>
      )}
    </>
  );

  return (
    <>
      <MeetRoom
        notices={notices}
        stage={stage}
        tiles={sideRoster.map((p) => renderTile(p))}
        tileCount={sideRoster.length}
        panel={panel}
        panelOpen={panelOpen}
        onClosePanel={() => setPanelOpen(false)}
        info={
          <MeetInfo
            title={cls.name}
            detail={`${cls.subject} · ${roster.length} in room`}
            connected={isConnected}
            onReconnect={() => reconnect()}
          />
        }
        controls={controls}
      />

      {/* Confirmation Dialog when ending/leaving class while recording is active */}
      <Dialog
        open={confirmEndRecordingOpen}
        onOpenChange={setConfirmEndRecordingOpen}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-red-600">
              <Circle className="h-5 w-5 fill-red-600 text-red-600 animate-pulse" />
              Class Recording is Running
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs sm:text-sm text-slate-700">
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-900 font-medium space-y-1">
              <p className="font-bold">⚠️ Active Session Recording</p>
              <p className="text-xs text-red-700">
                This class is currently being recorded. Ending or leaving the
                class now will automatically stop the recording and save all
                recorded video up to this moment directly to Cloudflare R2
                storage.
              </p>
            </div>
            <p className="text-slate-600">
              Do you want to finalize the recording and proceed to{" "}
              {confirmActionType === "end"
                ? "end the class for everyone"
                : "leave the room"}
              ?
            </p>
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmEndRecordingOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold"
              onClick={() => void executeConfirmedEndOrLeave(true)}
            >
              Upload in Background & Exit
            </Button>
            <Button
              size="sm"
              className="bg-red-600 hover:bg-red-700 font-bold text-white shadow-xs"
              onClick={() => void executeConfirmedEndOrLeave(false)}
            >
              Save & {confirmActionType === "end" ? "End Class" : "Leave"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Uploading & Finalizing Progress Overlay */}
      {isUploadingAndEnding ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-xs p-6 text-center text-white space-y-4">
          <div className="rounded-2xl border border-indigo-500/30 bg-slate-900 p-8 shadow-2xl space-y-4 max-w-md">
            <Loader2 className="mx-auto h-12 w-12 animate-spin text-indigo-400" />
            <div>
              <p className="text-lg font-bold text-white">
                Saving Recording to Cloudflare R2...
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Your recorded class video is being uploaded to R2 storage. You
                can wait or switch to background upload.
              </p>
            </div>
            <div className="pt-2 flex justify-center gap-3">
              <Button
                size="sm"
                variant="outline"
                className="border-slate-700 bg-slate-800 text-white hover:bg-slate-700 font-semibold text-xs"
                onClick={() => {
                  setIsUploadingAndEnding(false);
                  navigate(exitPath);
                }}
              >
                Upload in Background & Exit
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function LiveClassRoom() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const exitPath = user?.role === "mentor" ? "/mentor" : "/admin/live-classes";
  const [cls, setCls] = useState<LiveClass | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!id) return;
    const unsub = subscribeToLiveClass(id, (data) => {
      setCls(data);
      setLoaded(true);
    });
    return unsub;
  }, [id]);

  if (!id || !user) return null;
  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-500">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
      </div>
    );
  }
  if (!cls) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-8 text-center">
        <p className="text-slate-600">Class not found.</p>
        <Button
          variant="outline"
          onClick={() => navigate(exitPath)}
        >
          Back
        </Button>
      </div>
    );
  }

  if (cls.status === "ended") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-8 text-center">
        <p className="text-slate-700">This class has ended.</p>
        <Button
          variant="outline"
          onClick={() => navigate(exitPath)}
        >
          Back to Live Classes
        </Button>
      </div>
    );
  }

  // A mentor assigned to this subject and batch runs the class with the same
  // controls as the admin. Mirrors resolveCallerAccess() in the functions.
  const role: ParticipantRole | null =
    user.role === "mentor"
      ? (user.mentorSubjects || []).includes(cls.subject) &&
        getLiveClassBatchIds(cls).some((b) => (user.mentorBatchIds || []).includes(b))
        ? "host"
        : null
      : cls.hostUids.includes(user.id)
        ? "host"
        : (cls.coHostUids || []).includes(user.id) ||
            (user as any).adminKind === "cohost" ||
            (user as any).kind === "cohost"
          ? "co-host"
          : user.role === "admin"
            ? "host"
            : null;

  if (!role) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-8 text-center">
        <p className="text-red-600">
          You&apos;re not assigned as a host or co-host for this class.
        </p>
        <Button
          variant="outline"
          onClick={() => navigate(exitPath)}
        >
          Back
        </Button>
      </div>
    );
  }

  return (
    <LiveClassRoomInner
      classId={id}
      cls={cls}
      role={role}
      uid={user.id}
      name={user.name}
    />
  );
}
