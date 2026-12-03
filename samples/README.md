# Docfit sample files

Sample templates and class lists for Docfit. They are used as the **ground-truth test set** for comparing
AI models on blank labelling, and as the **"Try a sample"** files in the app.

All templates are one-page A4 hall tickets / admit cards for a fictional school, *Sunrise Public School,
Kothrud, Pune 411038*, for the *Term 2 Examination – October 2026*. The exam timetable and instructions
are the same on every student's copy. Names, numbers and addresses are made up.

## Regenerate / verify

```bash
python3 samples/_generate/make_all.py           # rebuild templates, truth files and spreadsheets
python3 samples/_generate/make_all.py --check   # ... then verify truth files and render every template
python3 samples/_generate/verify_truth.py       # anchors exactly once, texts present, columns valid
python3 samples/_generate/render_check.py       # LibreOffice → PDF: exactly 1 page, A4
```

## Templates (`templates/`)

Each `<name>.docx` has a `<name>.truth.json` (contract below).

| File | Fonts / layout | Blank styles and edge cases | Places (fill / leave) |
|---|---|---|---|
| `ht01_underscores.docx` | Times New Roman; borderless layout table with photo box | `Label: ______` underscore lines, `Roll No. ........` dotted leaders, three blanks on one line (`Std / Div / Roll No.`), curly apostrophes (`Father’s`), photo box, label-first signature lines | 9 / 4 |
| `ht02_table_cells.docx` | Arial; bordered 5-column details table | Shaded label cells next to **empty value cells**, horizontally merged value cells, photo cell spanning 5 rows, a **signature cell inside the details table**, an empty `Invigilator's Initials` column in the timetable, empty signature row under header cells | 10 / 6 |
| `ht03_inline_sentence.docx` | Times New Roman; page border, certificate style | Blanks **inside a sentence** with no label of their own (`certify that ____ son / daughter of ____ … Std ___ Div ___ bearing Roll No. ___ …`); anchor = preceding words; pre-filled `Place: Pune` / `Date: 05/10/2026` that are **not** blanks | 9 / 4 |
| `ht04_last_year_filled.docx` | Calibri; tab-aligned `Label : value` lines | **No blanks at all**: filled in for last year's student (Riya Patil, roll 1042, `SPS/T2/2025/1042` …). The values must be recognised as variable; `existing_text` holds them | 10 / 4 |
| `ht05_colon_only.docx` | Arial; plain paragraphs | Labels ending in a **colon with nothing after them** (two on one line separated by a tab: `Roll Number:   Seat Number:`), and blanks drawn with **underline formatting on tabs / spaces** (no `_` characters); office-use blank | 10 / 4 |
| `ht06_placeholders.docx` | Calibri; label/placeholder table | Placeholders `{{Student Name}}`, `[Roll No]`, `<<Seat No>>`, `«DOB»`, `[Std]`, `{{Exam Centre}}`; **same placeholder twice** (`Dear {{Student Name}}`); `{{Issue Date}}` = constant; placeholder-looking `[Affix Photo Here]`, `[Signature]`, `{{Principal Signature}}` must be left alone | 11 / 3 |
| `ht07_mixed_marathi.docx` | Arial + Nirmala UI (Devanagari) | Bilingual Marathi / English labels (`विद्यार्थ्याचे पूर्ण नाव / Student’s Full Name`), Devanagari numerals in the header, Marathi day names / subjects / instructions; mixed empty cells, dotted leaders, underscores and a colon-only label | 9 / 4 |
| `ht08_tricky.docx` | Times New Roman; dashed photo box and office-use box | Traps: signature lines with and without colons (`Signature of Class Teacher ____`, `Principal ____`, `Student’s signature ____`), `For office use only: ____`, `Verified by (Exam Section): ____`, `Affix photograph here` box, `Date of issue: ____` (fill with a **constant**), pre-filled `Name of the School: …`, `Fee status: Paid / Not Paid` (not a blank), a `Date` timetable column vs the `Date of Birth:` label, instructions that mention Seat Number / Date of Birth | 11 / 7 |

All templates render to exactly **one A4 page** in LibreOffice (checked by `render_check.py`).

## Ground-truth contract (`*.truth.json`)

