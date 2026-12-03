"""ht01 – classic underscore lines and dotted leaders (Times New Roman)."""
from common import *

NAME = "ht01_underscores.docx"


def build():
    doc = new_document("Times New Roman", 12)
    school_header(doc)

    # details on the left, photo box on the right (borderless layout table)
    lay = doc.add_table(rows=1, cols=2)
    no_borders(lay)
    col_widths(lay, [13.6, 4.2])
    left, right = lay.rows[0].cells
    L = dict(after=12)
    cell_par(left, {"text": "Hall Ticket No. ", "b": True}, "..............................................", first=True, after=12)
    cell_par(left, {"text": "Name of the Student: ", "b": True}, "_" * 36, **L)
    cell_par(left, {"text": "Father’s / Guardian’s Name: ", "b": True}, "_" * 30, **L)
    cell_par(left, {"text": "Std: ", "b": True}, "__________", "     ",
             {"text": "Div: ", "b": True}, "__________", "     ",
             {"text": "Roll No. ", "b": True}, "........................", **L)
    cell_par(left, {"text": "Seat No. ", "b": True}, "..............................", "     ",
             {"text": "Date of Birth: ", "b": True}, "_" * 20, **L)
    cell_par(left, {"text": "Examination Centre: ", "b": True}, "_" * 37, **L)

    valign(right, "top")
    box = right.add_table(rows=1, cols=1)
    table_borders(box, sz=8)
    col_widths(box, [3.5])
    row_height(box.rows[0], 4.5, exact=True)
    photo_cell(box.rows[0].cells[0], [{"text": "Affix recent passport size photograph", "size": 9, "i": True}])
    # drop the empty paragraph python-docx left above the nested table
    right.paragraphs[0]._p.getparent().remove(right.paragraphs[0]._p)
    cell_par(right, {"text": "(attested by Class Teacher)", "size": 8, "i": True}, align="center")

    timetable(doc)
    instructions(doc, INSTRUCTIONS_EN, size=10.5, gap=3)

    sig = doc.add_table(rows=1, cols=3)
    no_borders(sig)
    col_widths(sig, [6.4, 5.8, 5.6])
    cell_par(sig.rows[0].cells[0], "Student’s Signature: __________", first=True, before=64)
    cell_par(sig.rows[0].cells[1], "Class Teacher: ____________", first=True, before=64, align="center")
    cell_par(sig.rows[0].cells[2], "Principal: ____________", first=True, before=64, align="right")
    par(doc, {"text": "This Hall Ticket is valid only with the seal of the school.", "i": True, "size": 8.5},
        align="center", before=8)
    return save(doc, NAME)


TRUTH = dict(
    description="Underscore lines and dotted leaders after bold labels, several blanks on one line, photo box and label-first signature lines.",
    places=[
        place("hall_ticket_no", "Hall Ticket No.", "fill", "text", KW["ticket"], "Hall Ticket No"),
        place("student_name", "Name of the Student:", "fill", "text", KW["name"], "Student Name"),
        place("father_name", "Father’s / Guardian’s Name:", "fill", "text", KW["father"], "Father/Guardian Name"),
        place("std", "Std:", "fill", "text", KW["std"], "Std"),
        place("div", "Div:", "fill", "text", KW["div"], "Div"),
        place("roll_no", "Roll No.", "fill", "number", KW["roll"], "Roll No"),
        place("seat_no", "Seat No.", "fill", "text", KW["seat"], "Seat No"),
        place("dob", "Date of Birth:", "fill", "date", KW["dob"], "DOB"),
        place("exam_centre", "Examination Centre:", "fill", "text", KW["centre"], "Exam Centre"),
        place("photo", "Affix recent passport size photograph", "leave", "photo", KW["photo"], None),
        place("sign_student", "Student’s Signature:", "leave", "signature", KW["sign"], None),
        place("sign_class_teacher", "Class Teacher:", "leave", "signature", KW["sign"], None),
        place("sign_principal", "Principal:", "leave", "signature", KW["sign"], None),
    ],
    must_not_mark=[SCHOOL_UPPER, "HALL TICKET", "Date", "Day", "Subject", "Time", "English", "Mathematics",
                   "13/10/2026", "IMPORTANT INSTRUCTIONS TO STUDENTS", "(attested by Class Teacher)",
                   "This Hall Ticket is valid only with the seal of the school."],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
