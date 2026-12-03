"""ht05 – labels ending in a colon with nothing after them, plus underlined tabs / spaces
(real underline formatting, no underscore characters)."""
from common import *

NAME = "ht05_colon_only.docx"
RIGHT = 17.6  # right edge of text area in cm (21 - 1.7 - 1.7)


def U(text):
    """An underlined run (tab or spaces) – the visible line comes from formatting only."""
    return {"text": text, "u": True}


def build():
    doc = new_document("Arial", 11, margins_cm=(1.5, 1.7, 1.5, 1.7))
    school_header(doc, font_title="Arial", title="EXAMINATION HALL TICKET", name_size=19)

    par(doc, {"text": "Hall Ticket No.:", "b": True}, align="right", after=10)
    par(doc, {"text": "Name of the Student:", "b": True}, " ", U("\t"), tabs=[(RIGHT, "right")], after=12)
    par(doc, {"text": "Parent / Guardian:", "b": True}, " ", U("\t"), tabs=[(RIGHT, "right")], after=12)
    par(doc, {"text": "Roll Number:", "b": True}, "\t", {"text": "Seat Number:", "b": True},
        tabs=[(8.8,)], after=12)
    par(doc, {"text": "Standard:", "b": True}, " ", U(" " * 22), "      ",
        {"text": "Division:", "b": True}, " ", U("\t"), tabs=[(11.6,)], after=12)
    par(doc, {"text": "Date of Birth:", "b": True}, after=12)
    par(doc, {"text": "Exam Centre:", "b": True}, " ", U("\t"), tabs=[(RIGHT, "right")], after=12)
    par(doc, {"text": "Contact No.:", "b": True}, after=4)

    timetable(doc, header_fill=None, caption="TIME-TABLE", borders="single", sz=6,
              widths=(3.0, 2.8, 6.6, 4.6))
    instructions(doc, [
        "Keep this hall ticket safe. It must be shown at the entrance of the examination hall every day.",
        "Be present at the school at least 15 minutes before the start of the paper.",
        "Electronic devices of any kind are not permitted inside the examination hall.",
        "Write your seat number clearly on the answer booklet and on every supplement.",
    ], title="Instructions", size=10, gap=3)

    par(doc, {"text": "For Office Use – Fees Cleared:", "b": True, "size": 10}, before=12, after=0)
    par(doc, "", after=20)
    par(doc, {"text": "Student’s Signature:", "b": False}, " ", U("\t"), "\t", "Signature of Parent:", " ", U("\t"),
        tabs=[(8.0,), (9.4,), (RIGHT, "right")], after=30)
    par(doc, "\tSignature of Principal:", " ", U("\t"), tabs=[(9.4,), (RIGHT, "right")], after=0)
    return save(doc, NAME)


TRUTH = dict(
    description="Colon-only labels with nothing after them (value expected on the same line, two on one line separated by a tab), and blanks drawn with underline formatting on tabs/spaces instead of underscore characters.",
    places=[
        place("hall_ticket_no", "Hall Ticket No.:", "fill", "text", KW["ticket"], "Hall Ticket No"),
        place("student_name", "Name of the Student:", "fill", "text", KW["name"], "Student Name"),
        place("father_name", "Parent / Guardian:", "fill", "text", KW["father"], "Father/Guardian Name"),
        place("roll_no", "Roll Number:", "fill", "number", KW["roll"], "Roll No"),
        place("seat_no", "Seat Number:", "fill", "text", KW["seat"], "Seat No"),
        place("std", "Standard:", "fill", "text", KW["std"], "Std"),
        place("div", "Division:", "fill", "text", KW["div"], "Div"),
        place("dob", "Date of Birth:", "fill", "date", KW["dob"], "DOB"),
        place("exam_centre", "Exam Centre:", "fill", "text", KW["centre"], "Exam Centre"),
        place("mobile", "Contact No.:", "fill", "text", KW["mobile"], "Mobile"),
        place("office_fees", "For Office Use – Fees Cleared:", "leave", "office_use", KW["office"] + ["fees"], None),
        place("sign_student", "Student’s Signature:", "leave", "signature", KW["sign"], None),
        place("sign_parent", "Signature of Parent:", "leave", "signature", KW["sign"], None),
        place("sign_principal", "Signature of Principal:", "leave", "signature", KW["sign"], None),
    ],
    must_not_mark=[SCHOOL_UPPER, "EXAMINATION HALL TICKET", "TIME-TABLE", "Date", "Day", "Subject", "Time",
                   "Instructions", "Social Science"],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
