import type { ProblemCopy } from "@/components/upload/file-problem";
import { MAX_FILE_BYTES, formatSize, kindOfFile } from "./files";
import type { FileMeta, SpreadsheetProblem, TemplateProblem } from "./types";

const TOO_LARGE = (f: FileMeta): ProblemCopy => ({
  tone: "amber",
  icon: "info",
  title: "This file is too large",
  body:
    f.size > MAX_FILE_BYTES
      ? `"${f.name}" is ${formatSize(f.size)}. The free plan works with up to ${formatSize(MAX_FILE_BYTES)}.\nChoose a smaller file, or upgrade.`
      : `"${f.name}" has more rows than the free plan allows.\nChoose a smaller file, or upgrade.`,
  primary: "Choose another file",
  secondary: "See plans",
});

const READ_FAILED: ProblemCopy = {
  tone: "error",
  icon: "file",
  title: "We couldn't read this file",
  body: "Check your connection and try again.",
  primary: "Try again",
  secondary: "Choose another file",
};

export function spreadsheetProblemCopy(problem: SpreadsheetProblem, f: FileMeta): ProblemCopy {
  switch (problem) {
    case "tooLarge":
      return TOO_LARGE(f);
    case "locked":
      return {
        tone: "error",
        icon: "lock",
        title: "This file is password-protected",
        body: "Remove the password in Excel, then add the file again.",
        primary: "Choose another file",
      };
    case "readFailed":
      return READ_FAILED;
    case "empty":
      return {
        tone: "info",
        icon: "info",
        title: "This spreadsheet is empty",
        body: "We couldn't find any data in it. Try another spreadsheet.",
        primary: "Choose another file",
      };
    case "looksLikeTemplate":
      return {
        tone: "amber",
        icon: "doc",
        title: "This looks like your template, not your spreadsheet",
        body: `"${f.name}" is a document. Your spreadsheet needs to be an Excel or CSV file. We can keep this file for the next step.`,
        primary: "Keep it as my template",
        secondary: "Choose a spreadsheet",
      };
    case "wrongType": {
      const spreadsheetLike = ["numbers", "ods", "tsv", "xlsm", "xlsb", "gsheet"].includes(f.ext);
      return {
        tone: "error",
        icon: "doc",
        title: "We can't read this file",
        body: spreadsheetLike
          ? `"${f.name}" is ${kindOfFile(f.ext)}. Export it as Excel (.xlsx) or CSV, then add it again.`
          : `"${f.name}" is ${kindOfFile(f.ext)}. Docfit reads Excel (.xlsx, .xls) and CSV files.`,
        primary: "Choose another file",
      };
    }
  }
}

export function templateProblemCopy(problem: TemplateProblem, f: FileMeta): ProblemCopy {
  const saveAsDocx = {
    title: "How to save it as .docx",
    body:
      (f.ext === "pages" ? "In Pages, choose File › Export To › Word. " : "") +
      "In Word, choose File › Save As › Word Document (.docx). In Google Docs, choose File › Download › Microsoft Word (.docx).",
  };
  switch (problem) {
    case "tooLarge":
      return TOO_LARGE(f);
    case "locked":
      return {
        tone: "error",
        icon: "lock",
        title: "This file is password-protected",
        body: "Remove the password in Word, then add the file again.",
        primary: "Choose another file",
      };
    case "readFailed":
      return READ_FAILED;
    case "looksLikeSpreadsheet":
      return {
        tone: "amber",
        icon: "doc",
        title: "This looks like your spreadsheet, not your template",
        body: `"${f.name}" is a spreadsheet. Your template needs to be a Word document or a PDF. We can keep this file as your spreadsheet for the first step.`,
        primary: "Use it as my spreadsheet",
        secondary: "Choose a template",
      };
    case "scan":
      return {
        tone: "error",
        icon: "image",
        title: "We can't read the text in this file",
        body: `"${f.name}" is a picture. Docfit needs a Word document or a PDF with real text in it, so the layout can be kept exactly.`,
        primary: "Choose another file",
        note: {
          title: "Only have a photo or a scan?",
          body: "Open the original in Word or Google Docs and save it as .docx. If you don't have it, retype the page in Word once and reuse it every time.",
        },
      };
    case "wrongType":
      return {
        tone: "error",
        icon: "file",
        title: "We can't read this file",
        body: `"${f.name}" is ${kindOfFile(f.ext)}. Save it as a Word document or a PDF, then add it again.`,
        primary: "Choose another file",
        note: saveAsDocx,
      };
  }
}
