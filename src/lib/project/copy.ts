import type { ProblemCopy } from "@/components/upload/file-problem";
import { formatSize, kindOfFile } from "./files";
import type { FileMeta, SpreadsheetProblem, TemplateProblem } from "./types";

const TOO_LARGE = (f: FileMeta): ProblemCopy => ({
  tone: "info",
  icon: "info",
  title: "This file is too large",
  body: `"${f.name}" is ${formatSize(f.size)}. The free plan works with up to 10 MB.\nUpgrade, or choose a smaller file.\nAlready subscribed? Sign in at the top.`,
  primary: "See plans",
  secondary: "Choose another file",
  showDrop: false,
});

const READ_FAILED: ProblemCopy = {
  tone: "error",
  icon: "file",
  title: "We couldn't read this file",
  body: "Check your connection and try again.",
  primary: "Try again",
  secondary: "Choose another file",
  showDrop: false,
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
        showDrop: true,
      };
    case "readFailed":
      return READ_FAILED;
    case "empty":
      return {
        tone: "info",
        icon: "info",
        title: "This spreadsheet is empty",
        body: "We couldn't find any data in it. Try a spreadsheet with data in it.",
        primary: "Choose another file",
        showDrop: true,
      };
    case "looksLikeTemplate":
      return {
        tone: "amber",
        icon: "doc",
        title: "This looks like your template, not your spreadsheet",
        body: `"${f.name}" is a document. Your spreadsheet needs to be an Excel or CSV file (.xlsx, .xls or .csv). We can keep this file for Step 2 so you don't have to add it again.`,
        primary: "Keep it as my template",
        secondary: "Choose a spreadsheet",
        showDrop: false,
      };
    case "wrongType": {
      const spreadsheetLike = ["numbers", "ods", "tsv", "xlsm", "xlsb", "gsheet"].includes(f.ext);
      return {
        tone: "error",
        icon: "file",
        title: "We can't read this file",
        body: `"${f.name}" is ${kindOfFile(f.ext)}. Docfit reads Excel (.xlsx, .xls) and CSV files.`,
        primary: "Choose another file",
        showDrop: true,
        note: spreadsheetLike
          ? {
              title: "How to change it to Excel",
              body: "In Numbers, choose File › Export To › Excel. In Google Sheets, choose File › Download › Microsoft Excel.",
            }
          : undefined,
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
        showDrop: true,
      };
    case "readFailed":
      return READ_FAILED;
    case "looksLikeSpreadsheet":
      return {
        tone: "amber",
        icon: "doc",
        title: "This looks like your spreadsheet, not your template",
        body: `"${f.name}" is a spreadsheet. Your template needs to be a Word document (.docx). We can keep this file as your spreadsheet so you don't have to add it again.`,
        primary: "Use it as my spreadsheet",
        secondary: "Choose a template",
        showDrop: false,
      };
    case "scan":
      return {
        tone: "error",
        icon: "image",
        title: "We can't read the text in this file",
        body: `"${f.name}" is a picture. Docfit needs a Word document (.docx) with real text in it, so the layout can be kept exactly.`,
        primary: "Choose another file",
        showDrop: true,
        note: {
          title: "Only have a photo or a scan?",
          body: "Open the original in Word or Google Docs and save it as .docx. If you don't have it, retype the page in Word once and reuse it every time.",
        },
      };
    case "wrongType":
      return {
        tone: "error",
        icon: "file",
        title: "Only Word documents (.docx) are accepted",
        body: `"${f.name}" is ${kindOfFile(f.ext)}. Save it as a Word document (.docx), then add it again.`,
        primary: "Choose another file",
        showDrop: true,
        note: saveAsDocx,
      };
  }
}
