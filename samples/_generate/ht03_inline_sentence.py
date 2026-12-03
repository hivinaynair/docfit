"""ht03 – certificate-style prose with inline blanks that have no label of their own."""
from common import *

NAME = "ht03_inline_sentence.docx"
B = "_"


def build():
    doc = new_document("Times New Roman", 12, margins_cm=(1.8, 2.0, 1.6, 2.0))
    page_border(doc, sz=12, val="double", space=20)
    par(doc, {"text": SCHOOL_UPPER, "b": True, "size": 22, "spacing": 12}, align="center")
    par(doc, {"text": "(English Medium, Co-educational)", "i": True, "size": 10}, align="center")
    par(doc, {"text": ADDRESS, "size": 10}, align="center", after=6)

    top = doc.add_table(rows=1, cols=2)
    no_borders(top)
    col_widths(top, [13.2, 3.8])
    l, r = top.rows[0].cells
    cell_par(l, {"text": "Hall Ticket No.: ", "b": True}, B * 16, first=True, before=4)
    cell_par(l, {"text": "PERMISSION TO APPEAR", "b": True, "size": 15, "u": True}, align="center", before=18)
    cell_par(l, {"text": EXAM, "b": True, "size": 12}, align="center", before=2)
    valign(r, "top")
    box = r.add_table(rows=1, cols=1)
    table_borders(box, sz=8)
    col_widths(box, [3.2])
    row_height(box.rows[0], 3.9, exact=True)
    photo_cell(box.rows[0].cells[0], [{"text": "Photo", "size": 10}])
    r.paragraphs[0]._p.getparent().remove(r.paragraphs[0]._p)

    par(doc, "This is to certify that ", B * 30, " son / daughter of ", B * 26,
        " is a bonafide student of this school studying in Std ", B * 6, " Div ", B * 6,
        " bearing Roll No. ", B * 10, ". He / She has been allotted Seat No. ", B * 10,
        " and is permitted to appear for the Term 2 Examination to be held from 13th October 2026 to 20th October 2026 at ",
        B * 44, ".", line=1.7, before=14, after=6)
    par(doc, "His / Her date of birth as per the General Register is ", B * 18, ".",
        line=1.7, after=4)

    timetable(doc, caption="PROGRAMME OF THE EXAMINATION", header_fill="F2F2F2", widths=(2.8, 2.6, 6.0, 4.4))

    instructions(doc, [
        "This permission is valid only for the examination mentioned above.",
        "The student must report 20 minutes before the commencement of each paper with this slip.",
        "Students must not carry mobile phones or any electronic device.",
        "Use of unfair means will lead to cancellation of the entire examination.",
    ], title="Note:", size=10.5, gap=4)

    sig = doc.add_table(rows=2, cols=2)
    no_borders(sig)
    col_widths(sig, [8.5, 8.5])
    cell_par(sig.rows[0].cells[0], "Place: Pune", first=True, before=16)
    cell_par(sig.rows[0].cells[0], "Date: 05/10/2026")
    cell_par(sig.rows[0].cells[1], "Signature of the student: ", B * 12, first=True, before=16, align="right")
    cell_par(sig.rows[1].cells[0], "Class Teacher: ", B * 16, first=True, before=40)
    cell_par(sig.rows[1].cells[1], "Principal: ", B * 16, first=True, before=40, align="right")
    cell_par(sig.rows[1].cells[1], {"text": "(Seal of the School)", "size": 9, "i": True}, align="right")
    return save(doc, NAME)


TRUTH = dict(
    description="Certificate-style sentence with inline blanks that have no label of their own (anchor = preceding words), plus a pre-filled Place/Date line that is NOT a blank.",
    places=[
        place("hall_ticket_no", "Hall Ticket No.:", "fill", "text", KW["ticket"], "Hall Ticket No"),
        place("photo", "Photo", "leave", "photo", KW["photo"], None),
        place("student_name", "certify that", "fill", "text", KW["name"], "Student Name"),
        place("father_name", "son / daughter of", "fill", "text", KW["father"], "Father/Guardian Name"),
        place("std", "studying in Std", "fill", "text", KW["std"], "Std"),
        place("div", "Div", "fill", "text", KW["div"], "Div"),
        place("roll_no", "bearing Roll No.", "fill", "number", KW["roll"], "Roll No"),
        place("seat_no", "allotted Seat No.", "fill", "text", KW["seat"], "Seat No"),
        place("exam_centre", "20th October 2026 at", "fill", "text", KW["centre"], "Exam Centre"),
        place("dob", "as per the General Register is", "fill", "date", KW["dob"], "DOB"),
        place("sign_student", "Signature of the student:", "leave", "signature", KW["sign"], None),
        place("sign_class_teacher", "Class Teacher:", "leave", "signature", KW["sign"], None),
        place("sign_principal", "Principal:", "leave", "signature", KW["sign"], None),
    ],
    must_not_mark=[SCHOOL_UPPER, "PERMISSION TO APPEAR", "PROGRAMME OF THE EXAMINATION", "Date", "Subject",
                   "Place: Pune", "Date: 05/10/2026", "(Seal of the School)", "(English Medium, Co-educational)",
                   "is a bonafide student of this school"],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
