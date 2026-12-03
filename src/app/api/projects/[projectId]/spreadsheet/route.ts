import { HttpError, isUuid, json, readJson, withProject } from "@/lib/server/http";
import { readSpreadsheet, removeSpreadsheet } from "@/lib/server/projects/inputs";

type P = { projectId: string };

export const maxDuration = 60;

export const POST = withProject<P>(async (req, { project }) => {
  const { fileId } = await readJson<{ fileId?: string }>(req);
  if (!fileId || !isUuid(fileId)) throw new HttpError(400, "bad_file");
  return json(await readSpreadsheet(project, fileId));
});

export const DELETE = withProject<P>(async (_req, { project }) => {
  await removeSpreadsheet(project);
  return new Response(null, { status: 204 });
});
