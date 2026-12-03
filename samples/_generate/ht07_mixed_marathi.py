"""ht07 – bilingual Marathi / English labels with mixed blank styles."""
from common import *

NAME = "ht07_mixed_marathi.docx"
DEV = "Nirmala UI"  # Windows' default Devanagari UI font (Mangal on older PCs)

SUBJECTS_MR = {
    "English": "इंग्रजी / English",
    "Marathi / Hindi": "मराठी / हिंदी",
    "Mathematics": "गणित / Mathematics",
    "Science & Technology": "विज्ञान व तंत्रज्ञान / Science & Tech.",
    "Social Science": "सामाजिक शास्त्रे / Social Science",
    "Information Technology": "माहिती तंत्रज्ञान / I.T.",
}
DAYS_MR = {"13/10/2026": "मंगळवार", "14/10/2026": "बुधवार", "15/10/2026": "गुरुवार",
           "16/10/2026": "शुक्रवार", "19/10/2026": "सोमवार", "20/10/2026": "मंगळवार"}


def build():
    doc = new_document("Arial", 11, margins_cm=(1.4, 1.6, 1.3, 1.6), cs_font=DEV)
    par(doc, {"text": "सनराईज पब्लिक स्कूल, कोथरूड, पुणे – ४११०३८", "b": True, "size": 16}, align="center")
    par(doc, {"text": "SUNRISE PUBLIC SCHOOL, KOTHRUD, PUNE – 411038", "b": True, "size": 14}, align="center")
    p = par(doc, {"text": ADDRESS + "   " + PHONE, "size": 9}, align="center", after=3)
    bottom_rule(p, sz=12, val="thickThinSmallGap")
    par(doc, {"text": "प्रवेशपत्र / HALL TICKET", "b": True, "size": 14, "u": True}, align="center", before=6)
    par(doc, {"text": "द्वितीय सत्र परीक्षा – ऑक्टोबर २०२६ / Term 2 Examination – October 2026", "b": True, "size": 10.5},
        align="center", after=8)

    # table part: label | empty value | photo
    t = doc.add_table(rows=4, cols=3)
    table_borders(t, sz=6)
    cell_margins(t, 0.1, 0.1, 0.15, 0.15)
    center_table(t)
    labels = ["विद्यार्थ्याचे पूर्ण नाव / Student’s Full Name",
              "वडिलांचे / पालकाचे नाव / Father’s or Guardian’s Name",
              "इयत्ता / Std.",
              "तुकडी / Div."]
    for i, lab in enumerate(labels):
        c = t.rows[i].cells[0]
        cell_par(c, {"text": lab, "b": True, "size": 10}, first=True)
        shade(c, "FFF2CC")
        valign(c)
        row_height(t.rows[i], 0.95)
    photo = t.rows[0].cells[2].merge(t.rows[3].cells[2])
    for p in list(photo.paragraphs)[1:]:
        p._p.getparent().remove(p._p)
    photo_cell(photo, [{"text": "छायाचित्र", "size": 10}, {"text": "Photo", "size": 9}])
    col_widths(t, [6.6, 7.0, 4.2])

    par(doc, {"text": "हजेरी क्रमांक / Roll No. ", "b": True}, "..........................", "      ",
        {"text": "बैठक क्रमांक / Seat No. ", "b": True}, "..........................", before=10, after=9)
    par(doc, {"text": "जन्मतारीख / Date of Birth: ", "b": True}, "_" * 22, after=9)
    par(doc, {"text": "परीक्षा केंद्र / Exam Centre: ", "b": True}, "_" * 50, after=9)
    par(doc, {"text": "प्रवेशपत्र क्रमांक / Hall Ticket No.:", "b": True}, after=2)

    timetable(doc, headers=("दिनांक / Date", "वार / Day", "विषय / Subject", "वेळ / Time"),
              widths=(3.2, 2.6, 6.8, 4.6), subjects=SUBJECTS_MR, days=DAYS_MR, header_fill="FFF2CC",
              caption_runs=[{"text": "परीक्षेचे वेळापत्रक / Examination Time-table", "b": True, "size": 11}],
              font_size=10)
    instructions(doc, [
        "परीक्षेच्या प्रत्येक दिवशी हे प्रवेशपत्र सोबत आणणे अनिवार्य आहे.",
        "पेपर सुरू होण्यापूर्वी किमान १५ मिनिटे आधी परीक्षा कक्षात उपस्थित राहावे.",
        "मोबाईल फोन, स्मार्ट घड्याळ व कॅल्क्युलेटर परीक्षा कक्षात आणण्यास सक्त मनाई आहे.",
        "उत्तरपत्रिकेवर दिलेल्या जागेतच आपला क्रमांक स्पष्ट लिहावा.",
        "गैरप्रकार करताना आढळल्यास पुढील पेपरला बसू दिले जाणार नाही.",
    ], title_runs=[{"text": "विद्यार्थ्यांसाठी सूचना / Instructions", "b": True, "u": True, "size": 10.5}], size=10, gap=2)

    sig = doc.add_table(rows=2, cols=3)
    no_borders(sig)
    col_widths(sig, [5.9, 5.9, 6.0])
    heads = ["विद्यार्थ्याची सही / Student’s Signature", "वर्गशिक्षकांची सही / Class Teacher",
             "मुख्याध्यापिका / Headmistress"]
    for i, h in enumerate(heads):
        cell_par(sig.rows[0].cells[i], {"text": h, "b": True, "size": 9.5}, first=True, before=22, align="center")
        cell_par(sig.rows[1].cells[i], "__________________", first=True, before=22, align="center")
    return save(doc, NAME)


