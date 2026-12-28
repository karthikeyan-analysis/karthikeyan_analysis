/**
 * A browser recording is a WebM file with no total length and no seek index, so
 * players cannot show the duration or jump to a point in it. This rewrites the
 * container around the same audio and video data: it adds the length and an
 * index of the points a player can jump to. Nothing is re-encoded.
 */

const ID = {
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  seek: 0x4dbb,
  seekId: 0x53ab,
  seekPosition: 0x53ac,
  info: 0x1549a966,
  timecodeScale: 0x2ad7b1,
  duration: 0x4489,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackType: 0x83,
  cluster: 0x1f43b675,
  timecode: 0xe7,
  simpleBlock: 0xa3,
  blockGroup: 0xa0,
  block: 0xa1,
  referenceBlock: 0xfb,
  cues: 0x1c53bb6b,
  cuePoint: 0xbb,
  cueTime: 0xb3,
  cueTrackPositions: 0xb7,
  cueTrack: 0xf7,
  cueClusterPosition: 0xf1,
  tags: 0x1254c367,
  chapters: 0x1043a770,
};

/** IDs that can only appear directly inside the segment, so they end a cluster. */
const TOP_LEVEL = new Set([
  ID.cluster,
  ID.cues,
  ID.seekHead,
  ID.info,
  ID.tracks,
  ID.tags,
  ID.chapters,
]);

interface Element {
  id: number;
  start: number;
  dataStart: number;
  /** -1 when the writer left the size open. */
  size: number;
}

/** Reads a large blob a window at a time, so it is never copied whole. */
function blobReader(blob: Blob) {
  let windowStart = 0;
  let buffer = new Uint8Array(0);
  return async (offset: number, length: number): Promise<Uint8Array> => {
    const end = Math.min(blob.size, offset + length);
    if (offset < windowStart || end > windowStart + buffer.length) {
      windowStart = offset;
      const to = Math.min(blob.size, offset + Math.max(length, 1 << 20));
      buffer = new Uint8Array(await blob.slice(offset, to).arrayBuffer());
    }
    return buffer.subarray(offset - windowStart, end - windowStart);
  };
}

function readVint(bytes: Uint8Array, at: number, keepMarker: boolean) {
  const first = bytes[at];
  if (!first) return null;
  const length = Math.clz32(first) - 23;
  if (at + length > bytes.length) return null;
  let value = keepMarker ? first : first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[at + i];
    if (bytes[at + i] !== 0xff) allOnes = false;
  }
  return { value, length, unknown: !keepMarker && allOnes };
}

function parseElement(bytes: Uint8Array, at: number, base: number): Element | null {
  const id = readVint(bytes, at, true);
  if (!id) return null;
  const size = readVint(bytes, at + id.length, false);
  if (!size) return null;
  return {
    id: id.value,
    start: base + at,
    dataStart: base + at + id.length + size.length,
    size: size.unknown ? -1 : size.value,
  };
}

/** The direct children of an element whose bytes are all in memory. */
function children(bytes: Uint8Array) {
  const list: { id: number; data: Uint8Array; whole: Uint8Array }[] = [];
  let at = 0;
  while (at < bytes.length) {
    const el = parseElement(bytes, at, 0);
    if (!el || el.size < 0 || el.dataStart + el.size > bytes.length) break;
    const end = el.dataStart + el.size;
    list.push({ id: el.id, data: bytes.subarray(el.dataStart, end), whole: bytes.subarray(at, end) });
    at = end;
  }
  return list;
}

const toNumber = (bytes: Uint8Array) => bytes.reduce((n, b) => n * 256 + b, 0);

function numberBytes(value: number, length: number): number[] {
  const out = new Array<number>(length);
  for (let i = length - 1; i >= 0; i--) {
    out[i] = value % 256;
    value = Math.floor(value / 256);
  }
  return out;
}

const idBytes = (id: number) =>
  numberBytes(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1);

/** ID plus an 8-byte size, so the length of a header never depends on its content. */
const header = (id: number, size: number) => [...idBytes(id), 0x01, ...numberBytes(size, 7)];

