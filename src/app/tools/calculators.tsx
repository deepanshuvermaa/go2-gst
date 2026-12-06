"use client";

import { useState } from "react";
import { gst, gratuity, gstLateFee, hra, incomeTax, takeHome, type AgeBracket } from "@/lib/calculators";
import { GstTools } from "./gst-tools";
import type { ToolSlug } from "./registry";

const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const num = (v: string) => { const n = Number(v.replace(/,/g, "")); return Number.isFinite(n) && n >= 0 ? n : 0; };

function Money({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-[14px] font-medium text-[#121212]">{label}</span>
      {hint && <span className="mt-0.5 block text-[13px] text-[#6b7069]">{hint}</span>}
      <span className="mt-1.5 flex h-11 items-center rounded-[10px] border border-[#d9dcd8] bg-white focus-within:border-[#3b5bdb] focus-within:ring-2 focus-within:ring-[#3b5bdb]/15">
        <span className="pl-3 text-[15px] text-[#6b7069]">₹</span>
        <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0"
          className="h-full w-full rounded-[10px] bg-transparent px-2 text-[16px] tabular-nums outline-none" />
      </span>
    </label>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="text-[14px] font-medium text-[#121212]">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={`min-h-[40px] rounded-[10px] border px-3.5 text-[14px] ${value === v ? "border-[#121212] bg-[#121212] text-white" : "border-[#d9dcd8] bg-white text-[#121212] hover:border-[#9aa09a]"}`}>{text}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Answer({ headline, rows, note }: { headline: React.ReactNode; rows: [string, string][]; note?: string }) {
  return (
    <div aria-live="polite" className="rounded-[16px] bg-[#121212] p-5 text-white md:p-6">
      <p className="text-[20px] font-semibold leading-snug tracking-[-0.01em] md:text-[24px]">{headline}</p>
      <dl className="mt-4 divide-y divide-white/10 text-[14px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-white/65">{k}</dt><dd className="tabular-nums">{v}</dd></div>
        ))}
      </dl>
      {note && <p className="mt-3 text-[13px] text-white/55">{note}</p>}
    </div>
  );
}

const Layout = ({ inputs, answer }: { inputs: React.ReactNode; answer: React.ReactNode }) => (
  <div className="grid gap-6 md:grid-cols-[1fr_1fr] md:items-start">
    <div className="space-y-5 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">{inputs}</div>
    <div className="md:sticky md:top-6">{answer}</div>
  </div>
);

function IncomeTax() {
  const [salary, setSalary] = useState("1500000");
  const [other, setOther] = useState("");
  const [age, setAge] = useState<AgeBracket>("BELOW_60");
  const [s80C, set80C] = useState("");
  const [s80D, set80D] = useState("");
  const [hraExempt, setHra] = useState("");
  const [homeLoan, setHomeLoan] = useState("");
  const t = incomeTax({ salary: num(salary), otherIncome: num(other), age, deductions: { s80C: num(s80C), s80D: num(s80D), hraExempt: num(hraExempt), homeLoanInterest: num(homeLoan), professionalTax: 0 } });
  return (
    <Layout
      inputs={<>
        <Money label="Yearly salary" hint="Gross salary before any deductions, as on your Form 16 or payslips" value={salary} onChange={setSalary} />
        <Money label="Other income in the year" hint="Bank and FD interest, rent you earn, and so on" value={other} onChange={setOther} />
        <Choice label="Your age" value={age} onChange={setAge} options={[["BELOW_60", "Below 60"], ["SENIOR", "60 to 79"], ["SUPER_SENIOR", "80 or more"]]} />
        <details className="rounded-[12px] bg-[#f6f7f5] p-4">
          <summary className="cursor-pointer text-[14px] font-medium">Savings and rent (count only in the old regime)</summary>
          <div className="mt-4 space-y-4">
            <Money label="Tax-saving investments" hint="PF, PPF, ELSS, life insurance, children's school fees. Up to ₹1.5 lakh counts" value={s80C} onChange={set80C} />
            <Money label="Health insurance premium" hint="For you and your family. Up to ₹25,000 counts (₹50,000 if you are 60+)" value={s80D} onChange={set80D} />
            <Money label="Tax-free part of HRA" hint="Not sure? Use the HRA calculator" value={hraExempt} onChange={setHra} />
            <Money label="Home loan interest" hint="For the house you live in. Up to ₹2 lakh counts" value={homeLoan} onChange={setHomeLoan} />
          </div>
        </details>
      </>}
      answer={<Answer
        headline={t.saving === 0 ? `Both regimes cost the same: ${inr(t.newTax)}.` : <>The <u>{t.better} regime</u> saves you {inr(t.saving)} this year.</>}
        rows={[["Tax in the new regime", inr(t.newTax)], ["Tax in the old regime", inr(t.oldTax)], ["Monthly tax (better regime)", inr(Math.round(Math.min(t.newTax, t.oldTax) / 12))], ["Income taxed (new regime)", inr(t.newTaxable)], ["Income taxed (old regime)", inr(t.oldTaxable)]]}
        note="FY 2025-26 (the return you file in 2026). Includes the standard deduction, the section 87A rebate and 4% cess."
      />}
    />
  );
}

