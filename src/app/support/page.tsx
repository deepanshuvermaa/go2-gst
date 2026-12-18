import Link from "next/link";
import { getSupportContact, whatsappLink } from "@/lib/support";

export const dynamic = "force-dynamic";

export default function SupportPage() {
  const contact = getSupportContact();
  return (
    <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
      <Link href="/" className="text-sm font-semibold">Go2GST</Link>
      <h1 className="text-3xl font-semibold">Support</h1>
      <p className="text-[15px] leading-relaxed text-[#3d413c]">Write or message us when a bill will not save, a return file looks wrong, or you cannot sign in. We read every message.</p>
      <div className="space-y-3 rounded-[16px] border border-[#e4e6e3] bg-white p-5">
        {contact.whatsapp && <p>WhatsApp: <a className="underline" href={whatsappLink(contact.whatsapp, "Hi, I need help with Go2GST.")}>{contact.whatsapp}</a></p>}
        {contact.email && <p>Email: <a className="underline" href={`mailto:${contact.email}`}>{contact.email}</a></p>}
        {!contact.whatsapp && !contact.email && <p>A support WhatsApp number and email are published here once they are configured. Signed-in users can also send feedback from the app.</p>}
      </div>
      <p className="text-sm"><Link href="/legal/terms" className="underline">Terms</Link> · <Link href="/legal/privacy" className="underline">Privacy</Link></p>
    </main>
  );
}
