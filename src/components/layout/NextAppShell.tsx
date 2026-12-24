"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { SessionTimeout, broadcastManualLogout } from "@/components/SessionTimeout";
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Building2,
  UsersRound,
  Settings2,
  Database,
  LogOut,
  Shield,
  RefreshCw,
  BellRing,
  BarChart3,
  KanbanSquare,
  DollarSign,
  UserCog,
  ChevronDown,
  ChevronRight,
  Sun,
  Moon,
  Plus,
  Inbox,
  Target,
  UserSearch,
  Wallet,
  Receipt,
  FileText,
  FileCheck2,
  CreditCard,
  CalendarClock,
  Landmark,
  TrendingUp,
  Award,
  HandCoins,
  ReceiptText,
  LifeBuoy,
  Ticket,
  FileSearch,
  PackageCheck,
  Boxes,
  History,
  Upload,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { NotificationsProvider } from "@/components/notifications/NotificationsProvider";
import type { NotificationItem } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/theme";
import type { UserRole } from "@/lib/rbac";

type NavItem = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  /** Granular permission key; item is hidden when the resolved level is "none". */
  perm?: string;
};

type NavGroup = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavItem[];
  roles?: UserRole[];
  expandable?: boolean;
};

const groups: NavGroup[] = [
  {
    label: "Dashboard",
    icon: LayoutDashboard,
    items: [{ to: "/dashboard", label: "Overview", icon: LayoutDashboard }],
  },
  {
    label: "Analytics",
    icon: BarChart3,
    roles: ["admin", "management", "team_lead"],
    items: [{ to: "/analytics", label: "Analytics", icon: BarChart3 }],
  },
  {
    label: "Sales",
    icon: Briefcase,
    roles: ["admin", "management", "team_lead", "do", "operation"],
    items: [
      { to: "/deals", label: "Deals", icon: Briefcase },
      { to: "/deals/new", label: "New Deal", icon: Plus },
      { to: "/pipeline", label: "Pipeline", icon: KanbanSquare },
      { to: "/clients", label: "Clients", icon: Building2 },
      { to: "/leads/referral", label: "Referral Leads", icon: Inbox },
      {
        to: "/leads/unassigned",
        label: "Unassigned Leads",
        icon: Inbox,
        roles: ["admin", "management", "team_lead"],
      },
      { to: "/tasks", label: "Tasks", icon: CalendarClock },
    ],
  },
  {
    label: "Operations",
    icon: RefreshCw,
    roles: ["admin", "management", "team_lead", "do", "operation"],
    items: [
      { to: "/renewals", label: "Renewals", icon: RefreshCw },
      {
        to: "/renewals/reminders",
        label: "Renewal Reminders",
        icon: BellRing,
        perm: "renewals.reminders",
      },
      {
        to: "/income",
        label: "Income",
        icon: DollarSign,
        roles: ["admin", "management"],
      },
    ],
  },
  {
    label: "HRMS",
    icon: UsersRound,
    items: [
      {
        to: "/hrms",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: ["admin", "management", "accounts"],
      },
      {
        to: "/hrms/employees",
        label: "Employees",
        icon: Users,
        roles: ["admin", "management", "team_lead", "accounts"],
      },
      {
        to: "/hrms/expenses",
        label: "Expenses",
        icon: Receipt,
        roles: ["admin", "management", "team_lead", "do", "operation", "accounts"],
      },
      {
        to: "/hrms/attendance",
        label: "Attendance",
        icon: CalendarClock,
        roles: ["admin", "management", "team_lead", "do", "operation", "accounts"],
        perm: "hrms.attendance",
      },
      {
        to: "/hrms/leaves",
        label: "Leaves & Settlements",
        icon: CalendarClock,
        roles: ["admin", "management", "team_lead", "do", "operation", "accounts"],
      },
      {
        to: "/hrms/payroll",
        label: "Payroll & Perks",
        icon: HandCoins,
        roles: ["admin", "management", "team_lead", "do", "operation", "accounts"],
      },
      {
        to: "/hrms/payroll-reports",
        label: "Commission & KPI Reports",
        icon: TrendingUp,
        roles: ["admin", "management", "accounts"],
      },
      {
        to: "/hrms/asset-requests",
        label: "Asset Requests",
        icon: Boxes,
        roles: ["admin", "management", "team_lead", "do", "operation", "accounts"],
      },
      {
        to: "/hrms/performance",
        label: "KPIs & OKRs",
        icon: Award,
        roles: ["admin", "management", "team_lead", "do", "operation", "accounts"],
      },
      {
        to: "/hrms/queries",
        label: "Query Tracking",
        icon: LifeBuoy,
        roles: ["admin", "management", "team_lead", "do", "operation", "accounts"],
      },
      {
        to: "/hrms/cost",
        label: "Employee Cost & P&L",
        icon: TrendingUp,
        roles: ["admin", "management", "accounts"],
      },
      {
        to: "/review",
        label: "Review User",
        icon: UserSearch,
        roles: ["admin", "management", "team_lead", "accounts"],
      },
    ],
  },
  {
    label: "Admin",
    icon: UserCog,
    roles: ["admin", "management"],
    items: [
      {
        to: "/users",
        label: "User Management",
        icon: Users,
        roles: ["admin"],
      },
      {
        to: "/branches",
        label: "Branches",
        icon: Building2,
        roles: ["admin"],
      },
      { to: "/teams", label: "Teams", icon: UsersRound, roles: ["admin"] },
      { to: "/assets", label: "Assets", icon: Boxes },
      {
        to: "/permissions",
        label: "Access & Permissions",
        icon: Shield,
        roles: ["admin", "management"],
      },
      { to: "/targets", label: "Monthly Targets", icon: Target },
      { to: "/activity", label: "Activity Log", icon: History },
    ],
  },
  {
    label: "Accounts",
    icon: Wallet,
    items: [
      {
        to: "/accounts",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: ["admin", "management", "accounts"],
        perm: "accounts.dashboard",
      },
      {
        to: "/accounts/receivables",
        label: "Receivables",
        icon: Receipt,
        perm: "accounts.receivables",
      },
      {
        to: "/accounts/payables",
        label: "Payables",
        icon: Wallet,
        roles: ["admin", "management", "accounts"],
        perm: "accounts.payables",
      },
      {
        to: "/accounts/expenses",
        label: "Expense Ledger",
        icon: ReceiptText,
        roles: ["admin", "management", "accounts"],
        perm: "accounts.payables",
      },
      {
        to: "/accounts/sales",
        label: "Sales",
        icon: TrendingUp,
        roles: ["admin", "management", "accounts"],
        perm: "accounts.sales",
      },
      {
        to: "/accounts/tax",
        label: "Tax",
        icon: Landmark,
        roles: ["admin", "management", "accounts"],
        perm: "accounts.taxes",
      },
      {
        to: "/accounts/b2b",
        label: "B2B Commission",
        icon: HandCoins,
        roles: ["admin", "management", "accounts"],
        perm: "accounts.b2b",
      },
      {
        to: "/accounts/installments",
        label: "Installments",
        icon: CalendarClock,
        perm: "accounts.installments",
      },
      {
        to: "/accounts/invoices",
        label: "Invoices",
        icon: FileText,
        perm: "operations.invoice_issue",
      },
      {
        to: "/accounts/approvals",
        label: "Invoice Approvals",
        icon: FileCheck2,
        roles: ["admin", "management", "accounts"],
        perm: "operations.invoice_issue",
      },
      {
        to: "/accounts/payments",
        label: "Payments",
        icon: CreditCard,
        perm: "operations.payments",
      },
      {
        to: "/accounts/reports",
        label: "Finance Reports",
        icon: BarChart3,
        roles: ["admin", "management", "accounts"],
        perm: "accounts.dashboard",
      },
    ],
  },
  {
    label: "Operations Dept",
    icon: Landmark,
    roles: ["admin", "management", "team_lead", "do", "operation"],
    items: [
      {
        to: "/operations",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: ["admin", "management", "operation"],
      },
      {
        to: "/operations/underwriting",
        label: "Underwriting",
        icon: FileSearch,
      },
      {
        to: "/operations/commissions",
        label: "Commissions",
        icon: HandCoins,
        roles: ["admin", "management", "operation"],
      },
      {
        to: "/operations/performance",
        label: "Employee Performance",
        icon: Award,
        roles: ["admin", "management", "operation"],
      },
      {
        to: "/operations/expenses",
        label: "Expenses",
        icon: ReceiptText,
        roles: ["admin", "management", "operation"],
      },
      {
        to: "/operations/reimbursements",
        label: "Reimbursements",
        icon: HandCoins,
      },
      {
        to: "/operations/dispatch",
        label: "Dispatch Record",
        icon: PackageCheck,
      },
      { to: "/operations/refunds", label: "Refunds", icon: HandCoins },
      {
        to: "/operations/ex-gratia",
        label: "Ex Gratia Payments",
        icon: HandCoins,
        roles: ["admin", "management", "operation"],
      },
      {
        to: "/operations/reports",
        label: "Ops Reports",
        icon: BarChart3,
        roles: ["admin", "management", "operation"],
      },
    ],
  },
  {
    label: "Service Desk",
    icon: LifeBuoy,
    roles: ["admin", "management", "team_lead", "do", "operation"],
    items: [
      { to: "/tickets", label: "Dashboard", icon: LayoutDashboard },
      {
        to: "/tickets/all",
        label: "All Tickets",
        icon: Ticket,
        roles: ["admin", "management", "operation"],
      },
      { to: "/tickets/mine", label: "My Tickets", icon: Inbox },
      {
        to: "/tickets/team",
        label: "Team Tickets",
        icon: UsersRound,
        roles: ["admin", "management", "team_lead", "operation"],
      },
      {
        to: "/tickets/sla",
        label: "SLA",
        icon: CalendarClock,
        roles: ["admin", "management", "team_lead", "operation"],
      },
      { to: "/tickets/reports", label: "Reports", icon: BarChart3 },
      { to: "/tasks", label: "Tasks", icon: CalendarClock },
    ],
  },
  {
    label: "Master Data",
    icon: Database,
    roles: ["admin", "management"],
    expandable: true,
    items: [
      { to: "/master?tab=companies", label: "Insurance Companies", icon: Building2 },
      { to: "/master?tab=commission", label: "Commission Settings", icon: DollarSign },
      { to: "/master?tab=types", label: "Products", icon: Database },
      { to: "/master?tab=stages", label: "Pipeline Stages", icon: KanbanSquare },
      { to: "/master/travel-commission", label: "Travel Commission", icon: DollarSign },
    ],
  },
  {
    label: "Settings",
    icon: Settings2,
    items: [{ to: "/settings", label: "Settings", icon: Settings2 }],
  },
];

