import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  CircleDashed,
  Copy,
  FileArchive,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  IdCard,
  Mail,
  Pencil,
  Plus,
  Printer,
  Receipt,
  ShieldCheck,
  Sparkles,
  TextCursorInput,
  Ticket,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The public home page. Everything here is static except `account` (the header
 * buttons, which depend on whether you're signed in) so it shows at once.
 */
export function Landing({ account, freeDownloads, maxRows }: { account: ReactNode; freeDownloads: number; maxRows: number }) {
  return (
    <div className="min-h-dvh bg-white font-sans text-navy">
      <Header account={account} />
      <main>
        <Hero />
        <Steps />
        <Checks />
        <Uses />
        <Downloads />
        <Questions freeDownloads={freeDownloads} maxRows={maxRows} />
        <FinalCall />
      </main>
      <Footer />
    </div>
  );
}

/* ------------------------------------------------------------------ */

const WRAP = "mx-auto w-full max-w-[1160px] px-4 sm:px-8";

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-sm no-underline" aria-label="Docfit home">
      <span className="df-logo" aria-hidden />
      <strong className="text-[19px] leading-7 font-bold tracking-[-0.01em] text-navy">Docfit</strong>
    </Link>
  );
}

function Header({ account }: { account: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-white/85 backdrop-blur-md">
      <div className={`${WRAP} flex h-16 items-center gap-6`}>
        <Logo />
        <nav aria-label="On this page" className="hidden items-center gap-1 md:flex">
          {[
            ["#how-it-works", "How it works"],
            ["#checks", "What it checks"],
            ["#questions", "Questions"],
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="rounded-lg px-3 py-2 text-[14px] leading-5 font-medium text-text-2 no-underline hover:bg-cloud hover:text-navy"
            >
              {label}
            </a>
          ))}
        </nav>
        <span className="flex-1" />
        <div className="flex items-center gap-2">{account}</div>
      </div>
    </header>
  );
}

/** Header buttons for visitors who aren't signed in (also shown while we check). */
export function SignedOutActions() {
  return (
    <>
      <Link
        href="/sign-in"
        className="hidden rounded-lg px-3 py-2 text-[14px] leading-5 font-semibold text-navy no-underline hover:bg-cloud sm:inline-flex"
      >
        Sign in
      </Link>
      <Button variant="primary" size="sm" asChild>
        <Link href="/sign-in">Get started</Link>
      </Button>
    </>
  );
}

/** Header button for someone already signed in. */
export function SignedInActions() {
  return (
    <Button variant="primary" size="sm" asChild>
      <Link href="/projects">
        Your projects
        <ArrowRight size={16} strokeWidth={2} aria-hidden />
      </Link>
    </Button>
  );
}

function StartButton({ children = "Start for free", onDark = false }: { children?: ReactNode; onDark?: boolean }) {
  return (
    <Button
      variant="primary"
      className={`h-14 rounded-[14px] px-7 text-[16px] ${onDark ? "!border-lime !bg-lime !text-navy hover:!bg-[#c9f05a]" : ""}`}
      asChild
    >
      <Link href="/sign-in">
        {children}
        <ArrowRight size={18} strokeWidth={2} aria-hidden />
      </Link>
    </Button>
  );
}

