import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { captureInvoice } from "@/lib/capture-invoice";
import { currentIndianMonth, parseReportingMonth } from "@/lib/reporting-period";
import { BillError } from "@/lib/bills";
import { AIUnavailableError } from "@/lib/ai-provider";
import { QuotaExceededError } from "@/lib/entitlements";
import { reportOperationalError } from "@/lib/operational-errors";
import { enforceLimit } from "@/lib/rate-limit";
import { hashToken, matchesSecret } from "@/lib/service-auth";
import { MAX_DOCUMENT_BYTES, readLimitedBody, UploadError } from "@/lib/uploads";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

interface TelegramUpdate {
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number; first_name?: string; last_name?: string };
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string; file_size?: number; width?: number; height?: number }>;
    document?: { file_id: string; mime_type?: string; file_name?: string; file_size?: number };
    media_group_id?: string;
  };
}

export async function POST(req: NextRequest) {
  if (!matchesSecret(req.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!BOT_TOKEN) return NextResponse.json({ error: "Telegram unavailable" }, { status: 503 });
  const limited = await enforceLimit("telegram", "global", 180);
  if (limited) return limited;
  try {
    const bytes = await readLimitedBody(req, 64 * 1024);
    const update: TelegramUpdate = JSON.parse(bytes.toString("utf8"));
    const msg = update.message;
    if (!msg || msg.chat?.type !== "private" || msg.from?.id !== msg.chat.id) return NextResponse.json({ ok: true });

    const chatId = msg.chat.id;
    const chatIdStr = String(chatId);
    const perChatLimit = await enforceLimit("telegram-chat", chatIdStr, 15);
    if (perChatLimit) return perChatLimit;

    // ── Text commands ──────────────────────────────────────────────
    if (msg.text) {
      const text = msg.text.trim();

      if (text === "/start") {
        await sendMessage(chatId,
          `Welcome to Go2GST!\n\n` +
          `Send me any bill photo — I'll extract all GST data and save it automatically.\n\n` +
          `To link your Go2GST account:\n` +
          `1. Open Go2GST app → Settings\n` +
          `2. Copy your Telegram Link Token\n` +
          `3. Send: /link <your-token>\n\n` +
          `Commands:\n` +
          `/link <token> — Connect your account\n` +
          `/report — Monthly GST summary\n` +
          `/itc — ITC claimable\n` +
          `/help — All commands`
        );
        return NextResponse.json({ ok: true });
      }

      if (text === "/help") {
        await sendMessage(chatId,
          `<b>Go2GST Bot Commands</b>\n\n` +
          `<b>Send a photo</b> — Auto-extract & save GST data\n` +
          `<b>Send a PDF/doc</b> — Same as photo\n` +
          `<b>Send multiple photos</b> — All processed together\n\n` +
          `/link &lt;token&gt; — Link your account (get token from Settings)\n` +
          `/report — Monthly expense & ITC summary\n` +
          `/itc — ITC claimable this month\n` +
          `/itr — Your income-tax return summary\n` +
          `/status — Account link status\n` +
          `/help — This menu`
        );
        return NextResponse.json({ ok: true });
      }

      // /link <token>
      if (text.startsWith("/link ")) {
        const token = text.replace("/link ", "").trim();
        const { count } = await db.user.updateMany({
          where: { telegramLinkToken: hashToken(token), telegramLinkExpiresAt: { gt: new Date() } },
          data: { telegramChatId: chatIdStr, telegramLinkToken: null, telegramLinkExpiresAt: null },
        });

        if (!count) {
          await sendMessage(chatId, "Invalid or expired token. Get a fresh one from Go2GST Settings.");
          return NextResponse.json({ ok: true });
        }

        await sendMessage(chatId,
          `<b>Account linked!</b>\n\n` +
          `Your Go2GST account is now connected.\n\n` +
          `Just send me photos of bills and I'll save them automatically.`
        );
        return NextResponse.json({ ok: true });
      }

      if (text === "/status") {
        const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr } });
        if (user) {
          await sendMessage(chatId, `Linked to account: ${escapeHtml(user.name || user.phone)}`);
        } else {
          await sendMessage(chatId, "Not linked. Use /link <token> to connect your account.");
        }
        return NextResponse.json({ ok: true });
      }

      if (text === "/report" || text === "/itc") {
        const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr } });
        if (!user) {
          await sendMessage(chatId, "Please link your account first. Use /link <token>");
          return NextResponse.json({ ok: true });
        }

        const now = new Date();
        const invoiceDate = parseReportingMonth(currentIndianMonth(now))!.invoiceDate;

        const [summary, itcData] = await Promise.all([
          db.transaction.aggregate({
            where: { userId: user.id, transactionDirection: "EXPENSE", invoiceDate },
            _sum: { grandTotal: true, totalTax: true },
            _count: true,
          }),
          db.transaction.aggregate({
            where: { userId: user.id, transactionDirection: "EXPENSE", itcEligible: true, invoiceDate },
            _sum: { totalTax: true },
          }),
        ]);

        const month = now.toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
        const total = Number(summary._sum.grandTotal || 0);
        const gst = Number(summary._sum.totalTax || 0);
        const itc = Number(itcData._sum.totalTax || 0);

        if (text === "/itc") {
          await sendMessage(chatId,
            `<b>ITC Summary — ${month}</b>\n\n` +
            `Bills scanned: ${summary._count}\n` +
            `GST paid: ₹${Math.round(gst).toLocaleString("en-IN")}\n` +
            `Estimated credit in books: <b>₹${Math.round(itc).toLocaleString("en-IN")}</b>\n` +
            `Blocked/ineligible: ₹${Math.round(gst - itc).toLocaleString("en-IN")}`
          );
        } else {
          await sendMessage(chatId,
            `<b>Report — ${month}</b>\n\n` +
            `Bills: ${summary._count}\n` +
            `Total spend: ₹${Math.round(total).toLocaleString("en-IN")}\n` +
            `GST paid: ₹${Math.round(gst).toLocaleString("en-IN")}\n` +
            `Estimated credit in books: <b>₹${Math.round(itc).toLocaleString("en-IN")}</b>`
          );
        }
        return NextResponse.json({ ok: true });
      }

      if (text === "/itr") {
        const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr } });
        if (!user) {
          await sendMessage(chatId, "Please link your account first. Use /link <token>");
          return NextResponse.json({ ok: true });
        }
        const itr = await db.iTRComputation.findFirst({
          where: { userId: user.id },
          orderBy: { assessmentYear: "desc" },
        });
        if (!itr) {
          await sendMessage(chatId, `No ITR computed yet.\n\nOpen Go2GST → ITR to compute your tax for AY ${new Date().getFullYear() + 1 - (new Date().getMonth() < 3 ? 1 : 0)}-…`);
          return NextResponse.json({ ok: true });
        }
        const rec = (itr.recommendedRegime === "old" ? itr.oldRegimeResult : itr.newRegimeResult) as {
          totalWithInterest?: number; balanceDue?: number; refund?: number;
        } | null;
        const balance = Number(rec?.balanceDue || 0);
        await sendMessage(chatId,
          `<b>ITR — AY ${itr.assessmentYear}</b>\n\n` +
          `Regime: <b>${itr.recommendedRegime}</b>\n` +
          `Form: <b>${itr.selectedForm || "TBD"}</b>${itr.presumptiveScheme ? ` (${itr.presumptiveScheme})` : ""}\n` +
          `Total tax: ₹${Number(rec?.totalWithInterest || 0).toLocaleString("en-IN")}\n` +
          (balance > 0 ? `<b>Balance payable: ₹${balance.toLocaleString("en-IN")}</b>` : `<b>Refund: ₹${Number(rec?.refund || 0).toLocaleString("en-IN")}</b>`) +
          `\n\n<a href="${APP_URL}/itr">Open ITR →</a>`
        );
        return NextResponse.json({ ok: true });
      }

      await sendMessage(chatId, "Send me a photo of a bill or invoice to get started.");
      return NextResponse.json({ ok: true });
    }

    // ── Image or Document ──────────────────────────────────────────
    const hasPhoto = msg.photo && msg.photo.length > 0;
    const hasDocument = msg.document && (
      msg.document.mime_type?.startsWith("image/") ||
      msg.document.mime_type === "application/pdf"
    );

    if (!hasPhoto && !hasDocument) {
      await sendMessage(chatId, "Please send a photo or PDF of your bill.");
      return NextResponse.json({ ok: true });
    }

    // Lookup linked user
    const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr }, include: { ownedOrganization: true } });
    if (!user) {
      await sendMessage(chatId,
        "<b>Account not linked.</b>\n\n" +
        "1. Open Go2GST → Settings\n" +
        "2. Copy your Telegram Link Token\n" +
        "3. Send: /link <your-token>"
      );
      return NextResponse.json({ ok: true });
    }

    const attachment = (msg.photo?.at(-1) ?? msg.document)!;
    if ((attachment.file_size ?? 0) > MAX_DOCUMENT_BYTES) {
      await sendMessage(chatId, "The document exceeds the 8 MB upload limit.");
      return NextResponse.json({ ok: true });
    }

    const fileRes = await fetch(`${TELEGRAM_API}/getFile?file_id=${encodeURIComponent(attachment.file_id)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    const fileData = await fileRes.json();
    const filePath = fileData.result?.file_path;
    if (!fileRes.ok || typeof filePath !== "string" || !/^[a-zA-Z0-9_/-]+\.[a-zA-Z0-9]+$/.test(filePath)) {
      await sendMessage(chatId, "Could not download the document. Please try again.");
      return NextResponse.json({ ok: true });
    }

    const imageRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!imageRes.ok) {
      await sendMessage(chatId, "Could not download the document. Please try again.");
      return NextResponse.json({ ok: true });
    }

    let result: Awaited<ReturnType<typeof captureInvoice>>;
    try {
      const limit = await enforceLimit("capture", user.id, 12);
      if (limit) {
        await sendMessage(chatId, "Too many uploads. Please wait a minute and try again.");
        return NextResponse.json({ ok: true });
      }
      const bytes = await readLimitedBody(imageRes, MAX_DOCUMENT_BYTES);
      result = await captureInvoice({ id: user.id, organizationId: user.ownedOrganization?.id ?? null }, bytes);
    } catch (error) {
      if (error instanceof QuotaExceededError) {
        await sendMessage(chatId, error.message);
        return NextResponse.json({ ok: true });
      }
      if (error instanceof AIUnavailableError) {
        await sendMessage(chatId, "Automated extraction is unavailable. Open Go2GST to process the document locally.");
        return NextResponse.json({ ok: true });
      }
      if (!(error instanceof UploadError) && !(error instanceof BillError)) console.error({ event: "telegram_capture_failed" });
      await sendMessage(chatId, error instanceof UploadError || error instanceof BillError ? escapeHtml(error.message) : "Could not process this bill. Please try again.");
      return NextResponse.json({ ok: true });
    }

    const tx = result.transaction;
    const decision = result.pipeline.decision;

    // Build reply
    const sellerName = tx.sellerName || "Unknown Seller";
    const gstin = tx.sellerGstin || "No GSTIN";
    const grandTotal = tx.grandTotal ? `₹${Number(tx.grandTotal).toLocaleString("en-IN")}` : "—";
    const gstAmt = (Number(tx.totalCgst || 0) + Number(tx.totalSgst || 0) + Number(tx.totalIgst || 0));
    const itcStatus = tx.transactionDirection === "INCOME" ? "Sale recorded" : tx.itcEligible
      ? "Estimated credit only. Confirm against GSTR-2B."
      : `No estimated credit${decision?.itc_blocked_reason ? ` (${escapeHtml(decision.itc_blocked_reason)})` : ""}`;
    const invoiceDate = tx.invoiceDate ? new Date(tx.invoiceDate).toLocaleDateString("en-IN") : "—";
    const category = tx.category || "Uncategorized";
    const warnings = result.pipeline?.validation?.warnings || [];

    let reply =
      `<b>Bill Saved!</b>\n\n` +
      `<b>${escapeHtml(sellerName)}</b>\n` +
      `GSTIN: <code>${escapeHtml(gstin)}</code>${tx.sellerGstinValid === false ? " (invalid)" : tx.sellerGstin ? " (valid)" : ""}\n` +
      `Total: ${grandTotal} (GST ₹${Math.round(gstAmt).toLocaleString("en-IN")})\n` +
      `Date: ${invoiceDate}\n` +
      `Category: ${escapeHtml(category)}\n` +
      `${itcStatus}`;

    if (warnings.length > 0) {
      reply += `\n\n${escapeHtml(warnings[0])}${warnings.length > 1 ? ` (+${warnings.length - 1} more)` : ""}`;
    }

    reply += `\n\n<a href="${APP_URL}/bills?direction=${tx.transactionDirection}&amp;year=${tx.invoiceDate?.getUTCFullYear()}&amp;id=${tx.id}">Check record →</a>`;

    await sendMessage(chatId, reply);
    return NextResponse.json({ ok: true });

  } catch (error) {
    if (error instanceof UploadError || error instanceof SyntaxError) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
    await reportOperationalError("telegram_update_failed", { route: "/api/telegram", method: "POST" });
    return NextResponse.json({ error: "Telegram update failed" }, { status: 503 });
  }
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function sendMessage(chatId: number, text: string) {
  await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
}
