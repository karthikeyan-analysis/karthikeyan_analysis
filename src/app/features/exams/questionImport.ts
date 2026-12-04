/** Pure planning logic for copying questions between tests. No I/O. */
import { normalizeQuestionMarks, type QuestionMarkOption } from "./examMarks";
import type { ExamPart, ExamQuestionPrivate, ExamQuestionPublic } from "./types";

/** Identifies a question across copies: a copy of a copy keeps the first key. */
export function questionOriginKey(
  testId: string,
  question: Pick<ExamQuestionPublic, "id" | "originKey">,
): string {
  return question.originKey || `${testId}/${question.id}`;
}

export interface ImportCandidate {
  sourceTestId: string;
  question: ExamQuestionPublic;
  /** Absent when the source question has no answer key. */
  answerKey?: ExamQuestionPrivate;
}

export interface PlannedQuestion {
  publicData: Omit<ExamQuestionPublic, "id">;
  privateData?: Omit<ExamQuestionPrivate, "id">;
}

export interface QuestionImportPlan {
  /** New questions to create in the target test. */
  created: PlannedQuestion[];
  /** Existing target questions whose numbering changes. */
  renumbered: { id: string; questionNo: number; partQuestionNo?: number }[];
  /** Every target question after the import, for syncing totals. */
  allQuestions: Pick<ExamQuestionPublic, "partId" | "marks">[];
  /** Candidates left out because the target already has that question. */
  skipped: number;
}

export function planQuestionImport(params: {
  targetTestId: string;
  /** Target questions, already in display order. */
  existing: ExamQuestionPublic[];
  candidates: ImportCandidate[];
  /** Pass only for multi-part target tests. */
  parts?: ExamPart[];
  /** Part that receives the copies (multi-part target tests). */
  partId?: string;
  defaultMarks?: QuestionMarkOption;
}): QuestionImportPlan {
  const { targetTestId, existing, candidates, parts, partId, defaultMarks } = params;
  const taken = new Set(existing.map((q) => questionOriginKey(targetTestId, q)));
  let skipped = 0;

  type Entry = {
    existing?: ExamQuestionPublic;
    copy?: PlannedQuestion;
    partId?: string;
    marks: number;
  };

  const entries: Entry[] = existing.map((q) => ({
    existing: q,
    partId: q.partId,
    marks: q.marks || 0,
  }));

  for (const { sourceTestId, question, answerKey } of candidates) {
    const originKey = questionOriginKey(sourceTestId, question);
    if (taken.has(originKey)) {
      skipped += 1;
      continue;
    }
    taken.add(originKey);

    // Position and part belong to the source test, so they are not copied.
    const {
      id: _id,
      questionNo: _questionNo,
      partId: _partId,
      partQuestionNo: _partQuestionNo,
      ...content
    } = question;
    const marks = normalizeQuestionMarks(content.marks, defaultMarks);

    let privateData: PlannedQuestion["privateData"];
    if (answerKey) {
      const { id: _keyId, ...keyData } = answerKey;
      privateData = keyData;
    }

    entries.push({
      copy: {
        publicData: {
          ...content,
          options: [...(content.options || [])],
          marks,
          originKey,
          questionNo: 0, // assigned below
          ...(parts?.length && partId ? { partId } : {}),
        },
        privateData,
      },
      partId: parts?.length ? partId : undefined,
      marks,
    });
  }

  // Same ordering as "Save All": grouped by part, unassigned questions last.
  if (parts?.length) {
    const rank = new Map(
      [...parts].sort((a, b) => a.order - b.order).map((p, i) => [p.id, i]),
    );
    const rankOf = (e: Entry) => rank.get(e.partId || "") ?? parts.length;
    entries.sort((a, b) => rankOf(a) - rankOf(b)); // stable
  }

  const created: PlannedQuestion[] = [];
  const renumbered: QuestionImportPlan["renumbered"] = [];
  const partCounters: Record<string, number> = {};

  entries.forEach((entry, index) => {
    const questionNo = index + 1;
    let partQuestionNo: number | undefined;
    if (parts?.length && entry.partId) {
      partCounters[entry.partId] = (partCounters[entry.partId] || 0) + 1;
      partQuestionNo = partCounters[entry.partId];
    }
    const numbering = {
      questionNo,
      ...(partQuestionNo != null ? { partQuestionNo } : {}),
    };

    if (entry.copy) {
      Object.assign(entry.copy.publicData, numbering);
      created.push(entry.copy);
    } else if (
      entry.existing &&
      (entry.existing.questionNo !== questionNo ||
        (partQuestionNo != null && entry.existing.partQuestionNo !== partQuestionNo))
    ) {
      renumbered.push({ id: entry.existing.id, ...numbering });
    }
  });

  return {
    created,
    renumbered,
    allQuestions: entries.map(({ partId: p, marks }) => ({ partId: p, marks })),
    skipped,
  };
}
