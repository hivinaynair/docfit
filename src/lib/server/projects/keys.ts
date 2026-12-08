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

/** The template with the link the browser loads its preview from. */
export function withPreview(project: { code: string }, fileId: string, template: Template): Template {
  return { ...template, previewUrl: `/api/projects/${project.code}/template/preview?v=${fileId.slice(0, 8)}` };
}
