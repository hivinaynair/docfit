"""ht02 – details table: shaded label cells next to EMPTY value cells (Arial)."""
from common import *

NAME = "ht02_table_cells.docx"


def build():
    doc = new_document("Arial", 10.5, margins_cm=(1.4, 1.5, 1.4, 1.5))
    school_header(doc, font_title="Arial", title="ADMIT CARD", name_size=19)

    # 5 grid columns: label | value | label | value | photo
    W = [4.0, 4.1, 3.2, 3.1, 3.6]
    t = doc.add_table(rows=7, cols=5)
    table_borders(t, sz=6)
    cell_margins(t, 0.12, 0.12, 0.15, 0.15)
    center_table(t)
    R = t.rows

    def label(cell, text):
        cell_par(cell, {"text": text, "b": True}, first=True)
        shade(cell, "E7E6E6")
        valign(cell, "center")

    label(R[0].cells[0], "Admit Card No.")
    label(R[0].cells[2], "Roll No.")
    label(R[1].cells[0], "Name of Candidate")
    R[1].cells[1].merge(R[1].cells[3])
    label(R[2].cells[0], "Father's / Guardian's Name")
    R[2].cells[1].merge(R[2].cells[3])
    label(R[3].cells[0], "Standard")
    label(R[3].cells[2], "Division")
    label(R[4].cells[0], "Date of Birth")
    label(R[4].cells[2], "Seat No.")
    # photo spans rows 0-4 of the last column
    photo = R[0].cells[4].merge(R[4].cells[4])
    for p in list(photo.paragraphs)[1:]:
        p._p.getparent().remove(p._p)
    photo_cell(photo, [{"text": "Paste passport size colour photograph", "size": 8.5},
                       {"text": "(Do not staple)", "size": 7.5, "i": True}])
    label(R[5].cells[0], "Examination Centre")
    R[5].cells[1].merge(R[5].cells[4])
    label(R[6].cells[0], "Parent's Mobile No.")
    label(R[6].cells[2], "Signature of Candidate")
    R[6].cells[3].merge(R[6].cells[4])
    for r in R:
        row_height(r, 0.85)
    col_widths(t, W)

    timetable(doc, extra_blank_col="Invigilator's Initials", widths=(2.5, 2.4, 5.4, 4.3), extra_width=3.4,
              font_size=10, header_fill="BDD7EE", caption="SCHEDULE OF EXAMINATION")
    for row in doc.tables[-1].rows[1:]:
        row_height(row, 0.75)

    instructions(doc, [
        "The candidate must carry this Admit Card to the examination hall for every paper and show it to the invigilator on demand.",
        "Candidates should be seated in the examination hall 15 minutes before the paper begins.",
        "Electronic gadgets of any kind, including mobile phones and smart watches, are not allowed.",
        "The invigilator will initial the schedule above after each paper. Keep this card safe until the results are declared.",
        "Duplicate Admit Card will be issued only on a written application from the parent.",
    ], title="INSTRUCTIONS", size=9.5)

    par(doc, "", after=10)
    s = doc.add_table(rows=2, cols=3)
    table_borders(s, sz=6)
    center_table(s)
    for i, txt in enumerate(["Class Teacher's Signature", "Exam In-charge", "Principal's Signature & Seal"]):
        cell_par(s.rows[0].cells[i], {"text": txt, "b": True, "size": 9.5}, first=True, align="center")
        shade(s.rows[0].cells[i], "E7E6E6")
    row_height(s.rows[1], 2.0, exact=True)
    col_widths(s, [6.0, 6.0, 6.0])
    par(doc, {"text": "Computer-generated layout. Any overwriting on this card makes it invalid.", "size": 8, "i": True},
        align="center", before=4)
    return save(doc, NAME)


TRUTH = dict(
    description="Bordered details table: shaded label cells next to empty value cells (incl. merged cells), photo cell spanning rows, a signature cell inside the details table, an empty 'Invigilator's Initials' timetable column and an empty signature row.",
    places=[
        place("hall_ticket_no", "Admit Card No.", "fill", "text", KW["ticket"], "Hall Ticket No"),
        place("roll_no", "Roll No.", "fill", "number", KW["roll"], "Roll No"),
        place("student_name", "Name of Candidate", "fill", "text", KW["name"], "Student Name"),
        place("father_name", "Father's / Guardian's Name", "fill", "text", KW["father"], "Father/Guardian Name"),
        place("std", "Standard", "fill", "text", KW["std"], "Std"),
        place("div", "Division", "fill", "text", KW["div"], "Div"),
        place("dob", "Date of Birth", "fill", "date", KW["dob"], "DOB"),
        place("seat_no", "Seat No.", "fill", "text", KW["seat"], "Seat No"),
        place("photo", "Paste passport size colour photograph", "leave", "photo", KW["photo"], None),
        place("exam_centre", "Examination Centre", "fill", "text", KW["centre"], "Exam Centre"),
        place("mobile", "Parent's Mobile No.", "fill", "text", KW["mobile"], "Mobile"),
        place("sign_candidate", "Signature of Candidate", "leave", "signature", KW["sign"], None),
        place("invigilator_initials", "Invigilator's Initials", "leave", "signature", ["invigilator", "initial", "sign"], None),
        place("sign_class_teacher", "Class Teacher's Signature", "leave", "signature", KW["sign"], None),
        place("sign_exam_incharge", "Exam In-charge", "leave", "signature", KW["sign"] + ["in-charge", "incharge"], None),
        place("sign_principal", "Principal's Signature & Seal", "leave", "signature", KW["sign"] + ["seal"], None),
    ],
    must_not_mark=[SCHOOL_UPPER, "ADMIT CARD", "SCHEDULE OF EXAMINATION", "Date", "Day", "Subject", "Time",
                   "Science & Technology", "16/10/2026", "INSTRUCTIONS", "(Do not staple)",
                   "Computer-generated layout. Any overwriting on this card makes it invalid."],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
