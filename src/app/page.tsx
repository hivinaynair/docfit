import { redirect } from "next/navigation";

/** No project list yet: start a new project. */
export default function Home() {
  redirect("/new");
}
