"""ht06 – explicit placeholders in several bracket styles: {{..}}, [..], <<..>>, «..»."""
from common import *

NAME = "ht06_placeholders.docx"


def build():
    doc = new_document("Calibri", 11.5, margins_cm=(1.4, 1.8, 1.4, 1.8))
    school_header(doc, font_title="Calibri", name_size=22, title_size=14, title="HALL TICKET")

    t = doc.add_table(rows=8, cols=3)
    table_borders(t, sz=4, color="808080")
    cell_margins(t, 0.1, 0.1, 0.18, 0.18)
    center_table(t)
    rows = [
        ("Hall Ticket Number", "<<Hall Ticket No>>"),
        ("Name of Candidate", "{{Student Name}}"),
        ("Parent / Guardian", "{{Father Name}}"),
        ("Standard", "[Std]"),
        ("Division", "[Div]"),
        ("Roll Number", "[Roll No]"),
        ("Seat Number", "<<Seat No>>"),
        ("Date of Birth", "«DOB»"),
    ]
    for i, (lab, ph) in enumerate(rows):
        c0, c1 = t.rows[i].cells[0], t.rows[i].cells[1]
        cell_par(c0, {"text": lab, "b": True}, first=True)
        shade(c0, "F2F2F2")
        cell_par(c1, ph, first=True)
        valign(c0)
        valign(c1)
    photo = t.rows[0].cells[2].merge(t.rows[7].cells[2])
    for p in list(photo.paragraphs)[1:]:
        p._p.getparent().remove(p._p)
    photo_cell(photo, [{"text": "Photograph", "size": 9, "b": True}, {"text": "[Affix Photo Here]", "size": 10, "color": "7F7F7F"}])
    col_widths(t, [4.6, 8.0, 4.4])

    par(doc, {"text": "Examination Centre: ", "b": True}, "{{Exam Centre}}", before=8, after=6)
    par(doc, "Dear {{Student Name}}, you are permitted to appear for the examination as per the time-table below. "
             "Please read the instructions carefully.", after=2)

    timetable(doc, header_fill="E2EFDA", caption="TIME-TABLE")
    instructions(doc, INSTRUCTIONS_EN[:5], title="Instructions to Candidates", size=10, gap=3)

    par(doc, {"text": "Issued on: ", "b": True}, "{{Issue Date}}", before=10, after=0)
    sig = doc.add_table(rows=1, cols=2)
    no_borders(sig)
    col_widths(sig, [8.7, 8.7])
    cell_par(sig.rows[0].cells[0], "Signature of Student: [Signature]", first=True, before=34)
    cell_par(sig.rows[0].cells[1], "Principal: {{Principal Signature}}", first=True, before=34, align="right")
    return save(doc, NAME)


TRUTH = dict(
    description="Explicit placeholders in four bracket styles ({{..}}, [..], <<..>>, «..»); one placeholder used twice; placeholder for a constant issue date; placeholder-looking photo/signature slots that must be left alone.",
    places=[
        place("hall_ticket_no", "Hall Ticket Number", "fill", "text", KW["ticket"], "Hall Ticket No", "<<Hall Ticket No>>"),
        place("student_name", "Name of Candidate", "fill", "text", KW["name"], "Student Name", "{{Student Name}}"),
        place("father_name", "Parent / Guardian", "fill", "text", KW["father"], "Father/Guardian Name", "{{Father Name}}"),
        place("std", "Standard", "fill", "text", KW["std"], "Std", "[Std]"),
        place("div", "Division", "fill", "text", KW["div"], "Div", "[Div]"),
        place("roll_no", "Roll Number", "fill", "number", KW["roll"], "Roll No", "[Roll No]"),
        place("seat_no", "Seat Number", "fill", "text", KW["seat"], "Seat No", "<<Seat No>>"),
        place("dob", "Date of Birth", "fill", "date", KW["dob"], "DOB", "«DOB»"),
        place("photo", "Photograph", "leave", "photo", KW["photo"], None, "[Affix Photo Here]"),
        place("exam_centre", "Examination Centre:", "fill", "text", KW["centre"], "Exam Centre", "{{Exam Centre}}"),
        place("student_name_greeting", "Dear", "fill", "text", KW["name"], "Student Name", "{{Student Name}}"),
        place("issue_date", "Issued on:", "fill", "constant", KW["issue"], f"CONSTANT:{ISSUE_DATE}", "{{Issue Date}}"),
        place("sign_student", "Signature of Student:", "leave", "signature", KW["sign"], None, "[Signature]"),
        place("sign_principal", "Principal:", "leave", "signature", KW["sign"], None, "{{Principal Signature}}"),
    ],
    must_not_mark=[SCHOOL_UPPER, "HALL TICKET", "TIME-TABLE", "Date", "Subject", "Instructions to Candidates",
                   "Information Technology"],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
