"""Sample class lists for Docfit.

class10_students.xlsx        – main sample, sheet "Class 10", header on row 1
class10_students_messy.xlsx  – title row + blank row, header on row 3, split First/Last name,
                               extra "Class 9" sheet and an empty sheet
class10_students.csv         – UTF-8 (with BOM) CSV of the main sample

Edge cases baked in (see README): Devanagari names, a very long name, a very long exam-centre
address, one missing DOB, one duplicate roll number, two fully empty rows in the middle,
trailing spaces in a few cells.
"""
import csv
import datetime as dt

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from common import SPREADSHEETS

HEADERS = ["Sr No", "Roll No", "Student Name", "Father/Guardian Name", "Std", "Div", "DOB",
           "Seat No", "Exam Centre", "Hall Ticket No", "Mobile"]

CENTRE_MAIN = "Sunrise Public School, Kothrud, Pune"
CENTRE_ANNEXE = "Sunrise Public School (Annexe), Karve Road, Pune"
CENTRE_LONG = ("Sunrise Public School Annexe Building, Survey No. 112/3, Near Karishma Society, Off Paud Road, "
               "Kothrud, Pune – 411038 (Enter from Gate No. 2 behind Mrutyunjayeshwar Temple)")

# (first, last, father/guardian, div, dob or None, mobile)
STUDENTS = [
    ("Aarav", "Deshmukh", "Sanjay Deshmukh", "A", (2011, 3, 14), 9822041187),
    ("Sakshi", "Kulkarni", "Milind Kulkarni", "A", (2010, 11, 2), 9890312456),
    ("Omkar", "Jadhav", "Prakash Jadhav", "A", (2011, 1, 23), 9762210984),
    ("Tanvi", "Joshi", "Ashutosh Joshi", "A", (2010, 8, 9), 9423567810),
    ("Pranav", "Shinde", "Rajendra Shinde", "A", (2011, 5, 30), 8805123499),
    ("Rutuja", "Pawar", "Sunil Pawar", "A", (2010, 12, 17), 9921456032),
    ("Siddharth", "Gokhale", "Anand Gokhale", "A", (2010, 7, 4), 9850098761),
    ("Neha", "Bhosale", "Vijay Bhosale", "A", (2011, 2, 28), 7020345581),
    ("अथर्व", "कुलकर्णी", "श्रीकांत कुलकर्णी", "A", (2010, 10, 11), 9970112233),
    ("Gauri", "Kale", "Dattatray Kale", "A", (2011, 4, 6), 9372004518),
    ("Yash", "More", "Smt. Kiran More", "A", (2010, 9, 19), 9545781200),
    ("Sneha", "Gaikwad", "Ramesh Gaikwad", "A", (2011, 1, 1), 8999123456),
    ("Aditya", "Chavan", "Mahesh Chavan", "A", None, 9168452307),                      # missing DOB
    ("Mrunal", "Deshpande", "Hemant Deshpande", "A", (2010, 6, 25), 9823344556),
    ("Harsh", "Mehta", "Paresh Mehta", "B", (2010, 8, 31), 9819876540),
    ("Isha", "Agarwal", "Rakesh Agarwal", "B", (2011, 3, 3), 9881234560),
    ("Kabir", "Shaikh", "Imran Shaikh", "B", (2010, 11, 27), 9765432109),
    ("Ayesha", "Khan", "Salim Khan", "B", (2011, 2, 14), 7738901234),
    ("Rohan", "D'Souza", "Joseph D'Souza", "B", (2010, 12, 5), 9673045812),
    ("Anika", "Nair", "Suresh Nair", "B", (2011, 5, 12), 9004567123),
    # two fully empty rows are inserted here
    ("Vedant", "Kadam", "Balasaheb Kadam", "B", (2010, 7, 21), 9860123987),
    ("Shravani", "Mane", "Ganesh Mane", "B", (2011, 4, 18), 9579023416),
    ("सई", "देशपांडे", "विवेक देशपांडे", "B", (2010, 9, 8), 9420987345),
    ("Parth", "Sawant", "Nitin Sawant", "B", (2011, 1, 29), 8087654321),
    ("Purva", "Apte", "Shirish Apte", "B", (2010, 10, 30), 9922334455),
    ("Soham", "Karandikar", "Abhay Karandikar", "B", (2011, 3, 22), 9850567834),
    ("Riddhi", "Shah", "Chirag Shah", "B", (2010, 6, 16), 9819012345),
    ("Venkata Sai Lakshmi Narasimha", "Chintalapudi", "Venkata Ramana Chintalapudi", "C", (2010, 12, 24), 9848022338),
    ("Meera", "Iyer", "Krishnan Iyer", "C", (2011, 2, 7), 9820456789),
    ("Tejas", "Wagh", "Dilip Wagh", "C", (2010, 8, 15), 9604123987),
    ("Manasi", "Phadke", "Sudhir Phadke", "C", (2011, 5, 3), 9325671048),
    ("Aniket", "Salunkhe", "Shivaji Salunkhe", "C", (2010, 7, 9), 9011223344),
    ("Diya", "Sharma", "Alok Sharma", "C", (2011, 4, 26), 9767001122),        # duplicate roll no (see ROLL_OVERRIDE)
    ("Kunal", "Thakur", "Vikram Thakur", "C", (2010, 11, 13), 9881990077),    # very long exam centre
    ("Sayali", "Ghorpade", "Santosh Ghorpade", "C", (2011, 1, 15), 8308456712),
    ("Varun", "Rao", "Mohan Rao", "C", (2010, 9, 27), 9960345678),
    ("Ishita", "Bapat", "Mandar Bapat", "C", (2011, 3, 9), 9422011987),
    ("ओंकार", "पाटील", "सुनील पाटील", "C", (2010, 10, 4), 9158234670),
    ("Zoya", "Siddiqui", "Arif Siddiqui", "C", (2011, 2, 19), 7385012349),
    ("Aryan", "Kamble", "Sachin Kamble", "C", (2010, 12, 1), 9850443322),
]
EMPTY_ROWS_AFTER_SR = 20          # two blank rows after Sr No 20
ROLL_OVERRIDE = {33: 1032}        # Sr 33 has the same roll no as Sr 32
CENTRE_OVERRIDE = {34: CENTRE_LONG}
# trailing spaces: (sr, field) -> value suffix
TRAILING = {(3, "Student Name"): "  ", (15, "Father/Guardian Name"): " ", (22, "Div"): " ",
            (29, "Exam Centre"): " "}

