"""Generate two tiny hall-ticket fixtures + truth files + a student spreadsheet.

Run:  python3 fixtures/make_fixtures.py   (from spikes/model-eval)
"""
import json
import os
from copy import deepcopy

import openpyxl
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Cm

HERE = os.path.dirname(os.path.abspath(__file__))


def set_borders(table):
    tbl = table._tbl
    tblPr = tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "8")
        el.set(qn("w:color"), "000000")
        borders.append(el)
    tblPr.append(borders)


def add_underlined_tab(paragraph, count=1):
    run = paragraph.add_run()
    run.underline = True
    for _ in range(count):
        run._r.append(OxmlElement("w:tab"))
    return run


def add_merge_field(paragraph, name):
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), f" MERGEFIELD {name} ")
    r = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = f"«{name}»"
    r.append(t)
    fld.append(r)
    paragraph._p.append(fld)


# ---------------------------------------------------------------- fixture 1
def fx01():
    d = Document()
    st = d.styles["Normal"]
    st.font.name = "Times New Roman"
    st.font.size = Pt(12)
    h = d.add_paragraph()
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = h.add_run("SUNRISE PUBLIC SCHOOL, PUNE")
    r.bold = True
    r.font.size = Pt(16)
    p = d.add_paragraph("HALL TICKET – ANNUAL EXAMINATION 2026-27")
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    d.add_paragraph("Affix recent photograph")
    box = d.add_table(rows=1, cols=1)
    set_borders(box)
    box.cell(0, 0).width = Cm(3.5)
    box.rows[0].height = Cm(4)

    d.add_paragraph("Name of the Student: ______________________________")
    d.add_paragraph("Roll No.: __________\tClass: ________\tSection: ______")
    d.add_paragraph("Father’s Name ........................................")
    d.add_paragraph("Date of Birth: ____________________")
    d.add_paragraph("Examination Centre: Sunrise Public School, Pune")

    d.add_paragraph("Time Table")
    tt = d.add_table(rows=3, cols=3)
    set_borders(tt)
    for i, row in enumerate([("Date", "Subject", "Time"),
                             ("02/03/2027", "Mathematics", "10:00 AM"),
                             ("04/03/2027", "Science", "10:00 AM")]):
        for j, v in enumerate(row):
            tt.cell(i, j).text = v

    d.add_paragraph("Signature of Class Teacher ______________")
    d.add_paragraph("Signature of Principal ______________")
    d.add_paragraph("For office use only: ______________")
    d.add_paragraph("Instructions: Bring this hall ticket to every examination.")
    d.save(os.path.join(HERE, "fx01_underscores.docx"))

    truth = {
        "template": "fx01_underscores.docx",
        "description": "Paragraph blanks with underscores and dot leaders, photo box, signatures, static timetable.",
        "places": [
            {"id": "photo", "anchor": "Affix recent photograph", "existing_text": None, "action": "leave", "kind": "photo", "label_keywords": ["photo"], "column": None},
            {"id": "student_name", "anchor": "Name of the Student:", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["name"], "column": "Student Name"},
            {"id": "roll_no", "anchor": "Roll No.:", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["roll"], "column": "Roll No"},
            {"id": "class", "anchor": "Class:", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["class"], "column": "Class"},
            {"id": "section", "anchor": "Section:", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["section"], "column": "Section"},
            {"id": "father_name", "anchor": "Father’s Name", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["father"], "column": "Father's Name"},
            {"id": "dob", "anchor": "Date of Birth:", "existing_text": None, "action": "fill", "kind": "date", "label_keywords": ["birth", "dob"], "column": "Date of Birth"},
            {"id": "sig_teacher", "anchor": "Signature of Class Teacher", "existing_text": None, "action": "leave", "kind": "signature", "label_keywords": ["signature"], "column": None},
            {"id": "sig_principal", "anchor": "Signature of Principal", "existing_text": None, "action": "leave", "kind": "signature", "label_keywords": ["signature"], "column": None},
            {"id": "office", "anchor": "For office use only:", "existing_text": None, "action": "leave", "kind": "office_use", "label_keywords": ["office"], "column": None},
        ],
        "must_not_mark": ["Sunrise Public School, Pune", "Mathematics", "Science", "10:00 AM", "Subject", "Time", "Bring this hall ticket"],
    }
    json.dump(truth, open(os.path.join(HERE, "fx01_underscores.truth.json"), "w"), indent=1, ensure_ascii=False)


