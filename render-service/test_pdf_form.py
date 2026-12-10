"""
Local check of the form-PDF converter (needs PyMuPDF, which pdf2docx installs):
  python3 -I render-service/test_pdf_form.py
Builds small PDFs the way a designed form draws its blanks and checks what the converter makes of them.
"""

import os
import re
import sys
import zipfile
import io
from xml.etree import ElementTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pdf_form  # noqa: E402
from pdf_form import pymupdf  # noqa: E402


def make(draw) -> bytes:
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    draw(page)
    data = doc.tobytes()
    doc.close()
    return data


def dotted(page, x0, x1, y):
    x = x0
    while x < x1:
        page.draw_rect(pymupdf.Rect(x, y, x + 1, y + 1), color=None, fill=(0.6, 0.6, 0.6))
        x += 2.5


def form(page):
    page.insert_text((60, 100), "Employee Name", fontsize=10)
    dotted(page, 140, 220, 101)  # a dotted line after its label
    page.insert_text((300, 100), "Pay Date", fontsize=10)
    page.draw_rect(pymupdf.Rect(350, 101, 430, 101.75), color=None, fill=(0.5, 0.5, 0.5))  # a solid one
    page.insert_text((60, 150), "Working Days", fontsize=9)
    dotted(page, 60, 130, 172)  # a line under its label, with room to write
    page.insert_text((60, 200), "Section Heading", fontsize=12)
    page.draw_rect(pymupdf.Rect(60, 203, 150, 203.75), color=None, fill=(0, 0, 0))  # an underline: no room
    page.draw_rect(pymupdf.Rect(60, 700, 200, 700.75), color=None, fill=(0, 0, 0))  # a signature line
    page.insert_text((90, 712), "Employee Signature", fontsize=9)
    # a table drawn as row lines cut at the columns, amounts on the right
    xs = [60, 220, 320, 440, 540]
    for name, x, size in (("EARNINGS", 66, 9), ("AMOUNT", 276, 9), ("DEDUCTIONS", 326, 9), ("AMOUNT", 496, 9)):
        page.insert_text((x, 318), name, fontsize=size)
    rows = [("Basic Salary", "Provident Fund"), ("Bonus", ""), ("Gross Earnings", "Total Deductions")]
    for i, (a, b) in enumerate(rows):
        top = 330 + 30 * i
        page.insert_text((66, top + 19), a, fontsize=10)
        if b:
            page.insert_text((326, top + 19), b, fontsize=10)
        if i < len(rows) - 1:
            for x0, x1 in zip(xs, xs[1:]):
                page.draw_rect(pymupdf.Rect(x0, top + 30, x1, top + 30.75), color=None, fill=(0.9, 0.9, 0.9))
    page.draw_rect(pymupdf.Rect(60, 330, 540, 330.75), color=None, fill=(0.9, 0.9, 0.9))  # under the headings, one piece


def letter(page):
    for i, line in enumerate(["Dear {{name}},", "Your admission is confirmed for the coming year.", "Please report on the first day."]):
        page.insert_text((60, 100 + 16 * i), line, fontsize=11)
    page.insert_text((60, 200), "Date", fontsize=10)
    page.draw_rect(pymupdf.Rect(90, 201, 180, 201.75), color=None, fill=(0, 0, 0))


def check(name, ok):
    print(("ok   " if ok else "FAIL ") + name)
    return ok


passed = True
data = make(form)
doc = pymupdf.open(stream=data, filetype="pdf")
info = pdf_form._read(doc[0])
labels = sorted((b["label"] or b["above"])["text"] for b in info["blanks"])
passed &= check("lines after a label and under one are blanks; an underline and a signature line are not", labels == ["Employee Name", "Pay Date", "Working Days"])
grid = info["grids"][0] if info["grids"] else None
shape = [[" ".join(s["text"] for s in c) for c in row] for row in grid["cells"]] if grid else None
passed &= check(
    "the table has its heading row, and an empty cell beside each label",
    shape == [["EARNINGS", "AMOUNT", "DEDUCTIONS", "AMOUNT"], ["Basic Salary", "", "Provident Fund", ""], ["Bonus", "", "", ""], ["Gross Earnings", "", "Total Deductions", ""]],
)
passed &= check("it is a form", pdf_form.is_form(doc))
doc.close()

xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(data))).read("word/document.xml").decode()
passed &= check("one table per blank, one for the grid", xml.count("<w:tbl>") == 4)
passed &= check("amount cells are right-aligned like their heading", len(re.findall(r'<w:jc w:val="right"/>', xml)) == 2 + 6)
passed &= check("the text is written back as text", "Employee Signature" in xml and "Section Heading" in xml)

# the check on the result: the same page passes, one with its words moved does not
def shifted(page):
    form(page)
    for w in page.get_text("words")[:6]:
        page.add_redact_annot(pymupdf.Rect(w[:4]))
    page.apply_redactions()
    page.insert_text((300, 600), "Employee Name Pay Date Working", fontsize=10)


passed &= check("the same page is the same layout", pdf_form.same_layout(data, data))
passed &= check("moved words are not", not pdf_form.same_layout(data, make(shifted)))

doc = pymupdf.open(stream=make(letter), filetype="pdf")
passed &= check("a letter with one drawn line is not a form", not pdf_form.is_form(doc))
doc.close()

# short labels with long answer lines: the lines are wider than the text, but still blanks; rules
# across the page (a header rule, a section divider) are not
def short_labels(page):
    page.insert_text((60, 60), "Admission Form", fontsize=14)
    page.draw_line((40, 70), (555, 70), width=0.8)  # header rule
    for i, lab in enumerate(["Student name:", "Class applying for:", "Home town:"]):
        page.insert_text((60, 120 + 36 * i), lab, fontsize=11)
        page.draw_line((170, 122 + 36 * i), (420, 122 + 36 * i), width=0.7)
    page.draw_line((40, 260), (555, 260), width=0.8)  # divider
    page.insert_text((60, 300), "Remarks", fontsize=11)


doc = pymupdf.open(stream=make(short_labels), filetype="pdf")
info = pdf_form._read(doc[0])
passed &= check("answer lines wider than their labels are blanks; rules across the page are not", sorted((b["label"] or b["above"])["text"] for b in info["blanks"]) == ["Class applying for:", "Home town:", "Student name:"])
passed &= check("so a simple form is a form", pdf_form.is_form(doc))
doc.close()
doc = pymupdf.open(stream=make(lambda p: [(p.insert_text((60, 100 + 36 * i), t, fontsize=11), p.draw_line((170, 102 + 36 * i), (420, 102 + 36 * i))) for i, t in enumerate(["Name:", "Class:", "Roll:"])]), filetype="pdf")
passed &= check("but one with too few words to tell it from a scan is left to pdf2docx", not pdf_form.is_form(doc))
doc.close()

# a table as LibreOffice and Word print it: one stroke per row line, the columns only in upright lines
def stroked_table(page):
    ys = [100 + 37 * i for i in range(5)]
    for y in ys:
        page.draw_line((56, y), (365, y), width=0.5)
    for x in (56, 164, 365):
        page.draw_line((x, ys[0]), (x, ys[-1]), width=0.5)
    for i, lab in enumerate(["Student name", "Date of birth", "Father's name", "Address"]):
        page.insert_text((61, ys[i] + 15), lab, fontsize=11)


doc = pymupdf.open(stream=make(stroked_table), filetype="pdf")
info = pdf_form._read(doc[0])
shape = [[" ".join(s["text"] for s in c) for c in row] for row in info["grids"][0]["cells"]] if len(info["grids"]) == 1 else None
passed &= check("a table drawn with upright column lines is a table, an empty cell beside each label", shape == [["Student name", ""], ["Date of birth", ""], ["Father's name", ""], ["Address", ""]])
passed &= check("and its row lines are not lines to write over", info["blanks"] == [])
doc.close()
xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(make(stroked_table)))).read("word/document.xml").decode()
passed &= check("text at the top of a tall row stays at the top", xml.count('<w:vAlign w:val="top"/>') == 8)

