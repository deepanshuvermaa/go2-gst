import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

interface TelegramUpdate {
  message?: {
    message_id: number;
    chat: { id: number };
    from?: { id: number; first_name?: string; last_name?: string };
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string; file_size?: number; width?: number; height?: number }>;
    document?: { file_id: string; mime_type?: string; file_name?: string };
    media_group_id?: string;
  };
}

// In-memory deduplication for media groups (resets on cold start, fine for serverless)
const mediaGroupSeen = new Map<string, number>(); // groupId -> timestamp

export async function POST(req: NextRequest) {
  try {
    const update: TelegramUpdate = await req.json();
    const msg = update.message;
    if (!msg) return NextResponse.json({ ok: true });

    const chatId = msg.chat.id;
    const chatIdStr = String(chatId);

    // ── Text commands ──────────────────────────────────────────────
    if (msg.text) {
      const text = msg.text.trim();

      if (text === "/start") {
        await sendMessage(chatId,
          `👋 Welcome to Go2GST!\n\n` +
          `📸 Send me any bill photo — I'll extract all GST data and save it automatically.\n\n` +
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
          `📋 <b>Go2GST Bot Commands</b>\n\n` +
          `📸 <b>Send a photo</b> — Auto-extract & save GST data\n` +
          `📎 <b>Send a PDF/doc</b> — Same as photo\n` +
          `🖼 <b>Send multiple photos</b> — All processed together\n\n` +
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
        const user = await db.user.findUnique({ where: { telegramLinkToken: token } });

        if (!user) {
          await sendMessage(chatId, "❌ Invalid or expired token. Get a fresh one from Go2GST Settings.");
          return NextResponse.json({ ok: true });
        }

        await db.user.update({
          where: { id: user.id },
          data: { telegramChatId: chatIdStr, telegramLinkToken: null },
        });

        await sendMessage(chatId,
          `✅ <b>Account linked!</b>\n\n` +
          `Hi ${user.name || "there"}! Your Go2GST account is now connected.\n\n` +
          `Just send me photos of bills and I'll save them automatically. 📸`
        );
        return NextResponse.json({ ok: true });
      }

      if (text === "/status") {
        const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr } });
        if (user) {
          await sendMessage(chatId, `✅ Linked to account: ${user.name || user.phone}`);
        } else {
          await sendMessage(chatId, "❌ Not linked. Use /link <token> to connect your account.");
        }
        return NextResponse.json({ ok: true });
      }

      if (text === "/report" || text === "/itc") {
        const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr } });
        if (!user) {
          await sendMessage(chatId, "⚠️ Please link your account first. Use /link <token>");
          return NextResponse.json({ ok: true });
        }

        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

        const [summary, itcData] = await Promise.all([
          db.transaction.aggregate({
            where: { userId: user.id, invoiceDate: { gte: monthStart, lte: monthEnd } },
            _sum: { grandTotal: true, totalTax: true },
            _count: true,
          }),
          db.transaction.aggregate({
            where: { userId: user.id, itcEligible: true, invoiceDate: { gte: monthStart, lte: monthEnd } },
            _sum: { totalTax: true },
          }),
        ]);

        const month = now.toLocaleString("en-IN", { month: "long", year: "numeric" });
        const total = Number(summary._sum.grandTotal || 0);
        const gst = Number(summary._sum.totalTax || 0);
        const itc = Number(itcData._sum.totalTax || 0);

        if (text === "/itc") {
          await sendMessage(chatId,
            `💰 <b>ITC Summary — ${month}</b>\n\n` +
            `Bills scanned: ${summary._count}\n` +
            `GST paid: ₹${Math.round(gst).toLocaleString("en-IN")}\n` +
            `ITC claimable: <b>₹${Math.round(itc).toLocaleString("en-IN")}</b>\n` +
            `Blocked/ineligible: ₹${Math.round(gst - itc).toLocaleString("en-IN")}`
          );
        } else {
          await sendMessage(chatId,
            `📊 <b>Report — ${month}</b>\n\n` +
            `Bills: ${summary._count}\n` +
            `Total spend: ₹${Math.round(total).toLocaleString("en-IN")}\n` +
            `GST paid: ₹${Math.round(gst).toLocaleString("en-IN")}\n` +
            `ITC claimable: <b>₹${Math.round(itc).toLocaleString("en-IN")}</b>`
          );
        }
        return NextResponse.json({ ok: true });
      }

      if (text === "/itr") {
        const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr } });
        if (!user) {
          await sendMessage(chatId, "⚠️ Please link your account first. Use /link <token>");
          return NextResponse.json({ ok: true });
        }
        const itr = await db.iTRComputation.findFirst({
          where: { userId: user.id },
          orderBy: { assessmentYear: "desc" },
        });
        if (!itr) {
          await sendMessage(chatId, `📄 No ITR computed yet.\n\nOpen Go2GST → ITR to compute your tax for AY ${new Date().getFullYear() + 1 - (new Date().getMonth() < 3 ? 1 : 0)}-…`);
          return NextResponse.json({ ok: true });
        }
        const rec = (itr.recommendedRegime === "old" ? itr.oldRegimeResult : itr.newRegimeResult) as {
          totalWithInterest?: number; balanceDue?: number; refund?: number;
        } | null;
        const balance = Number(rec?.balanceDue || 0);
        await sendMessage(chatId,
          `📄 <b>ITR — AY ${itr.assessmentYear}</b>\n\n` +
          `Regime: <b>${itr.recommendedRegime}</b>\n` +
          `Form: <b>${itr.selectedForm || "TBD"}</b>${itr.presumptiveScheme ? ` (${itr.presumptiveScheme})` : ""}\n` +
          `Total tax: ₹${Number(rec?.totalWithInterest || 0).toLocaleString("en-IN")}\n` +
          (balance > 0 ? `<b>Balance payable: ₹${balance.toLocaleString("en-IN")}</b>` : `<b>Refund: ₹${Number(rec?.refund || 0).toLocaleString("en-IN")}</b>`) +
          `\n\n<a href="${APP_URL}/itr">Open ITR →</a>`
        );
        return NextResponse.json({ ok: true });
      }

      await sendMessage(chatId, "📸 Send me a photo of a bill or invoice to get started.");
      return NextResponse.json({ ok: true });
    }

    // ── Image or Document ──────────────────────────────────────────
    const hasPhoto = msg.photo && msg.photo.length > 0;
    const hasDocument = msg.document && (
      msg.document.mime_type?.startsWith("image/") ||
      msg.document.mime_type === "application/pdf"
    );

    if (!hasPhoto && !hasDocument) {
      await sendMessage(chatId, "📸 Please send a photo or PDF of your bill.");
      return NextResponse.json({ ok: true });
    }

    // Lookup linked user
    const user = await db.user.findUnique({ where: { telegramChatId: chatIdStr } });
    if (!user) {
      await sendMessage(chatId,
        "⚠️ <b>Account not linked.</b>\n\n" +
        "1. Open Go2GST → Settings\n" +
        "2. Copy your Telegram Link Token\n" +
        "3. Send: /link <your-token>"
      );
      return NextResponse.json({ ok: true });
    }

    // Deduplicate media groups (Telegram sends one update per photo in a group)
    if (msg.media_group_id) {
      const key = msg.media_group_id;
      const now = Date.now();
      // Clean old entries
      for (const [k, t] of mediaGroupSeen) {
        if (now - t > 30000) mediaGroupSeen.delete(k);
      }
      // Only process first image of each group; the rest save independently
      // (No dedup — process all, Telegram limits groups to 10, that's fine)
    }

    // Get file ID
    let fileId: string;
    let mimeType = "image/jpeg";
    let fileName = "bill.jpg";

    if (hasPhoto && msg.photo) {
      // Use highest resolution
      const photo = msg.photo[msg.photo.length - 1];
      fileId = photo.file_id;
    } else {
      fileId = msg.document!.file_id;
      mimeType = msg.document!.mime_type || "image/jpeg";
      fileName = msg.document!.file_name || "bill.pdf";
    }

    await sendMessage(chatId, "⏳ Processing your bill...");

    // Download from Telegram
    const fileRes = await fetch(`${TELEGRAM_API}/getFile?file_id=${fileId}`);
    const fileData = await fileRes.json();
    const filePath = fileData.result?.file_path;

    if (!filePath) {
      await sendMessage(chatId, "❌ Could not download the image. Please try again.");
      return NextResponse.json({ ok: true });
    }

    const imageRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`);
    if (!imageRes.ok) {
      await sendMessage(chatId, "❌ Download failed. Please try again.");
      return NextResponse.json({ ok: true });
    }
    const imageBuffer = Buffer.from(await imageRes.arrayBuffer());
    const base64 = imageBuffer.toString("base64");

    // Create a temporary session token for this user so the extract route can auth
    const tempToken = `tg_${user.id}_${Date.now()}`;
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 min
    await db.session.create({ data: { userId: user.id, token: tempToken, expiresAt } });

    // Call extract API with JSON payload (supported after our fix)
    const extractRes = await fetch(`${APP_URL}/api/extract`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${tempToken}`,
      },
      body: JSON.stringify({ image: base64, mime_type: mimeType, file_name: fileName }),
    });

    // Clean up temp session
    await db.session.deleteMany({ where: { token: tempToken } });

    if (!extractRes.ok) {
      const err = await extractRes.json().catch(() => ({}));
      await sendMessage(chatId,
        `❌ Could not read this bill.\n` +
        `Reason: ${(err as any).error || "Try with a clearer photo."}`
      );
      return NextResponse.json({ ok: true });
    }

    const result = await extractRes.json();
    const tx = result.transaction;
    const decision = result.pipeline?.decision;

    // Build reply
    const sellerName = tx.sellerName || "Unknown Seller";
    const gstin = tx.sellerGstin || "No GSTIN";
    const grandTotal = tx.grandTotal ? `₹${Number(tx.grandTotal).toLocaleString("en-IN")}` : "—";
    const gstAmt = (Number(tx.totalCgst || 0) + Number(tx.totalSgst || 0) + Number(tx.totalIgst || 0));
    const itcStatus = decision?.itc_eligible ? "✅ ITC Eligible" : `❌ ITC Blocked${decision?.itc_blocked_reason ? ` (${decision.itc_blocked_reason})` : ""}`;
    const invoiceDate = tx.invoiceDate ? new Date(tx.invoiceDate).toLocaleDateString("en-IN") : "—";
    const category = tx.category || "Uncategorized";
    const warnings = result.pipeline?.validation?.warnings || [];

    let reply =
      `✅ <b>Bill Saved!</b>\n\n` +
      `🏪 <b>${sellerName}</b>\n` +
      `📋 GSTIN: <code>${gstin}</code>${tx.sellerGstinValid === false ? " ⚠️" : tx.sellerGstin ? " ✅" : ""}\n` +
      `💰 ${grandTotal} (GST ₹${Math.round(gstAmt).toLocaleString("en-IN")})\n` +
      `📅 ${invoiceDate}\n` +
      `📁 ${category}\n` +
      `${itcStatus}`;

    if (warnings.length > 0) {
      reply += `\n\n⚠️ ${warnings[0]}${warnings.length > 1 ? ` (+${warnings.length - 1} more)` : ""}`;
    }

    reply += `\n\n<a href="${APP_URL}/bills">View all bills →</a>`;

    await sendMessage(chatId, reply);
    return NextResponse.json({ ok: true });

  } catch (err: any) {
    console.error("[telegram]", err?.message || err);
    return NextResponse.json({ ok: true }); // Always return 200 to Telegram
  }
}

async function sendMessage(chatId: number, text: string) {
  await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
}
