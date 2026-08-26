import type { Metadata } from "next";
import { createPageMetadata } from "../../lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Challenge Arena",
  description: "Test module knowledge in FlowStudy's AI-powered Challenge Arena.",
  path: "/challenge",
});

export default function ChallengeLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
