import { httpsCallable } from "firebase/functions";
import { functions } from "../../../config/firebase";

export type AiDifficulty = "auto" | "easy" | "medium" | "hard";

export interface AiSuggestedQuestion {
  text: string;
  /** Always 5 options (A–E). */
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiAssistantContext {
  testTitle?: string;
  subject?: string;
  partLabel?: string;
  difficulty?: AiDifficulty;
  language?: string;
  questionCount?: number;
  existingQuestions?: string[];
}

export interface AiAssistantReply {
  reply: string;
  questions: AiSuggestedQuestion[];
}

export async function askQuestionAssistant(params: {
  messages: AiChatMessage[];
  context: AiAssistantContext;
}): Promise<AiAssistantReply> {
  const call = httpsCallable<typeof params, AiAssistantReply>(functions, "aiQuestionAssistant", {
    timeout: 130_000,
  });
  try {
    const { data } = await call(params);
    return { reply: data.reply || "", questions: Array.isArray(data.questions) ? data.questions : [] };
  } catch (e: any) {
    const code = String(e?.code || "");
    if (code === "functions/not-found" || code === "functions/unimplemented") {
      throw new Error("The AI assistant is not deployed yet. Deploy the aiQuestionAssistant function first.");
    }
    if (code === "functions/failed-precondition" || code === "functions/permission-denied" ||
        code === "functions/resource-exhausted" || code === "functions/deadline-exceeded" ||
        code === "functions/unavailable") {
      throw new Error(e?.message || "The AI assistant is unavailable.");
    }
    throw new Error(e?.message && e.message !== "internal" ? e.message : "Something went wrong. Please try again.");
  }
}