function element(id: number, ...parts: ArrayLike<number>[]): Uint8Array<ArrayBuffer> {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const head = header(id, size);
  const out = new Uint8Array(head.length + size);
  out.set(head, 0);
  let at = head.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const uint = (id: number, value: number) => element(id, numberBytes(value, 8));

interface Cluster {
  dataStart: number;
  dataEnd: number;
  time: number;
  /** True when a player can start decoding here. */
  seekable: boolean;
}

/** Returns the same recording with a length and a seek index, or the input if it can't be read. */
export async function makeSeekableWebm(blob: Blob): Promise<Blob> {
  const read = blobReader(blob);
  const elementAt = async (offset: number) => parseElement(await read(offset, 16), 0, offset);

  const ebml = await elementAt(0);
  if (!ebml || ebml.id !== 0x1a45dfa3) return blob;
  const segment = await elementAt(ebml.dataStart + ebml.size);
  if (!segment || segment.id !== ID.segment) return blob;

  let info: Uint8Array | null = null;
  let tracks: Uint8Array<ArrayBuffer> | null = null;
  let videoTrack = 0;
  let lastTime = 0;
  const clusters: Cluster[] = [];

  let offset = segment.dataStart;
  while (offset < blob.size) {
    const el = await elementAt(offset);
    if (!el) break;

    if (el.id === ID.cluster) {
      const cluster: Cluster = { dataStart: el.dataStart, dataEnd: el.dataStart, time: 0, seekable: false };
      let sawVideo = false;
      let at = el.dataStart;
      const limit = el.size < 0 ? blob.size : Math.min(blob.size, el.dataStart + el.size);
      while (at < limit) {
        const child = await elementAt(at);
        if (!child || TOP_LEVEL.has(child.id) || child.size < 0) break;
        const end = child.dataStart + child.size;
        if (end > blob.size) break; // cut off mid-write
        if (child.id === ID.timecode) {
          cluster.time = toNumber(await read(child.dataStart, child.size));
        } else if (child.id === ID.simpleBlock || child.id === ID.blockGroup) {
          // A block group holds the frame in a Block; it is a key frame when it
          // refers to no other frame.
          let dataStart = child.dataStart;
          let refers = false;
          if (child.id === ID.blockGroup) {
            let inner = child.dataStart;
            dataStart = -1;
            while (inner < end) {
              const part = await elementAt(inner);
              if (!part || part.size < 0) break;
              if (part.id === ID.block) dataStart = part.dataStart;
              else if (part.id === ID.referenceBlock) refers = true;
              inner = part.dataStart + part.size;
            }
          }
          const head = dataStart < 0 ? null : await read(dataStart, 12);
          const track = head && readVint(head, 0, false);
          if (head && track) {
            const relative = (((head[track.length] << 8) | head[track.length + 1]) << 16) >> 16;
            lastTime = Math.max(lastTime, cluster.time + relative);
            if (track.value === videoTrack && !sawVideo) {
              sawVideo = true;
              cluster.seekable =
                child.id === ID.simpleBlock ? (head[track.length + 2] & 0x80) !== 0 : !refers;
            }
          }
        }
        at = end;
      }
      cluster.dataEnd = at;
      clusters.push(cluster);
      offset = el.size < 0 ? at : el.dataStart + el.size;
      if (offset <= el.start) break;
      continue;
    }

    if (el.size < 0 || el.dataStart + el.size > blob.size) break;
    if (el.id === ID.info) {
      info = (await read(el.dataStart, el.size)).slice();
    } else if (el.id === ID.tracks) {
      tracks = (await read(el.start, el.dataStart + el.size - el.start)).slice();
      for (const entry of children((await read(el.dataStart, el.size)).slice())) {
        if (entry.id !== ID.trackEntry) continue;
        const fields = children(entry.data);
        const type = fields.find((f) => f.id === ID.trackType);
        const number = fields.find((f) => f.id === ID.trackNumber);
        if (type && number && toNumber(type.data) === 1) videoTrack = toNumber(number.data);
      }
    }
    offset = el.dataStart + el.size;
  }

  const cuable = clusters.filter((c) => c.seekable);
  if (!info || !tracks || !cuable.length) return blob;

  const infoFields = children(info);
  const scale = infoFields.find((f) => f.id === ID.timecodeScale);
  const frame = 33_000_000 / (scale ? toNumber(scale.data) : 1_000_000);
  const length = new Uint8Array(8);
  new DataView(length.buffer).setFloat64(0, lastTime + frame);
  const newInfo = element(
    ID.info,
    ...infoFields.filter((f) => f.id !== ID.duration).map((f) => f.whole),
    element(ID.duration, length),
  );

  const seekHead = (infoAt: number, tracksAt: number, cuesAt: number) =>
    element(
      ID.seekHead,
      ...(
        [
          [ID.info, infoAt],
          [ID.tracks, tracksAt],
          [ID.cues, cuesAt],
        ] as const
      ).map(([id, at]) =>
        element(ID.seek, element(ID.seekId, idBytes(id)), uint(ID.seekPosition, at)),
      ),
    );

  // Positions are counted from the start of the segment's content.
  const infoAt = seekHead(0, 0, 0).length;
  const tracksAt = infoAt + newInfo.length;
  let position = tracksAt + tracks.length;

  const body: BlobPart[] = [];
  const points: Uint8Array[] = [];
  for (const c of clusters) {
    const size = c.dataEnd - c.dataStart;
    const head = new Uint8Array(header(ID.cluster, size));
    if (c.seekable) {
      points.push(
        element(
          ID.cuePoint,
          uint(ID.cueTime, c.time),
          element(ID.cueTrackPositions, uint(ID.cueTrack, videoTrack), uint(ID.cueClusterPosition, position)),
        ),
      );
    }
    body.push(head, blob.slice(c.dataStart, c.dataEnd));
    position += head.length + size;
  }
  const cues = element(ID.cues, ...points);

  return new Blob(
    [
      blob.slice(0, segment.start),
      new Uint8Array(header(ID.segment, position + cues.length)),
      seekHead(infoAt, tracksAt, position),
      newInfo,
      tracks,
      ...body,
      cues,
    ],
    { type: blob.type },
  );
}
