import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "@/lib/theme";
import { Toaster } from "@/components/ui/sonner";
import "../styles.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

/**
 * Runs before the app paints so dark-mode users never see a white flash.
 * `ThemeProvider` then syncs its React state from the persisted preference.
 * Light-only routes (sign-in) are excluded so they never flash dark — see
 * `LIGHT_ONLY_ROUTES` in `src/lib/theme.tsx`.
 */
const THEME_BOOT_SCRIPT = `(function(){try{var p=window.location.pathname;var a=p==="/sign-in"||p.indexOf("/sign-in/")===0;var t=localStorage.getItem("ib-theme");if(t!=="dark"&&t!=="light"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}if(t==="dark"&&!a){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}}catch(e){}})();`;

export const metadata: Metadata = {
  title: "Insurekar BMS — Insurekar Broker Management System",
  description:
    "Insurekar Broker Management System (BMS) — clients, deals, commissions, renewals, documents and team performance.",
  icons: {
    icon: "/favicon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning className={inter.variable}>
        <body className={inter.className} suppressHydrationWarning>
          <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
          <ThemeProvider>
            {children}
            <Toaster />
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