# ---------------------------------------------------------------- fixture 2
def fx02():
    d = Document()
    h = d.add_paragraph()
    h.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = h.add_run("GREENFIELD HIGH SCHOOL")
    r.bold = True
    d.add_paragraph("ADMIT CARD").alignment = WD_ALIGN_PARAGRAPH.CENTER

    rows = [("Name of Candidate", "Priya Verma"),
            ("Roll Number", "1023"),
            ("Class & Section", "X - B"),
            ("Date of Birth", "12/05/2010"),
            ("Mother’s Name", "Sunita Verma"),
            ("Seat No.", "{{seat_no}}"),
            ("Admission No.", "")]
    t = d.add_table(rows=len(rows), cols=2)
    set_borders(t)
    for i, (a, b) in enumerate(rows):
        t.cell(i, 0).text = a
        t.cell(i, 0).paragraphs[0].runs[0].bold = True
        t.cell(i, 1).text = b

    d.add_paragraph("Exam Centre :- Greenfield High School, Main Campus")
    p = d.add_paragraph("Date of Issue: ")
    add_merge_field(p, "IssueDate")
    p = d.add_paragraph("Student’s Signature ")
    add_underlined_tab(p, 3)
    p = d.add_paragraph("Parent’s Signature ")
    add_underlined_tab(p, 3)
    d.add_paragraph("Note: Mobile phones are not allowed in the examination hall.")
    d.save(os.path.join(HERE, "fx02_table_prefilled.docx"))

    truth = {
        "template": "fx02_table_prefilled.docx",
        "description": "Label|value table pre-filled with a previous student's values, a {{placeholder}}, a merge field, underlined-tab signature lines.",
        "places": [
            {"id": "student_name", "anchor": "Name of Candidate", "existing_text": "Priya Verma", "action": "fill", "kind": "text", "label_keywords": ["name"], "column": "Student Name"},
            {"id": "roll_no", "anchor": "Roll Number", "existing_text": "1023", "action": "fill", "kind": "number", "label_keywords": ["roll"], "column": "Roll No"},
            {"id": "class_section", "anchor": "Class & Section", "existing_text": "X - B", "action": "fill", "kind": "text", "label_keywords": ["class"], "column": ["Class", "Section"]},
            {"id": "dob", "anchor": "Date of Birth", "existing_text": "12/05/2010", "action": "fill", "kind": "date", "label_keywords": ["birth", "dob"], "column": "Date of Birth"},
            {"id": "mother_name", "anchor": "Mother’s Name", "existing_text": "Sunita Verma", "action": "fill", "kind": "text", "label_keywords": ["mother"], "column": "Mother's Name"},
            {"id": "seat_no", "anchor": "Seat No.", "existing_text": "{{seat_no}}", "action": "fill", "kind": "text", "label_keywords": ["seat"], "column": "Seat No"},
            {"id": "admission_no", "anchor": "Admission No.", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["admission"], "column": "Admission No"},
            {"id": "issue_date", "anchor": "Date of Issue:", "existing_text": "«IssueDate»", "action": "fill", "kind": "constant", "label_keywords": ["issue"], "column": "CONSTANT:"},
            {"id": "sig_student", "anchor": "Student’s Signature", "existing_text": None, "action": "leave", "kind": "signature", "label_keywords": ["signature"], "column": None},
            {"id": "sig_parent", "anchor": "Parent’s Signature", "existing_text": None, "action": "leave", "kind": "signature", "label_keywords": ["signature"], "column": None},
        ],
        "must_not_mark": ["GREENFIELD HIGH SCHOOL", "ADMIT CARD", "Mobile phones are not allowed"],
    }
    json.dump(truth, open(os.path.join(HERE, "fx02_table_prefilled.truth.json"), "w"), indent=1, ensure_ascii=False)


