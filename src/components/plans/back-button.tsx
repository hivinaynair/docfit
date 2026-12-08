"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Back to wherever "See plans" was clicked; to the projects list when opened directly. */
export function BackButton() {
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      onClick={() => (window.history.length > 1 ? router.back() : router.push("/projects"))}
    >
      <ArrowLeft size={16} strokeWidth={2} aria-hidden />
      Back
    </Button>
  );
}
