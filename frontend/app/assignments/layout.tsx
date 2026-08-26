import type { Metadata } from "next";
import { createPageMetadata } from "../../lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Assignments",
  description: "Organize synced university assignments in the FlowStudy Kanban board.",
  path: "/assignments",
});

export default function AssignmentsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
