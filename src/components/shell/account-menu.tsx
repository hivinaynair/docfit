"use client";

import { useState } from "react";
import Link from "next/link";
import { FolderOpen, LogOut } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { authClient } from "@/lib/auth/client";

const ITEM =
  "flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg border-none bg-transparent px-2.5 text-left text-[14px] font-medium text-text no-underline hover:bg-cloud disabled:cursor-default disabled:opacity-60";

export async function signOut() {
  try {
    await fetch("/api/session/sign-out", { method: "POST" });
    await authClient.signOut();
  } catch {
    /* the redirect below shows the sign-in page either way */
  }
  // A full page load, so no signed-in state survives in memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops all signed-in state
  window.location.href = "/sign-in";
}

/** Avatar in the header: who's signed in, Projects and Sign out. */
export function AccountMenu({
  user,
  size = "md",
}: {
  user: { name: string; initials: string; email?: string; image?: string | null };
  /** sm: the 32px avatar in the app header. */
  size?: "sm" | "md";
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={`df-avatar cursor-pointer overflow-hidden p-0 ${size === "sm" ? "!size-8 !text-[12px]" : ""}`} aria-label={`Your account: ${user.name}`}>
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
          ) : (
            user.initials
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[260px]">
        <div className="flex flex-col gap-0.5 px-2.5 pt-1.5 pb-2.5">
          <strong className="truncate text-[14px] leading-5 font-semibold text-navy">{user.name}</strong>
          {user.email && <span className="truncate text-[13px] leading-[18px] text-text-2">{user.email}</span>}
        </div>
        <span aria-hidden className="mx-1 mb-1 h-px bg-border" />
        <Link href="/projects" className={ITEM}>
          <FolderOpen size={18} strokeWidth={1.8} aria-hidden />
          Your projects
        </Link>
        <button
          type="button"
          className={ITEM}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void signOut();
          }}
        >
          <LogOut size={18} strokeWidth={1.8} aria-hidden />
          {busy ? "Signing out…" : "Sign out"}
        </button>
      </PopoverContent>
    </Popover>
  );
}
