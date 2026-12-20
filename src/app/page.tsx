import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import Image from "next/image";
import { TaiHero } from "@/components/landing/tai-hero";
import { includedRequests, plans, proPrice } from "@/lib/pricing";
import { newCheckoutConfig, sharedScansConfigured } from "@/lib/sales";


const display = "font-[family-name:var(--font-serif-display)] font-normal tracking-[-0.01em]";
const figures = "font-[family-name:var(--font-geist-mono)] tabular-nums";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#121212]";

const NAV = [
  ["What it does", "#what"],
  ["Features", "#features"],
  ["How it works", "#how"],
  ["Pricing", "#pricing"],
  ["Free tools", "/tools"],
  ["For CAs", "/login?flow=accountant"],
] as const;

const PRODUCT_FEATURES = [
  ["Scan a bill", "Photograph a purchase bill or upload a PDF. Go2GST reads the supplier, GST number, items and tax, then saves the original."],
  ["Before you buy", "On your phone, scan a product label, receipt or bill. Say how you will pay. We say if GST or income tax can come back, and the safer way to pay."],
  ["Find money leaking", "See which bills can give GST back and which cannot, with the legal reason in plain words."],
  ["Match GSTR-2B", "Upload the monthly statement from the GST portal. See matched, missing and mismatched credit in rupees, and draft a WhatsApp reminder for the supplier."],
  ["Supplier grades", "Each supplier gets a grade from their bills, so you can see who is costing you credit."],
  ["Bank statements", "Upload a statement. Lines are marked business, personal, or needs a check, so personal spends stay out of the books."],
  ["Sales and GST returns", "Make a sales bill, then prepare a GSTR-1 file and GSTR-3B figures you copy into the GST portal."],
  ["Income tax and profit", "Carry business income from your GST books into an ITR draft, and see a simple profit and loss."],
  ["Work with your CA", "Invite your accountant. They review a frozen draft instead of a zip of photos on WhatsApp."],
  ["Check my books", "Look for missing GST numbers, duplicate bills, blocked credit and figures that do not add up, then take that list to your CA."],
  ["Read a tax notice", "Paste a GST notice. We say in plain words if it is a demand, an audit, a late fee, or a mismatch question."],
  ["Free calculators", "GST, income tax and salary calculators stay free, with no account needed."],
] as const;

const HOW_STEPS = [
  ["Scan or type the bill", "Start with a purchase bill. A clear digital bill can be saved with no AI. Other photos usually use one scan request."],
  ["See what you can claim", "Open Find money leaking, or scan a product before you buy. Each answer cites the GST or income-tax rule."],
  ["Match the portal", "Upload GSTR-2B. Credit is counted only after the supplier’s bill appears there."],
  ["Prepare drafts", "Download GSTR-1, copy GSTR-3B, and share the same books with your CA. You still file on the portal."],
] as const;

const READ_FIELDS = [
  ["Supplier GSTIN", "29ABCDE1234F1ZW", "Checksum OK"],
  ["Invoice", "ST-2291 · 14 Nov 2026", null],
  ["Taxable value", "₹24,000.00", null],
  ["CGST 9%", "₹2,160.00", null],
  ["SGST 9%", "₹2,160.00", null],
] as const;

const COMPARISON = [
  ["Entering a bill", "Type supplier, GSTIN, rates and totals by hand", "Take a photo. The fields are read and checked for you"],
  ["Wrong GSTIN", "Found later, when the credit fails on the portal", "Checked against the GSTIN checksum as you scan"],
  ["GSTR-2B match", "Two spreadsheets and an evening of VLOOKUP", "Matched, missing and mismatched credit, in rupees"],
  ["Supplier hasn't filed", "You learn when the credit is already gone", "A reminder drafted for each supplier who is behind"],
  ["Sending to your CA", "A zip of photos on WhatsApp", "Your CA reviews and approves a frozen draft"],
  ["Income tax return", "Start again from bank statements", "Business income carried over from your GST books"],
  ["Before you buy", "Guess from the MRP and hope GST comes back", "Scan the label, say how you will pay, see the tax benefit"],
  ["A GST notice", "Paste it into a search and panic", "Plain-language reading you can take to your CA"],
] as const;

