import { HttpError, isUuid, json, readJson, withProject } from "@/lib/server/http";
import { readTemplate, removeTemplate } from "@/lib/server/projects/inputs";

type P = { projectId: string };

/** Reading a template is one AI labelling call (~15 s) plus one render. */
export const maxDuration = 120;

export const POST = withProject<P>(async (req, { user, project }) => {
  const { fileId } = await readJson<{ fileId?: string }>(req);
  if (!fileId || !isUuid(fileId)) throw new HttpError(400, "bad_file");
  return json(await readTemplate(project, user, fileId));
});

export const DELETE = withProject<P>(async (_req, { project }) => {
  await removeTemplate(project);
  return new Response(null, { status: 204 });
});
