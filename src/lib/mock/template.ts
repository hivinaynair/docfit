import type { Place, Template } from "@/lib/project/types";

/** Places found in the mock hall-ticket template (Hall_ticket_template.docx). */
export const HALL_TICKET_PLACES: Place[] = [
  { id: "name", label: "Student name", capacity: 40 },
  { id: "hallTicket", label: "Hall ticket no.", capacity: 16 },
  { id: "roll", label: "Roll no.", capacity: 10 },
  { id: "std", label: "Std", capacity: 8 },
  { id: "div", label: "Div", capacity: 8 },
  { id: "seat", label: "Seat no.", capacity: 12 },
  { id: "dob", label: "Date of birth", capacity: 12 },
  { id: "centre", label: "Exam centre", capacity: 62 },
  { id: "teacher", label: "Class teacher", capacity: 26 },
];

/** Exceeding this many characters pushes the page onto a second page. */
export const EXTRA_PAGE_THRESHOLD = 140;

export function hallTicketTemplate(file = { name: "Hall_ticket_template.docx", size: 36 * 1024, ext: "docx" }): Template {
  return { file, pageCount: 1, pageSize: "A4 portrait", places: HALL_TICKET_PLACES };
}
