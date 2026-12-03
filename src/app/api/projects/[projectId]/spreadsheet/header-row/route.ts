import { json, readJson, withProject } from "@/lib/server/http";
import { setHeaderRow } from "@/lib/server/projects/inputs";

export const POST = withProject<{ projectId: string }>(async (req, { project }) => {
  const { row } = await readJson<{ row?: number }>(req);
  return json(await setHeaderRow(project, Number(row)));
});
