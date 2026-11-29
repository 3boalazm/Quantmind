import { ArrowLeftRight, Banknote, CalendarCheck, ClipboardCheck, FlaskConical, LayoutDashboard, LineChart, ListChecks, Receipt, Settings, Settings2, TrendingUp, Wallet, type LucideIcon } from "lucide-react";

export interface NavItem {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  /** Short name for the bottom bar on a phone, where four entries share one row. */
  short?: string;
  /** One of the four entries kept on the bottom bar; the rest are behind «المزيد». */
  primary?: boolean;
}

export interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
}

/** The app is two interfaces behind one sign-in: following the investments, or following income and spending. */
export type Mode = "invest" | "budget";

export interface ModeInfo {
  label: string;
  /** Shown under the app name in the rail. */
  tagline: string;
  home: string;
  icon: LucideIcon;
  sections: NavSection[];
}

export const MODES: Record<Mode, ModeInfo> = {
  invest: {
    label: "الاستثمار",
    tagline: "محفظة متوافقة مع الشريعة",
    home: "/",
    icon: TrendingUp,
    sections: [
      {
        id: "portfolio",
        label: "المحفظة",
        items: [
          { id: "dashboard", href: "/", label: "لوحة المحفظة", short: "المحفظة", primary: true, icon: LayoutDashboard },
          { id: "plan", href: "/plan", label: "خطة الشراء", short: "الخطة", primary: true, icon: ListChecks },
          { id: "ledger", href: "/ledger", label: "العمليات", short: "العمليات", primary: true, icon: ArrowLeftRight },
          { id: "follow-up", href: "/follow-up", label: "المتابعة", short: "المتابعة", primary: true, icon: ClipboardCheck },
          { id: "prices", href: "/prices", label: "الأسعار والأرصدة", icon: LineChart },
        ],
      },
      {
        id: "lab",
        label: "تجارب",
        items: [{ id: "lab", href: "/lab", label: "دفاتر الكريبتو", icon: FlaskConical }],
      },
      {
        id: "system",
        label: "النظام",
        items: [{ id: "settings", href: "/settings", label: "الإعدادات", icon: Settings }],
      },
    ],
  },
  budget: {
    label: "الدخل والمصاريف",
    tagline: "ميزانية الشهر",
    home: "/budget",
    icon: Wallet,
    sections: [
      {
        id: "budget",
        label: "الميزانية",
        items: [
          { id: "budget", href: "/budget", label: "نظرة عامة", short: "نظرة عامة", primary: true, icon: Wallet },
          { id: "budget-spend", href: "/budget/spend", label: "مصروف جديد", short: "مصروف", primary: true, icon: Receipt },
          { id: "budget-income", href: "/budget/income", label: "دخل وتوزيع", short: "دخل", primary: true, icon: Banknote },
          { id: "budget-close", href: "/budget/close", label: "التقارير والإقفال", short: "الإقفال", primary: true, icon: CalendarCheck },
        ],
      },
      {
        id: "budget-system",
        label: "النظام",
        items: [{ id: "budget-setup", href: "/budget/setup", label: "إعداد الميزانية", icon: Settings2 }],
      },
    ],
  },
};

export const MODE_ORDER: Mode[] = ["invest", "budget"];

/** Which interface a path belongs to. */
export function modeOf(pathname: string): Mode {
  return pathname === "/budget" || pathname.startsWith("/budget/") ? "budget" : "invest";
}

/**
 * The entry that is on screen: the most specific one wins, so "/budget/spend" does not also light up "/budget".
 * Shared by the side rail and the bottom bar so the two never disagree.
 */
export function activeNavHref(pathname: string, items: NavItem[]): string | undefined {
  return items
    .map((item) => item.href)
    .filter((href) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0];
}
