/**
 * Shrinks question images that were uploaded before compression was added.
 *
 * The original files stay in Storage, and each changed question keeps its old
 * link in `originalImageUrl`. A finished file is marked "immutable" in its
 * cache header, so running this again only picks up what is left.
 */
import { doc, updateDoc } from "firebase/firestore";
import {
  getDownloadURL,
  getMetadata,
  ref,
  updateMetadata,
  uploadBytes,
} from "firebase/storage";
import { storage } from "../../../config/firebase";
import {
  examQuestionsPublicCol,
  listExamTestsForAdmin,
  listPublicQuestions,
} from "./examApi";
import { compressImage } from "./imageCompression";

const CACHE_CONTROL = "public,max-age=31536000,immutable";
/** Below this size there is nothing worth gaining. */
const SMALL_ENOUGH_BYTES = 120_000;
/** Replace a file only if the new one is at least this much smaller. */
const WORTHWHILE_RATIO = 0.8;
const CONCURRENCY = 3;

type QuestionRef = { testId: string; questionId: string };

export type OptimizeResult = {
  total: number;
  shrunk: number;
  alreadyFine: number;
  failed: number;
  savedBytes: number;
  firstError: string;
};

async function collectImages(): Promise<Map<string, QuestionRef[]>> {
  const images = new Map<string, QuestionRef[]>();
  for (const test of await listExamTestsForAdmin()) {
    for (const question of await listPublicQuestions(test.id)) {
      const url = question.imageUrl;
      // Pasted links to other websites are not ours to change.
      if (!url?.includes("firebasestorage.googleapis.com")) continue;
      // Imported questions share one file, so group them by link.
      const refs = images.get(url) || [];
      refs.push({ testId: test.id, questionId: question.id });
      images.set(url, refs);
    }
  }
  return images;
}

/** Returns the bytes saved, or 0 when the file was already fine. */
async function optimizeImage(
  url: string,
  refs: QuestionRef[],
): Promise<number> {
  const oldRef = ref(storage, url);
  const meta = await getMetadata(oldRef);
  if (meta.cacheControl?.includes("immutable")) return 0;

  if (meta.size > SMALL_ENOUGH_BYTES) {
    const response = await fetch(url, { cache: "reload" });
    if (!response.ok) throw new Error(`Download failed (${response.status})`);
    const blob = await response.blob();
    const original = new File([blob], oldRef.name, { type: blob.type });
    const smaller = await compressImage(original);

    if (smaller.size < original.size * WORTHWHILE_RATIO) {
      const [{ testId, questionId }] = refs;
      const ext = smaller.type === "image/webp" ? "webp" : "jpg";
      const newRef = ref(
        storage,
        `examTests/${testId}/questions/${questionId}/${Date.now()}_optimized.${ext}`,
      );
      await uploadBytes(newRef, smaller, {
        contentType: smaller.type,
        cacheControl: CACHE_CONTROL,
      });
      const newUrl = await getDownloadURL(newRef);
      await Promise.all(
        refs.map((r) =>
          updateDoc(doc(examQuestionsPublicCol(r.testId), r.questionId), {
            imageUrl: newUrl,
            originalImageUrl: url,
          }),
        ),
      );
      return original.size - smaller.size;
    }
  }

  await updateMetadata(oldRef, { cacheControl: CACHE_CONTROL });
  return 0;
}

export async function optimizeQuestionImages(
  onProgress: (done: number, total: number) => void,
): Promise<OptimizeResult> {
  const queue = [...(await collectImages())];
  const result: OptimizeResult = {
    total: queue.length,
    shrunk: 0,
    alreadyFine: 0,
    failed: 0,
    savedBytes: 0,
    firstError: "",
  };
  let done = 0;
  onProgress(done, result.total);

  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        const saved = await optimizeImage(...next);
        if (saved > 0) {
          result.shrunk += 1;
          result.savedBytes += saved;
        } else {
          result.alreadyFine += 1;
        }
      } catch (e) {
        console.error("Could not optimise", next[0], e);
        result.failed += 1;
        result.firstError ||= e instanceof Error ? e.message : String(e);
      }
      onProgress(++done, result.total);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return result;
}
