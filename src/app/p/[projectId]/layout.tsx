import { Suspense, type ReactNode } from "react";
import { ProjectRoot } from "@/components/project/project-root";
import { FrameFallback } from "@/components/shell/frame-fallback";

export default function ProjectLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<FrameFallback />}>
      <ProjectRoot>{children}</ProjectRoot>
    </Suspense>
  );
}