/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section className="relative overflow-hidden bg-canvas">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{ backgroundImage: "radial-gradient(var(--border-strong) 1px, transparent 1px)", backgroundSize: "24px 24px" }}
      />
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-cobalt-subtle blur-[90px]" />
      <div className={`${WRAP} relative flex flex-col items-center pt-14 pb-0 text-center sm:pt-20`}>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-lime-tint px-3 py-1 text-[13px] leading-5 font-semibold text-leaf ring-1 ring-lime/70">
          <Sparkles className="size-3.5" aria-hidden />
          Spreadsheet in, documents out
        </span>
        <h1 className="mt-5 mb-0 max-w-[860px] text-[36px] leading-[44px] font-bold tracking-[-0.025em] text-balance sm:text-[56px] sm:leading-[64px]">
          Your Word template, filled in <span className="text-cobalt">for every row</span> of your spreadsheet.
        </h1>
        <p className="mt-5 mb-0 max-w-[640px] text-[17px] leading-7 text-pretty text-text-2 sm:text-[19px] sm:leading-8">
          Hall tickets, certificates, report cards, letters. Upload your list and the Word file you already use. Docfit makes one
          copy for each person and checks every page before you print.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
          <StartButton />
          <Button variant="secondary" className="h-14 rounded-[14px] px-6 text-[16px]" asChild>
            <a href="#how-it-works">See how it works</a>
          </Button>
        </div>
        <p className="mt-4 mb-0 text-[13px] leading-5 text-text-muted">Sign in with Google. No software to install.</p>

        <div className="relative mt-12 w-full max-w-[1080px] sm:mt-16">
          <div aria-hidden className="absolute inset-x-10 -bottom-6 top-10 rounded-[40px] bg-cobalt/20 blur-[60px]" />
          <Frame className="relative rounded-b-none border-b-0">
            <Image
              src="/landing/review.png"
              alt="Docfit's Review screen: 40 hall tickets, with a card explaining that an exam centre address is too long for its space, and buttons to fix it"
              width={2720}
              height={1640}
              sizes="(min-width: 1160px) 1080px, 100vw"
              preload
              className="block h-auto w-full"
            />
          </Frame>
        </div>
      </div>
    </section>
  );
}

