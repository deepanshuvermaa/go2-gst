import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ToolsChrome } from "../chrome";
import { ToolPanel } from "../calculators";
import { TOOLS } from "../registry";

const find = (slug: string) => TOOLS.find((tool) => tool.slug === slug);

export function generateStaticParams() {
  return TOOLS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const tool = find((await params).slug);
  if (!tool) return {};
  return { title: `${tool.title} | Go2GST`, description: tool.description, alternates: { canonical: `/tools/${tool.slug}` } };
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const tool = find((await params).slug);
  if (!tool) notFound();
  return (
    <ToolsChrome>
      <Link href="/tools" className="text-[14px] text-[#4b4f4a] hover:text-[#121212]">All calculators</Link>
      <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.03em] md:text-[38px]">{tool.question}</h1>
      <p className="mt-2 max-w-[620px] text-[16px] text-[#4b4f4a]">{tool.blurb}</p>
      <div className="mt-7"><ToolPanel slug={tool.slug} /></div>
      <nav aria-label="Other calculators" className="mt-10">
        <h2 className="text-[15px] font-semibold">Other free calculators</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {TOOLS.filter((t) => t.slug !== tool.slug).map((t) => (
            <li key={t.slug}><Link href={`/tools/${t.slug}`} className="inline-block rounded-full border border-[#d9dcd8] bg-white px-3.5 py-1.5 text-[14px] hover:border-[#121212]">{t.name}</Link></li>
          ))}
        </ul>
      </nav>
    </ToolsChrome>
  );
}
