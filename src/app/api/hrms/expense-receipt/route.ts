import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { assertCanManageEmployee, requireSession } from "@/lib/rbac";
import { clientKey, hit } from "@/lib/rate-limit";
import { getObjectBufferFromR2, sanitizeFileName } from "@/lib/services/r2-storage.service";

const UuidSchema = z.string().uuid();

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
};

function resolveMimeType(fileName: string): string {
  const match = fileName
    .trim()
    .toLowerCase()
    .match(/\.[a-z0-9]+$/);
  return (match ? MIME_BY_EXT[match[0]] : undefined) ?? "application/octet-stream";
}

export async function GET(req: Request) {
  try {
    const limit = hit(`receipt:${clientKey(req)}`, 120, 60_000);
    if (!limit.ok) {
      return NextResponse.json(
        { error: `Too many requests. Try again in ${limit.retryAfter}s.` },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }

    const { searchParams } = new URL(req.url);
    const expenseId = searchParams.get("id")?.trim();
    const download = searchParams.get("download") === "1";
    const kind = searchParams.get("kind") === "bill" ? "bill" : "receipt";

    if (!expenseId || !UuidSchema.safeParse(expenseId).success) {
      return NextResponse.json({ error: "Validation: Invalid expense ID." }, { status: 400 });
    }

    const expense = await db.query.employeeExpenses.findFirst({
      where: (table, { eq }) => eq(table.id, expenseId),
      columns: {
        profileId: true,
        receiptUrl: true,
        receiptName: true,
        billUrl: true,
        billName: true,
      },
    });

    const storedUrl = kind === "bill" ? expense?.billUrl : expense?.receiptUrl;
    const storedName = kind === "bill" ? expense?.billName : expense?.receiptName;

    if (!expense || !storedUrl) {
      return NextResponse.json({ error: "Not found: Receipt not found." }, { status: 404 });
    }

    const session = await requireSession();
    if (expense.profileId !== session.profileId && session.role !== "accounts") {
      await assertCanManageEmployee(expense.profileId);
    }
    const key = storedUrl;
    if (!key.startsWith(`expenses/${expenseId}/`)) {
      return NextResponse.json({ error: "Forbidden: Invalid receipt key." }, { status: 403 });
    }

    const fileName = sanitizeFileName(storedName || key.split("/").pop() || kind);
    const buffer = await getObjectBufferFromR2(key);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": resolveMimeType(fileName),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : "";
    const status = raw.startsWith("Unauthorized")
      ? 401
      : raw.startsWith("Forbidden")
        ? 403
        : raw.startsWith("Not found")
          ? 404
          : 500;
    console.error("[Expense Receipt Error]", err);
    return NextResponse.json(
      {
        error: raw.startsWith("Forbidden")
          ? "Forbidden: Access denied."
          : "Failed to load receipt.",
      },
      { status },
    );
  }
}
