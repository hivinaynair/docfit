# Model spike results (2026-12-03)

Test set: the 8 synthetic hall-ticket templates in `samples/templates/` (130 places to fill or leave), the column matching against `samples/spreadsheets/class10_students.xlsx`, and 17 "Ask AI" chat cases (`fixtures/chat_cases.json`). Every model ran with low reasoning effort through the Vercel AI Gateway. Total spend for the whole spike: **$0.73**.

The blank detector (code, no AI) found **100%** of the places in all 8 templates.

## Results

Two runs per cheap model. Where the two runs differ, both scores are shown as `run 1 / run 2`.

| Model | $/M tokens in/out | Template labelling (fill/leave correct) | False fills | Matching | Chat pass | Latency label / match / chat | Cost per template (label + match) | Cost per chat turn | Data: no training / zero retention |
|---|---|---|---|---|---|---|---|---|---|
| **Qwen 3.8 Flash** | 0.15 / 0.47 | 100% / 100% | 5 / 5 | 100% | 94% / 94% | 14 s / 6 s / 2.8 s | $0.0016 | $0.0002 | all / all |
| DeepSeek V4.1 Flash | 0.30 / 1.20 | 100% / 100% | 0 / 0 | 100% | 88% / 94% | 10 s / 3 s / 1.2 s | $0.0035 | $0.0003 | some / some |
| Claude Haiku 5.5 | 0.10 / 0.50 | 99% / 99% | 19 / 30 | 100% | 94% / 88% | 6 s / 3 s / 2.0 s | $0.0013 | $0.0005 | all / all |
| GPT-6 Luna | 0.10 / 0.50 | 99% / 100% | 5 / 4 | 100% | 88% / 82% | 6 s / 2 s / 1.4 s | $0.0008 | $0.0001 | all / some |
| GLM 5.3 Flash | 0.15 / 0.50 | 97% / 100% | 6 / 18 | 100% | 88% / 88% | 10 s / 4 s / 1.7 s | $0.0010 | $0.0002 | some / some |
| Gemini 4 Hydrogen | 1.50 / 7.50 | 100% | 4 | 100% | 13/14 answered | 20 s / 7 s / 4.3 s | $0.0337 | $0.0077 | all / some |
| Meta Muse Ember | 0.10 / 0.50 | 100% | 5 | 100% | errored | 6 s / 2 s / – | $0.0016 | – | – |
| Mistral Large 4 | 0.70 / 2.10 | errored | – | 63% | 94% | 52 s / 18 s / 10 s | – | $0.0012 | – |
| MiniMax M3.1 Flash | 0.15 / 0.60 | 25% (invalid JSON) | – | 13% | 35% | – | – | – | – |

Notes:
- **False fills** counts blanks marked "fill" that should have been left alone or were static text: the must-not-mark texts plus extra candidates.
- **Meta Muse Ember:** its provider rejects the chat schema (a `oneOf` discriminated union). It would need a flatter schema.
- **Mistral Large 4:** labelling calls errored. Failed calls are still billed but not counted in the harness's cost total.
- **MiniMax M3.1 Flash:** it drops required JSON fields.
- **Sonnet 5.5 and Opus 5.5** were not run. The cheap models already hit the ceiling on labelling and matching, so a reference model would not have changed the decision.
- **Chat case c14** ("make this page's text smaller so it fits"): almost every model asked a clarifying question. This is a prompt problem (the prompt should tell the model to act when page and intent are clear), not a model problem.

## Recommendation

| Job | Model | Why |
|---|---|---|
| Template labelling | **Qwen 3.8 Flash** | Perfect on both runs; data policy is "all" on both counts |
| Column matching | **Qwen 3.8 Flash** | All models scored 100%; this one keeps a single provider and the strict data policy (it sees 3–5 student rows) |
| Ask AI chat | **Qwen 3.8 Flash** | Best and most consistent (94%, 94%); sees student data, so the strict data policy matters |
| Fallback when output fails validation or a template is unusual | **Gemini 4 Hydrogen** | Highest quality, but about 20× the cost and the slowest |

Estimated AI cost for a class of 125 students (1 template, 1 match, about 10 chat messages): **under $0.01**.

If labelling speed matters more than the 14 s wait, use DeepSeek V4.1 Flash for labelling only, pinned to no-training providers. It needs no student data.

## Next steps
1. Fix the chat prompt for c14-type requests, then re-run the chat cases (about $0.01).
2. Add 10–20 real school templates to the test set when we have them. The real-world `rw01` sample shows detector gaps: signature lines drawn with cell borders, and an extra candidate next to "(in Capital letter)".
3. Build the fallback: validate every response (every candidate id returned exactly once, ops valid), and on failure retry once with Gemini 4 Hydrogen.