/**
 * Resolves the single most-specific active navigation item for the current URL
 * (supporting both nested sub-routes like `/renewals` vs `/renewals/reminders`
 * and query-tab links like `/master?tab=companies`).
 */
function resolveActiveNavTarget(
  items: NavItem[],
  pathname: string,
  searchString: string,
): string | null {
  const currentParams = new URLSearchParams(searchString);
  let bestTarget: string | null = null;
  let bestScore = -1;

  for (const item of items) {
    const [basePath, queryStr] = item.to.split("?");
    let score = -1;

    if (queryStr) {
      if (pathname === basePath) {
        const itemParams = new URLSearchParams(queryStr);
        let allMatch = true;
        for (const [k, v] of itemParams.entries()) {
          if (currentParams.get(k) !== v) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          score = basePath.length + 2000;
        } else if (
          basePath === "/master" &&
          !currentParams.get("tab") &&
          itemParams.get("tab") === "companies"
        ) {
          score = basePath.length + 1500;
        }
      }
    } else if (pathname === basePath) {
      score = basePath.length + 1000;
    } else if (pathname.startsWith(basePath + "/")) {
      score = basePath.length;
    }

    if (score > bestScore) {
      bestScore = score;
      bestTarget = item.to;
    }
  }

  return bestTarget;
}

