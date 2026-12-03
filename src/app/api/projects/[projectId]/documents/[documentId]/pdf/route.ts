import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db";
import { documents } from "@/lib/server/db/schema";
import { HttpError, isUuid, withProject } from "@/lib/server/http";
import { getStorage } from "@/lib/server/storage";

/** The rendered PDF of one document, for the Review previews (pdf.js). */
export const GET = withProject<{ projectId: string; documentId: string }>(async (req, { project, params }) => {
  if (!isUuid(params.documentId)) throw new HttpError(404, "not_found");
  const [doc] = await getDb()
    .select({ pdfKey: documents.pdfKey })
    .from(documents)
    .where(and(eq(documents.id, params.documentId), eq(documents.projectId, project.id)));
  if (!doc?.pdfKey) throw new HttpError(404, "not_found");
  const url = await getStorage().presignGet(doc.pdfKey, { contentType: "application/pdf", expiresIn: 600 });
  return new Response(null, { status: 302, headers: { Location: new URL(url, req.url).toString(), "Cache-Control": "private, max-age=300" } });
});
