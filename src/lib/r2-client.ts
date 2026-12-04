export type ClientR2Folder =
  | "deals"
  | "underwriting"
  | "tickets"
  | "refunds"
  | "general";

export interface UploadToR2Response {
  ok?: boolean;
  bucket?: string;
  key?: string;
  error?: string;
  document?: {
    id: string;
    fileName?: string;
    docType?: string;
    storagePath?: string;
    createdAt?: string;
  };
}

export async function uploadDocumentToR2(params: {
  file: File;
  folder: ClientR2Folder;
  entityId: string;
  docType: string;
}): Promise<UploadToR2Response> {
  const formData = new FormData();
  formData.append("file", params.file);
  formData.append("folder", params.folder);
  formData.append("entityId", params.entityId);
  formData.append("docType", params.docType);

  const res = await fetch("/api/documents/upload", {
    method: "POST",
    body: formData,
  });

  const payload = (await res.json().catch(() => ({}))) as UploadToR2Response;
  if (!res.ok) {
    return {
      error: payload.error || `Upload failed (${res.status})`,
    };
  }
  return payload;
}
