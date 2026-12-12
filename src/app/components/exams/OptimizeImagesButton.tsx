import { useState } from "react";
import { Loader2, Zap } from "lucide-react";
import { Button } from "../ui/button";
import { optimizeQuestionImages } from "../../features/exams/optimizeQuestionImages";

/** Admin action: shrink question images uploaded before compression existed. */
export function OptimizeImagesButton() {
  const [progress, setProgress] = useState("");
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState("");

  const run = async () => {
    if (
      !window.confirm(
        "Compress the images of all existing questions?\n\nDo this when no test is running, and keep this page open until it finishes. The original files are kept.",
      )
    )
      return;

    setRunning(true);
    setSummary("");
    setProgress("Finding images…");
    const warnBeforeLeaving = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warnBeforeLeaving);
    try {
      const r = await optimizeQuestionImages((done, total) =>
        setProgress(`Checking image ${done} of ${total}…`),
      );
      const savedMb = (r.savedBytes / 1024 / 1024).toFixed(1);
      setSummary(
        `Done. ${r.total} images: ${r.shrunk} made smaller (${savedMb} MB saved), ${r.alreadyFine} already fine, ${r.failed} failed.` +
          (r.failed ? ` First error: ${r.firstError}` : ""),
      );
    } catch (e) {
      console.error(e);
      setSummary(
        `Stopped: ${e instanceof Error ? e.message : "could not read the tests."}`,
      );
    } finally {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      setRunning(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => void run()} disabled={running}>
        {running ? (
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
        ) : (
          <Zap className="w-4 h-4 mr-2" />
        )}
        {running ? progress : "Speed up old question images"}
      </Button>
      {summary && (
        <p className="basis-full text-sm text-slate-600" role="status">
          {summary}
        </p>
      )}
    </>
  );
}
