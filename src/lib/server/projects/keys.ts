import { projectPrefix } from "../storage";

export const keys = {
  upload: (userId: string, projectId: string, fileId: string, ext: string) =>
    `${projectPrefix(userId, projectId)}uploads/${fileId}.${ext}`,
  docx: (userId: string, projectId: string, docId: string, version: number) =>
    `${projectPrefix(userId, projectId)}documents/${docId}/v${version}.docx`,
  pdf: (userId: string, projectId: string, docId: string, version: number) =>
    `${projectPrefix(userId, projectId)}documents/${docId}/v${version}.pdf`,
  export: (userId: string, projectId: string, jobId: string, fileName: string) =>
    `${projectPrefix(userId, projectId)}exports/${jobId}/${fileName}`,
};

export function pdfUrl(projectId: string, docId: string, version: number) {
  return `/api/projects/${projectId}/documents/${docId}/pdf?v=${version}`;
}
