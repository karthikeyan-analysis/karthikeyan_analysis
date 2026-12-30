import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NEVER,
  Observable,
  EMPTY,
  catchError,
  distinctUntilChanged,
  shareReplay,
  switchMap,
} from "rxjs";
import {
  PartyTracks,
  getMic,
  getCamera,
  getScreenshare,
  type TrackMetadata,
} from "partytracks/client";
import { useObservableAsValue } from "partytracks/react";
import { createPartyTracksClient } from "./realtimeClient";
import {
  deleteOwnPresence,
  subscribeToPresence,
  upsertOwnPresence,
} from "./liveClassApi";
import type {
  LiveClassPresence,
  ParticipantRole,
  PublishedTrack,
} from "./types";

function toPublishedTrack(
  meta: TrackMetadata | undefined,
): PublishedTrack | null {
  if (!meta?.sessionId || !meta?.trackName) return null;
  return { sessionId: meta.sessionId, trackName: meta.trackName };
}

/**
 * partytracks' peerConnectionState$ only emits on connectionstatechange and
 * skips the initial state — so UI would stay "connecting" forever if we
 * subscribed after the PC was already connected. Emit current state first.
 */
function peerConnectionState$(
  partyTracks: PartyTracks,
): Observable<RTCPeerConnectionState> {
  return partyTracks.peerConnection$.pipe(
    switchMap(
      (pc) =>
        new Observable<RTCPeerConnectionState>((subscriber) => {
          subscriber.next(pc.connectionState);
          const handler = () => subscriber.next(pc.connectionState);
          pc.addEventListener("connectionstatechange", handler);
          return () => pc.removeEventListener("connectionstatechange", handler);
        }),
    ),
    distinctUntilChanged(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
}
export function useLiveClassPresence(params: {
  classId: string;
  uid: string;
  name: string;
  role: ParticipantRole;
}) {
  const { classId, uid, name, role } = params;

  const [reconnectToken, setReconnectToken] = useState(0);
  const [partyTracks, setPartyTracks] = useState<PartyTracks | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  /** Mic or camera trouble. The class connection itself carries on. */
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const autoStartedRef = useRef(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const wasEverConnectedRef = useRef(false);
  const [wasEverConnected, setWasEverConnected] = useState(false);
  const disposeClientRef = useRef<(() => void) | null>(null);
  /** Holds session$ so the PeerConnection stays alive and closes on leave. */
  const sessionHoldRef = useRef<{ unsubscribe: () => void } | null>(null);

  const reconnect = useCallback(() => {
    setIsReconnecting(true);
    setConnectError(null);
    setReconnectToken((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPartyTracks(null);
    if (!wasEverConnectedRef.current) {
      setConnectError(null);
    }

    createPartyTracksClient(classId)
      .then((handle) => {
        if (cancelled) {
          handle.dispose();
          return;
        }
        disposeClientRef.current = handle.dispose;

        // Keep one subscription on session$ for the lifetime of this join.
        // shareReplay(refCount) closes the PeerConnection when this unsubscribes
        // and no push/pull subscribers remain — critical on leave/remount.
        sessionHoldRef.current = handle.partyTracks.session$.subscribe({
          error: (err) => {
            if (cancelled) return;
            const message =
              err instanceof Error
                ? err.message
                : "Could not establish a media session.";
            console.warn("[live-class] Media session error:", message);
            // If already connected in room, attempt background recovery instead of kicking user out
            if (wasEverConnectedRef.current) {
              setIsReconnecting(true);
              reconnect();
            } else {
              setConnectError(message);
            }
          },
        });

        setPartyTracks(handle.partyTracks);
      })
      .catch((err) => {
        if (!cancelled) {
          if (wasEverConnectedRef.current) {
            setIsReconnecting(true);
            setTimeout(() => reconnect(), 3000);
          } else {
            setConnectError(err?.message || "Could not connect to the class.");
          }
        }
      });

    return () => {
      cancelled = true;
      sessionHoldRef.current?.unsubscribe();
      sessionHoldRef.current = null;
      disposeClientRef.current?.();
      disposeClientRef.current = null;
    };
  }, [classId, reconnectToken, reconnect]);

  const mic = useMemo(() => getMic(), []);
  const camera = useMemo(() => getCamera(), []);
  const screenshare = useMemo(() => getScreenshare(), []);

  // Turn mic + camera on when joining so remote peers can see/hear without
  // an extra click (users can still mute from the control bar).
  // Wait until partyTracks exists so the first push uses live tracks and
  // completes SDP — that is what brings PeerConnection to "connected".
  useEffect(() => {
    try {
      mic.enableSource();
      camera.enableSource();
    } catch (err) {
      console.warn("Could not auto-enable mic/camera sources", err);
    }
  }, [mic, camera]);

  // Only on first join: a reconnect must keep what the user chose.
  useEffect(() => {
    if (!partyTracks || autoStartedRef.current) return;
    autoStartedRef.current = true;
    try {
      mic.startBroadcasting();
      camera.startBroadcasting();
    } catch (err) {
      console.warn("Could not auto-start broadcasting", err);
    }
  }, [partyTracks, mic, camera]);

  // Best-effort hardware release (camera/mic indicator lights) on leave.
  useEffect(() => {
    return () => {
      mic.disableSource();
      camera.disableSource();
      screenshare.disableSource();
    };
  }, [mic, camera, screenshare]);

  const session$ = useMemo(() => partyTracks?.session$ ?? NEVER, [partyTracks]);
  const pcState$ = useMemo(
    () => (partyTracks ? peerConnectionState$(partyTracks) : NEVER),
    [partyTracks],
  );
  const isMicOn = useObservableAsValue(mic.isBroadcasting$, false);
  const isCameraOn = useObservableAsValue(camera.isBroadcasting$, false);
  const isScreenOn = useObservableAsValue(screenshare.isBroadcasting$, false);

  const session = useObservableAsValue(session$);
  const connectionState = useObservableAsValue(
    pcState$,
    "new" as RTCPeerConnectionState,
  );
  const isPcConnected = connectionState === "connected";
  // "disconnected" is usually a blip that heals. Dropping our tracks for it made
  // everyone else remove our video and fetch it again.
  const canAdvertise = isPcConnected || connectionState === "disconnected";

  // Mic and camera stay published for as long as we are in the room. Muting does
  // not unpublish: the library sends a silent or black track instead. Closing a
  // track renegotiates the session, and closing our last one ended it for good.
  const audioMeta$ = useMemo(
    () =>
      partyTracks
        ? partyTracks.push(mic.broadcastTrack$).pipe(catchError(() => EMPTY))
        : NEVER,
    [partyTracks, mic],
  );
  const videoMeta$ = useMemo(
    () =>
      partyTracks
        ? partyTracks.push(camera.broadcastTrack$).pipe(catchError(() => EMPTY))
        : NEVER,
    [partyTracks, camera],
  );
  const screenMeta$ = useMemo(
    () =>
      partyTracks && isScreenOn
        ? partyTracks
            .push(screenshare.video.broadcastTrack$)
            .pipe(catchError(() => EMPTY))
        : NEVER,
    [partyTracks, screenshare, isScreenOn],
  );

  const audioMeta = useObservableAsValue(audioMeta$);
  const videoMeta = useObservableAsValue(videoMeta$);
  const screenMeta = useObservableAsValue(screenMeta$);

  // Recover automatically if partytracks brings the PC back before we give up.
  useEffect(() => {
    if (isPcConnected) {
      wasEverConnectedRef.current = true;
      setWasEverConnected(true);
      setIsReconnecting(false);
      setConnectError(null);
    }
  }, [isPcConnected]);

  // Auto-reconnect as soon as device regains network connectivity
  useEffect(() => {
    const handleOnline = () => {
      setConnectError(null);
      setIsReconnecting(true);
      reconnect();
    };
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [reconnect]);

  // If ICE dies or connection disconnects/fails, auto-retry smoothly without premature full-page kicks.
  useEffect(() => {
    if (!partyTracks) return;
    if (
      connectionState !== "failed" &&
      connectionState !== "closed" &&
      connectionState !== "disconnected"
    ) {
      setIsReconnecting(false);
      return;
    }

    setIsReconnecting(true);

    // Give WebRTC ICE a generous grace period to self-heal alternate candidates from "disconnected"
    // Only trigger full background reconnect if state turns "failed" (2.5s) or stays "disconnected" (12s)
    const retryDelayMs = connectionState === "failed" ? 2500 : 12000;
    const autoRetryTimer = window.setTimeout(() => {
      if (connectionState === "disconnected" || connectionState === "failed") {
        console.warn(
          `[live-class] Connection state is "${connectionState}", triggering background auto-reconnect...`,
        );
        reconnect();
      }
    }, retryDelayMs);

    // Only surface fatal error if the user was never connected initially
    const errorTimer = window.setTimeout(() => {
      if (
        (connectionState === "failed" ||
          connectionState === "closed" ||
          connectionState === "disconnected") &&
        !wasEverConnectedRef.current
      ) {
        setConnectError(
          "Media connection dropped due to network issues. Click 'Rejoin Class' to re-establish your live connection.",
        );
      }
    }, 25000);

    return () => {
      window.clearTimeout(autoRetryTimer);
      window.clearTimeout(errorTimer);
    };
  }, [connectionState, partyTracks, reconnect]);

  // A session can die while the connection sits in "new" or "connecting", which
  // the handler above never sees. Cloudflare then answers every request for it
  // with 410, so whatever the state, a long gap means starting a new session.
  useEffect(() => {
    if (!partyTracks || isPcConnected || connectError) return;
    const t = window.setTimeout(() => {
      console.warn("[live-class] Still not connected, starting a new media session");
      reconnect();
    }, 20000);
    return () => window.clearTimeout(t);
  }, [partyTracks, isPcConnected, connectError, reconnect]);

  // Stuck in "new"/"connecting" usually means ICE/TURN or mic permission never completed on initial join.
  useEffect(() => {
    if (!partyTracks || isPcConnected || connectError) return;
    const t = window.setTimeout(() => {
      if (!wasEverConnectedRef.current) {
        setConnectError(
          "Could not establish a media connection. Check your internet connection and try rejoining.",
        );
      }
    }, 30000);
    return () => window.clearTimeout(t);
  }, [partyTracks, isPcConnected, connectError]);

  // A device that starts working clears its warning.
  useEffect(() => {
    if (isMicOn) setDeviceError(null);
  }, [isMicOn]);
  useEffect(() => {
    if (isCameraOn) setDeviceError(null);
  }, [isCameraOn]);

  // Surface mic/camera permission failures.
  useEffect(() => {
    if (!partyTracks) return;
    const toMessage = (err: Error) => {
      if (err.name === "NotAllowedError") {
        return "Camera or microphone permission was blocked. Allow access and try again.";
      }
      if (err.name === "NotFoundError") {
        return "No camera or microphone was found on this device.";
      }
      return err.message || "Could not access camera or microphone.";
    };
    const micSub = mic.error$.subscribe((err) =>
      setDeviceError(toMessage(err)),
    );
    const camSub = camera.error$.subscribe((err) =>
      setDeviceError(toMessage(err)),
    );
    const screenSub = screenshare.video.error$.subscribe((err) => {
      if (err.name !== "NotAllowedError") {
        console.warn("Screenshare error:", err);
      }
      screenshare.stopBroadcasting();
      screenshare.disableSource();
    });
    return () => {
      micSub.unsubscribe();
      camSub.unsubscribe();
      screenSub.unsubscribe();
    };
  }, [partyTracks, mic, camera, screenshare]);

  // Keep our own presence doc in sync with the current session + published tracks.
  // Wait until the PeerConnection is connected so we never advertise tracks for a
  // session peers cannot pull from (which produced tracks/new 410 spam).
  useEffect(() => {
    if (!session?.sessionId) return;
    upsertOwnPresence({
      classId,
      uid,
      role,
      name,
      sessionId: session.sessionId,
      audioTrack: canAdvertise ? toPublishedTrack(audioMeta) : null,
      videoTrack: canAdvertise ? toPublishedTrack(videoMeta) : null,
      audioMuted: !isMicOn,
      videoOff: !isCameraOn,
      screenshareVideoTrack:
        isScreenOn && canAdvertise ? toPublishedTrack(screenMeta) : null,
    }).catch(console.error);
  }, [
    classId,
    uid,
    role,
    name,
    session?.sessionId,
    canAdvertise,
    isMicOn,
    isCameraOn,
    isScreenOn,
    audioMeta?.sessionId,
    audioMeta?.trackName,
    videoMeta?.sessionId,
    videoMeta?.trackName,
    screenMeta?.sessionId,
    screenMeta?.trackName,
  ]);

  // Periodic heartbeat every 25 seconds to keep Firestore presence and connection alive
  useEffect(() => {
    if (!session?.sessionId || !isPcConnected) return;
    const interval = window.setInterval(() => {
      upsertOwnPresence({
        classId,
        uid,
        role,
        name,
        sessionId: session.sessionId,
        audioTrack: toPublishedTrack(audioMeta),
        videoTrack: toPublishedTrack(videoMeta),
        audioMuted: !isMicOn,
        videoOff: !isCameraOn,
        screenshareVideoTrack: isScreenOn ? toPublishedTrack(screenMeta) : null,
      }).catch((err) => console.warn("[live-class] Heartbeat warning:", err));
    }, 25000);
    return () => window.clearInterval(interval);
  }, [
    classId,
    uid,
    role,
    name,
    session?.sessionId,
    isPcConnected,
    isMicOn,
    isCameraOn,
    isScreenOn,
    audioMeta,
    videoMeta,
    screenMeta,
  ]);

  // Remove our presence doc the moment we leave, regardless of why.
  useEffect(() => {
    return () => {
      deleteOwnPresence(classId, uid).catch(() => {});
    };
  }, [classId, uid]);

  const [presenceRows, setRoster] = useState<LiveClassPresence[]>([]);
  useEffect(() => subscribeToPresence(classId, setRoster), [classId]);

  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  const roster = useMemo(
    () => presenceRows.filter((entry) => Date.parse(entry.updatedAt) > now - 75_000),
    [presenceRows, now],
  );

  const myPresence = roster.find((p) => p.id === uid) ?? null;

  return {
    partyTracks,
    connectError,
    deviceError,
    dismissDeviceError: () => setDeviceError(null),
    reconnect,
    /** True only when WebRTC PeerConnection is actually connected (not merely session created). */
    isConnected: isPcConnected,
    isReconnecting,
    wasEverConnected: wasEverConnected || wasEverConnectedRef.current,
    connectionState,
    mic,
    camera,
    screenshare,
    isScreenOn,
    roster,
    myPresence,
  };
}
