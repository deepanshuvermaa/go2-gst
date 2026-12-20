/**
 * Curated knowledge the tax assistant retrieves from. Each entry is short, states
 * its legal basis, and is either a tax rule or an instruction for using Go2GST.
 * Review these when rates or notifications change; `asOf` shows when an entry was
 * last checked.
 */
import { plans, proPrice } from "./pricing";

export type KnowledgeEntry = {
  id: string;
  title: string;
  kind: "gst" | "income-tax" | "tds" | "app";
  asOf: string;
  keywords: string;
  body: string;
  /** App page that does this job, when there is one. */
  href?: string;
};

export const KNOWLEDGE: KnowledgeEntry[] = [
  // ─── GST: input tax credit ────────────────────────────────────────────────
  {
    id: "itc-conditions", kind: "gst", asOf: "2026-12", title: "Conditions to claim input tax credit",
    keywords: "itc input tax credit claim eligible conditions section 16 invoice received 2b",
    body: "Under section 16(2) of the CGST Act you can claim ITC only if you hold a tax invoice or debit note, you have received the goods or services, the supplier has filed the invoice so it appears in your GSTR-2B (section 16(2)(aa)), the supplier has paid the tax, and you have filed your own return. If you do not pay the supplier within 180 days of the invoice date, the credit must be reversed with interest until you pay.",
  },
  {
    id: "itc-time-limit", kind: "gst", asOf: "2026-12", title: "Time limit for claiming ITC",
    keywords: "itc deadline time limit expire 30 november annual return section 16(4) lapse",
    body: "Under section 16(4) ITC for an invoice must be claimed by 30 November after the end of the financial year it belongs to, or the date you file the annual return, whichever is earlier. Credit for an invoice dated in FY 2025-26 must be claimed by 30 November 2026. Go2GST warns you on the dashboard and on each bill as this date approaches.",
  },
  {
    id: "itc-blocked", kind: "gst", asOf: "2026-12", title: "Blocked credits under section 17(5)",
    keywords: "blocked credit 17(5) food beverages motor vehicle car club membership health fitness construction personal gifts",
    body: "Section 17(5) blocks ITC on: motor vehicles for up to 13 seats (except when used for further supply, passenger transport, driving training or transporting goods); food and beverages, outdoor catering, beauty treatment, health services and cosmetic surgery (unless you supply the same service or it is required by law for employees); club and fitness memberships; travel benefits for employees on leave; works contracts and goods or services for constructing immovable property on your own account (except plant and machinery); tax paid under composition; goods lost, stolen, destroyed, written off or given as free samples or gifts; and personal consumption.",
  },
  {
    id: "itc-2b-match", kind: "gst", asOf: "2026-12", title: "Matching purchases with GSTR-2B",
    keywords: "gstr-2b 2b reconcile reconciliation match mismatch missing supplier not filed",
    body: "GSTR-2B is a fixed monthly statement of credit available to you, built from what your suppliers filed in GSTR-1 or IFF. Credit you claim in GSTR-3B should not exceed what appears in GSTR-2B. Compare your purchase register with 2B every month: invoices missing from 2B usually mean the supplier has not filed or used the wrong GSTIN, so ask them to correct it before you claim.",
    href: "/reconciliation",
  },
  {
    id: "rcm", kind: "gst", asOf: "2026-12", title: "Reverse charge (RCM)",
    keywords: "reverse charge rcm unregistered gta advocate legal sponsorship director rent commercial 9(3) 9(4)",
    body: "Under reverse charge the buyer, not the supplier, pays the GST. It applies only to notified supplies: under section 9(3) these include goods transport agency services, legal services by an advocate, sponsorship, services by a director to a company, and renting of commercial property by an unregistered person to a registered person. Under section 9(4) it applies only to notified classes of purchases from unregistered persons, such as certain supplies to real estate promoters. Buying from an unregistered dealer does not attract RCM in general. RCM tax must be paid in cash, and you can then claim it as ITC if the purchase is otherwise eligible.",
  },
  {
    id: "itc-setoff", kind: "gst", asOf: "2026-12", title: "Order of using ITC against tax",
    keywords: "set off utilisation order igst cgst sgst cross utilisation rule 88a 49a 49b",
    body: "Under sections 49, 49A, 49B and rule 88A, IGST credit is used first against IGST, then against CGST and SGST in any proportion. CGST credit is used against CGST and then IGST; SGST credit against SGST and then IGST. CGST credit can never pay SGST, or the reverse. Cess credit pays only cess. Go2GST applies this order when it estimates your GSTR-3B cash payable.",
    href: "/reports",
  },
  // ─── GST: returns and compliance ──────────────────────────────────────────
  {
    id: "return-dates", kind: "gst", asOf: "2026-12", title: "GSTR-1 and GSTR-3B due dates",
    keywords: "due date deadline gstr-1 gstr-3b 11th 20th 22nd 24th monthly quarterly qrmp iff filing date",
    body: "Monthly filers file GSTR-1 by the 11th and GSTR-3B by the 20th of the next month. Under QRMP, GSTR-1 is quarterly by the 13th after the quarter (with optional IFF for B2B invoices by the 13th of the first two months), and quarterly GSTR-3B is due on the 22nd or 24th depending on your state. Tax under QRMP is paid monthly by the 25th using PMT-06. Dates can be extended by notification, so check the portal for the current month.",
  },
  {
    id: "qrmp", kind: "gst", asOf: "2026-12", title: "QRMP scheme",
    keywords: "qrmp quarterly return monthly payment 5 crore iff pmt-06 fixed sum self assessment",
    body: "Taxpayers with aggregate turnover up to ₹5 crore can opt for QRMP: returns quarterly, tax monthly. Monthly tax is paid by the 25th through PMT-06 using either the fixed-sum method (35% of last quarter's cash tax) or self-assessment. B2B sales can be uploaded monthly in IFF so your buyers get credit sooner.",
  },
  {
    id: "late-fee-interest", kind: "gst", asOf: "2026-12", title: "Late fee and interest",
    keywords: "late fee penalty interest 18% delay late filing per day nil return",
    body: "Late filing of GSTR-3B attracts a late fee of ₹50 per day (₹25 CGST + ₹25 SGST), or ₹20 per day for a nil return, capped according to turnover under Notification 19/2021-Central Tax. Tax paid late attracts interest at 18% a year under section 50 on the net cash liability, counted from the due date to the payment date.",
  },
  {
    id: "composition", kind: "gst", asOf: "2026-12", title: "Composition scheme",
    keywords: "composition scheme 1% 5% 6% 1.5 crore small business cmp-08 no itc bill of supply",
    body: "Businesses with turnover up to ₹1.5 crore (₹75 lakh in special category states) can opt for composition: 1% for traders and manufacturers, 5% for restaurants, and 6% for service providers with turnover up to ₹50 lakh. You cannot claim ITC, collect GST from customers, make inter-state sales of goods, or sell through e-commerce operators that collect TCS. You issue a bill of supply, pay quarterly through CMP-08 and file GSTR-4 yearly.",
  },
  {
    id: "einvoice-hsn", kind: "gst", asOf: "2026-12", title: "E-invoicing and HSN codes on invoices",
    keywords: "e-invoice einvoice irn irp 5 crore hsn code digits 4 digit 6 digit invoice",
    body: "E-invoicing (generating an IRN from the invoice registration portal) is mandatory for B2B invoices when aggregate turnover in any year since 2017-18 exceeded ₹5 crore. HSN codes are mandatory on invoices: 4 digits for B2B supplies when turnover is up to ₹5 crore, and 6 digits when it is above ₹5 crore.",
  },
  {
    id: "gst-rates", kind: "gst", asOf: "2026-12", title: "GST rate structure",
    keywords: "gst rate slab 5% 18% 40% 12% 28% rationalisation rate change hsn rate",
    body: "From 22 September 2025 GST moved to two main rates, 5% and 18%, with 40% for specified luxury and sin goods; most items earlier at 12% or 28% moved into these. Some items remain exempt or at special rates. Always confirm the rate for a specific HSN code on the CBIC rate notifications, because rates change by notification.",
  },
  {
    id: "credit-notes", kind: "gst", asOf: "2026-12", title: "Credit and debit notes",
    keywords: "credit note debit note sales return discount cdnr cdnur amend reduce tax",
    body: "A credit note reduces the taxable value and tax of an earlier invoice, for example for returns or post-sale discounts; a debit note increases it. Report them in GSTR-1 (CDNR for registered buyers, CDNUR for others). A credit note issued for a supply reduces your output tax in the month you report it. Go2GST nets credit notes off in the GSTR-3B estimate.",
  },
  {
    id: "gstin-format", kind: "gst", asOf: "2026-12", title: "Reading and checking a GSTIN",
    keywords: "gstin format check valid checksum state code pan 15 characters verify supplier",
    body: "A GSTIN has 15 characters: a 2-digit state code, the 10-character PAN, an entity number, the letter Z by default, and a check character. Go2GST checks the format and check character so typing mistakes are caught, but a valid-looking GSTIN can still be cancelled. Confirm a supplier's status on the GST portal before relying on their credit.",
    href: "/tools",
  },
  // ─── Income tax ───────────────────────────────────────────────────────────
  {
    id: "regime-new", kind: "income-tax", asOf: "2026-12", title: "New regime slabs for AY 2026-27",
    keywords: "new regime slab rate 115bac 12 lakh rebate 87a 75000 standard deduction ay 2026-27 fy 2025-26",
    body: "For FY 2025-26 (AY 2026-27) the new regime slabs are: up to ₹4 lakh nil, ₹4-8 lakh 5%, ₹8-12 lakh 10%, ₹12-16 lakh 15%, ₹16-20 lakh 20%, ₹20-24 lakh 25%, above ₹24 lakh 30%. Salaried people get a ₹75,000 standard deduction. The section 87A rebate makes tax nil when total income is up to ₹12 lakh, with marginal relief just above it; special-rate income such as capital gains counts towards the ₹12 lakh. Most deductions such as 80C and 80D are not allowed, but employer NPS under 80CCD(2) is.",
    href: "/itr",
  },
  {
    id: "regime-old", kind: "income-tax", asOf: "2026-12", title: "Old regime slabs and deductions",
    keywords: "old regime slab 80c 80d hra 24b home loan deduction senior citizen rebate 5 lakh",
    body: "Under the old regime: up to ₹2.5 lakh nil (₹3 lakh for seniors 60-79, ₹5 lakh for 80+), ₹2.5-5 lakh 5%, ₹5-10 lakh 20%, above ₹10 lakh 30%. The 87A rebate of up to ₹12,500 applies only when total income is up to ₹5 lakh. Deductions include 80C up to ₹1.5 lakh, 80CCD(1B) NPS ₹50,000, 80D health insurance ₹25,000 (₹50,000 for senior citizen parents), HRA exemption, and up to ₹2 lakh interest on a self-occupied home loan under section 24(b). Standard deduction is ₹50,000.",
    href: "/itr",
  },
  {
    id: "regime-choice", kind: "income-tax", asOf: "2026-12", title: "Choosing between the regimes",
    keywords: "which regime better old vs new compare choose switch business income 10-ie",
    body: "The new regime is the default. Salaried people can choose either regime each year when filing. Those with business or professional income can switch from new to old only once (through Form 10-IEA) and back only once. As a rule of thumb the old regime wins only when deductions such as HRA, home loan interest, 80C and 80D are large. Go2GST computes both regimes from your figures and recommends the cheaper one.",
    href: "/itr",
  },
  {
    id: "presumptive", kind: "income-tax", asOf: "2026-12", title: "Presumptive taxation: 44AD and 44ADA",
    keywords: "44ad 44ada presumptive turnover 3 crore 75 lakh 6% 8% 50% profession business no books",
    body: "Section 44AD lets eligible businesses declare profit at 6% of digital receipts and 8% of cash receipts, without maintaining books, for turnover up to ₹2 crore, or ₹3 crore when cash receipts are no more than 5%. Section 44ADA lets specified professionals declare 50% of receipts as profit for receipts up to ₹50 lakh, or ₹75 lakh when cash receipts are no more than 5%. Presumptive filers pay all advance tax by 15 March. Go2GST estimates both from your GST sales.",
    href: "/itr",
  },
  {
    id: "advance-tax", kind: "income-tax", asOf: "2026-12", title: "Advance tax instalments",
    keywords: "advance tax instalment 15 june september december march 10000 234b 234c interest",
    body: "If your tax for the year after TDS is ₹10,000 or more, pay advance tax: 15% by 15 June, 45% by 15 September, 75% by 15 December and 100% by 15 March. Presumptive filers under 44AD or 44ADA pay 100% by 15 March. Short payment attracts interest at 1% a month under sections 234B and 234C. Go2GST builds this schedule in the ITR section.",
    href: "/itr",
  },
  {
    id: "itr-forms", kind: "income-tax", asOf: "2026-12", title: "Which ITR form to use",
    keywords: "itr form itr-1 itr-2 itr-3 itr-4 sahaj sugam which form file",
    body: "ITR-1 is for resident individuals with salary, one house property and other income up to ₹50 lakh. ITR-4 is for presumptive business or professional income under 44AD/44ADA/44AE up to ₹50 lakh. ITR-2 covers capital gains and other cases without business income. ITR-3 is for business or professional income with regular books. Go2GST suggests the form from your figures.",
    href: "/itr",
  },
  {
    id: "capital-gains", kind: "income-tax", asOf: "2026-12", title: "Tax on capital gains and crypto",
    keywords: "capital gains ltcg stcg 112a 111a equity 12.5% 20% 1.25 lakh crypto vda 30% 115bbh",
    body: "From 23 July 2024: short-term gains on listed equity (section 111A) are taxed at 20%; long-term gains on listed equity (section 112A) at 12.5% above an annual exemption of ₹1.25 lakh; other long-term gains at 12.5% without indexation. Gains on crypto and other virtual digital assets are taxed at a flat 30% under section 115BBH with no deductions or set-off of losses.",
  },
  {
    id: "new-act", kind: "income-tax", asOf: "2026-12", title: "Income-tax Act, 2025",
    keywords: "income-tax act 2025 new act 1961 replaced section numbers tax year fy 2026-27",
    body: "The Income-tax Act, 2025 replaced the Income-tax Act, 1961 from 1 April 2026, renumbering sections and using the term 'tax year'. Returns for FY 2025-26 (AY 2026-27) are still governed by the 1961 Act, which is what Go2GST's ITR computation follows. Check the corresponding new section numbers for income earned from April 2026.",
  },
  // ─── TDS ──────────────────────────────────────────────────────────────────
  {
    id: "tds-thresholds", kind: "tds", asOf: "2026-12", title: "Common TDS sections and thresholds (FY 2025-26)",
    keywords: "tds 194c 194j 194h 194i 194a 194q rent contractor professional fees commission threshold deduct",
    body: "From 1 April 2025: 194C contractors 1% (individuals and HUFs) or 2% (others), when a single payment exceeds ₹30,000 or the year's total exceeds ₹1 lakh; 194J professional fees 10% (2% for technical services) above ₹50,000 a year; 194H commission 2% above ₹20,000; 194-I rent 10% on land and buildings and 2% on plant and machinery above ₹50,000 a month; 194A interest from non-banks 10% above ₹10,000; 194Q purchase of goods 0.1% above ₹50 lakh from one seller, for buyers with turnover over ₹10 crore. Without the payee's PAN the rate is generally 20%.",
  },
  // ─── Using Go2GST ─────────────────────────────────────────────────────────
  {
    id: "app-scan", kind: "app", asOf: "2026-12", title: "How to scan a bill in Go2GST",
    keywords: "scan upload bill photo pdf capture add invoice how to start first",
    body: "Open Scan a bill and upload a photo or PDF of a purchase invoice. Go2GST reads the supplier, GSTIN, invoice number, date, HSN codes and tax, checks the GSTIN and the arithmetic, and decides whether the credit is eligible. Check the fields, correct anything that is wrong, and save. Clear, flat photos in good light read best. You can also forward bills to the Telegram bot after linking it in Settings.",
    href: "/scan",
  },
  {
    id: "app-import", kind: "app", asOf: "2026-12", title: "Importing existing data",
    keywords: "import tally csv excel bulk gstr json existing data migrate",
    body: "Use Bring in old records to upload a Tally XML export or a CSV of invoices. Bank statements go on Bank statements, and GSTR-2B goes on Find missing credit. Excel files are not imported.",
    href: "/import",
  },
  {
    id: "app-2b", kind: "app", asOf: "2026-12", title: "Running GSTR-2B matching in Go2GST",
    keywords: "upload 2b json reconcile go2gst missing supplier follow up reminder",
    body: "Download your GSTR-2B JSON from the GST portal (Returns, GSTR-2B), open GSTR-2B matching and upload it. Go2GST sorts credit into matched, missing from 2B, missing from your books and value mismatches, and drafts reminders to suppliers who have not filed.",
    href: "/reconciliation",
  },
  {
    id: "app-returns", kind: "app", asOf: "2026-12", title: "Preparing GSTR-1 and GSTR-3B drafts",
    keywords: "prepare return draft gstr-1 json export gstr-3b summary download file portal",
    body: "Open Monthly GST return, pick last month, download the GSTR-1 JSON after the checks pass, and copy the GSTR-3B figures into the GST portal. Credit is counted only for bills that appear in the GSTR-2B you uploaded. Go2GST does not file the return for you.",
    href: "/reports",
  },
  {
    id: "app-ca", kind: "app", asOf: "2026-12", title: "Working with your accountant",
    keywords: "ca accountant invite share access review approve client",
    body: "Your CA can invite you from their Go2GST account; you accept the invitation in Accountant access, and you can revoke it at any time. You can submit a month's GSTR-1 and GSTR-3B drafts for review, and your CA approves them or asks for changes.",
    href: "/ca",
  },
  {
    id: "app-itr", kind: "app", asOf: "2026-12", title: "Preparing your income tax return in Go2GST",
    keywords: "itr prepare compute income tax return go2gst regime worksheet export json",
    body: "Open Income tax return. Go2GST can pull business income and expenses from your GST records, then you add salary, other income, deductions and taxes already paid. It compares both regimes, suggests the form, builds an advance tax schedule and exports a worksheet. Reconcile with Form 26AS and AIS before filing.",
    href: "/itr",
  },
  {
    id: "app-plans", kind: "app", asOf: "2026-12", title: "Plans and limits",
    keywords: "plan price free pro 299 limit quota usage trial upgrade",
    body: `Free includes ${plans.free.captures} captures and up to ${plans.free.requests} shared AI requests a month. Pro is ${proPrice} a month including GST for ${plans.pro.captures} captures and up to ${plans.pro.requests} shared requests. The one-time ${plans.trial.days}-day trial raises monthly limits to ${plans.trial.captures} captures and up to ${plans.trial.requests} shared requests. A scan usually needs two calls. Chat and failed or backup calls also count. Personal keys save shared requests but not captures. Check Your plan for your effective limits and usage.`,
    href: "/billing",
  },
];
