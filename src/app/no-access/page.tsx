import { Suspense } from "react";
import NoAccessClient from "./NoAccessClient";

export default function NoAccessPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center bg-muted/30 p-6">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm text-sm text-muted-foreground">
            Checking your access…
          </div>
        </main>
      }
    >
      <NoAccessClient />
    </Suspense>
  );
}
