import { useNavigate } from "react-router";
import { Check } from "lucide-react";
import { cn } from "../ui/utils";

export type WizardStep = 1 | 2 | 3 | 4;

const STEPS: { n: WizardStep; label: string; path: (id: string) => string }[] = [
  { n: 1, label: "Basics", path: (id) => `/admin/tests/${id}/settings?step=basics` },
  { n: 2, label: "Questions", path: (id) => `/admin/tests/${id}/questions` },
  { n: 3, label: "Settings", path: (id) => `/admin/tests/${id}/settings?step=settings` },
  { n: 4, label: "Review & Publish", path: (id) => `/admin/tests/${id}/publish` },
];

/**
 * The 4-step "Create New Test" progress bar: Basics → Questions → Settings →
 * Review & Publish. Steps are clickable once the test exists (`testId`).
 */
export default function ExamWizardStepper({
  current,
  testId,
  stacked = false,
}: {
  current: WizardStep;
  testId?: string;
  /** Label under each circle, no card (steps 1, 3 and 4 of the mock-ups). */
  stacked?: boolean;
}) {
  const navigate = useNavigate();
  if (stacked) {
    return (
      <ol className="flex items-start">
        {STEPS.map((step, i) => {
          const done = step.n < current;
          const active = step.n === current;
          return (
            <li key={step.n} className="relative flex flex-1 flex-col items-center">
              {i > 0 && (
                <span
                  className={cn(
                    "absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2",
                    step.n <= current ? (active ? "bg-ka-purple" : "bg-green-600") : "bg-slate-300",
                  )}
                />
              )}
              <button
                type="button"
                disabled={!testId || active}
                onClick={() => testId && navigate(step.path(testId))}
                aria-current={active ? "step" : undefined}
                className="relative z-10 flex flex-col items-center gap-1 enabled:cursor-pointer"
              >
                <span
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-bold",
                    done && "border-green-600 bg-green-600 text-white",
                    active && "border-ka-purple bg-ka-purple text-white",
                    !done && !active && "border-slate-300 bg-white text-slate-600",
                  )}
                >
                  {done ? <Check className="h-5 w-5" strokeWidth={3} /> : step.n}
                </span>
                <span className={cn("text-[13px] font-semibold", active ? "text-ka-purple" : "text-ka-ink")}>
                  {step.n === 4 ? "Review" : step.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    );
  }
  return (
    <ol className="flex items-center gap-0 rounded-xl border border-[#E6E2F6] bg-white px-4 py-3 shadow-sm">
      {STEPS.map((step, i) => {
        const done = step.n < current;
        const active = step.n === current;
        const clickable = Boolean(testId) && !active;
        return (
          <li key={step.n} className="flex flex-1 items-center last:flex-none">
            <button
              type="button"
              disabled={!clickable}
              onClick={() => testId && navigate(step.path(testId))}
              className={cn(
                "flex items-center gap-2 text-left",
                clickable ? "cursor-pointer" : "cursor-default",
              )}
              aria-current={active ? "step" : undefined}
            >
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold",
                  done && "border-emerald-500 bg-emerald-500 text-white",
                  active && "border-ka-purple bg-ka-purple text-white",
                  !done && !active && "border-slate-300 bg-white text-slate-500",
                )}
              >
                {done ? <Check className="h-4 w-4" /> : step.n}
              </span>
              <span
                className={cn(
                  "hidden text-sm font-semibold sm:inline",
                  active ? "text-ka-purple" : done ? "text-emerald-700" : "text-slate-500",
                )}
              >
                {step.n}. {step.label}
              </span>
            </button>
            {i < STEPS.length - 1 && (
              <span
                className={cn(
                  "mx-3 h-0.5 flex-1 rounded",
                  step.n < current ? "bg-emerald-400" : "bg-slate-200",
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
