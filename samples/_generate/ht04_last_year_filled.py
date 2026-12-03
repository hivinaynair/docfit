"""ht04 – a hall ticket already filled in for a previous student (no blanks at all)."""
from common import *

NAME = "ht04_last_year_filled.docx"

# last year's student – every one of these values is variable
RIYA = {
    "hall_ticket_no": "SPS/T2/2025/1042",
    "student_name": "Riya Patil",
    "father_name": "Sanjay Patil",
    "std": "10",
    "div": "B",
    "roll_no": "1042",
    "seat_no": "B251042",
    "dob": "14/03/2010",
    "exam_centre": "Sunrise Public School (Annexe Building), Kothrud, Pune",
    "mobile": "98220 41187",
}


def build():
    doc = new_document("Calibri", 11.5, margins_cm=(1.4, 1.7, 1.4, 1.7))
    school_header(doc, font_title="Calibri", name_size=22, title_size=14)

    lay = doc.add_table(rows=1, cols=2)
    no_borders(lay)
    col_widths(lay, [13.2, 4.3])
    left, right = lay.rows[0].cells
    tabs = [(4.6,)]

    def line(label, value, first=False):
        p = cell_par(left, {"text": label, "b": True}, "\t: ", {"text": value}, first=first, tabs=tabs,
                     after=7, before=0)
        p.paragraph_format.left_indent = Cm(4.9)
        p.paragraph_format.first_line_indent = Cm(-4.9)
        return p

    line("Hall Ticket No.", RIYA["hall_ticket_no"], first=True)
    line("Student’s Name", RIYA["student_name"])
    line("Father’s Name", RIYA["father_name"])
    cell_par(left, {"text": "Std", "b": True}, "\t: ", RIYA["std"], "          ",
             {"text": "Div", "b": True}, " : ", RIYA["div"], "          ",
             {"text": "Roll No.", "b": True}, " : ", RIYA["roll_no"], tabs=tabs, after=7)
    line("Seat No.", RIYA["seat_no"])
    line("Date of Birth", RIYA["dob"])
    line("Exam Centre", RIYA["exam_centre"])
    line("Parent Contact", RIYA["mobile"])

    valign(right, "top")
    box = right.add_table(rows=1, cols=1)
    table_borders(box, sz=8)
    col_widths(box, [3.5])
    row_height(box.rows[0], 4.3, exact=True)
    photo_cell(box.rows[0].cells[0], [{"text": "PHOTO", "size": 10, "b": True, "color": "808080"}])
    right.paragraphs[0]._p.getparent().remove(right.paragraphs[0]._p)

    timetable(doc, header_fill="DEEAF6", caption="TIME TABLE")
    instructions(doc, INSTRUCTIONS_EN[:5], title="Instructions", size=10.5, gap=3)

    sig = doc.add_table(rows=2, cols=3)
    no_borders(sig)
    col_widths(sig, [5.8, 5.8, 5.8])
    for i, txt in enumerate(["Signature of Student", "Signature of Class Teacher", "Signature of Principal"]):
        cell_par(sig.rows[0].cells[i], {"text": txt, "b": True, "size": 10.5}, first=True, before=40, align="center")
        cell_par(sig.rows[1].cells[i], "____________________", first=True, before=18, align="center")
    return save(doc, NAME)


TRUTH = dict(
    description="Ticket already filled in for a previous student (Riya Patil, roll 1042): no visible blanks; the sample values after the labels must be recognised as variable and replaced. Signature lines and photo box stay empty.",
    places=[
        place("hall_ticket_no", "Hall Ticket No.", "fill", "text", KW["ticket"], "Hall Ticket No", RIYA["hall_ticket_no"]),
        place("student_name", "Student’s Name", "fill", "text", KW["name"], "Student Name", RIYA["student_name"]),
        place("father_name", "Father’s Name", "fill", "text", KW["father"], "Father/Guardian Name", RIYA["father_name"]),
        place("std", "Std", "fill", "text", KW["std"], "Std", RIYA["std"]),
        place("div", "Div", "fill", "text", KW["div"], "Div", RIYA["div"]),
        place("roll_no", "Roll No.", "fill", "number", KW["roll"], "Roll No", RIYA["roll_no"]),
        place("seat_no", "Seat No.", "fill", "text", KW["seat"], "Seat No", RIYA["seat_no"]),
        place("dob", "Date of Birth", "fill", "date", KW["dob"], "DOB", RIYA["dob"]),
        place("exam_centre", "Exam Centre", "fill", "text", KW["centre"], "Exam Centre", RIYA["exam_centre"]),
        place("mobile", "Parent Contact", "fill", "text", KW["mobile"], "Mobile", RIYA["mobile"]),
        place("photo", "PHOTO", "leave", "photo", KW["photo"], None),
        place("sign_student", "Signature of Student", "leave", "signature", KW["sign"], None),
        place("sign_class_teacher", "Signature of Class Teacher", "leave", "signature", KW["sign"], None),
        place("sign_principal", "Signature of Principal", "leave", "signature", KW["sign"], None),
    ],
    must_not_mark=[SCHOOL_UPPER, "HALL TICKET", "TIME TABLE", "Date", "Subject", "Mathematics", "15/10/2026",
                   "Instructions", EXAM],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
