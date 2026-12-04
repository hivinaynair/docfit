import { Suspense } from "react";
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Landing, SignedInActions, SignedOutActions } from "@/components/landing/landing";
import { config } from "@/lib/server/config";
import { getCurrentUser } from "@/lib/server/session";

export const metadata: Metadata = {
  title: "Docfit · Fill in your Word template for every row of a spreadsheet",
  alternates: { canonical: "/" },
};

/** The public home page. Only the header buttons depend on the visitor, so the rest is static. */
export default function Home() {
  return (
    <Landing
      freeDownloads={config.freeExportsPerMonth}
      maxRows={config.maxRows}
      account={
        <Suspense fallback={<SignedOutActions />}>
          <Account />
        </Suspense>
      }
    />
  );
}

async function Account() {
  let signedIn = false;
  try {
    signedIn = !!(await getCurrentUser());
  } catch (e) {
    unstable_rethrow(e);
  }
  return signedIn ? <SignedInActions /> : <SignedOutActions />;
}
