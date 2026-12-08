import type { FileMeta, SpreadsheetProblem, TemplateProblem } from "./types";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const SPREADSHEET_EXTS = ["xlsx", "xls", "csv"];
export const TEMPLATE_EXTS = ["docx", "doc", "pdf"];
const OTHER_DOCUMENT_EXTS = ["dotx", "pages", "odt", "rtf", "txt"];
const IMAGE_EXTS = ["jpg", "jpeg", "png", "heic", "heif", "webp", "gif", "tif", "tiff", "bmp"];

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

export function toFileMeta(file: File | FileMeta): FileMeta {
  if ("ext" in file) return file;
  return { name: file.name, size: file.size, ext: extOf(file.name) };
}

/** "48 KB", "1.2 MB", "14 MB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)} MB`;
}

/** Human name of a file type, used in "X is a Numbers file." */
export function kindOfFile(ext: string): string {
  switch (ext) {
    case "numbers":
      return "a Numbers file";
    case "ods":
      return "an OpenDocument spreadsheet";
    case "pdf":
      return "a PDF file";
    case "doc":
      return "an older Word file (.doc)";
    case "dotx":
      return "a Word template file (.dotx)";
    case "pages":
      return "a Pages file";
    case "odt":
      return "an OpenDocument text file";
    case "rtf":
      return "a Rich Text file";
    case "txt":
      return "a plain text file";
    case "docx":
      return "a Word document";
    case "xlsx":
    case "xls":
    case "csv":
      return "a spreadsheet";
    default:
      return IMAGE_EXTS.includes(ext) ? "a picture" : ext ? `a .${ext} file` : "a file without a type";
  }
}

/**
 * Checks a file dropped on step 1 before anything is uploaded.
 * Returns a problem to show, or null to go ahead and read it.
 */
export function checkSpreadsheetFile(file: FileMeta): SpreadsheetProblem | null {
  if (SPREADSHEET_EXTS.includes(file.ext)) {
    return file.size > MAX_FILE_BYTES ? "tooLarge" : null;
  }
  if (TEMPLATE_EXTS.includes(file.ext)) return "looksLikeTemplate";
  return "wrongType";
}

/**
 * Checks a file dropped on step 2. Word (.docx, .doc) and PDF are accepted
 * (.doc and PDF are turned into .docx on the server); Pages files and
 * pictures are refused with how to save the file as .docx.
 */
export function checkTemplateFile(file: FileMeta): TemplateProblem | null {
  if (TEMPLATE_EXTS.includes(file.ext)) {
    return file.size > MAX_FILE_BYTES ? "tooLarge" : null;
  }
  if (SPREADSHEET_EXTS.includes(file.ext)) return "looksLikeSpreadsheet";
  if (IMAGE_EXTS.includes(file.ext)) return "scan";
  if (OTHER_DOCUMENT_EXTS.includes(file.ext)) return "wrongType";
  return "wrongType";
}

export const SPREADSHEET_ACCEPT = ".xlsx,.xls,.csv";
export const TEMPLATE_ACCEPT = ".docx,.doc,.pdf";
