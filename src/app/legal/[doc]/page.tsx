import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLegalOperator, LEGAL_VERSION, type LegalOperator } from "@/lib/legal";
import { plans, proPrice } from "@/lib/pricing";

// Operator details come from the environment at request time.
export const dynamic = "force-dynamic";

type Section = [heading: string, body: string[]];

const DOCS: Record<string, { title: string; sections: (op: LegalOperator) => Section[] }> = {
  privacy: {
    title: "Privacy notice",
    sections: (op) => [
      ["Who we are", [
        `Go2GST is operated by ${op.entity}, ${op.address}. We are the data fiduciary for the personal data described here under the Digital Personal Data Protection Act, 2023.`,
      ]],
      ["What we collect and why", [
        "Your phone number, to sign you in with a one-time password. Your name, email and business profile (GSTIN, address, state), to prepare invoices, returns and reports.",
        "Bills, invoices, bank statements, GSTR-2B files and other documents you upload, and the figures we read from them, to keep your GST and income-tax records.",
        "Subscription and payment status from Razorpay, to apply your plan. We never receive or store your card or UPI credentials.",
        "Request logs that contain only the route, method and time of a failure, to keep the service working. They contain no document contents or personal details.",
      ]],
      ["Who processes it for us", [
        "Google Firebase (sign-in and private document storage), our database host, Razorpay (payments), and Telegram if you choose to link it.",
        "When AI is enabled, we send uploaded document images or text for extraction, or your question, recent messages and relevant account context for chat, to an AI provider. Providers may include Groq, Google Gemini, NVIDIA, Cerebras and OpenRouter and its model hosts. They may process information outside India. Review the provider list and backup preference in Settings before use.",
        "If you supply an API key, we encrypt it for your account and use it only with the selected provider. Your provider’s usage fees and data terms apply. When backup is enabled, a shared provider may also receive your request. Remove your key in Settings and revoke it at the provider to stop further use.",
        "Your accountant (CA) sees your purchases and return drafts only after you accept their invitation, and loses access as soon as you revoke it.",
      ]],
      ["Your rights", [
        "You can download all your data from Account at any time.",
        "You can request deletion from Account. Access ends immediately. Deletion is scheduled for the next daily run after a 24-hour waiting period and cannot be undone. Accounts with an active paid period must let it end first.",
        "You can withdraw consent by deleting your account. You can ask us to correct your data, or nominate someone to act for you, by writing to the grievance officer.",
      ]],
      ["Retention and security", [
        "We keep your data while your account exists and delete it when you delete the account, except records we must keep by law, such as invoices we issued to you for your subscription.",
        "Documents are stored in a private bucket and are only reachable through short-lived signed links. Sessions are stored as hashes. If a breach affects you, we will notify you and the Data Protection Board as the law requires.",
      ]],
    ],
  },
  terms: {
    title: "Terms of service",
    sections: (op) => [
      ["The service", [
        `These terms are an agreement between you and ${op.entity}. Go2GST helps you record bills, reconcile input tax credit and prepare GST and income-tax drafts.`,
        "Go2GST prepares drafts for your review. It does not file returns on your behalf and is not a substitute for a chartered accountant or tax practitioner. You are responsible for checking every figure before you file or pay.",
        "Figures read from documents by software can be wrong. Confirm GSTINs, amounts and tax rates against the source document.",
      ]],
      ["Your account", [
        "You must be at least 18 and give a phone number you control. Keep your device and sessions secure; you are responsible for activity under your account.",
        "Upload only documents you are entitled to share. Do not use the service to break the law, to probe or overload it, or to access another person's data.",
      ]],
      ["Plans and payment", [
        `Free includes ${plans.free.captures} document captures and up to ${plans.free.requests} shared AI requests a month. Eligible users can start one ${plans.trial.days}-day trial with monthly limits of ${plans.trial.captures} captures and up to ${plans.trial.requests} shared requests. It does not start a paid subscription.`,
        `New Pro subscriptions cost ${proPrice} per month including GST, billed through Razorpay for up to 12 monthly cycles unless cancelled earlier. Pro includes ${plans.pro.captures} captures and up to ${plans.pro.requests} shared AI requests per month.`,
        "Usage resets on the first of each calendar month in India, not on plan changes. Each shared AI attempt counts, including failures and backup calls. A clear bill can be saved with no AI request. Other scans usually need one request. Calls made with your personal key do not count against shared AI requests. Document limits still apply.",
        "We issue a GST invoice for each subscription payment. Price changes apply from your next billing period after we notify you.",
      ]],
      ["Liability", [
        "To the extent the law allows, our total liability for any claim is limited to the fees you paid us in the 12 months before the claim. We are not liable for tax, interest or penalties arising from figures you filed without checking.",
        "We may suspend accounts that break these terms. You may stop using the service and delete your account at any time.",
      ]],
      ["Law and disputes", [
        "These terms are governed by the laws of India. Raise complaints first with the grievance officer named below.",
      ]],
    ],
  },
  refunds: {
    title: "Cancellation and refund policy",
    sections: () => [
      ["Cancelling", [
        "You can cancel Pro from Billing at any time. You keep Pro until the end of the period you have paid for, then move to the Free plan. Your data is not deleted when you cancel.",
      ]],
      ["Refunds", [
        "Subscription fees are not refunded for partly used periods.",
        "If you were charged twice, charged after cancelling, or charged the wrong amount, write to us within 30 days. We refund confirmed errors to the original payment method within 7 working days of confirming them.",
      ]],
    ],
  },
};

export function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  return params.then(({ doc }) => ({ title: `${DOCS[doc]?.title ?? "Legal"} | Go2GST` }));
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const page = DOCS[doc];
  if (!page) notFound();
  const operator = getLegalOperator();

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-10 text-[15px] leading-relaxed">
      <nav aria-label="Legal documents" className="flex flex-wrap gap-4 text-sm">
        <Link href="/" className="font-semibold">Go2GST</Link>
        {Object.entries(DOCS).map(([slug, { title }]) => (
          <Link key={slug} href={`/legal/${slug}`} className={slug === doc ? "font-semibold" : "underline"}>{title}</Link>
        ))}
      </nav>
      <h1 className="text-3xl font-semibold">{page.title}</h1>
      <p className="text-sm text-[#64748b]">Version {LEGAL_VERSION}</p>
      {page.sections(operator ?? {
        entity: "the Go2GST operator",
        address: "India",
        email: "the support address published in the app",
        grievanceOfficer: { name: "the grievance officer", email: "the support address published in the app" },
      }).map(([heading, body]) => (
        <section key={heading} className="space-y-2">
          <h2 className="text-lg font-semibold">{heading}</h2>
          {body.map((line) => <p key={line}>{line}</p>)}
        </section>
      ))}
      <section className="space-y-2 rounded-xl bg-[#fff6df] p-5">
        <h2 className="text-lg font-semibold">Contact and grievances</h2>
        {operator ? (
          <>
            <p>Support: <a className="underline" href={`mailto:${operator.email}`}>{operator.email}</a></p>
            <p>
              Grievance officer: {operator.grievanceOfficer.name},{" "}
              <a className="underline" href={`mailto:${operator.grievanceOfficer.email}`}>{operator.grievanceOfficer.email}</a>.
              We acknowledge complaints within 48 hours and resolve them within 30 days.
            </p>
          </>
        ) : (
          <p>Operator contact details are completed from the business configuration before paid launch. You can still read these terms. Use Support in the app once a WhatsApp number or email is published.</p>
        )}
        <p><Link href="/support" className="underline">Support</Link></p>
      </section>
    </main>
  );
}
