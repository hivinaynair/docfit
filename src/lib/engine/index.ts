/**
 * Docfit engine: spreadsheets and .docx templates in, filled .docx files and review data out.
 * Pure (bytes and JSON in and out); its only network use is AI through the Vercel AI Gateway.
 * Server-only: never import this from client components.
 */
import { chat } from "./chat";
import type { DocfitEngine } from "./contract";
import { combineDocx } from "./fill/combine";
import { fillDocument } from "./fill/fill";
import { valuesForRow } from "./fill/values";
import { matchFields } from "./match";
import { fixIssues, suggestFixes } from "./review/fix";
import { findIssues } from "./review/issues";
import { readSheet, readSpreadsheet, setHeaderRow } from "./sheet/read";
import { asEngineAnalysis, placeLooks } from "./template/analysis";
import { checkMarkers, checkTemplate } from "./template/check";
import { readTemplate } from "./template/read";

export const engine: DocfitEngine = {
  readSpreadsheet,
  readSheet,
  setHeaderRow,
  readTemplate,
  checkMarkers: (analysis) => checkMarkers(asEngineAnalysis(analysis)).values,
  checkTemplate: (input) => checkTemplate({ ...input, analysis: asEngineAnalysis(input.analysis) }),
  matchFields: (template, analysis, spreadsheet) => matchFields(template, asEngineAnalysis(analysis), spreadsheet),
  valuesForRow,
  fillDocument: (input) => fillDocument({ ...input, analysis: asEngineAnalysis(input.analysis) }),
  combineDocx,
  findIssues: (input) => findIssues({ ...input, analysis: asEngineAnalysis(input.analysis) }),
  placeLooks: (analysis) => placeLooks(asEngineAnalysis(analysis)),
  suggestFixes: (issue, document, analysis) => suggestFixes(issue, document, asEngineAnalysis(analysis)),
  fixIssues: (issues, documents, analysis, fix) => fixIssues(issues, documents, asEngineAnalysis(analysis), fix),
  chat,
};

export type { DocfitEngine, EditOp, RenderDocx, TemplateAnalysis, AiUsage, ChatContext, ChatResult, WithUsage } from "./contract";
export { aiModels, DEFAULT_MODEL, DEFAULT_FALLBACK_MODEL, type AiImage } from "./ai/call";
