import type { ProblemCopy } from "@/components/upload/file-problem";
import { MAX_FILE_BYTES, formatSize, kindOfFile } from "./files";
import type { FileMeta, SpreadsheetProblem, TemplateProblem } from "./types";

const TOO_LARGE = (f: FileMeta): ProblemCopy => ({
  tone: "amber",
  icon: "info",
  title: "This file is too large",
  body:
    f.size > MAX_FILE_BYTES
      ? `"${f.name}" is ${formatSize(f.size)}. The free plan works with up to ${formatSize(MAX_FILE_BYTES)}.`
      : `"${f.name}" has more rows than the free plan allows.`,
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

const SERVER_FAILED: ProblemCopy = {
  ...READ_FAILED,
  body: "Something went wrong on our side. Try again.",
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
    case "serverFailed":
      return SERVER_FAILED;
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
        secondary: "Choose another file",
      };
    case "wrongType": {
      const spreadsheetLike = ["numbers", "ods", "tsv", "xlsm", "xlsb", "gsheet"].includes(f.ext);
      // The right kind of file by its name, but it didn't open as one.
      const damaged = ["xlsx", "xls", "csv"].includes(f.ext);
      return {
        tone: "error",
        icon: "file",
        title: "We can't read this file",
        body: damaged
          ? `"${f.name}" didn't open as a spreadsheet. Open it in Excel, save it again, then add it here.`
          : spreadsheetLike
            ? `"${f.name}" is ${kindOfFile(f.ext)}. Export it as Excel (.xlsx) or CSV, then add it again.`
            : `"${f.name}" is ${kindOfFile(f.ext)}. Docfit reads Excel (.xlsx, .xls) and CSV files.`,
        primary: "Choose another file",
      };
    }
  }
}

export function templateProblemCopy(problem: TemplateProblem, f: FileMeta): ProblemCopy {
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
    case "serverFailed":
      return SERVER_FAILED;
    case "looksLikeSpreadsheet":
      return {
        tone: "amber",
        icon: "doc",
        title: "This looks like your spreadsheet, not your template",
        body: `"${f.name}" is a spreadsheet. Your template needs to be a Word or PDF file.`,
        primary: "Use it as my spreadsheet",
        secondary: "Choose another file",
      };
    case "scan":
      return {
        tone: "error",
        icon: "scan",
        title: "We can't read the text in this file",
        body: `"${f.name}" is a picture. Add a Word or PDF file with real text in it.`,
        primary: "Choose another file",
      };
    case "wrongType":
      return {
        tone: "error",
        icon: "file",
        title: "We can't read this file",
        // docx, doc and pdf are the right kind by name: those didn't open as one.
        body: ["docx", "doc", "pdf"].includes(f.ext)
          ? `"${f.name}" didn't open as a document. Open it in Word, save it again, then add it here.`
          : `"${f.name}" is ${kindOfFile(f.ext)}. Export it as Word (.docx) or PDF, then add it again.`,
        primary: "Choose another file",
      };
  }
}
