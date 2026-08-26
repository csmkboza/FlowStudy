import type { Metadata } from "next";
import { createPageMetadata } from "../../lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Master Timetable",
  description: "View your synced university timetable in FlowStudy.",
  path: "/timetable",
});

export default function TimetableLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
