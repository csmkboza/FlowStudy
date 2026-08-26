import type { Metadata } from "next";
import { createPageMetadata } from "../../lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Focus Mode",
  description: "Run a private, server-verified FlowStudy focus session.",
  path: "/focus",
});

export default function FocusLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
