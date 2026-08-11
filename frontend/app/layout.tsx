import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import { FlowSoundProvider } from "../lib/FlowSoundContext";

export const metadata: Metadata = {
  title: 'FlowStudy | Gamified Academic Command Center',
  description: 'Stop drowning in static PDFs and scattered portals. Unify your university timetable, test your knowledge in the AI Arena, and earn XP for every module you master.',
  metadataBase: new URL('https://flowstudy.co.uk'),
  openGraph: {
    title: 'FlowStudy',
    description: 'Level up your Academic Workflow with AI study guidance, Kanban assignments, and gamified challenges.',
    url: 'https://flowstudy.co.uk',
    siteName: 'FlowStudy',
    locale: 'en_GB',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FlowStudy',
    description: 'Gamified academic command center for UK university students.',
  },
};

export const viewport: Viewport = {
  colorScheme: 'only dark',
  themeColor: '#0f172a', // Locks the mobile browser's top address bar to match your theme
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1, // Prevents accidental zooming on mobile which breaks the layout
};


export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/favicon.ico" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#0f172a" />
        <link rel="apple-touch-icon" href="/icon-192x192.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <Script
          id="theme-initializer"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('flowstudy_theme') || 'default';
                  document.documentElement.setAttribute('data-theme', theme);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="bg-theme-main text-theme-text antialiased selection:bg-theme-primary/30 min-h-screen">
        <FlowSoundProvider>{children}</FlowSoundProvider>
      </body>
    </html>
  );
}