import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlowStudy | Command Center",
  description: "Master your academic workflow with AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning data-theme="default">
      <body className="bg-theme-main text-theme-text antialiased selection:bg-theme-primary/30 min-h-screen">
        {children}
      </body>
    </html>
  );
}