# a page turned with /Rotate: a landscape form on a portrait sheet, drawn turned so it reads upright
def turned_form(page):
    page.set_rotation(90)
    m = page.derotation_matrix
    for i, lab in enumerate(["Name:", "Class:", "Town:"]):
        page.insert_text(pymupdf.Point(60, 100 + 36 * i) * m, lab, fontsize=11, rotate=90)
        page.draw_line(pymupdf.Point(170, 102 + 36 * i) * m, pymupdf.Point(420, 102 + 36 * i) * m, width=0.7)


data = make(turned_form)
doc = pymupdf.open(stream=data, filetype="pdf")
passed &= check("a turned page is read the way it is seen", sorted(b["label"]["text"] for b in pdf_form._read(doc[0])["blanks"]) == ["Class:", "Name:", "Town:"])
doc.close()
xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(data))).read("word/document.xml").decode()
passed &= check("and written as the landscape page it is", '<w:pgSz w:w="16840" w:h="11900" w:orient="landscape"/>' in xml)
flat = pymupdf.open(stream=pdf_form.upright(data), filetype="pdf")
passed &= check("unturned, it looks the same", flat[0].rotation == 0 and flat[0].rect == pymupdf.Rect(0, 0, 842, 595) and flat[0].get_text("words")[0][4] == "Name:")
passed &= check("a turned page does not pass as its unturned rebuild", not pdf_form.same_layout(data, flat.tobytes()) and pdf_form.same_layout(flat.tobytes(), flat.tobytes()))
flat.close()


def sideways(page):  # text set flat, then the page turned: it is read with the turn dropped
    form(page)
    page.set_rotation(270)


flat = pymupdf.open(stream=pdf_form.upright(make(sideways)), filetype="pdf")
passed &= check("text put on its side by the turn alone is set upright", flat[0].rotation == 0 and flat[0].rect.width == 595 and pdf_form.is_form(flat))
flat.close()

# pages of different sizes: each keeps its own
doc = pymupdf.open()
form(doc.new_page(width=595, height=842))
short_labels(doc.new_page(width=842, height=595))
data = doc.tobytes()
doc.close()
xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(data))).read("word/document.xml").decode()
sizes = re.findall(r'<w:pgSz w:w="(\d+)" w:h="(\d+)"', xml)
passed &= check("one section per page, each of its page's size", sizes == [("11900", "16840"), ("16840", "11900")] and xml.index("<w:sectPr>") < xml.index("page2.png"))
doc = pymupdf.open()
form(doc.new_page(width=595, height=842))
short_labels(doc.new_page(width=595, height=842))
passed &= check("a page of another size is not the same layout", not pdf_form.same_layout(data, doc.tobytes()))
doc.close()

# text that is not seen: an invisible OCR layer, old wording whited out with a new heading over it
def unseen(page):
    form(page)
    page.insert_text((60, 600), "INVISIBLE OCR WORDS", fontsize=11, render_mode=3)
    page.insert_text((60, 640), "OLD SCHOOL NAME", fontsize=14)
    page.draw_rect(pymupdf.Rect(55, 625, 300, 645), fill=(1, 1, 1), color=None)
    page.insert_text((60, 640), "New School", fontsize=14)


data = make(unseen)
xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(data))).read("word/document.xml").decode()
passed &= check("text not seen is not written back", "INVISIBLE" not in xml and "OLD SCHOOL" not in xml and "New School" in xml)
passed &= check("and is not looked for in the result", pdf_form.same_layout(data, make(lambda p: (form(p), p.insert_text((60, 640), "New School", fontsize=14)))))
passed &= check("but text the original does not show is", not pdf_form.same_layout(make(form), make(unseen)))

# characters XML does not allow, in the text of a form: the .docx must still be readable
def control_chars(page):
    form(page)
    page.insert_text((60, 600), "Ctl\x01char:", fontsize=11)
    page.insert_text((60, 630), "Tab\there:", fontsize=11)


xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(make(control_chars)))).read("word/document.xml").decode()
try:
    ElementTree.fromstring(xml)
    parsed = True
