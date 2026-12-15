import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../ui/utils";

type ExamQuestionImageFrameProps = {
  src: string;
  alt: string;
  questionNo?: number;
  className?: string;
  /** `viewport` caps height (admin previews). `full` shows the entire pasted screenshot. */
  display?: "viewport" | "full";
  /** Click the figure to open it enlarged; the mouse wheel zooms. */
  zoomable?: boolean;
};

/**
 * Frame for pasted question screenshots.
 * Use `display="full"` in the live exam so students can scroll the complete figure.
 */
export function ExamQuestionImageFrame(props: ExamQuestionImageFrameProps) {
  // Keyed by src so the previous question's figure is never shown.
  return <Frame key={props.src} {...props} />;
}

function Frame({
  src,
  alt,
  questionNo,
  className,
  display = "viewport",
  zoomable = false,
}: ExamQuestionImageFrameProps) {
  const isFull = display === "full";
  const [zoomOpen, setZoomOpen] = useState(false);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoomOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomOpen]);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);

  return (
    <div
      className={cn(
        "rounded-xl border-2 border-slate-200 bg-white shadow-sm",
        isFull ? "overflow-visible" : "overflow-hidden",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-gradient-to-r from-slate-100 to-slate-50">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
          Question figure
        </span>
        {questionNo != null ? (
          <span className="text-[11px] font-medium text-slate-500 tabular-nums">
            Q{questionNo}
          </span>
        ) : null}
      </div>
      <div
        className={cn(
          "relative flex items-center justify-center bg-slate-50",
          isFull
            ? "p-2 sm:p-3"
            : "p-2 sm:p-3 h-[min(32vh,200px)] sm:h-[min(34vh,260px)] md:h-[min(36vh,300px)] lg:h-[min(38vh,320px)]",
        )}
      >
        {status === "loading" && (
          <div
            className={cn(
              "flex items-center justify-center gap-2 text-sm text-slate-500",
              isFull && "w-full h-56",
            )}
            role="status"
          >
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading figure…
          </div>
        )}
        {status === "error" && (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-sm text-red-600">
            Could not load the figure.
            <button
              type="button"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
              onClick={() => {
                setStatus("loading");
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}
        <img
          key={attempt}
          src={src}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          ref={(img) => {
            // Already cached: skip the loader entirely.
            if (img?.complete && img.naturalWidth) setStatus("loaded");
          }}
          alt={alt}
          className={cn(
            "select-none object-contain object-center",
            status !== "loaded" && "absolute w-0 h-0 opacity-0",
            isFull
              ? "w-full h-auto max-w-full"
              : "max-h-full max-w-full h-auto w-auto",
            zoomable && "cursor-zoom-in",
          )}
          loading="eager"
          decoding="async"
          draggable={false}
          onClick={
            zoomable
              ? () => {
                  setScale(1);
                  setZoomOpen(true);
                }
              : undefined
          }
        />
      </div>
      {zoomable && zoomOpen ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-auto bg-black/80 p-4"
          role="dialog"
          aria-label="Enlarged question figure"
          onClick={() => setZoomOpen(false)}
          onWheel={(e) =>
            setScale((s) =>
              Math.min(4, Math.max(0.5, s + (e.deltaY < 0 ? 0.15 : -0.15))),
            )
          }
        >
          <img
            src={src}
            alt={alt}
            draggable={false}
            onClick={(e) => e.stopPropagation()}
            style={{ width: `${scale * 100}%`, maxWidth: "none" }}
            className="m-auto h-auto select-none bg-white"
          />
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 rounded bg-black/70 px-3 py-1 text-xs text-white">
            Scroll the mouse wheel to zoom · click outside or press Esc to close
          </div>
        </div>
      ) : null}
    </div>
  );
}
