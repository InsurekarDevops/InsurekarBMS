"use client";

/**
 * Last-resort boundary: replaces the root layout when *it* fails, so it must
 * render its own <html>/<body> and cannot rely on the app's CSS pipeline.
 * Styles are inline on purpose.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#0b1120",
          color: "#e2e8f0",
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
          padding: "24px",
        }}
      >
        <main style={{ maxWidth: "28rem", width: "100%" }}>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 600, margin: "0 0 8px" }}>
            Insurekar BMS could not start
          </h1>
          <p
            style={{ fontSize: "0.875rem", lineHeight: 1.6, color: "#94a3b8", margin: "0 0 20px" }}
          >
            A fatal error stopped the application from loading. Reload the page; if it keeps
            happening, contact IT with the reference below.
          </p>
          <button
            onClick={reset}
            style={{
              border: "1px solid #334155",
              background: "#1e293b",
              color: "#e2e8f0",
              borderRadius: "6px",
              padding: "8px 14px",
              fontSize: "0.875rem",
              cursor: "pointer",
            }}
          >
            Reload
          </button>
          {error.digest ? (
            <p style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "16px" }}>
              Reference: <code>{error.digest}</code>
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