function Salary() {
  const [ctc, setCtc] = useState("1200000");
  const [basic, setBasic] = useState<"40" | "50">("50");
  const [pfFull, setPfFull] = useState<"capped" | "full">("capped");
  const [gratuityIn, setGratuityIn] = useState<"no" | "yes">("no");
  const [pt, setPt] = useState("2400");
  const p = takeHome({ ctc: num(ctc), basicPercent: Number(basic), pfOnFullBasic: pfFull === "full", gratuityInCtc: gratuityIn === "yes", professionalTax: num(pt) });
  return (
    <Layout
      inputs={<>
        <Money label="Yearly CTC" hint="Cost to company, as written in your offer letter" value={ctc} onChange={setCtc} />
        <Choice label="Basic salary as a share of CTC" value={basic} onChange={setBasic} options={[["40", "40%"], ["50", "50%"]]} />
        <Choice label="Provident fund (PF)" value={pfFull} onChange={setPfFull} options={[["capped", "On ₹15,000 a month (most common)"], ["full", "On full basic"]]} />
        <Choice label="Is gratuity part of your CTC?" value={gratuityIn} onChange={setGratuityIn} options={[["no", "No"], ["yes", "Yes"]]} />
        <Money label="Professional tax per year" hint="Set by your state. ₹2,400 to ₹2,500 in most states, ₹0 in some" value={pt} onChange={setPt} />
      </>}
      answer={<Answer
        headline={<>About {inr(p.monthly)} a month reaches your bank account.</>}
        rows={[["Yearly CTC", inr(num(ctc))], ["Employer PF (inside CTC)", `− ${inr(p.employerPf)}`], ...(p.gratuityShare ? [["Gratuity (inside CTC)", `− ${inr(p.gratuityShare)}`] as [string, string]] : []), ["Gross salary", inr(p.gross)], ["Your PF", `− ${inr(p.employeePf)}`], ["Professional tax", `− ${inr(p.professionalTax)}`], [`Income tax (${p.regime} regime)`, `− ${inr(p.incomeTax)}`], ["In hand per year", inr(p.yearly)]]}
        note="Your PF is still your money: it goes to your PF account. Bonuses and allowances that vary are not included."
      />}
    />
  );
}

function Gst() {
  const [amount, setAmount] = useState("10000");
  const [rate, setRate] = useState<"5" | "18" | "40">("18");
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [where, setWhere] = useState<"same" | "other">("same");
  const g = gst({ amount: num(amount), rate: Number(rate), includesGst: mode === "remove", interstate: where === "other" });
  return (
    <Layout
      inputs={<>
        <Choice label="What do you have?" value={mode} onChange={setMode} options={[["add", "Price before GST"], ["remove", "Price including GST"]]} />
        <Money label="Amount" value={amount} onChange={setAmount} />
        <Choice label="GST rate" value={rate} onChange={setRate} options={[["5", "5%"], ["18", "18%"], ["40", "40%"]]} />
        <Choice label="Where is the buyer?" value={where} onChange={setWhere} options={[["same", "Same state as seller"], ["other", "Another state"]]} />
      </>}
      answer={<Answer
        headline={mode === "add" ? <>The buyer pays {inr(g.total)}, of which {inr(g.tax)} is GST.</> : <>{inr(g.tax)} of this price is GST.</>}
        rows={[["Price before GST", inr(g.base)], ...(where === "same" ? [["CGST (to the centre)", inr(g.cgst)], ["SGST (to the state)", inr(g.sgst)]] as [string, string][] : [["IGST", inr(g.igst)] as [string, string]]), ["Total", inr(g.total)]]}
        note="Since 22 September 2025 most goods and services are taxed at 5% or 18%; 40% applies to luxury and harmful goods."
      />}
    />
  );
}

