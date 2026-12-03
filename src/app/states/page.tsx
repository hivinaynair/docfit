import Link from "next/link";
import { notFound } from "next/navigation";
import { DOCUMENT_VIEWS, PAGE_VIEWS, STATE_FIXTURES } from "@/lib/mock/states";

export const metadata = { title: "States · Docfit" };

/** Index of every screen state, for design review and screenshots. */
export default function StatesIndex() {
  // Design review only: not part of the production app.
  if (process.env.NODE_ENV === "production") notFound();
  const groups = [...new Set(STATE_FIXTURES.map((s) => s.group))];
  return (
    <div className="df-frame min-h-dvh">
      <main className="mx-auto flex max-w-[1100px] flex-col gap-8 rounded-[20px] bg-white p-10 shadow-app">
        <header className="flex flex-col gap-2">
          <h1 className="df-title text-left">Docfit states</h1>
          <p className="df-lead text-left">
            Every screen of the flow with mock data. Each state is a real, interactive render. To reach edge cases in
            the live flow, drop a file whose name contains <code>locked</code>, <code>broken</code>,{" "}
            <code>empty</code> or <code>sheets</code> (spreadsheet) or <code>locked</code>, <code>broken</code>,{" "}
            <code>noplaces</code> or <code>fail</code> (template).
          </p>
          <p className="m-0 text-[14px]">
            <Link href="/new" className="df-link">
              Start the real flow →
            </Link>
          </p>
        </header>
        <section className="flex flex-col gap-3">
          <h2 className="m-0 text-[16px] font-bold text-navy">Account</h2>
          <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
            {PAGE_VIEWS.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/states/${d.id}`}
                  className="flex min-h-10 flex-col justify-center rounded-md border border-border px-3 py-2 text-[14px] text-text no-underline hover:bg-cloud"
                >
                  <span className="font-semibold">{d.title}</span>
                  <span className="text-[12px] text-text-muted">{d.id}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        {groups.map((g) => (
          <section key={g} className="flex flex-col gap-3">
            <h2 className="m-0 text-[16px] font-bold text-navy">{g}</h2>
            <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
              {STATE_FIXTURES.filter((s) => s.group === g).map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/states/${s.id}`}
                    className="flex min-h-10 flex-col justify-center rounded-md border border-border px-3 py-2 text-[14px] text-text no-underline hover:bg-cloud"
                  >
                    <span className="font-semibold">{s.title}</span>
                    <span className="text-[12px] text-text-muted">{s.id}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className="flex flex-col gap-3">
          <h2 className="m-0 text-[16px] font-bold text-navy">Document</h2>
          <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
            {DOCUMENT_VIEWS.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/states/${d.id}`}
                  className="flex min-h-10 flex-col justify-center rounded-md border border-border px-3 py-2 text-[14px] text-text no-underline hover:bg-cloud"
                >
                  <span className="font-semibold">{d.title}</span>
                  <span className="text-[12px] text-text-muted">{d.id}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
