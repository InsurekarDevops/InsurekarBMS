import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = {
  title: "Page not found — Insurekar BMS",
};

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1440px] items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground">
            <SearchX className="h-6 w-6" />
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">Page not found</h1>
            <p className="text-sm text-muted-foreground">
              This link is broken, or the record it pointed to was removed.
            </p>
          </div>
          <Button asChild variant="outline" className="gap-2">
            <Link href="/dashboard">
              <ArrowLeft className="h-4 w-4" />
              Back to dashboard
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
