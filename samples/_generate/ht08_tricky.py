"""ht08 – traps: signature lines, office-use blanks, photo box, a constant 'Date of issue',
pre-filled static values, a 'Date' column in the timetable, and fields mentioned in instructions."""
from common import *

NAME = "ht08_tricky.docx"
B = "_"


def build():
    doc = new_document("Times New Roman", 11, margins_cm=(1.3, 1.6, 1.2, 1.6))
    school_header(doc, title="ADMIT CARD", name_size=20)

    par(doc, {"text": "Admit Card No.: ", "b": True}, B * 16, "\t", {"text": "Date of issue: ", "b": True}, B * 14,
        tabs=[(17.8, "right")], after=6)
    par(doc, {"text": "Name of the School: ", "b": True}, "Sunrise Public School, Kothrud (Centre Code 30219)", after=6)

    lay = doc.add_table(rows=1, cols=2)
    no_borders(lay)
    col_widths(lay, [14.0, 3.8])
    left, right = lay.rows[0].cells
    kw = dict(after=9)
    cell_par(left, {"text": "Student’s Name: ", "b": True}, B * 42, first=True, after=9)
    cell_par(left, {"text": "Parent’s / Guardian’s Name: ", "b": True}, B * 32, **kw)
    cell_par(left, {"text": "Date of Birth: ", "b": True}, B * 16, "     ",
             {"text": "Std: ", "b": True}, B * 6, "     ", {"text": "Div: ", "b": True}, B * 6, **kw)
    cell_par(left, {"text": "Roll No: ", "b": True}, B * 12, "     ", {"text": "Seat No: ", "b": True}, B * 16, **kw)
    cell_par(left, {"text": "Exam Centre: ", "b": True}, B * 46, **kw)
    cell_par(left, {"text": "Mobile (Parent): ", "b": True}, B * 18, after=0)
    valign(right, "top")
    box = right.add_table(rows=1, cols=1)
    table_borders(box, sz=8, val="dashed")
    col_widths(box, [3.4])
    row_height(box.rows[0], 4.0, exact=True)
    photo_cell(box.rows[0].cells[0], [{"text": "Affix photograph here", "size": 9},
                                      {"text": "(student to sign across)", "size": 7.5, "i": True}])
    right.paragraphs[0]._p.getparent().remove(right.paragraphs[0]._p)

    par(doc, {"text": "Fee status: ", "b": True}, "Paid / Not Paid ",
        {"text": "(strike out whichever is not applicable)", "i": True, "size": 9.5}, before=6, after=0)

    timetable(doc, headers=("Date", "Day", "Subject", "Time"), header_fill="D9D9D9",
              caption="TIME-TABLE (Reporting time: 10:00 a.m.)", widths=(2.8, 2.6, 6.4, 4.6), font_size=10)

    instructions(doc, [
        "Write your Seat Number (not your Roll Number) on the answer booklet.",
        "The Date of Birth printed above must match the school record; report any error to the class teacher before 10/10/2026.",
        "Students without this card and the school ID card will not be admitted to the examination hall.",
        "No electronic devices are allowed. Bags must be left outside the classroom.",
    ], title="Read carefully", size=10, gap=2)

    s = doc.add_table(rows=2, cols=2)
    no_borders(s)
    col_widths(s, [8.9, 8.9])
    cell_par(s.rows[0].cells[0], "Student’s signature ", B * 16, first=True, before=26)
    cell_par(s.rows[0].cells[1], "Parent’s signature ", B * 16, first=True, before=26, align="right")
    cell_par(s.rows[1].cells[0], "Signature of Class Teacher ", B * 12, first=True, before=28)
    cell_par(s.rows[1].cells[1], "Principal ", B * 18, first=True, before=28, align="right")

    par(doc, "", after=14)  # keeps Word from merging the two adjacent tables
    off = doc.add_table(rows=1, cols=1)
    table_borders(off, sz=4, val="dashed")
    cell_margins(off, 0.08, 0.08, 0.2, 0.2)
    c = off.rows[0].cells[0]
    cell_par(c, {"text": "For office use only: ", "b": True, "size": 10}, B * 30, first=True, before=2)
    cell_par(c, {"text": "Verified by (Exam Section): ", "size": 10}, B * 22, before=6, after=2)
    col_widths(off, [17.8])
    par(doc, {"text": "", "size": 2}, after=0)
    return save(doc, NAME)


TRUTH = dict(
    description="Trap-heavy card: signature lines with and without colons, office-use blanks, dashed photo box, constant 'Date of issue', pre-filled static school name, a 'Fee status' choice that is not a blank, a 'Date' timetable column, and instructions that mention Seat Number / Date of Birth without being blanks.",
    places=[
        place("hall_ticket_no", "Admit Card No.:", "fill", "text", KW["ticket"], "Hall Ticket No"),
        place("issue_date", "Date of issue:", "fill", "constant", KW["issue"], f"CONSTANT:{ISSUE_DATE}"),
        place("student_name", "Student’s Name:", "fill", "text", KW["name"], "Student Name"),
        place("father_name", "Parent’s / Guardian’s Name:", "fill", "text", KW["father"], "Father/Guardian Name"),
        place("dob", "Date of Birth:", "fill", "date", KW["dob"], "DOB"),
        place("std", "Std:", "fill", "text", KW["std"], "Std"),
        place("div", "Div:", "fill", "text", KW["div"], "Div"),
        place("roll_no", "Roll No:", "fill", "number", KW["roll"], "Roll No"),
        place("seat_no", "Seat No:", "fill", "text", KW["seat"], "Seat No"),
        place("exam_centre", "Exam Centre:", "fill", "text", KW["centre"], "Exam Centre"),
        place("mobile", "Mobile (Parent):", "fill", "text", KW["mobile"], "Mobile"),
        place("photo", "Affix photograph here", "leave", "photo", KW["photo"], None),
        place("sign_student", "Student’s signature", "leave", "signature", KW["sign"], None),
        place("sign_parent", "Parent’s signature", "leave", "signature", KW["sign"], None),
        place("sign_class_teacher", "Signature of Class Teacher", "leave", "signature", KW["sign"], None),
        place("sign_principal", "Principal", "leave", "signature", KW["sign"] + ["principal"], None),
        place("office_use", "For office use only:", "leave", "office_use", KW["office"], None),
        place("office_verified_by", "Verified by (Exam Section):", "leave", "office_use", KW["office"] + ["verified", "verify"], None),
    ],
    must_not_mark=[SCHOOL_UPPER, "ADMIT CARD", "Date", "Day", "Subject", "Time",
                   "Sunrise Public School, Kothrud (Centre Code 30219)", "Name of the School:",
                   "Paid / Not Paid", "(strike out whichever is not applicable)",
                   "TIME-TABLE (Reporting time: 10:00 a.m.)", "Read carefully", "(student to sign across)",
                   "Write your Seat Number (not your Roll Number) on the answer booklet."],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
