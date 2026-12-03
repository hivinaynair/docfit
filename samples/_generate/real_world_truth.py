"""Ground truth for the third-party templates in samples/real-world/ (files themselves are git-ignored;
see real-world/SOURCES.md for where they came from). Writes only the .truth.json files."""
from common import KW, SAMPLES, place, write_truth

RW = SAMPLES / "real-world"

TRUTHS = {
    "rw01_dps_admit_card_commerce.docx": dict(
        description="Real school admit card (DPS Dhaligaon, Class XI admission test): numbered labels with dotted leaders made of '…' characters (name leader on the NEXT line), a photo box inside a floating text box, and signature labels sharing one tab-separated line with the space ABOVE them. Item '3.' is an empty numbered line (ambiguous, not scored).",
        places=[
            place("student_name", "Name : (in Capital letter)", "fill", "text", KW["name"], "Student Name"),
            place("father_name", "Father’s Name :", "fill", "text", KW["father"], "Father/Guardian Name"),
            place("photo", "Affix Recent Passport Size Photo", "leave", "photo", KW["photo"], None),
            place("sign_student", "Signature of Student", "leave", "signature", KW["sign"], None),
            place("sign_parents", "Signature of Parents", "leave", "signature", KW["sign"], None),
            place("sign_invigilator", "Signature of Invigilator", "leave", "signature", KW["sign"], None),
        ],
        must_not_mark=["DELHI PUBLIC SCHOOL DHALIGAON", "SESSION : 2026-27", "Stream", "Gate Entry Time",
                       "COMMERCE", "9:00 AM to 10:00 AM", "General Instructions:"],
    ),
    "rw02_mmd_admit_card_format.docx": dict(
        description="Real government admit card format (DG Shipping competency exam), not a school: ALL text lives in floating text boxes (python-docx doc.paragraphs sees nothing); colon-only labels; an empty per-candidate paper table (Sr. No./Paper Code/Subject/Date/Time) that is not scored. 'File No./ Application No.' and 'Request No.' are real blanks with no matching column in the class list (action fill, column null).",
        places=[
            place("application_no", "File No./  Application No. :", "fill", "text", ["application", "file"], None),
            place("hall_ticket_no", "Rotation No./ Admit Card No. :", "fill", "text", KW["ticket"] + ["rotation"], "Hall Ticket No"),
            place("student_name", "Name:", "fill", "text", KW["name"], "Student Name"),
            place("request_no", "Request No. :", "fill", "text", ["request"], None),
            place("std", "Class/Grade:", "fill", "text", KW["std"], "Std"),
            place("month_year", "Month/Year:", "fill", "constant", ["month", "year"], "CONSTANT:October 2026"),
            place("exam_centre", "Examination Center:", "fill", "text", KW["centre"], "Exam Centre"),
            place("sign_candidate", "Signature of the Candidate", "leave", "signature", KW["sign"], None),
        ],
        must_not_mark=["ADMIT CARD FOR COMPETENCY EXAMINATION", "Directorate General of Shipping", "Paper Code",
                       "Subject", "INSTRUCTIONS"],
    ),
}


def write_all():
    for name, t in TRUTHS.items():
        if (RW / name).exists():
            write_truth(name, folder=RW, **t)
            print("wrote", f"samples/real-world/{name.replace('.docx', '.truth.json')}")


if __name__ == "__main__":
    write_all()
