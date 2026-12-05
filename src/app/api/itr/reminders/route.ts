import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeAdvanceTax } from "@/lib/itr";
import { matchesSecret } from "@/lib/service-auth";

/**
 * GET /api/itr/reminders — advance-tax reminder cron.
 *
 * Intended to be hit by a scheduler (Vercel Cron / GitHub Action) daily. For
 * every ITR computation with reminders enabled and a linked Telegram chat, it
 * checks whether an advance-tax installment falls due within the window and, if
 * so, sends a reminder — de-duplicated via `lastReminderAt`.
 *
 * Set CRON_SECRET and send it in the Authorization bearer header.
 */

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const WINDOW_DAYS = 7; // remind within 7 days of an installment due date

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!matchesSecret(req.headers.get("authorization"), secret ? `Bearer ${secret}` : undefined)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!BOT_TOKEN) return NextResponse.json({ error: "Reminders unavailable" }, { status: 503 });

  const now = new Date();
  const computations = await db.iTRComputation.findMany({
    where: { remindersEnabled: true },
    include: { user: { select: { telegramChatId: true, name: true } } },
  });

  let sent = 0;
  const results: { ay: string; sent: boolean; reason?: string }[] = [];

  for (const c of computations) {
    const chatId = c.user.telegramChatId;
    if (!chatId) {
      results.push({ ay: c.assessmentYear, sent: false, reason: "no telegram" });
      continue;
    }

    // Recompute the schedule fresh against `now` (liability persisted at compute time).
    const rec = (c.recommendedRegime === "old" ? c.oldRegimeResult : c.newRegimeResult) as { totalTaxLiability?: number } | null;
    const liability = Number(rec?.totalTaxLiability || 0);
    if (liability <= 0) {
      results.push({ ay: c.assessmentYear, sent: false, reason: "no liability" });
      continue;
    }

    const schedule = computeAdvanceTax(liability, c.assessmentYear, {
      presumptive: !!c.presumptiveScheme,
      asOf: now,
    });
    if (!schedule.nextDue) {
      results.push({ ay: c.assessmentYear, sent: false, reason: "nothing due" });
      continue;
    }

    // Is the next installment within the reminder window?
    const dueDate = parseDueLabel(schedule.nextDue.dueDateLabel);
    if (!dueDate) continue;
    const daysUntil = Math.ceil((dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    if (daysUntil < 0 || daysUntil > WINDOW_DAYS) {
      results.push({ ay: c.assessmentYear, sent: false, reason: `due in ${daysUntil}d` });
      continue;
    }

    // De-dup: don't resend within the same window.
    if (c.lastReminderAt && (now.getTime() - c.lastReminderAt.getTime()) < WINDOW_DAYS * 24 * 60 * 60 * 1000) {
      results.push({ ay: c.assessmentYear, sent: false, reason: "already reminded" });
      continue;
    }

    const msg =
      `⏰ <b>Advance Tax Reminder — AY ${c.assessmentYear}</b>\n\n` +
      `Installment <b>${schedule.nextDue.label}</b> is due on <b>${schedule.nextDue.dueDateLabel}</b> (${daysUntil} day${daysUntil === 1 ? "" : "s"} left).\n\n` +
      `Amount to pay: <b>₹${Math.round(schedule.nextDue.amount).toLocaleString("en-IN")}</b>\n\n` +
      `Pay via e-Pay Tax on the income-tax portal (minor head: <i>Advance Tax (100)</i>). ` +
      `Paying on time avoids interest u/s 234C.`;

    await sendMessage(chatId, msg);
    await db.iTRComputation.update({ where: { id: c.id }, data: { lastReminderAt: now } });
    sent++;
    results.push({ ay: c.assessmentYear, sent: true });
  }

  return NextResponse.json({ processed: computations.length, sent, results });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function parseDueLabel(label: string): Date | null {
  // "15 Jun 2025"
  const [dd, mon, yyyy] = label.split(" ");
  const m = MONTHS.indexOf(mon);
  if (m < 0) return null;
  return new Date(Number(yyyy), m, Number(dd), 23, 59, 59);
}

async function sendMessage(chatId: string, text: string) {
  if (!BOT_TOKEN) return;
  await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
}