CLASS9 = [
    ("Arnav", "Bhide", "Mukund Bhide", "A", (2012, 2, 11), 9890456123),
    ("Kavya", "Naik", "Ravindra Naik", "A", (2011, 9, 3), 9823098761),
    ("Shreyas", "Patwardhan", "Anil Patwardhan", "A", (2011, 12, 20), 9422876501),
    ("Pooja", "Lokhande", "Bhaskar Lokhande", "A", (2012, 4, 8), 8007654390),
    ("Rehan", "Pathan", "Javed Pathan", "A", (2011, 7, 29), 9960012345),
    ("Anushka", "Raut", "Sandeep Raut", "A", (2012, 1, 17), 9112345678),
    ("Om", "Dhumal", "Popat Dhumal", "B", (2011, 10, 5), 9767543210),
    ("Samruddhi", "Kokate", "Ajit Kokate", "B", (2012, 3, 26), 9850987123),
    ("Nikhil", "Pillai", "Rajan Pillai", "B", (2011, 8, 14), 9819345670),
    ("Swara", "Gadgil", "Ninad Gadgil", "B", (2012, 5, 2), 9545012398),
    ("Krish", "Oswal", "Manish Oswal", "B", (2011, 11, 22), 9890123004),
    ("Aditi", "Jagtap", "Uday Jagtap", "B", (2012, 2, 1), 9673450987),
]


def rows_for(students, std, roll_start, prefix_sr=True, split=False):
    out = []
    for sr, (first, last, father, div, dob, mob) in enumerate(students, start=1):
        roll = ROLL_OVERRIDE.get(sr, roll_start + sr - 1) if std == 10 else roll_start + sr - 1
        centre = CENTRE_OVERRIDE.get(sr, CENTRE_MAIN if div != "C" else CENTRE_ANNEXE) if std == 10 else CENTRE_MAIN
        rec = {
            "Sr No": sr,
            "Roll No": roll,
            "Student Name": f"{first} {last}",
            "First Name": first,
            "Last Name": last,
            "Father/Guardian Name": father,
            "Std": std,
            "Div": div,
            "DOB": dt.datetime(*dob) if dob else None,
            "Seat No": f"B26{std:02d}{sr:03d}",
            "Exam Centre": centre,
            "Hall Ticket No": f"SPS/T2/2026/{std:02d}{sr:03d}",
            "Mobile": mob,
        }
        if std == 10:
            for (s, field), suffix in TRAILING.items():
                if s == sr:
                    rec[field] = str(rec[field]) + suffix
                    if field == "Student Name":
                        rec["Last Name"] = rec["Last Name"] + suffix
        out.append(rec)
        if std == 10 and sr == EMPTY_ROWS_AFTER_SR:
            out += [None, None]
    return out