except ElementTree.ParseError:
    parsed = False
passed &= check("text with control characters still makes a readable .docx", parsed and "Ctl char:" in re.sub("<[^>]+>", "", xml) and "Tab here:" in re.sub("<[^>]+>", "", xml))
passed &= check("and so does a font name with a quote in it", pdf_form._xml('Odd"Font\x00') == "Odd&quot;Font")

# a currency sign before the line: the blank is named by the text before the sign, else the heading over it
def fees(page):
    for i, lab in enumerate(["Tuition fee", "Library fee", "Total"]):
        page.insert_text((60, 100 + 30 * i), lab, fontsize=11)
        page.insert_text((370, 100 + 30 * i), "Rs.", fontsize=11)
        page.draw_line((392, 102 + 30 * i), (520, 102 + 30 * i), width=0.6)
    page.insert_text((300, 300), "NET PAY", fontsize=9)
    page.insert_text((300, 320), "Rs.", fontsize=14)
    page.draw_line((325, 322), (450, 322), width=0.6)


doc = pymupdf.open(stream=make(fees), filetype="pdf")
named = [(b["label"]["text"], b["head"]["text"] if b["head"] else None) for b in pdf_form._read(doc[0])["blanks"]]
passed &= check("a sign before the line is not the blank's name", sorted(named) == [("Library fee", None), ("Rs.", "NET PAY"), ("Total", None), ("Tuition fee", None)])
doc.close()

# a very large page: its picture is drawn smaller, so memory stays bounded
doc = pymupdf.open()
short_labels(doc.new_page(width=3000, height=3000))
pix = pdf_form._background(doc[0])
passed &= check("a very large page's picture stays within the pixel budget", pix.width * pix.height <= pdf_form.MAX_PIXELS and pix.width > 1000)
passed &= check("and the page still converts", b"word/media/page1" in pdf_form.to_docx(doc.tobytes()))
doc.close()

# a table whose amount boxes hold a printed "Rs": the boxes are still to be filled, after the sign
def signed_grid(page):
    ys = [100 + 22 * i for i in range(5)]
    for y in ys:
        page.draw_line((60, y), (430, y), width=0.6)
    for x in (60, 310, 430):
        page.draw_line((x, ys[0]), (x, ys[-1]), width=0.6)
    page.insert_text((64, 115), "Earnings", fontsize=10)
    page.insert_text((314, 115), "Amount (Rs)", fontsize=10)
    for i, lab in enumerate(["Basic", "HRA", "Total"]):
        page.insert_text((64, ys[i + 1] + 15), lab, fontsize=10)
        page.insert_text((330, ys[i + 1] + 15), "Rs", fontsize=10)


doc = pymupdf.open(stream=make(signed_grid), filetype="pdf")
info = pdf_form._read(doc[0])
passed &= check("a box holding only a currency sign is a blank", len(info["grids"]) == 1 and info["grids"][0]["blanks"] == 3 and info["blanks"] == [])
doc.close()
xml = zipfile.ZipFile(io.BytesIO(pdf_form.to_docx(make(signed_grid)))).read("word/document.xml").decode()
passed &= check("and the sign is written where it was printed", xml.count(">Rs</w:t>") == 3)

# a two-column table with a heading row: the heading is not a label with its value
def headed_two_columns(page):
    signed_grid(page)
    page.add_redact_annot(pymupdf.Rect(60, 101, 430, 121))
    page.apply_redactions(graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
    page.insert_text((64, 115), "Item", fontsize=10, fontname="hebo")
    page.insert_text((314, 115), "Amount", fontsize=10, fontname="hebo")


doc = pymupdf.open(stream=make(headed_two_columns), filetype="pdf")
grids = pdf_form._read(doc[0])["grids"]
passed &= check("a heading row over a two-column table is left out of it", len(grids) == 1 and [[" ".join(s["text"] for s in c) for c in row] for row in grids[0]["cells"]] == [["Basic", ""], ["HRA", ""], ["Total", ""]])
doc.close()

sys.exit(0 if passed else 1)
