import type { TemplateAnalysis } from "@/lib/engine/contract";
import { engine } from "../engine";
import type { Template } from "@/lib/project/types";
import { projectPrefix } from "../storage";

export const keys = {
  upload: (_userId: string, projectId: string, fileId: string, ext: string) =>
    `${projectPrefix(projectId)}uploads/${fileId}.${ext}`,
  /** Where an upload is kept once checked: no signed link points here, so it can't be replaced. */
  file: (projectId: string, fileId: string, ext: string) => `${projectPrefix(projectId)}files/${fileId}.${ext}`,
  docx: (_userId: string, projectId: string, docId: string, render: number | string) =>
    `${projectPrefix(projectId)}documents/${docId}/v${render}.docx`,
  pdf: (_userId: string, projectId: string, docId: string, render: number | string) =>
    `${projectPrefix(projectId)}documents/${docId}/v${render}.pdf`,
  export: (_userId: string, projectId: string, jobId: string, fileName: string) =>
    `${projectPrefix(projectId)}exports/${jobId}/${fileName}`,
};

export function pdfUrl(projectId: string, docId: string, version: number) {
  return `/api/projects/${projectId}/documents/${docId}/pdf?v=${version}`;
}

/** Where a template's PDF preview is kept, next to the uploaded file. */
export const previewKey = (storageKey: string) => `${storageKey}.preview.pdf`;

/**
 * The template as the browser gets it: with the link its preview loads from, and each place's
 * own formatting in the template (font, size, bold…) for the edit toolbar. Neither is stored.
 */
export function withPreview(project: { code: string }, fileId: string, template: Template, analysis?: TemplateAnalysis | null): Template {
  let looks: ReturnType<typeof engine.placeLooks> = {};
  try {
    if (analysis) looks = engine.placeLooks(analysis);
  } catch {
    // an older stored analysis: the toolbar just shows less
  }
  return {
    ...template,
    places: template.places.map((p) => (looks[p.id] ? { ...p, look: looks[p.id] } : p)),
    previewUrl: `/api/projects/${project.code}/template/preview?v=${fileId.slice(0, 8)}`,
  };
}
