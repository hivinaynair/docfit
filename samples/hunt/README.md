# Hunt files

Files made to break Docfit (bug hunt, Dec 2026): odd spreadsheets, Word templates and PDFs. All generated,
all made-up data. They are read again on every test run and compared with what they gave last time.

| Folder | Read by | Saved results |
|---|---|---|
| `spreadsheets/` | `src/lib/engine/__tests__/corpus.test.ts` | `expected.json` |
| `word/` | same (blank detection only, no AI) | `expected.json` |
| `pdf/` | `render-service/test_corpus.py` (form detection) | `expected-pdf.json` |

A saved result is what the code does today, not always what it should do: some files show known gaps
(`strict.docx`, `certificate.pdf`, `date_slashes.pdf`, `comb_boxes.pdf`).

When a change is meant, refresh and read the diff before committing:

```bash
UPDATE_CORPUS=1 npm run test:engine
python3 -I render-service/test_corpus.py --update
```

To add a file, drop it in the folder and refresh. Keep files small and made-up: no real documents.