function Frame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[14px] border border-border-strong bg-white shadow-[0_24px_70px_rgba(20,33,61,0.16)] sm:rounded-[20px] ${className}`}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function SectionHead({ eyebrow, title, lead, dark = false }: { eyebrow: string; title: ReactNode; lead?: ReactNode; dark?: boolean }) {
  return (
    <div className="mx-auto flex max-w-[720px] flex-col items-center gap-3 text-center">
      <span className={`text-[13px] leading-5 font-bold tracking-[0.08em] uppercase ${dark ? "text-lime" : "text-cobalt"}`}>{eyebrow}</span>
      <h2 className={`m-0 text-[30px] leading-[38px] font-bold tracking-[-0.02em] text-balance sm:text-[40px] sm:leading-[48px] ${dark ? "text-white" : ""}`}>
        {title}
      </h2>
      {lead && <p className={`m-0 text-[17px] leading-7 text-pretty ${dark ? "text-white/70" : "text-text-2"}`}>{lead}</p>}
    </div>
  );
}

const STEPS = [
  {
    icon: FileSpreadsheet,
    title: "Upload your spreadsheet",
    body: "Excel or CSV, one row for each person. If the file has several sheets, Docfit shows you what's in each one.",
  },
  {
    icon: FileText,
    title: "Add your Word template",
    body: "The document you already use. Docfit finds the blanks: lines, empty boxes, or placeholders like {{Name}}.",
  },
  {
    icon: CircleDashed,
    title: "Check the matches",
    body: "Docfit matches each blank to a column, like Name of Candidate to Student Name. You confirm or change them.",
  },
  {
    icon: Printer,
    title: "Review and download",
    body: "Look through every page, fix anything flagged, then download PDFs or Word, or print.",
  },
];

function Steps() {
  return (
    <section id="how-it-works" className="scroll-mt-16 border-t border-border bg-white py-20 sm:py-28">
      <div className={WRAP}>
        <SectionHead
          eyebrow="How it works"
          title="Four steps. No copying and pasting."
          lead="Making 40 hall tickets used to mean 40 rounds of copy, paste and check. Now you do it once."
        />
        <ol className="m-0 mt-14 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex flex-col gap-3 rounded-2xl border border-border bg-canvas p-6">
              <span className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-xl bg-white text-cobalt shadow-xs ring-1 ring-border">
                  <s.icon size={22} strokeWidth={1.8} aria-hidden />
                </span>
                <span className="text-[13px] font-bold text-text-muted tabular-nums">Step {i + 1}</span>
              </span>
              <h3 className="m-0 mt-2 text-[18px] leading-6 font-bold">{s.title}</h3>
              <p className="m-0 text-[15px] leading-6 text-pretty text-text-2">{s.body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-20 grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="flex flex-col gap-4">
            <h3 className="m-0 text-[26px] leading-[34px] font-bold tracking-[-0.015em] text-balance">Keeps your layout exactly as it is</h3>
            <p className="m-0 text-[17px] leading-7 text-text-2">
              Your logo, fonts, tables and spacing stay the same. You don&apos;t need to add special codes to your file. Docfit shows
              you the template it read, with every place it will fill outlined.
            </p>
            <Ticks items={["Works with your existing .docx file", "Lines, empty table boxes and {{placeholders}}", "Same text on every copy, like the exam term"]} />
          </div>
          <Frame>
            <Image
              src="/landing/template.png"
              alt="The template step: the uploaded hall ticket template with the places to fill outlined, and a list of the 11 places found"
              width={1968}
              height={1216}
              sizes="(min-width: 1024px) 640px, 100vw"
              className="block h-auto w-full"
            />
          </Frame>
        </div>

        <div className="mt-20 grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
          <Frame className="lg:order-first">
            <Image
              src="/landing/match.png"
              alt="The match step: each place in the template next to the spreadsheet column that fills it, such as Name of Candidate from Student Name"
              width={1968}
              height={916}
              sizes="(min-width: 1024px) 640px, 100vw"
              className="block h-auto w-full"
            />
          </Frame>
          <div className="order-first flex flex-col gap-4 lg:order-none">
            <h3 className="m-0 text-[26px] leading-[34px] font-bold tracking-[-0.015em] text-balance">Your column names don&apos;t need to match</h3>
            <p className="m-0 text-[17px] leading-7 text-text-2">
              Your sheet says &ldquo;Std&rdquo;, the template says &ldquo;Standard&rdquo;? Docfit works it out and shows you every match
              before anything is made. Change any of them with one click, or combine two columns, like first and last name.
            </p>
            <Ticks items={["Every match shown for you to check", "Combine columns into one place", "Nothing is made until you say so"]} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Ticks({ items }: { items: string[] }) {
  return (
    <ul className="m-0 mt-2 flex list-none flex-col gap-2.5 p-0">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-3 text-[15px] leading-6 text-navy">
          <span aria-hidden className="mt-0.5 flex size-5 flex-none items-center justify-center rounded-full bg-lime-tint text-leaf ring-1 ring-lime">
            <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2.5 6.2 5 8.5l4.5-5" />
            </svg>
          </span>
          {t}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */

const CHECKS = [
  {
    icon: TextCursorInput,
    title: "Text that doesn't fit",
    body: "A long address that runs past the edge of its box, or pushes the page onto a second sheet.",
    sample: (
      <span className="block truncate rounded-[4px] bg-[#FFF6D6] px-2 py-1 text-[13px] text-navy outline-[1.5px] outline-offset-1 outline-[#E8B923] outline-dashed">
        Sunrise Public School Annexe Building, Survey No. 112/3, Near…
      </span>
    ),
  },
  {
    icon: CircleDashed,
    title: "Missing details",
    body: "A row with an empty cell, so a blank would be left on someone's document.",
    sample: (
      <span className="flex items-center gap-2 text-[13px] text-white/80">
        Date of birth:
        <span className="h-6 w-28 rounded-[4px] bg-[#FFF6D6]/15 outline-[1.5px] outline-offset-1 outline-[#E8B923] outline-dashed" />
      </span>
    ),
  },
  {
    icon: Copy,
    title: "Used more than once",
    body: "The same roll number or ID on two rows, which usually means a typing mistake in the sheet.",
    sample: (
      <span className="flex gap-2 text-[13px]">
        {["Page 32", "Page 33"].map((p) => (
          <span key={p} className="rounded-[4px] bg-white/10 px-2 py-1 text-white/80">
            {p} · Roll <b className="text-attention">1032</b>
          </span>
        ))}
      </span>
    ),
  },
];

function Checks() {
  return (
    <section id="checks" className="relative scroll-mt-16 overflow-hidden bg-navy py-20 sm:py-28">
      <div aria-hidden className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full bg-cobalt opacity-30 blur-[120px]" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{ backgroundImage: "radial-gradient(#fff 1px, transparent 1px)", backgroundSize: "22px 22px" }}
      />
      <div className={`${WRAP} relative`}>
        <SectionHead
          dark
          eyebrow="Checked before you print"
          title="Docfit reads every page, so you don't have to."
          lead="It points out the problems people usually find after printing, and takes you straight to each one."
        />
        <div className="mt-14 grid gap-4 md:grid-cols-3">
          {CHECKS.map((c) => (
            <div key={c.title} className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-6">
              <span className="flex size-11 items-center justify-center rounded-xl bg-attention text-navy">
                <c.icon size={22} strokeWidth={1.9} aria-hidden />
              </span>
              <h3 className="m-0 text-[19px] leading-7 font-bold text-white">{c.title}</h3>
              <p className="m-0 text-[15px] leading-6 text-pretty text-white/70">{c.body}</p>
              <div aria-hidden className="mt-auto flex min-h-[52px] items-center rounded-xl bg-white/[0.06] px-3 py-3">
                {c.sample}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Mini icon={Pencil} title="Fix it on the page" body="Click any value to change it, make it bold or smaller." />
          <Mini icon={Sparkles} title="Or ask AI" body={'"Fit long exam centre names in their space" fixes all of them at once.'} />
          <Mini icon={Undo2} title="Undo anything" body="Every change is saved as you go, and every change can be taken back." />
        </div>
      </div>
    </section>
  );
}

function Mini({ icon: Icon, title, body }: { icon: typeof Pencil; title: string; body: string }) {
  return (
    <div className="flex items-start gap-4 rounded-2xl border border-white/10 p-5">
      <span className="flex size-9 flex-none items-center justify-center rounded-lg bg-lime text-navy">
        <Icon size={18} strokeWidth={2} aria-hidden />
      </span>
      <span className="flex flex-col gap-1">
        <strong className="text-[15px] leading-6 text-white">{title}</strong>
        <span className="text-[14px] leading-[22px] text-white/65">{body}</span>
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const USES = [
  { icon: Ticket, title: "Hall tickets", body: "One for every student, with roll number, seat and exam centre." },
  { icon: Award, title: "Certificates", body: "Merit, participation and completion certificates with each name." },
  { icon: GraduationCap, title: "Report cards", body: "Marks and remarks from your result sheet, one card per student." },
  { icon: IdCard, title: "ID cards", body: "Names, classes, blood groups and contact numbers." },
  { icon: Mail, title: "Letters", body: "Notices to parents, offer letters, appointment letters." },
  { icon: Receipt, title: "Receipts", body: "Fee receipts and acknowledgements with amounts and dates." },
];

function Uses() {
  return (
    <section className="bg-canvas py-20 sm:py-28">
      <div className={WRAP}>
        <SectionHead
          eyebrow="What people make"
          title="Any document you fill in again and again"
          lead="If you have a Word file with blanks and a list of people, Docfit can fill it in."
        />
        <ul className="m-0 mt-14 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {USES.map((u) => (
            <li key={u.title} className="flex items-start gap-4 rounded-2xl border border-border bg-white p-6 shadow-xs">
              <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-cobalt-subtle text-cobalt">
                <u.icon size={22} strokeWidth={1.8} aria-hidden />
              </span>
              <span className="flex flex-col gap-1">
                <strong className="text-[17px] leading-6">{u.title}</strong>
                <span className="text-[15px] leading-6 text-pretty text-text-2">{u.body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

const FORMATS = [
  { icon: FileText, title: "One PDF", body: "Every document in one file, ready to share or print." },
  { icon: FileArchive, title: "Separate PDFs", body: "One file each, named the way you choose, like by roll number." },
  { icon: FilePenLine, title: "Word", body: "One file you can still open and edit in Word." },
  { icon: Printer, title: "Print", body: "Opens ready to print, with nothing to save first." },
];

function Downloads() {
  return (
    <section className="border-t border-border bg-white py-20 sm:py-28">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16`}>
        <div className="flex flex-col gap-4">
          <span className="text-[13px] leading-5 font-bold tracking-[0.08em] text-cobalt uppercase">When you&apos;re done</span>
          <h2 className="m-0 text-[30px] leading-[38px] font-bold tracking-[-0.02em] text-balance sm:text-[40px] sm:leading-[48px]">
            Download them the way you need
          </h2>
          <p className="m-0 text-[17px] leading-7 text-text-2">
            Send one file to the print shop, give each person their own PDF, or keep a Word copy to edit later.
          </p>
        </div>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {FORMATS.map((f) => (
            <li key={f.title} className="flex flex-col gap-2 rounded-2xl border border-border bg-canvas p-5">
              <f.icon size={22} strokeWidth={1.8} className="text-cobalt" aria-hidden />
              <strong className="text-[16px] leading-6">{f.title}</strong>
              <span className="text-[14px] leading-[22px] text-text-2">{f.body}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function Questions({ freeDownloads, maxRows }: { freeDownloads: number; maxRows: number }) {
  const qa: [string, ReactNode][] = [
    [
      "Is it free?",
      <>
        Yes, to start. Making and checking documents is always free, and the free plan includes {freeDownloads} downloads a month.
      </>,
    ],
    [
      "Do I need to change my Word file?",
      "No. Use the file you already have. Docfit finds the blanks on its own: underlined spaces, empty boxes in a table, or placeholders like {{Name}} or [Roll No].",
    ],
    [
      "Which files can I use?",
      <>
        Spreadsheets from Excel (.xlsx, .xls) or a .csv file, with up to {maxRows.toLocaleString("en-IN")} rows. Templates must be Word
        documents (.docx). If you have an older .doc file, open it in Word and save it as .docx.
      </>,
    ],
    [
      "Who can see my files?",
      "Only you. Your projects are private to your account. Files are deleted 30 days after you last open a project, and you can delete a project yourself at any time. To match your columns, Docfit's AI reads your column names and a few sample rows.",
    ],
    [
      "Can I use it on my phone?",
      "Docfit is made for a laptop or desktop computer, where you can see the whole page while you check it. You can read this page on your phone and sign in later from a computer.",
    ],
    [
      "What if something comes out wrong?",
      "You see every page before you download anything. Click a value on the page to change it, ask the AI to fix many at once, and use Undo to take back any change.",
    ],
  ];
  return (
    <section id="questions" className="scroll-mt-16 border-t border-border bg-canvas py-20 sm:py-28">
      <div className={`${WRAP} max-w-[860px]`}>
        <SectionHead eyebrow="Questions" title="Good to know" />
        <div className="mt-12 flex flex-col gap-3">
          {qa.map(([q, a]) => (
            <details key={q} className="group rounded-2xl border border-border bg-white shadow-xs open:shadow-s">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-6 py-5 text-[17px] leading-6 font-semibold [&::-webkit-details-marker]:hidden">
                {q}
                <Plus size={20} strokeWidth={2} className="flex-none text-text-muted transition-transform group-open:rotate-45" aria-hidden />
              </summary>
              <p className="m-0 px-6 pb-6 text-[16px] leading-7 text-pretty text-text-2">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function FinalCall() {
  return (
    <section className="bg-white py-20 sm:py-24">
      <div className={WRAP}>
        <div className="relative overflow-hidden rounded-[28px] bg-navy px-6 py-14 text-center sm:px-12 sm:py-20">
          <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 size-[420px] rounded-full bg-cobalt opacity-40 blur-[110px]" />
          <div aria-hidden className="pointer-events-none absolute -top-40 -right-24 size-[360px] rounded-full bg-cobalt-deep opacity-70 blur-[100px]" />
          <div className="relative flex flex-col items-center gap-5">
            <h2 className="m-0 max-w-[680px] text-[30px] leading-[38px] font-bold tracking-[-0.02em] text-balance text-white sm:text-[44px] sm:leading-[52px]">
              Make your next batch of documents in minutes
            </h2>
            <p className="m-0 max-w-[520px] text-[17px] leading-7 text-white/70">
              Bring a spreadsheet and the Word file you already use. Docfit does the rest.
            </p>
            <div className="mt-3">
              <StartButton onDark />
            </div>
            <p className="m-0 flex items-center gap-2 text-[13px] leading-5 text-white/60">
              <ShieldCheck size={15} strokeWidth={2} aria-hidden />
              Your files stay private and are deleted after 30 days.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border bg-white">
      <div className={`${WRAP} flex flex-col items-start justify-between gap-4 py-8 sm:flex-row sm:items-center`}>
        <div className="flex items-center gap-4">
          <Logo />
          <span className="text-[13px] leading-5 text-text-muted">Spreadsheet in, documents out.</span>
        </div>
        <nav aria-label="Footer" className="flex items-center gap-5 text-[14px] leading-5">
          <a href="#how-it-works" className="text-text-2 no-underline hover:text-navy">
            How it works
          </a>
          <a href="#questions" className="text-text-2 no-underline hover:text-navy">
            Questions
          </a>
          <Link href="/sign-in" className="font-semibold text-navy no-underline hover:text-cobalt">
            Sign in
          </Link>
        </nav>
      </div>
    </footer>
  );
}
