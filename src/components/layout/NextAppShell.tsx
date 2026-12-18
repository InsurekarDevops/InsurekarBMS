"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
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
        to: "/hrms/employees",
        label: "Employees",
        icon: Users,
        roles: ["admin", "management", "team_lead"],
      },
      {
        to: "/hrms/expenses",
        label: "Expenses",
        icon: Receipt,
        roles: ["admin", "management", "team_lead", "do"],
      },
      {
        to: "/hrms/attendance",
        label: "Attendance",
        icon: CalendarClock,
        roles: ["admin", "management", "do"],
      },
      {
        to: "/hrms/payroll",
        label: "Payroll & Perks",
        icon: HandCoins,
        roles: ["admin", "management", "team_lead", "do"],
      },
      {
        to: "/hrms/asset-requests",
        label: "Asset Requests",
        icon: Boxes,
        roles: ["admin", "management", "team_lead", "do"],
      },
      {
        to: "/hrms/performance",
        label: "KPIs & OKRs",
        icon: Award,
        roles: ["admin", "management", "team_lead", "do"],
      },
      {
        to: "/hrms/queries",
        label: "Query Tracking",
        icon: LifeBuoy,
        roles: ["admin", "management", "team_lead", "do"],
      },
      {
        to: "/review",
        label: "Review User",
        icon: UserSearch,
        roles: ["admin", "management", "team_lead"],
      },
    ],
  },
  {
    label: "Admin",
    icon: UserCog,
    roles: ["admin", "management"],
    items: [
      { to: "/teams", label: "Teams", icon: UsersRound, roles: ["admin"] },
      {
        to: "/users",
        label: "User Management",
        icon: Users,
        roles: ["admin"],
      },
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
        roles: ["admin", "management"],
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
        roles: ["admin", "management"],
        perm: "accounts.payables",
      },
      {
        to: "/hrms/expenses",
        label: "Employee Expenses",
        icon: ReceiptText,
        roles: ["admin", "management"],
      },
      {
        to: "/accounts/expenses",
        label: "Expense Ledger",
        icon: ReceiptText,
        roles: ["admin", "management"],
        perm: "accounts.payables",
      },
      {
        to: "/accounts/sales",
        label: "Sales",
        icon: TrendingUp,
        roles: ["admin", "management"],
        perm: "accounts.sales",
      },
      {
        to: "/accounts/tax",
        label: "Tax",
        icon: Landmark,
        roles: ["admin", "management"],
        perm: "accounts.taxes",
      },
      {
        to: "/accounts/b2b",
        label: "B2B Commission",
        icon: HandCoins,
        roles: ["admin", "management"],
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
        roles: ["admin", "management"],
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
        roles: ["admin", "management"],
        perm: "accounts.dashboard",
      },
    ],
  },
  {
    label: "Operations Dept",
    icon: Landmark,
    items: [
      {
        to: "/operations",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: ["admin", "management"],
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
        roles: ["admin", "management"],
      },
      {
        to: "/operations/performance",
        label: "Employee Performance",
        icon: Award,
        roles: ["admin", "management"],
      },
      {
        to: "/operations/expenses",
        label: "Expenses",
        icon: ReceiptText,
        roles: ["admin", "management"],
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
        to: "/operations/reports",
        label: "Ops Reports",
        icon: BarChart3,
        roles: ["admin", "management"],
      },
    ],
  },
  {
    label: "Service Desk",
    icon: LifeBuoy,
    items: [
      { to: "/tickets", label: "Dashboard", icon: LayoutDashboard },
      {
        to: "/tickets/all",
        label: "All Tickets",
        icon: Ticket,
        roles: ["admin", "management"],
      },
      { to: "/tickets/mine", label: "My Tickets", icon: Inbox },
      {
        to: "/tickets/team",
        label: "Team Tickets",
        icon: UsersRound,
        roles: ["admin", "management", "team_lead"],
      },
      {
        to: "/tickets/sla",
        label: "SLA",
        icon: CalendarClock,
        roles: ["admin", "management", "team_lead"],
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
    ],
  },
  {
    label: "Settings",
    icon: Settings2,
    items: [{ to: "/settings", label: "Settings", icon: Settings2 }],
  },
];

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

  const sidebar = (
    <SidebarBody
      session={session}
      canViewPipeline={canViewPipeline}
      perms={perms}
      pathname={pathname}
      onNavigate={() => setMobileNavOpen(false)}
    />
  );

  return (
    <NotificationsProvider
      profileId={session.profileId}
      initialItems={initialNotifications}
      initialUnread={initialUnread}
    >
      <div className="flex min-h-screen w-full bg-background">
        <aside className="hidden md:flex w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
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
          <main className="flex-1 min-w-0">{children}</main>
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
        {groups.map((g) => {
          if (g.roles && !g.roles.includes(session.role)) return null;
          const visibleItems = g.items.filter(
            (i) =>
              (!i.roles || i.roles.includes(session.role)) &&
              (i.to !== "/pipeline" || canViewPipeline) &&
              (!i.perm || perms?.[i.perm] !== false),
          );
          if (visibleItems.length === 0) return null;

          if (visibleItems.length === 1 && !g.expandable) {
            const item = visibleItems[0];
            const active = pathname === item.to || pathname.startsWith(item.to + "/");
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
              group={{ ...g, items: visibleItems }}
              pathname={pathname}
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
  pathname,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  onNavigate?: () => void;
}) {
  const hasActive = group.items.some(
    (i) => pathname === i.to.split("?")[0] || pathname.startsWith(i.to.split("?")[0] + "/"),
  );
  const [open, setOpen] = useState(hasActive);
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
            const basePath = item.to.split("?")[0];
            const active = pathname === basePath || pathname.startsWith(basePath + "/");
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
