import type * as admin from "firebase-admin";

type SessionScope = {
  uid: string;
  classId: string;
  run: string;
  role: "host" | "co-host" | "student" | "test";
};

type TrackRequest = {
  location?: string;
  sessionId?: string;
  trackName?: string;
  mid?: string;
};

const validSession = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

export function mediaSession(db: admin.firestore.Firestore, id: string) {
  return db.collection("realtimeSessions").doc(id);
}

function trackRef(session: admin.firestore.DocumentReference, name: string) {
  return session.collection("tracks").doc(Buffer.from(name).toString("base64url"));
}

export async function authorizeMediaRequest(
  db: admin.firestore.Firestore,
  scope: SessionScope,
  path: string,
  method: string,
  body?: Buffer,
): Promise<boolean> {
  if (path === "/sessions/new") return method === "POST" && !body;
  if (path === "/generate-ice-servers") return true;

  const match = /^\/sessions\/([\w-]{1,128})(\/(?:tracks\/(?:new|update|close)|renegotiate))?$/.exec(path);
  if (!match) return false;
  const [, id, operation] = match;
  const target = mediaSession(db, id);
  const owner = (await target.get()).data();
  if (owner?.uid !== scope.uid || owner.classId !== scope.classId ||
      (scope.role === "student" && owner.run !== scope.run) || owner.role !== scope.role) return false;

  if (!operation) return method === "GET";
  if (operation === "/renegotiate" || operation === "/tracks/close") return method === "PUT";
  if (operation === "/tracks/new" ? method !== "POST" : method !== "PUT") return false;

  let payload: { tracks?: TrackRequest[]; sessionDescription?: { sdp?: string } };
  try {
    payload = JSON.parse(body?.toString() ?? "");
  } catch {
    return false;
  }
  if (!Array.isArray(payload?.tracks) || !payload.tracks.length) return false;

  const remotes = payload.tracks.every((track) => track?.location === "remote");
  if (remotes) {
    const allowed = await Promise.all(payload.tracks.map(async ({ sessionId, trackName }) => {
      if (!validSession(sessionId) || !trackName || typeof trackName !== "string" || trackName.length > 256) {
        return false;
      }
      const sourceRef = mediaSession(db, sessionId);
      const source = (await sourceRef.get()).data();
      if (!source || source.classId !== scope.classId || (source.role === "student" && source.run !== scope.run)) return false;
      if (source.role !== "student" || scope.role === "host") return true;
      // Student tracks are only visible to others when published on a video m-line.
      return (await trackRef(sourceRef, trackName).get()).data()?.kind === "video";
    }));
    return allowed.every(Boolean);
  }

  if (operation !== "/tracks/new" || !payload.tracks.every((track) => track?.location === "local")) {
    return false;
  }
  if (scope.role !== "student") return true;

  const sdp = payload.sessionDescription?.sdp;
  if (typeof sdp !== "string") return false;
  const mediaKinds = new Map<string, string>();
  for (const section of sdp.split(/(?:^|\r?\n)m=/).slice(1)) {
    const mid = /^a=mid:(.+)\r?$/m.exec(section)?.[1].trim();
    if (mid) mediaKinds.set(mid, section.split(" ", 1)[0]);
  }

  const publications = new Map<string, string>();
  for (const { mid, trackName } of payload.tracks) {
    if (typeof trackName !== "string" || !trackName || trackName.length > 256 ||
        typeof mid !== "string" || publications.has(trackName)) return false;
    const kind = mediaKinds.get(mid);
    if (kind !== "audio" && kind !== "video") return false;
    publications.set(trackName, kind);
  }
  // A name may be retried, but must never change its media type.
  return db.runTransaction(async (transaction) => {
    const entries = [...publications].map(([name, kind]) => ({ ref: trackRef(target, name), kind }));
    const existing = await transaction.getAll(...entries.map(({ ref }) => ref));
    if (existing.some((snap, index) => snap.exists && snap.data()?.kind !== entries[index].kind)) return false;
    entries.forEach(({ ref, kind }, index) => {
      if (!existing[index].exists) transaction.create(ref, { kind });
    });
    return true;
  });
}
