# Instant-loading tests

These check that every screen shows its frame and a skeleton straight away, never a
blank page, and that data is fresh when you come back to a project.

They use `instant()` from `@next/playwright`, which holds back everything that is read
per request so the test sees only what renders at once. They need the local test
sign-in, which only works on the dev server (production builds refuse it).

```bash
DATABASE_URL=postgresql://postgres@localhost:5433/docfit_int DOCFIT_FAKE_AUTH=1 npx next dev -p 3101
```

```bash
npm run test:instant
```

Set `BASE_URL` to test another server.
