import { projectPrefix } from "../storage";

export const keys = {
  upload: (_userId: string, projectId: string, fileId: string, ext: string) =>
    `${projectPrefix(projectId)}uploads/${fileId}.${ext}`,
  docx: (_userId: string, projectId: string, docId: string, version: number) =>
    `${projectPrefix(projectId)}documents/${docId}/v${version}.docx`,
  pdf: (_userId: string, projectId: string, docId: string, version: number) =>
    `${projectPrefix(projectId)}documents/${docId}/v${version}.pdf`,
  export: (_userId: string, projectId: string, jobId: string, fileName: string) =>
    `${projectPrefix(projectId)}exports/${jobId}/${fileName}`,
};

export function pdfUrl(projectId: string, docId: string, version: number) {
  return `/api/projects/${projectId}/documents/${docId}/pdf?v=${version}`;
}