function Hra() {
  const [basic, setBasic] = useState("600000");
  const [hraReceived, setHraReceived] = useState("300000");
  const [rent, setRent] = useState("240000");
  const [city, setCity] = useState<"metro" | "other">("metro");
  const h = hra({ basic: num(basic), hraReceived: num(hraReceived), rentPaid: num(rent), metro: city === "metro" });
  return (
    <Layout
      inputs={<>
        <Money label="Yearly basic salary" hint="Add dearness allowance (DA) if you get it" value={basic} onChange={setBasic} />
        <Money label="Yearly HRA from your employer" hint="On your payslip as house rent allowance" value={hraReceived} onChange={setHraReceived} />
        <Money label="Rent you paid in the year" value={rent} onChange={setRent} />
        <Choice label="Where do you live?" value={city} onChange={setCity} options={[["metro", "Delhi, Mumbai, Kolkata or Chennai"], ["other", "Any other city"]]} />
      </>}
      answer={<Answer
        headline={<>{inr(h.exempt)} of your HRA is tax free. You pay tax on {inr(h.taxable)}.</>}
        rows={[["HRA you received", inr(h.limits.received)], ["Rent minus 10% of basic", inr(h.limits.rentOverTenPercent)], [`${city === "metro" ? "50%" : "40%"} of basic`, inr(h.limits.shareOfSalary)]]}
        note="The tax-free part is the smallest of these three. HRA is only tax free in the old regime. Keep rent receipts; if rent is over ₹1 lakh a year, your landlord's PAN is needed."
      />}
    />
  );
}

function Gratuity() {
  const [basic, setBasic] = useState("50000");
  const [years, setYears] = useState("7");
  const [months, setMonths] = useState("7");
  const [act, setAct] = useState<"yes" | "no">("yes");
  const g = gratuity({ monthlyBasic: num(basic), years: Math.floor(num(years)), months: Math.min(11, Math.floor(num(months))), coveredByAct: act === "yes" });
  return (
    <Layout
      inputs={<>
        <Money label="Last monthly basic salary" hint="Add dearness allowance (DA) if you get it" value={basic} onChange={setBasic} />
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="text-[14px] font-medium">Years worked</span>
            <input inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value.replace(/\D/g, ""))} className="mt-1.5 h-11 w-full rounded-[10px] border border-[#d9dcd8] px-3 text-[16px]" /></label>
          <label className="block"><span className="text-[14px] font-medium">Extra months</span>
            <input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, ""))} className="mt-1.5 h-11 w-full rounded-[10px] border border-[#d9dcd8] px-3 text-[16px]" /></label>
        </div>
        <Choice label="Does your employer have 10 or more staff?" value={act} onChange={setAct} options={[["yes", "Yes"], ["no", "No"]]} />
      </>}
      answer={<Answer
        headline={g.eligible ? <>You can expect about {inr(g.amount)} in gratuity.</> : <>Gratuity is usually paid only after 5 full years with one employer.</>}
        rows={[["Years counted", String(g.serviceYears)], ["Gratuity", inr(g.amount)], ["Tax free", inr(g.taxFree)], ["Taxable", inr(g.taxable)]]}
        note="Formula: last basic × 15 × years ÷ 26 (÷ 30 for smaller employers). Up to ₹20 lakh is tax free for private-sector employees. The 5-year rule does not apply on death or disability."
      />}
    />
  );
}

function LateFee() {
  const [days, setDays] = useState("15");
  const [nil, setNil] = useState<"no" | "yes">("no");
  const [turnover, setTurnover] = useState("10000000");
  const [tax, setTax] = useState("50000");
  const f = gstLateFee({ daysLate: num(days), nilReturn: nil === "yes", turnover: num(turnover), taxPaidLate: num(tax) });
  return (
    <Layout
      inputs={<>
        <label className="block"><span className="text-[14px] font-medium">Days late</span>
          <span className="mt-0.5 block text-[13px] text-[#6b7069]">Count from the day after the due date (GSTR-3B is usually due on the 20th)</span>
          <input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} className="mt-1.5 h-11 w-full rounded-[10px] border border-[#d9dcd8] px-3 text-[16px]" /></label>
        <Choice label="Did you have any sales or purchases that month?" value={nil} onChange={setNil} options={[["no", "Yes, I did"], ["yes", "No, it was a nil month"]]} />
        <Money label="Last year's turnover" value={turnover} onChange={setTurnover} />
        <Money label="GST you paid late in cash" hint="Leave as 0 if no tax was due" value={tax} onChange={setTax} />
      </>}
      answer={<Answer
        headline={<>You owe about {inr(f.total)} on top of your tax.</>}
        rows={[["Late fee", inr(f.lateFee)], ["Most the late fee can reach", inr(f.cap)], ["Interest at 18% a year", inr(f.interest)]]}
        note="Late fee is per return, split equally between CGST and SGST. Interest applies only to tax paid in cash, not to input tax credit you use. File as soon as you can: the late fee grows every day until the cap."
      />}
    />
  );
}

const PANELS: Record<ToolSlug, () => React.ReactElement> = {
  "income-tax-calculator": IncomeTax, "salary-calculator": Salary, "gst-calculator": Gst, "hra-calculator": Hra,
  "gratuity-calculator": Gratuity, "gst-late-fee-calculator": LateFee, "gst-number-check": GstTools,
};

export function ToolPanel({ slug }: { slug: ToolSlug }) {
  const Panel = PANELS[slug];
  return <Panel />;
}