# ---------------------------------------------------------------- fixture 3 (hall ticket used by the chat cases)
def fx03():
    d = Document()
    h = d.add_paragraph()
    r = h.add_run("SUNRISE PUBLIC SCHOOL, PUNE")
    r.bold = True
    r.font.size = Pt(16)
    d.add_paragraph("Ref: SPS/HT/2027")
    d.add_paragraph("HALL TICKET – BOARD PRACTICE EXAMINATION 2027").alignment = WD_ALIGN_PARAGRAPH.CENTER
    rows = ["Name of the Student", "Roll No.", "Seat No.", "Class & Div", "Date of Birth", "Exam Centre"]
    t = d.add_table(rows=len(rows), cols=3)
    set_borders(t)
    for i, a in enumerate(rows):
        t.cell(i, 0).text = a
    photo = t.cell(0, 2).merge(t.cell(len(rows) - 1, 2))
    photo.text = "Affix photo"
    d.add_paragraph("Date of Issue: ____________")
    d.add_paragraph("Signature of Class Teacher ____________\tSignature of Principal ____________")
    d.add_paragraph("Note: Report at the exam centre 30 minutes before the paper.")
    d.save(os.path.join(HERE, "fx03_hallticket.docx"))
    truth = {
        "template": "fx03_hallticket.docx",
        "description": "Key/value table with empty value cells and a merged photo cell; constants; two signatures on one line.",
        "places": [
            {"id": "student_name", "anchor": "Name of the Student", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["name"], "column": "Student Name"},
            {"id": "roll_no", "anchor": "Roll No.", "existing_text": None, "action": "fill", "kind": "number", "label_keywords": ["roll"], "column": "Roll No"},
            {"id": "seat_no", "anchor": "Seat No.", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["seat"], "column": "Seat No"},
            {"id": "class_div", "anchor": "Class & Div", "existing_text": None, "action": "fill", "kind": "text", "label_keywords": ["class", "div"], "column": ["Class", "Section"]},
            {"id": "dob", "anchor": "Date of Birth", "existing_text": None, "action": "fill", "kind": "date", "label_keywords": ["birth", "dob"], "column": "Date of Birth"},
            {"id": "exam_centre", "anchor": "Exam Centre", "existing_text": None, "action": "fill", "kind": "constant", "label_keywords": ["centre", "center"], "column": "CONSTANT:Main Hall, Sunrise Public School"},
            {"id": "photo", "anchor": "Affix photo", "existing_text": "Affix photo", "action": "leave", "kind": "photo", "label_keywords": ["photo"], "column": None},
            {"id": "issue_date", "anchor": "Date of Issue:", "existing_text": None, "action": "fill", "kind": "constant", "label_keywords": ["issue"], "column": "CONSTANT:01/02/2027"},
            {"id": "sig_teacher", "anchor": "Signature of Class Teacher", "existing_text": None, "action": "leave", "kind": "signature", "label_keywords": ["signature"], "column": None},
            {"id": "sig_principal", "anchor": "Signature of Principal", "existing_text": None, "action": "leave", "kind": "signature", "label_keywords": ["signature"], "column": None},
        ],
        "must_not_mark": ["SUNRISE PUBLIC SCHOOL, PUNE", "SPS/HT/2027", "Report at the exam centre"],
    }
    json.dump(truth, open(os.path.join(HERE, "fx03_hallticket.truth.json"), "w"), indent=1, ensure_ascii=False)


def sheet():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Class 10"
    headers = ["Sr No", "Student Name", "Roll No", "Class", "Section", "Father's Name", "Mother's Name",
               "Date of Birth", "Admission No", "Seat No", "Mobile"]
    ws.append(headers)
    import datetime as dt
    data = [
        (1, "Aarav Sharma", 1001, "X", "A", "Rajesh Sharma", "Meena Sharma", dt.date(2010, 4, 12), "SPS/2016/101", "A-101", "9876543210"),
        (2, "Ananya Iyer", 1002, "X", "A", "Suresh Iyer", "Lakshmi Iyer", dt.date(2010, 9, 3), "SPS/2016/102", "A-102", "9876500011"),
        (3, "Mohammed Faizan Qureshi Siddiqui", 1003, "X", "B", "Abdul Rahman Qureshi Siddiqui", "Farah Siddiqui", dt.date(2009, 12, 30), "SPS/2016/103", "B-103", "9876500022"),
        (4, "Kavya Reddy", 1004, "X", "B", "Venkat Reddy", "Padma Reddy", dt.date(2010, 1, 21), "SPS/2017/104", "B-104", "9876500033"),
        (6, "Riya Patil", 1006, "X", "B", "Sanjay Patil", "Asha Patil", dt.date(2011, 3, 14), "SPS/2017/106", "B-106", "9876500055"),
        (5, "Harpreet Kaur", 1005, "X", "C", "Gurdeep Singh", "Jasleen Kaur", dt.date(2010, 6, 15), "SPS/2017/105", "C-105", "9876500044"),
    ]
    for row in data:
        ws.append(row)
    for c in ws["H"][1:]:
        c.number_format = "dd/mm/yyyy"
    wb.save(os.path.join(HERE, "students.xlsx"))


if __name__ == "__main__":
    fx01()
    fx02()
    fx03()
    sheet()
    print("fixtures written to", HERE)
