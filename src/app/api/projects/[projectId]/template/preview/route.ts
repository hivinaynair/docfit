import { HttpError, withProject } from "@/lib/server/http";
import { templatePreview } from "@/lib/server/projects/inputs";
import { getStorage } from "@/lib/server/storage";

/** Converting an older template that has no preview yet takes one render. */
export const maxDuration = 60;

/** The template as a PDF, for the preview on the template step (pdf.js). */
export const GET = withProject<{ projectId: string }>(async (req, { project }) => {
  const key = await templatePreview(project);
  if (!key) throw new HttpError(404, "not_found");
  const url = await getStorage().presignGet(key, { contentType: "application/pdf", expiresIn: 600 });
  return new Response(null, { status: 302, headers: { Location: new URL(url, req.url).toString(), "Cache-Control": "private, max-age=300" } });
});
