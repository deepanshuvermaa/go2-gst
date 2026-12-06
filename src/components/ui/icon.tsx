import type { CSSProperties } from "react";
import {
  BarChart3, BookOpen, Building2, ClipboardList, Coins, FileDown, FileText, FolderOpen, GitCompareArrows, Handshake,
  IndianRupee, Landmark, LayoutDashboard, LineChart, MessageCircle, MessageSquare, PiggyBank, ReceiptText, ScanLine,
  Search, Settings, Shapes, ShieldCheck, Sparkles, Store, Upload, Users, Wallet, Calculator, LogOut,
  type LucideIcon,
} from "lucide-react";

const ICONS = {
  dashboard: LayoutDashboard, scan: ScanLine, import: FileDown, chat: MessageSquare, bills: ReceiptText,
  vendors: Store, financials: LineChart, reports: FileText, "ca-report": ClipboardList, reconciliation: GitCompareArrows,
  segregation: Shapes, audit: ShieldCheck, itr: Landmark, bank: Building2, settings: Settings, coins: Coins,
  rupee: IndianRupee, savings: PiggyBank, wallet: Wallet, upload: Upload, search: Search, handshake: Handshake,
  ai: Sparkles, chart: BarChart3, guide: BookOpen, users: Users, folder: FolderOpen, message: MessageCircle,
  calculator: Calculator, logout: LogOut,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, className, style, title }: {
  name: IconName; size?: number; className?: string; style?: CSSProperties; title?: string;
}) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      size={size}
      strokeWidth={1.75}
      className={className}
      style={{ flexShrink: 0, ...style }}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    />
  );
}
