import type { Metadata } from "next";
import { createPageMetadata } from "../../lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Verify Registration",
  description: "Verify a pending FlowStudy registration with the code sent to your university email.",
  path: "/verify-registration",
});

export default function VerifyRegistrationLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