interface NextAppShellProps {
  children: ReactNode;
  session: {
    profileId: string;
    fullName: string;
    email: string;
    role: UserRole;
  };
  canViewPipeline?: boolean;
  /** Granular permission visibility map resolved on the server. */
  perms?: Record<string, boolean>;
  initialNotifications?: NotificationItem[];
  initialUnread?: number;
}

export function NextAppShell({
  children,
  session,
  canViewPipeline = true,
  perms,
  initialNotifications = [],
  initialUnread = 0,
}: NextAppShellProps) {
  const { theme, toggle } = useTheme();
  const pathname = usePathname() ?? "/dashboard";
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // The mobile sheet stays mounted across route changes, so close it once navigation lands.
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem("bms_sidebar_collapsed") === "1") {
        setDesktopCollapsed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleDesktopSidebar = () => {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("bms_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const sidebar = (
    <Suspense fallback={<div className="h-full" />}>
      <SidebarBody
        session={session}
        canViewPipeline={canViewPipeline}
        perms={perms}
        pathname={pathname}
        onNavigate={() => setMobileNavOpen(false)}
      />
    </Suspense>
  );

  return (
    <NotificationsProvider
      profileId={session.profileId}
      initialItems={initialNotifications}
      initialUnread={initialUnread}
    >
      <div className="flex min-h-screen w-full bg-background">
        <aside
          className={cn(
            "hidden md:flex shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border relative transition-[width] duration-200 ease-out",
            desktopCollapsed ? "w-0 overflow-hidden border-r-0" : "w-64",
          )}
        >
          {!desktopCollapsed && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleDesktopSidebar}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="absolute top-3 right-2 z-20 h-7 w-7 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/60"
            >
              <PanelLeftClose className="h-4 w-4" />
            </Button>
          )}
          {sidebar}
        </aside>

        <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
          <SheetContent
            side="left"
            aria-describedby={undefined}
            className="w-72 max-w-[85vw] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground [&>button]:text-sidebar-foreground/70"
          >
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            {sidebar}
          </SheetContent>
        </Sheet>

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/95 px-3 py-2 backdrop-blur md:hidden">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0"
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <Link href="/dashboard" className="flex min-w-0 items-center gap-2">
              <span className="inline-flex items-center rounded-md px-1.5 py-0.5 dark:bg-white/95">
                <img
                  src="/insurekar-logo.webp"
                  alt="Insurekar"
                  className="h-7 w-auto max-w-[120px] object-contain"
                />
              </span>
            </Link>
            <div className="ml-auto flex items-center gap-1">
              <NotificationBell variant="header" className="h-9 w-9 shrink-0" />
              <Button
                variant="ghost"
                size="icon"
                onClick={toggle}
                title="Toggle theme"
                aria-label="Toggle theme"
                className="h-9 w-9 shrink-0"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </div>
          </header>
          <main className="flex-1 min-w-0 relative">
            {desktopCollapsed && (
              <div className="hidden md:flex items-center px-4 pt-3 -mb-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleDesktopSidebar}
                  title="Expand sidebar"
                  aria-label="Expand sidebar"
                  className="h-7 px-2 text-xs gap-1.5"
                >
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                  Menu
                </Button>
              </div>
            )}
            {children}
          </main>
        </div>
        <SessionTimeout />
      </div>
    </NotificationsProvider>
  );
}

