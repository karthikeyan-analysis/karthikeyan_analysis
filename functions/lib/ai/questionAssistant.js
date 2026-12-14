"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.aiQuestionAssistant = exports.openAiApiKey = void 0;
const admin = __importStar(require("firebase-admin"));
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
/**
 * AI question assistant for the test-creation page.
 *
 * The OpenAI key lives only in Secret Manager (`OPENAI_API_KEY`); the browser
 * never sees it. Only admins (full admins and co-hosts) may call this.
 *
 * Setup:
 *   firebase functions:secrets:set OPENAI_API_KEY
 *   (optional) set OPENAI_MODEL in functions/.env, e.g. OPENAI_MODEL=gpt-4o
 */
exports.openAiApiKey = (0, params_1.defineSecret)("OPENAI_API_KEY");
const openAiModel = (0, params_1.defineString)("OPENAI_MODEL", { default: "gpt-4o" });
const MAX_HISTORY_MESSAGES = 14;
const MAX_MESSAGE_CHARS = 6000;
const MAX_QUESTIONS_PER_REPLY = 20;
const MAX_EXISTING_SNIPPETS = 40;
const RATE_LIMIT_PER_MINUTE = 12;
const RESPONSE_SCHEMA = {
    name: "question_assistant_reply",
    strict: true,
    schema: {
        type: "object",
        additionalProperties: false,
        required: ["reply", "questions"],
        properties: {
            reply: {
                type: "string",
                description: "Short conversational message to the teacher (markdown allowed).",
            },
            questions: {
                type: "array",
                description: "Multiple-choice questions to offer. Empty when the teacher only asked a general question.",
                items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["text", "options", "correctIndex", "explanation", "topic", "difficulty"],
                    properties: {
                        text: { type: "string" },
                        options: {
                            type: "array",
                            items: { type: "string" },
                            description: "Exactly 5 answer options, without A)/B) prefixes.",
                        },
                        correctIndex: { type: "integer", description: "0-based index of the single correct option." },
                        explanation: { type: "string", description: "1-3 sentences on why the answer is correct." },
                        topic: { type: "string" },
                        difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
                    },
                },
            },
        },
    },
};
function buildSystemPrompt(ctx) {
    const lines = [
        "You are an expert exam-question writer embedded in a coaching-institute test builder. You help teachers draft high-quality multiple-choice questions for competitive and academic tests.",
        "",
        "Rules for every question you produce:",
        "- Exactly 5 options, in a plain list with no 'A)' / '1.' prefixes. The portal labels them A to E.",
        "- Exactly one option is unambiguously correct; set correctIndex (0-based) accordingly. Distractors must be plausible, mutually exclusive and similar in length and style. Avoid 'all of the above' and 'none of the above'.",
        "- Double-check every answer before replying (recompute any arithmetic). If you cannot be certain of a fact, do not write that question.",
        "- Write mathematical expressions in plain readable text (e.g. x^2 + 3x, sqrt(16), 3/4), not LaTeX.",
        "- Never repeat or closely paraphrase a question the teacher already has.",
        "- Match the requested difficulty, topic and language. Keep wording concise and exam-appropriate.",
        "- The explanation is 1-3 sentences showing why the correct option is right.",
        "",
        "Reply format: always respond with the JSON object. Put a short, friendly message in `reply` (what you made, or your answer to a general question). Put generated questions in `questions`; leave it empty if the teacher is only asking a general question, wants advice, or you need clarification first.",
        `Produce at most ${MAX_QUESTIONS_PER_REPLY} questions per reply. If the teacher gives no number, produce 5.`,
        "Reply in the language the teacher writes in unless they request another one for the questions.",
    ];
    const ctxLines = [];
    if (ctx.testTitle)
        ctxLines.push(`Test title: ${ctx.testTitle}`);
    if (ctx.subject)
        ctxLines.push(`Subject: ${ctx.subject}`);
    if (ctx.partLabel)
        ctxLines.push(`Target section: ${ctx.partLabel}`);
    if (ctx.difficulty && ctx.difficulty !== "auto")
        ctxLines.push(`Preferred difficulty: ${ctx.difficulty}`);
    if (ctx.language && ctx.language !== "auto")
        ctxLines.push(`Question language: ${ctx.language}`);
    if (ctx.questionCount)
        ctxLines.push(`Default number of questions per request: ${ctx.questionCount}`);
    if (ctxLines.length)
        lines.push("", "Test context:", ...ctxLines);
    if (ctx.existingQuestions?.length) {
        lines.push("", "Questions already in this test (do not duplicate them):", ...ctx.existingQuestions.map((q, i) => `${i + 1}. ${q}`));
    }
    return lines.join("\n");
}
async function assertAdmin(uid) {
    const db = admin.firestore();
    const [userSnap, adminSnap] = await Promise.all([
        db.collection("users").doc(uid).get(),
        db.collection("admins").doc(uid).get(),
    ]);
    const isAdmin = userSnap.data()?.role === "admin" || adminSnap.data()?.role === "admin";
    if (!isAdmin)
        throw new https_1.HttpsError("permission-denied", "Only admins can use the AI assistant.");
}
/** Per-admin throttle so a stuck client or a leaked session cannot run up the OpenAI bill. */
async function enforceRateLimit(uid) {
    const ref = admin.firestore().collection("aiAssistantUsage").doc(uid);
    const now = Date.now();
    await admin.firestore().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const prev = snap.data()?.calls ?? [];
        const recent = prev.filter((t) => now - t < 60000);
        if (recent.length >= RATE_LIMIT_PER_MINUTE) {
            throw new https_1.HttpsError("resource-exhausted", "Too many requests. Wait a few seconds and try again.");
        }
        tx.set(ref, { calls: [...recent, now], updatedAt: new Date(now).toISOString() });
    });
}
function sanitizeMessages(raw) {
    if (!Array.isArray(raw))
        return [];
    const out = [];
    for (const m of raw) {
        const role = m?.role === "assistant" ? "assistant" : m?.role === "user" ? "user" : null;
        const content = typeof m?.content === "string" ? m.content.trim().slice(0, MAX_MESSAGE_CHARS) : "";
        if (role && content)
            out.push({ role, content });
    }
    return out.slice(-MAX_HISTORY_MESSAGES);
}
function sanitizeContext(raw) {
    const str = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
    const count = Number(raw?.questionCount);
    return {
        testTitle: str(raw?.testTitle),
        subject: str(raw?.subject),
        partLabel: str(raw?.partLabel),
        difficulty: str(raw?.difficulty, 20),
        language: str(raw?.language, 40),
        questionCount: Number.isFinite(count) && count >= 1 ? Math.min(Math.floor(count), MAX_QUESTIONS_PER_REPLY) : undefined,
        existingQuestions: Array.isArray(raw?.existingQuestions)
            ? raw.existingQuestions
                .map((q) => (typeof q === "string" ? q.trim().replace(/\s+/g, " ").slice(0, 160) : ""))
                .filter(Boolean)
                .slice(0, MAX_EXISTING_SNIPPETS)
            : undefined,
    };
}
/** Drops anything malformed so the editor only ever receives well-formed 5-option questions. */
function cleanQuestions(raw) {
    if (!Array.isArray(raw))
        return [];
    const out = [];
    for (const q of raw) {
        const text = typeof q?.text === "string" ? q.text.trim() : "";
        const options = Array.isArray(q?.options)
            ? q.options.map((o) => (typeof o === "string" ? o.trim() : "")).filter(Boolean)
            : [];
        const correctIndex = Number(q?.correctIndex);
        if (!text || options.length !== 5)
            continue;
        if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 4)
            continue;
        if (new Set(options.map((o) => o.toLowerCase())).size !== 5)
            continue;
        out.push({
            text,
            options,
            correctIndex,
            explanation: typeof q?.explanation === "string" ? q.explanation.trim() : "",
            topic: typeof q?.topic === "string" ? q.topic.trim() : "",
            difficulty: ["easy", "medium", "hard"].includes(q?.difficulty) ? q.difficulty : "medium",
        });
    }
    return out.slice(0, MAX_QUESTIONS_PER_REPLY);
}
exports.aiQuestionAssistant = (0, https_1.onCall)({ cors: true, secrets: [exports.openAiApiKey], timeoutSeconds: 120, memory: "256MiB", maxInstances: 5 }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError("unauthenticated", "Login required.");
    await assertAdmin(request.auth.uid);
    const messages = sanitizeMessages(request.data?.messages);
    if (!messages.length || messages[messages.length - 1].role !== "user") {
        throw new https_1.HttpsError("invalid-argument", "Send a message to the assistant.");
    }
    const ctx = sanitizeContext(request.data?.context);
    await enforceRateLimit(request.auth.uid);
    const apiKey = exports.openAiApiKey.value().trim();
    if (!apiKey)
        throw new https_1.HttpsError("failed-precondition", "AI assistant is not configured (missing OPENAI_API_KEY).");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 100000);
    let res;
    try {
        res = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            signal: controller.signal,
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify({
                model: openAiModel.value() || "gpt-4o",
                temperature: 0.7,
                messages: [{ role: "system", content: buildSystemPrompt(ctx) }, ...messages],
                response_format: { type: "json_schema", json_schema: RESPONSE_SCHEMA },
            }),
        });
    }
    catch (err) {
        if (err?.name === "AbortError")
            throw new https_1.HttpsError("deadline-exceeded", "The AI took too long. Try fewer questions.");
        console.error("[aiQuestionAssistant] network error", err);
        throw new https_1.HttpsError("unavailable", "Could not reach the AI service. Try again.");
    }
    finally {
        clearTimeout(timer);
    }
    if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.error(`[aiQuestionAssistant] OpenAI ${res.status}: ${detail.slice(0, 500)}`);
        if (res.status === 401)
            throw new https_1.HttpsError("failed-precondition", "The OpenAI API key is invalid.");
        if (res.status === 429)
            throw new https_1.HttpsError("resource-exhausted", "The AI service is busy or out of quota. Try again shortly.");
        throw new https_1.HttpsError("internal", "The AI service returned an error. Try again.");
    }
    const body = await res.json();
    const choice = body?.choices?.[0];
    if (choice?.message?.refusal) {
        return { reply: String(choice.message.refusal), questions: [] };
    }
    let parsed;
    try {
        parsed = JSON.parse(choice?.message?.content ?? "{}");
    }
    catch {
        throw new https_1.HttpsError("internal", "The AI sent an unreadable answer. Try again.");
    }
    const questions = cleanQuestions(parsed?.questions);
    const dropped = Array.isArray(parsed?.questions) ? parsed.questions.length - questions.length : 0;
    let reply = typeof parsed?.reply === "string" ? parsed.reply.trim() : "";
    if (dropped > 0) {
        reply += `${reply ? "\n\n" : ""}_${dropped} draft question${dropped === 1 ? " was" : "s were"} discarded for formatting problems. Ask me to generate more if you need them._`;
    }
    return { reply: reply || "Here you go.", questions };
});
