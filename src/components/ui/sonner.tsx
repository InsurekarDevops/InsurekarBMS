"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Toaster as Sonner, toast } from "sonner";
import { isLightOnlyRoute, useTheme } from "@/lib/theme";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const pathname = usePathname();
  const { theme } = useTheme();
  const prevPathRef = useRef<string | null>(pathname);

  // Dismiss stale/loading toasts when navigating to a different route
  // so toasts from a previous screen never stay stuck.
  useEffect(() => {
    if (prevPathRef.current && pathname && prevPathRef.current !== pathname) {
      toast.dismiss();
    }
    prevPathRef.current = pathname;
  }, [pathname]);

  const effectiveTheme = isLightOnlyRoute(pathname) ? "light" : theme;

  return (
    <Sonner
      theme={effectiveTheme}
      position="top-right"
      richColors
      closeButton
      duration={4000}
      visibleToasts={4}
      expand={false}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:shadow-lg group-[.toaster]:border-border",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