```jsonc
{
  "template": "ht01_underscores.docx",
  "description": "what this template tests",
  "places": [{
    "id": "student_name",              // snake_case, unique in the file
    "anchor": "Name of the Student:",  // exact text nearest BEFORE the blank; occurs exactly once in the document text
    "existing_text": null,             // text currently in the blank (pre-filled values, placeholders), else null
    "action": "fill",                  // "fill" | "leave"
    "kind": "text",                    // text | date | number | constant | signature | photo | office_use
    "label_keywords": ["name", "student", "candidate"],  // a correct label contains at least one
    "column": "Student Name"           // header in class10_students.xlsx, "CONSTANT:<text>", or null (leave)
  }],
  "must_not_mark": ["SUNRISE PUBLIC SCHOOL", "Date"]   // static texts that must not become places
}
```

Notes for scorers:
* **Document text** = the text of every `w:p` in body order, one line per paragraph, including table cells
  (each merged cell once), nested tables and text boxes, skipping the `mc:Fallback` copy of text boxes.
  `verify_truth.py` (`document_text()`) is the reference implementation.
* For photo boxes the anchor is the text printed inside the box (e.g. `Affix recent passport size photograph`).
* One place can cover several physical cells when they are one logical blank (ht02 `invigilator_initials`
  = the whole empty timetable column).
* Constants: `CONSTANT:05/10/2026` (date of issue, ht06 and ht08).
* `column` is `null` for every `leave` place. Only in `real-world/rw02` are there `fill` places with
  `column: null` (blanks that have no matching column in the class list).

## Spreadsheets (`spreadsheets/`)

| File | Layout | Edge cases |
|---|---|---|
| `class10_students.xlsx` | Sheet `Class 10`, header on row 1, 40 students + 2 empty rows (43 rows used) | Headers differ from template labels: `Sr No`, `Roll No`, `Student Name`, `Father/Guardian Name`, `Std`, `Div`, `DOB`, `Seat No`, `Exam Centre`, `Hall Ticket No`, `Mobile`. DOB = real Excel dates formatted `dd/mm/yyyy`; Mobile = 10-digit numbers. Maharashtra-heavy Indian names incl. 3 in Devanagari (Sr 9, 23, 38), an apostrophe (`Rohan D'Souza`), a guardian who is the mother (`Smt. Kiran More`), a very long name (Sr 28, `Venkata Sai Lakshmi Narasimha Chintalapudi`), a very long exam-centre address (Sr 34, ~170 chars – text-doesn't-fit), **missing DOB** (Sr 13), **duplicate roll no 1032** (Sr 32 and 33), **two fully empty rows** after Sr 20, **trailing spaces** (Sr 3 name, Sr 15 father, Sr 22 div, Sr 29 exam centre) |
| `class10_students_messy.xlsx` | Title row 1 (merged, "Sunrise Public School – Class 10 List 2026"), blank row 2, **header on row 3** | Same students but **split `First Name` / `Last Name`** columns; 3 sheets: `Class 10` (data), `Class 9` (12 students, same layout), `Sheet3` (empty) |
| `class10_students.csv` | UTF-8 **with BOM**, comma-separated, header on row 1 | Same data as the main xlsx; DOB as `dd/mm/yyyy` text; the two empty rows are kept as `,,,,,,,,,,` lines |

## Real-world templates (`real-world/`, not committed)

Two genuine Indian admit-card `.docx` files downloaded from the web, with truth files. The `.docx` files are
git-ignored; `real-world/SOURCES.md` lists the URLs.

| File | Edge cases | Places (fill / leave) |
|---|---|---|
| `rw01_dps_admit_card_commerce.docx` | School admit card; `…` leaders, name leader on the next line, photo box in a text box, signatures in one tab-separated line with space above | 2 / 4 |
| `rw02_mmd_admit_card_format.docx` | Government (DG Shipping) admit card; **all text in floating text boxes**, colon-only labels, empty per-candidate paper table (not scored) | 7 / 1 |

## Generator scripts (`_generate/`)

`common.py` (page setup, header, timetable, instructions, table/border helpers, truth writer),
`ht01…ht08_*.py` (one per template, each holds its `TRUTH`), `spreadsheets.py`, `real_world_truth.py`,
`verify_truth.py`, `render_check.py`, `make_all.py`.
