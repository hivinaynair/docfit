import type { Column } from "./types";

/** Ways to name each exported file, best guess first. */
export function namingOptions(all: Column[]) {
  // a detail from above the table is the same on every record: no use in a file name
  const columns = all.filter((c) => !c.fixed);
  const has = (id: string) => columns.some((c) => c.id === id);
  const name = (ids: string[]) => ids.map((id) => columns.find((c) => c.id === id)?.name ?? id);
  const opts: { ids: string[]; label: string }[] = [];
  const add = (ids: string[], label?: string) => {
    if (ids.every(has)) opts.push({ ids, label: label ?? name(ids).join(" + ") });
  };
  add(["roll", "first", "last"], "Roll no. + Name");
  add(["first", "last"], "Name");
  add(["roll"]);
  add(["hallTicket", "first", "last"], "Hall ticket no. + Name");
  add(["hallTicket"]);
  if (!opts.length) {
    // Real spreadsheets: guess from column names.
    const roll = columns.find((c) => /roll|admission|hall\s*ticket|reg(istration)?\b|\bid\b|\bno\.?$/i.test(c.name));
    const names = columns.filter((c) => /name/i.test(c.name) && !/father|mother|parent|guardian|school|teacher/i.test(c.name)).slice(0, 2);
    const ids = (cols: (Column | undefined)[]) => cols.filter((c): c is Column => !!c).map((c) => c.id);
    if (roll && names.length) add([roll.id, ...ids(names)], `${roll.name} + ${names.map((c) => c.name).join(" + ")}`);
    if (names.length) add(ids(names));
    if (roll) add([roll.id]);
    for (const c of columns.slice(0, 8)) if (!opts.some((o) => o.ids.join() === c.id)) add([c.id]);
  }
  return opts;
}