HEADER_FILL = PatternFill("solid", fgColor="1F4E78")
HEADER_FONT = Font(bold=True, color="FFFFFF", name="Calibri", size=11)
THIN = Side(style="thin", color="BFBFBF")
WIDTHS = {"Sr No": 6, "Roll No": 8, "Student Name": 34, "First Name": 24, "Last Name": 16,
          "Father/Guardian Name": 28, "Std": 5, "Div": 5, "DOB": 12, "Seat No": 11, "Exam Centre": 42,
          "Hall Ticket No": 19, "Mobile": 13}


def write_sheet(ws, headers, rows, header_row=1):
    for c, h in enumerate(headers, start=1):
        cell = ws.cell(row=header_row, column=c, value=h)
        cell.fill, cell.font = HEADER_FILL, HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws.column_dimensions[get_column_letter(c)].width = WIDTHS[h]
    r = header_row
    for rec in rows:
        r += 1
        if rec is None:          # a fully empty row – no values, no formatting
            continue
        for c, h in enumerate(headers, start=1):
            cell = ws.cell(row=r, column=c, value=rec[h])
            cell.border = Border(top=THIN, bottom=THIN, left=THIN, right=THIN)
            if h == "DOB" and rec[h] is not None:
                cell.number_format = "dd/mm/yyyy"
                cell.alignment = Alignment(horizontal="center")
            elif h in ("Sr No", "Roll No", "Std", "Div"):
                cell.alignment = Alignment(horizontal="center")
            elif h == "Mobile":
                cell.number_format = "0"
    ws.freeze_panes = ws.cell(row=header_row + 1, column=1)
    ws.auto_filter.ref = f"A{header_row}:{get_column_letter(len(headers))}{r}"


def build_main():
    wb = Workbook()
    ws = wb.active
    ws.title = "Class 10"
    write_sheet(ws, HEADERS, rows_for(STUDENTS, 10, 1001))
    out = SPREADSHEETS / "class10_students.xlsx"
    wb.save(out)
    return out


def build_messy():
    split_headers = HEADERS[:2] + ["First Name", "Last Name"] + HEADERS[3:]
    wb = Workbook()
    ws = wb.active
    ws.title = "Class 10"
    ws["A1"] = "Sunrise Public School – Class 10 List 2026"
    ws["A1"].font = Font(bold=True, size=14, name="Calibri")
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(split_headers))
    ws["A1"].alignment = Alignment(horizontal="center")
    write_sheet(ws, split_headers, rows_for(STUDENTS, 10, 1001), header_row=3)

    ws9 = wb.create_sheet("Class 9")
    ws9["A1"] = "Sunrise Public School – Class 9 List 2026"
    ws9["A1"].font = Font(bold=True, size=14, name="Calibri")
    ws9.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(split_headers))
    write_sheet(ws9, split_headers, rows_for(CLASS9, 9, 901), header_row=3)

    wb.create_sheet("Sheet3")
    out = SPREADSHEETS / "class10_students_messy.xlsx"
    wb.save(out)
    return out


def build_csv():
    out = SPREADSHEETS / "class10_students.csv"
    with open(out, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(HEADERS)
        for rec in rows_for(STUDENTS, 10, 1001):
            if rec is None:
                w.writerow([""] * len(HEADERS))
                continue
            row = []
            for h in HEADERS:
                v = rec[h]
                if h == "DOB":
                    v = v.strftime("%d/%m/%Y") if v else ""
                row.append(v)
            w.writerow(row)
    return out


def build_all():
    SPREADSHEETS.mkdir(parents=True, exist_ok=True)
    return [build_main(), build_messy(), build_csv()]


if __name__ == "__main__":
    for p in build_all():
        print(p)