function SidebarBody({
  session,
  canViewPipeline,
  perms,
  pathname,
  onNavigate,
}: {
  session: NextAppShellProps["session"];
  canViewPipeline: boolean;
  perms?: Record<string, boolean>;
  pathname: string;
  onNavigate?: () => void;
}) {
  const { signOut } = useClerk();
  const { theme, toggle } = useTheme();
  const searchParams = useSearchParams();
  const searchString = searchParams?.toString() ?? "";

  const visibleGroups = groups
    .filter((g) => !g.roles || g.roles.includes(session.role))
    .map((g) => ({
      ...g,
      items: g.items.filter(
        (i) =>
          (!i.roles || i.roles.includes(session.role)) &&
          (i.to !== "/pipeline" || canViewPipeline) &&
          (!i.perm || perms?.[i.perm] !== false),
      ),
    }))
    .filter((g) => g.items.length > 0);

  const activeTo = resolveActiveNavTarget(
    visibleGroups.flatMap((g) => g.items),
    pathname,
    searchString,
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-4 py-4 border-b border-sidebar-border">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-3 transition-opacity hover:opacity-90"
        >
          <div className="flex h-9 shrink-0 items-center justify-center rounded-md bg-white px-2 shadow-xs">
            <img
              src="/insurekar-logo.webp"
              alt="Insurekar"
              className="h-6 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold leading-tight text-sidebar-foreground">
              Insurekar
            </div>
            <div className="truncate text-[11px] leading-tight text-sidebar-foreground/60">
              BMS &amp; ERP
            </div>
          </div>
        </Link>
      </div>

      <nav className="flex-1 px-2 py-3 space-y-1 overflow-y-auto">
        {visibleGroups.map((g) => {
          if (g.items.length === 1 && !g.expandable) {
            const item = g.items[0];
            const active = item.to === activeTo;
            const Icon = item.icon;
            return (
              <Link
                key={g.label}
                href={item.to}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          }

          return (
            <NavSection
              key={g.label}
              group={g}
              activeTo={activeTo}
              onNavigate={onNavigate}
            />
          );
        })}
      </nav>

      <div className="p-3 border-t border-sidebar-border space-y-2">
        <div className="px-2 py-1.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium truncate">{session.fullName || session.email}</div>
            <div className="text-xs uppercase tracking-wider text-sidebar-foreground/60">
              {session.role.replace("_", " ")}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <NotificationBell
              variant="sidebar"
              className="h-7 w-7 text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent/60"
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              title="Toggle theme"
              aria-label="Toggle theme"
              className="text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent/60 h-7 w-7"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            broadcastManualLogout();
            void signOut({ redirectUrl: "/sign-in" });
          }}
          className="w-full justify-start text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent/60"
        >
          <LogOut className="w-4 h-4 mr-2" /> Sign out
        </Button>
      </div>
    </div>
  );
}

function NavSection({
  group,
  activeTo,
  onNavigate,
}: {
  group: NavGroup;
  activeTo: string | null;
  onNavigate?: () => void;
}) {
  const hasActive = group.items.some((i) => i.to === activeTo);
  const [open, setOpen] = useState(hasActive);
  useEffect(() => {
    if (hasActive) setOpen(true);
  }, [hasActive]);
  const Icon = group.icon;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-md text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground transition-colors"
      >
        <span className="flex items-center gap-3">
          <Icon className="w-4 h-4 shrink-0" />
          <span>{group.label}</span>
        </span>
        {group.expandable ? (
          open ? (
            <ChevronDown className="w-3.5 h-3.5 opacity-60" />
          ) : (
            <Plus className="w-3.5 h-3.5 opacity-60" />
          )
        ) : open ? (
          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
        )}
      </button>
      {open && (
        <div className="mt-0.5 ml-4 pl-3 border-l border-sidebar-border/70 space-y-0.5">
          {group.items.map((item) => {
            const active = item.to === activeTo;
            const ItemIcon = item.icon;
            return (
              <Link
                key={`${item.to}-${item.label}`}
                href={item.to}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                    : "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
                )}
              >
                <ItemIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
