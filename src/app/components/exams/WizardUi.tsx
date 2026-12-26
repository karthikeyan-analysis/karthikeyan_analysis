/** Layout pieces shared by the "Create New Test" steps, as drawn in the client's mock-ups. */
import type { ComponentType, ReactNode } from "react";
import { cn } from "../ui/utils";
import ExamWizardStepper, { type WizardStep } from "./ExamWizardStepper";

export function WizardPage({
  current,
  testId,
  published,
  children,
}: {
  current: WizardStep;
  testId?: string;
  published?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-8">
      <h1 className="text-xl font-extrabold text-ka-ink">{published ? "Edit Test" : "Create New Test"}</h1>
      <ExamWizardStepper current={current} testId={testId} stacked />
      {children}
    </div>
  );
}

export function WizardSection({
  title,
  icon: Icon,
  children,
  className,
}: {
  title: string;
  icon?: ComponentType<{ className?: string }>;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#E1DCF5] bg-white shadow-sm">
      <h2 className="flex items-center gap-2 bg-ka-lav px-4 py-2.5 text-base font-bold text-ka-ink">
        {Icon && <Icon className="h-5 w-5 text-ka-purple" />}
        {title}
      </h2>
      <div className={cn("space-y-4 p-4", className)}>{children}</div>
    </section>
  );
}

export function WizardLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <span className="mb-1 block text-[13px] font-bold text-ka-ink">
      {children}
      {required && <span className="ml-1 text-red-600">*</span>}
    </span>
  );
}

/** The two large buttons at the bottom of a step (outline on the left, purple on the right). */
export function WizardFooter({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {left}
      <div className="flex flex-wrap gap-3">{right}</div>
    </div>
  );
}
