import type {
  Column,
  FilledDocument,
  FixKind,
  FixSuggestion,
  Issue,
  IssueType,
  Match,
  MatchSource,
  MatchStatus,
  Place,
  Spreadsheet,
  TextStyle,
} from "./types";

/* ------------------------------ Matching ------------------------------ */

/** Nothing to put in: no source chosen, or "same text" with no text (older matches). */
export const isEmptySource = (s: MatchSource) => s.kind === "none" || (s.kind === "text" && !s.text.trim());

export function matchStatus(m: Match): MatchStatus {
  if (isEmptySource(m.source)) return "empty";
  return m.unsure ? "unsure" : "matched";
}

export function columnName(columns: Column[], id: string): string {
  return columns.find((c) => c.id === id)?.name ?? id;
}

/** What the match dropdown shows, e.g. "First name + Last name", "Same text: Grand Hall". */
export function sourceLabel(source: MatchSource, columns: Column[]): string {
  switch (source.kind) {
    case "column":
      return columnName(columns, source.columnId);
    case "join":
      return source.columnIds.map((id) => columnName(columns, id)).join(" + ");
    case "text":
      return source.text ? `Same text: ${source.text}` : "Choose a column";
    case "blank":
      return "Left blank";
    case "none":
      return "Choose a column";
  }
}

export function resolveValue(source: MatchSource, row: Record<string, string>): string {
  switch (source.kind) {
    case "column":
      return row[source.columnId] ?? "";
    case "join":
      return source.columnIds
        .map((id) => (row[id] ?? "").trim())
        .filter(Boolean)
        .join(source.separator === "comma" ? ", " : source.separator === "none" ? "" : " ");
    case "text":
      return source.text;
    case "blank":
    case "none":
      return "";
  }
}

export function countMatches(matches: Match[]) {
  let matched = 0,
    unsure = 0,
    empty = 0;
  for (const m of matches) {
    const s = matchStatus(m);
    if (s === "matched") matched++;
    else if (s === "unsure") unsure++;
    else empty++;
  }
  return { matched, unsure, empty };
}

/* ------------------------------ Review ------------------------------- */

/** One rendered page: a document and the page within it. */
export interface PageRef {
  documentId: string;
  docIndex: number;
  pageInDoc: number;
}

export function buildPages(documents: FilledDocument[]): PageRef[] {
  const pages: PageRef[] = [];
  documents.forEach((d, docIndex) => {
    for (let p = 0; p < d.pageCount; p++) pages.push({ documentId: d.id, docIndex, pageInDoc: p });
  });
  return pages;
}

export function firstPageOf(pages: PageRef[], documentId: string): number {
  return Math.max(
    0,
    pages.findIndex((p) => p.documentId === documentId)
  );
}

export const ISSUE_TITLES: Record<IssueType, string> = {
  overflow: "Text doesn't fit",
  missing: "Missing detail",
  duplicate: "Used more than once",
  extraPage: "Runs onto an extra page",
};

/** What each suggested fix is called in the issue card. */
export const FIX_TITLES: Record<FixKind, string> = {
  wrap: "Wrap text onto a second line",
  shrink: "Make the text smaller",
  shorten: "Use a shorter version",
};

/** One sentence saying what a suggested fix will do, before it is applied. */
export function fixDetail(fix: FixSuggestion, place?: Place): string {
  const placeName = place?.label.toLowerCase() ?? "detail";
  switch (fix.kind) {
    case "wrap":
      return `This will keep the full ${placeName} visible without changing its content.`;
    case "shrink":
      return `The ${placeName} will fit on one line. Nothing is removed.`;
    case "shorten":
      return fix.value ? `It will read "${fix.value}".` : `A shorter version of the ${placeName} will be written.`;
  }
}

/** Body copy for the issue card; `others` = other open issues of the same type. */
export function issueBody(
  issue: Issue,
  ctx: { place?: Place; value: string; others: number; duplicatePages?: number[] }
): string {
  const placeName = ctx.place?.label.toLowerCase() ?? "detail";
  const same =
    ctx.others > 0
      ? ` The same problem shows up in ${ctx.others} other ${ctx.others === 1 ? "place" : "places"}.`
      : "";
  switch (issue.type) {
    case "overflow":
      return `The ${placeName} is too long for its space.${same}`;
    case "extraPage":
      return `This ${placeName} is so long that the document spills onto a second page.${same}`;
    case "missing":
      return `Your spreadsheet has no ${placeName} for this one, so the space is empty.${same}`;
    case "duplicate": {
      const pages = ctx.duplicatePages?.length
        ? ` (pages ${ctx.duplicatePages.join(" and ")})`
        : "";
      return `The ${placeName} "${ctx.value}" appears on more than one row${pages}. Check your spreadsheet.${same}`;
    }
  }
}

/** Whether the AI can fix this kind of issue (text fitting); others need a person. */
export function aiCanFix(type: IssueType): boolean {
  return type === "overflow" || type === "extraPage";
}

export function studentName(doc: FilledDocument): string {
  return doc.values.name ?? "";
}

export function rowLabel(sheet: Spreadsheet, rowIndex: number): string {
  const row = sheet.rows[rowIndex];
  return row ? Object.values(row).slice(0, 3).join(" · ") : "";
}

/** Styles for one document: styles applied to every copy, then this copy's own. */
export function docStyles(
  globalStyles: Record<string, TextStyle>,
  doc: FilledDocument
): Record<string, TextStyle> {
  const out: Record<string, TextStyle> = { ...globalStyles };
  for (const [k, v] of Object.entries(doc.styles)) out[k] = { ...out[k], ...v };
  return out;
}

/** Issues that still need a look (not dismissed). */
export function openIssuesOf(issues: Issue[], dismissed: string[]): Issue[] {
  return issues.filter((i) => !dismissed.includes(i.id));
}
