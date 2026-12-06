import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { AIUnavailableError, completeForAccount, TEXT_MODEL } from "@/lib/ai-provider";
import { QuotaExceededError } from "@/lib/entitlements";
import { reportOperationalError } from "@/lib/operational-errors";
import { enforceLimit } from "@/lib/rate-limit";
import { isOnTopic, OFF_TOPIC_REPLY, retrieve, systemPrompt, userContext } from "@/lib/tax-assistant";
import { readLimitedBody, uploadErrorResponse } from "@/lib/uploads";

type ChatMessage = { role: "user" | "assistant"; content: string };

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object" || !("role" in value) || !("content" in value)) return false;
  return (value.role === "user" || value.role === "assistant") && typeof value.content === "string" && value.content.length <= 4000;
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { user } = auth;

  const limited = await enforceLimit("chat", user.id, 10);
  if (limited) return limited;
  let body;
  try {
    const raw = await readLimitedBody(req, 48 * 1024);
    body = JSON.parse(raw.toString("utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    return uploadErrorResponse(error);
  }
  const { message, history, page } = body ?? {};
  if (typeof message !== "string" || !message.trim() || message.length > 4000) {
    return NextResponse.json({ error: "Enter a message of at most 4,000 characters" }, { status: 400 });
  }
  const context: ChatMessage[] = Array.isArray(history) ? history.slice(-8).filter(isChatMessage) : [];

  // Off-topic questions are answered without calling the model or using quota.
  if (!isOnTopic(message, context)) return NextResponse.json({ reply: OFF_TOPIC_REPLY, sources: [], offTopic: true });

  // Retrieve on the question plus the previous user turn so follow-ups keep their subject.
  const previous = [...context].reverse().find((m) => m.role === "user")?.content ?? "";
  const sources = retrieve(`${message} ${previous}`).map(({ entry }) => entry);
  const where = typeof page === "string" && /^\/[\w\-/]*$/.test(page) ? `\nThe user is on the Go2GST page ${page}.` : "";

  try {
    const reply = await completeForAccount(user.id, {
      model: TEXT_MODEL,
      messages: [
        { role: "system", content: systemPrompt(sources, (await userContext(user.id, message)) + where, user.name) },
        ...context,
        { role: "user", content: message },
      ],
      temperature: 0.2,
      maxTokens: 900,
    });
    return NextResponse.json({
      reply: reply.trim(),
      sources: sources.map(({ id, title, href }, i) => ({ n: i + 1, id, title, href: href ?? null })),
    });
  } catch (error) {
    if (error instanceof QuotaExceededError) return NextResponse.json({ error: "You have used this month's AI answers. Upgrade in Plan and usage for more." }, { status: 429 });
    await reportOperationalError("ai_chat_failed", { route: "/api/chat", method: "POST", userId: user.id });
    if (error instanceof AIUnavailableError) {
      // Still useful without the model: point to the matching guidance.
      return NextResponse.json({
        reply: sources.length
          ? `The AI service is unavailable right now. Here is the most relevant guidance:\n\n${sources[0].title}: ${sources[0].body}`
          : "The AI service is unavailable right now. Try again in a few minutes.",
        sources: sources.slice(0, 1).map(({ id, title, href }) => ({ n: 1, id, title, href: href ?? null })),
        degraded: true,
      });
    }
    return NextResponse.json({ error: "The assistant could not answer. Try again." }, { status: 503 });
  }
}
