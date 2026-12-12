import { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileSearch } from "lucide-react";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireSession } from "@/lib/rbac";
import { getUnderwritingRequestById, getUnderwritingChecklist } from "@/actions/underwriting.actions";
import { UnderwritingDetailClient } from "@/components/operations/UnderwritingDetailClient";

export const metadata: Metadata = {
  title: "Underwriting Request · Insurekar BMS",
  description: "View underwriting request details",
};

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function UnderwritingDetailPage({ params }: PageProps) {
  await requireSession();
  const { id } = await params;

  const result = await getUnderwritingRequestById(id);
  
  if (result.error || !result.data) {
    notFound();
  }

  const request = result.data;
  const checklistResult = await getUnderwritingChecklist(id);
  const checklist = checklistResult.data ?? { requirements: [], activity: [] };
  const documents = await db.execute<{
    id: string;
    name: string | null;
    doc_type: string | null;
    file_path: string;
    created_at: string;
  }>(sql`
    SELECT id, name, doc_type, file_path, created_at
    FROM public.underwriting_documents
    WHERE request_id = ${id}
    ORDER BY created_at DESC
  `);

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <FileSearch className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {request.requestNo || "Underwriting Request"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {request.client?.fullName || "Unknown Client"}
          </p>
        </div>
      </div>

      <UnderwritingDetailClient
        request={request}
        requirements={checklist.requirements.map((requirement) => ({
          id: requirement.id,
          label: requirement.label,
          mandatory: requirement.mandatory,
          status: requirement.status,
          notes: requirement.notes,
          sortOrder: requirement.sort_order,
          updatedAt: String(requirement.updated_at),
        }))}
        activity={checklist.activity.map((entry) => ({
          id: entry.id,
          action: entry.action,
          detail: entry.detail,
          actorName: entry.actor_name,
          createdAt: String(entry.created_at),
        }))}
        documents={documents.map((d) => ({
          id: d.id,
          name: d.name ?? "Document",
          docType: d.doc_type ?? "Document",
          filePath: d.file_path,
          createdAt: String(d.created_at),
        }))}
      />
    </div>
  );
}