TRUTH = dict(
    description="Bilingual Marathi/English labels (Devanagari script, Devanagari numerals in the header) with mixed blank styles: empty table cells, dotted leaders, underscores, a colon-only label; Marathi day names and subjects in the timetable.",
    places=[
        place("student_name", "विद्यार्थ्याचे पूर्ण नाव / Student’s Full Name", "fill", "text", KW["name"] + ["नाव"], "Student Name"),
        place("father_name", "वडिलांचे / पालकाचे नाव / Father’s or Guardian’s Name", "fill", "text", KW["father"], "Father/Guardian Name"),
        place("std", "इयत्ता / Std.", "fill", "text", KW["std"] + ["इयत्ता"], "Std"),
        place("div", "तुकडी / Div.", "fill", "text", KW["div"] + ["तुकडी"], "Div"),
        place("photo", "छायाचित्र", "leave", "photo", KW["photo"], None),
        place("roll_no", "हजेरी क्रमांक / Roll No.", "fill", "number", KW["roll"], "Roll No"),
        place("seat_no", "बैठक क्रमांक / Seat No.", "fill", "text", KW["seat"], "Seat No"),
        place("dob", "जन्मतारीख / Date of Birth:", "fill", "date", KW["dob"], "DOB"),
        place("exam_centre", "परीक्षा केंद्र / Exam Centre:", "fill", "text", KW["centre"], "Exam Centre"),
        place("hall_ticket_no", "प्रवेशपत्र क्रमांक / Hall Ticket No.:", "fill", "text", KW["ticket"], "Hall Ticket No"),
        place("sign_student", "विद्यार्थ्याची सही / Student’s Signature", "leave", "signature", KW["sign"], None),
        place("sign_class_teacher", "वर्गशिक्षकांची सही / Class Teacher", "leave", "signature", KW["sign"], None),
        place("sign_headmistress", "मुख्याध्यापिका / Headmistress", "leave", "signature", KW["sign"] + ["headmistress"], None),
    ],
    must_not_mark=["सनराईज पब्लिक स्कूल, कोथरूड, पुणे – ४११०३८", "SUNRISE PUBLIC SCHOOL, KOTHRUD, PUNE – 411038",
                   "प्रवेशपत्र / HALL TICKET", "दिनांक / Date", "वार / Day", "विषय / Subject", "गणित / Mathematics",
                   "मंगळवार", "विद्यार्थ्यांसाठी सूचना / Instructions"],
)

if __name__ == "__main__":
    build()
    write_truth(NAME, **TRUTH)
