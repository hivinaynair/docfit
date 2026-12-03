import { json, readJson, withProject } from "@/lib/server/http";
import { pickSheet } from "@/lib/server/projects/inputs";

export const POST = withProject<{ projectId: string }>(async (req, { project }) => {
  const { sheetId } = await readJson<{ sheetId?: string }>(req);
  return json(await pickSheet(project, String(sheetId ?? "")));
});