export default async function Home() {
  // Signed-in visitors get their workspace, not the sales page.
  if (await getCurrentUser()) redirect("/dashboard");
  const scansAvailable = sharedScansConfigured();
  const checkout = scansAvailable && !!newCheckoutConfig();
  return (
    <div className={`min-h-screen bg-[#f4f5f3] font-[family-name:var(--font-geist)] text-[#121212]`}>
      <header className="sticky top-4 z-50 px-4">
        <nav aria-label="Main" className="mx-auto flex h-14 max-w-[1080px] items-center justify-between gap-3 rounded-[14px] bg-[#121212] pl-6 pr-2 text-white">
          <Link href="/" className={`${display} text-[26px] leading-none ${focus}`}>Go2GST</Link>
          <ul className={`hidden items-center gap-4 whitespace-nowrap font-[family-name:var(--font-geist-mono)] text-[12px] uppercase tracking-[0.04em] xl:flex`}>
            {NAV.map(([label, href]) => (
              <li key={label}><Link href={href} className={`text-white/85 hover:text-white ${focus}`}>{label}</Link></li>
            ))}
          </ul>
          <div className="flex items-center gap-1">
            <Link href="/login" className={`whitespace-nowrap px-3 py-2 font-[family-name:var(--font-geist-mono)] text-[13px] uppercase tracking-[0.04em] text-white/85 hover:text-white ${focus}`}>Sign in</Link>
            <Link href="/login" className={`rounded-[9px] bg-white px-3.5 py-2 text-[13px] font-medium text-[#121212] hover:bg-[#e7e9e6] ${focus}`}>Start free</Link>
          </div>
        </nav>
        <nav aria-label="Page sections" className="mx-auto mt-2 flex max-w-[1080px] gap-2 overflow-x-auto px-1 xl:hidden">
          {NAV.map(([label, href]) => (
            <Link key={label} href={href} className={`whitespace-nowrap rounded-full border border-[#121212]/15 bg-[#fff6df]/95 px-3 py-1.5 font-[family-name:var(--font-geist-mono)] text-[11px] uppercase tracking-[0.04em] text-[#121212] ${focus}`}>{label}</Link>
          ))}
        </nav>
      </header>

      <main>
        <TaiHero />
        <section id="what" className="mx-auto max-w-[1180px] scroll-mt-36 px-5 pb-8 pt-20 text-center md:pt-24">
          <p className="font-[family-name:var(--font-geist-mono)] text-[12px] uppercase tracking-[0.12em] text-[#8a5a00]">What Go2GST does</p>
          <h2 className={`${display} mx-auto mt-3 max-w-[820px] text-[clamp(36px,5.4vw,64px)] leading-[1.02]`}>A tax helper that scans what you buy and shows what you can claim.</h2>
          <p className="mx-auto mt-5 max-w-[680px] text-[18px] leading-[1.55] text-[#5f635e]">
            For Indian freelancers, creators and small businesses. Scan purchase bills, check a product before you pay,
            find GST that can come back, match GSTR-2B, split bank spends, and prepare GST and income-tax drafts for your CA.
            You file the return on the portal.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/login" className={`rounded-[10px] bg-[#F6B02A] px-6 py-3.5 text-[15px] font-medium text-[#121212] hover:bg-[#e8a01c] ${focus}`}>{scansAvailable ? "Scan my first bill free" : "Explore Go2GST free"}</Link>
            <Link href="/tools" className={`rounded-[10px] border border-[#cfd2ce] bg-white px-6 py-3.5 text-[15px] font-medium hover:border-[#121212] ${focus}`}>Try the free GST tools</Link>
          </div>
          <ul className={`${figures} mt-6 flex flex-wrap justify-center gap-2 text-[12px] text-[#5f635e]`}>
            <li className="rounded-full border border-[#d9dcd8] px-3 py-1">{scansAvailable ? `${plans.free.captures} captures a month free` : "Preview · AI scans not yet available"}</li>
            <li className="rounded-full border border-[#d9dcd8] px-3 py-1">Pro {proPrice}/month{!checkout && " at launch"}</li>
            <li className="rounded-full border border-[#d9dcd8] px-3 py-1">{plans.trial.days}-day trial</li>
          </ul>
        </section>

        <section id="features" className="mx-auto max-w-[1180px] scroll-mt-36 px-5 py-12">
          <p className="font-[family-name:var(--font-geist-mono)] text-[12px] uppercase tracking-[0.12em] text-[#8a5a00]">Features</p>
          <h2 className={`${display} mt-3 max-w-[720px] text-[clamp(36px,4.6vw,56px)] leading-[1.02]`}>What you can do in Go2GST</h2>
          <p className="mt-4 max-w-[680px] text-[17px] text-[#5f635e]">Scan bills and product labels, check tax before you pay, find leaking GST, match GSTR-2B, split bank spends, draft returns, read a notice, and share the books with your CA.</p>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            <FeatureCard title="Scan a bill" body="Photograph a purchase bill or upload a PDF. Go2GST reads the supplier, GSTIN, items and tax, then saves the original." href="/login">
              <svg viewBox="0 0 240 150" className="h-full w-full" aria-hidden>
                <rect x="78" y="14" width="84" height="122" rx="4" fill="#fff" stroke="#c9ccc8" />
                {[34, 46, 58, 70, 82].map((y, i) => <line key={y} x1="90" x2={i % 2 ? 140 : 150} y1={y} y2={y} stroke="#dfe1de" strokeWidth="3" strokeLinecap="round" />)}
                <line x1="110" x2="150" y1="112" y2="112" stroke="#121212" strokeWidth="3" strokeLinecap="round" />
                <path d="M66 26V10h16M174 26V10h-16M66 124v16h16M174 124v16h-16" fill="none" stroke="#121212" strokeWidth="1.5" />
                <line x1="62" x2="178" y1="92" y2="92" stroke="#121212" strokeWidth="1.5" strokeDasharray="3 3" />
              </svg>
            </FeatureCard>
            <FeatureCard title="Before you buy" body="On your phone, scan a product label, receipt or bill. Say how you will pay. See if tax can come back, and the safer payment method." href="/login">
              <svg viewBox="0 0 240 150" className="h-full w-full" aria-hidden>
                <rect x="86" y="18" width="68" height="114" rx="10" fill="#fff" stroke="#c9ccc8" />
                <rect x="96" y="30" width="48" height="62" rx="3" fill="#f4f5f3" stroke="#dfe1de" />
                <circle cx="120" cy="108" r="6" fill="#121212" />
                <path d="M108 48h24M108 58h18M108 68h22" stroke="#9a9e99" strokeWidth="2" strokeLinecap="round" />
                <rect x="148" y="46" width="58" height="22" rx="6" fill="#121212" />
                <text x="177" y="61" textAnchor="middle" fontSize="8" fill="#fff">UPI / card</text>
              </svg>
            </FeatureCard>
            <FeatureCard title="Find money leaking" body="See which bills can give GST back and which cannot, with the legal reason in plain words." href="/login">
              <svg viewBox="0 0 240 150" className="h-full w-full" aria-hidden>
                {[24, 56, 88, 120].map((y) => <path key={y} d={`M44 ${y} C 90 ${y}, 90 75, 118 75`} fill="none" stroke="#c9ccc8" />)}
                {[36, 75, 114].map((y) => <path key={y} d={`M122 75 C 150 75, 150 ${y}, 172 ${y}`} fill="none" stroke="#c9ccc8" />)}
                {[24, 56, 88, 120].map((y) => <rect key={y} x="14" y={y - 7} width="30" height="14" rx="3" fill="#fff" stroke="#c9ccc8" />)}
                <rect x="100" y="66" width="40" height="18" rx="4" fill="#121212" />
                <text x="120" y="79" textAnchor="middle" fontSize="10" fill="#fff" fontFamily="monospace">2B</text>
                {[["Claim", 36], ["Blocked", 75], ["Check", 114]].map(([label, y]) => (
                  <g key={label}><rect x="172" y={Number(y) - 8} width="56" height="16" rx="3" fill="#fff" stroke="#c9ccc8" /><text x="200" y={Number(y) + 3} textAnchor="middle" fontSize="8" fill="#5f635e">{label}</text></g>
                ))}
              </svg>
            </FeatureCard>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PRODUCT_FEATURES.slice(3).map(([title, body]) => (
              <article key={title} className="rounded-[18px] border border-[#e4e6e3] bg-white p-5">
                <h3 className="text-[17px] font-medium">{title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[#5f635e]">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-[1180px] px-5 pb-20 pt-8 text-center">
          <h2 className={`${display} text-[clamp(46px,8.4vw,116px)] leading-[0.98]`}>
            Snap the bill{" "}
            <span aria-hidden className="inline-block h-[0.82em] w-[0.62em] -rotate-6 rounded-[6px] border border-[#d9dcd8] bg-white p-[0.08em] align-[-0.06em] shadow-[0_8px_24px_rgba(18,18,18,0.08)]">
              <span className="block h-[0.05em] w-3/4 rounded bg-[#121212]" />
              <span className="mt-[0.07em] block h-[0.03em] w-full rounded bg-[#d9dcd8]" />
              <span className="mt-[0.05em] block h-[0.03em] w-5/6 rounded bg-[#d9dcd8]" />
              <span className="mt-[0.05em] block h-[0.03em] w-full rounded bg-[#d9dcd8]" />
              <span className="mt-[0.12em] ml-auto block h-[0.05em] w-1/2 rounded bg-[#F6B02A]" />
            </span>
            , review the credit{" "}
            <span className={`${figures} inline-block rounded-full bg-[#1e7f4f] px-[0.3em] py-[0.08em] align-[0.12em] text-[0.32em] tracking-normal text-white`}>
              +₹4,320
            </span>
            , and hand it to your CA.
          </h2>

          <div className="mx-auto mt-20 grid max-w-[920px] items-center gap-6 text-left md:grid-cols-[1fr_auto_1.15fr]">
            <figure className="rotate-[-2deg] rounded-[6px] border border-[#d9dcd8] bg-[#fbfbfa] p-6 shadow-[0_18px_40px_rgba(18,18,18,0.08)]">
              <figcaption className="sr-only">A purchase bill as photographed</figcaption>
              <p className={`${display} text-[26px]`}>Sharma Traders</p>
              <p className="text-[12px] text-[#5f635e]">MG Road, Bengaluru · GSTIN 29ABCDE1234F1ZW</p>
              <p className="mt-4 text-[12px] font-medium">TAX INVOICE ST-2291</p>
              <div className={`${figures} mt-3 space-y-1.5 border-t border-dashed border-[#cfd2ce] pt-3 text-[12px]`}>
                <p className="flex justify-between"><span>Steel racks × 4</span><span>24,000.00</span></p>
                <p className="flex justify-between text-[#5f635e]"><span>CGST 9%</span><span>2,160.00</span></p>
                <p className="flex justify-between text-[#5f635e]"><span>SGST 9%</span><span>2,160.00</span></p>
                <p className="flex justify-between border-t border-dashed border-[#cfd2ce] pt-2 font-semibold"><span>Total</span><span>28,320.00</span></p>
              </div>
            </figure>
            <svg aria-hidden viewBox="0 0 60 24" className="mx-auto h-6 w-14 rotate-90 text-[#9a9e99] md:rotate-0"><path d="M2 12h52m-8-8 8 8-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            <div className="rounded-[16px] bg-white p-6 shadow-[0_18px_40px_rgba(18,18,18,0.08)]">
              <p className="text-[13px] text-[#5f635e]">Read by Go2GST</p>
              <dl className="mt-3 divide-y divide-[#eceeeb] text-[14px]">
                {READ_FIELDS.map(([label, value, badge]) => (
                  <div key={label} className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-[#5f635e]">{label}</dt>
                    <dd className={`${figures} flex items-center gap-2`}>
                      {value}
                      {badge && <span className="rounded-full bg-[#e6f3ec] px-2 py-0.5 font-[family-name:var(--font-geist)] text-[11px] text-[#1e7f4f]">{badge}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex items-center justify-between rounded-[10px] bg-[#e6f3ec] px-4 py-3">
                <span className="text-[14px] text-[#1e7f4f]">Potential credit to review</span>
                <span className={`${figures} text-[17px] font-semibold text-[#1e7f4f]`}>₹4,320</span>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-[1000px] scroll-mt-36 px-5 py-20">
          <h2 className={`${display} text-[clamp(36px,4.6vw,56px)] leading-[1.02]`}>How it works</h2>
          <p className="mt-4 max-w-[560px] text-[17px] text-[#5f635e]">Four steps from a bill in your hand to a draft you and your CA can check.</p>
          <ol className="mt-10 grid gap-4 md:grid-cols-2">
            {HOW_STEPS.map(([title, body], index) => (
              <li key={title} className="rounded-[18px] bg-white p-5">
                <p className="text-[12px] font-medium text-[#8a5a00]">Step {index + 1}</p>
                <h3 className="mt-1 text-[18px] font-medium">{title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[#5f635e]">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="compare" className="mx-auto max-w-[1000px] scroll-mt-36 px-5 py-20">
          <h2 className={`${display} text-center text-[clamp(36px,4.6vw,56px)] leading-[1.02]`}>Your month-end, before and after</h2>
          <p className="mt-4 text-center text-[17px] text-[#5f635e]">The same bills, the same returns. Far fewer evenings.</p>
          <table className="mt-12 w-full border-separate border-spacing-0 text-left text-[14px] md:text-[15px]">
            <caption className="sr-only">Doing GST by hand compared with Go2GST</caption>
            <thead>
              <tr>
                <th scope="col" className="hidden w-[22%] pb-4 md:table-cell"><span className="sr-only">Task</span></th>
                <th scope="col" className="pb-4 pr-4 text-[14px] font-medium text-[#5f635e]">By hand</th>
                <th scope="col" className="rounded-t-[14px] bg-[#121212] px-5 pb-4 pt-5 text-[14px] font-medium text-white">With Go2GST</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map(([row, before, after], i) => (
                <tr key={row}>
                  <th scope="row" className="hidden border-t border-[#d9dcd8] py-5 pr-4 align-top font-medium md:table-cell">{row}</th>
                  <td className="border-t border-[#d9dcd8] py-5 pr-4 align-top text-[#5f635e]">
                    <span aria-hidden className="mb-2 block font-medium text-[#121212] md:hidden">{row}</span>
                    <span className="flex gap-2.5"><Mark ok={false} />{before}</span>
                  </td>
                  <td className={`border-t border-white/10 bg-[#121212] px-4 py-5 align-top text-white md:px-5 ${i === COMPARISON.length - 1 ? "rounded-b-[14px]" : ""}`}>
                    <span aria-hidden className="mb-2 block font-medium md:hidden">&nbsp;</span>
                    <span className="flex gap-2.5"><Mark ok />{after}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section id="pricing" className="mx-auto max-w-[880px] scroll-mt-36 px-5 py-20">
          <h2 className={`${display} text-center text-[clamp(36px,4.6vw,56px)] leading-[1.02]`}>Start free. Upgrade when the bills pile up.</h2>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <Plan name="Free" price="₹0" note="no card required" items={[`${plans.free.captures} bill captures a month`, `${includedRequests("free")} shared AI requests a month`, "Before you buy, leak finder and GSTR-2B matching", "Income-tax draft and CA sharing"]} cta="Start free" />
            <Plan name="Pro" price={proPrice} note={`a month, GST included${checkout ? "" : " · coming soon"}`} items={[`${plans.pro.captures} bill captures a month`, `${includedRequests("pro")} shared AI requests a month`, "Everything in Free", "GST invoice for every payment"]} cta={checkout ? "Explore Pro" : "Start with Free"} featured />
          </div>
          <div className="mx-auto mt-6 max-w-xl space-y-2 text-center text-sm leading-relaxed text-[#434841]">
            {!scansAvailable && <p className="font-semibold">Preview only: AI scanning is not yet available. These are the planned launch allowances.</p>}
            <p>The one-time {plans.trial.days}-day trial raises the monthly limits to {plans.trial.captures} captures and {includedRequests("trial")} shared AI requests. No automatic charge.</p>
            <p>A clear bill can be saved with no AI request. Other scans usually use one request. Chat, failed attempts and backup calls share the same allowance. Your own AI key saves shared requests, not captures. Usage resets on the first of each month in India, not when you change plans.</p>
          </div>
          <p className="mt-6 text-center text-[13px] text-[#5f635e]">Go2GST prepares drafts for your review. It does not file returns for you.</p>
        </section>
      </main>

      {/* Background matches the artwork's own black so its edges disappear. */}
      <footer className="relative mt-10 overflow-hidden bg-[#0e0e0e] text-white">
        <div className="relative z-10 mx-auto flex max-w-[1180px] flex-col items-center px-5 pt-14 text-center">
          <p className={`${display} text-[clamp(34px,5vw,64px)] leading-none`}>Keep the credit you have earned.</p>
          <Link href="/login" className={`mt-6 rounded-[10px] bg-white px-6 py-3.5 text-[15px] font-medium text-[#121212] hover:bg-[#e7e9e6] ${focus}`}>Start free</Link>
        </div>
        {/* The artwork's top third is empty black, so it can slide up under the headline. */}
        <Image
          src="/footer-hands.webp"
          alt=""
          width={1672}
          height={807}
          sizes="100vw"
          className="mx-auto -mt-[6%] block h-auto w-full max-w-[1600px] [mask-image:linear-gradient(to_bottom,transparent,black_28%,black_85%,transparent)] md:-mt-[14%]"
        />
        <div className="relative border-t border-white/10">
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-4 px-5 py-6 text-[13px] text-white/60">
            <span className={`${display} text-[20px] text-white`}>Go2GST</span>
            <nav aria-label="Footer" className="flex flex-wrap gap-5">
              <Link href="/tools" className={`hover:text-white ${focus}`}>Free tools</Link>
              <Link href="/legal/privacy" className={`hover:text-white ${focus}`}>Privacy</Link>
              <Link href="/legal/terms" className={`hover:text-white ${focus}`}>Terms</Link>
              <Link href="/legal/refunds" className={`hover:text-white ${focus}`}>Refunds</Link>
              <Link href="/support" className={`hover:text-white ${focus}`}>Support</Link>
            </nav>
            <span>© {new Date().getFullYear()} Go2GST</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({ title, body, href, children }: { title: string; body: string; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={`group flex min-h-[460px] flex-col rounded-[22px] bg-white p-8 ${focus}`}>
      <h3 className="flex items-center gap-1.5 text-[22px] font-medium">
        {title}
        <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4 transition-transform group-hover:translate-x-0.5"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
      </h3>
      <p className="mt-3 text-[17px] leading-[1.5] text-[#6b6f6a]">{body}</p>
      <div className="mt-auto h-[170px] pt-8">{children}</div>
    </Link>
  );
}

function Mark({ ok }: { ok: boolean }) {
  return ok ? (
    <svg aria-label="Yes" role="img" viewBox="0 0 16 16" className="mt-1 h-4 w-4 shrink-0 text-[#5fd49a]"><path d="m3 8.5 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
  ) : (
    <svg aria-label="No" role="img" viewBox="0 0 16 16" className="mt-1 h-4 w-4 shrink-0 text-[#b4b8b3]"><path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
  );
}

function Plan({ name, price, note, items, cta, featured = false }: { name: string; price: string; note: string; items: string[]; cta: string; featured?: boolean }) {
  return (
    <div className={`flex flex-col rounded-[22px] p-8 ${featured ? "bg-[#121212] text-white" : "bg-white"}`}>
      <h3 className={`text-[18px] font-medium ${featured ? "text-white" : "text-[#121212]"}`}>{name}</h3>
      <p className="mt-4 flex flex-wrap items-baseline gap-2">
        <span className={`${display} text-[56px] leading-none`}>{price}</span>
        <span className={`text-[14px] ${featured ? "text-white/60" : "text-[#6b6f6a]"}`}>{note}</span>
      </p>
      <ul className="mt-6 space-y-2.5 text-[15px]">
        {items.map((item) => <li key={item} className="flex gap-2.5"><Mark ok />{item}</li>)}
      </ul>
      <Link href="/login" className={`mt-8 rounded-[10px] px-5 py-3 text-center text-[15px] font-medium ${featured ? "bg-white text-[#121212] hover:bg-[#e7e9e6]" : "bg-[#F6B02A] text-[#121212] hover:bg-[#e8a01c]"} ${focus}`}>{cta}</Link>
    </div>
  );
}
