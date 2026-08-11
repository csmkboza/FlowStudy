import type { Metadata } from "next";
import type { Viewport } from 'next';
import Script from "next/script";
import "./globals.css";
import { FlowSoundProvider } from "../lib/FlowSoundContext";

export const metadata: Metadata = {
  title: {
    template: '%s | FlowStudy',
    default: 'FlowStudy | Flow State Unveiled',
  },
  description: 'Stop drowning in static PDFs and scattered portals. Unify your university timetable, test your knowledge in the AI Arena, and earn XP for every module you master.',
  keywords: ['student dashboard', 'university timetable', 'gamified study', 'study tracker', 'pomodoro timer', 'academic workflow', 'UK university'],
  authors: [{ name: 'Kazım Güneş Bozan' }],
  metadataBase: new URL('https://flowstudy.co.uk'),
  openGraph: {
    title: 'FlowStudy',
    description: 'Level up your Academic Workflow with AI study guidance, Kanban assignments, and gamified challenges.',
    url: 'https://flowstudy.co.uk',
    siteName: 'FlowStudy',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
      },
    ],
    locale: 'en_GB',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FlowStudy',
    description: 'Gamified academic command center for UK university students.',
    images: ['/og-image.png'],
  },
};

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#0f172a',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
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
        <link rel="apple-touch-icon" href="/icon-192x192.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Montserrat:wght@500;700&family=Quicksand:wght@500;700&family=Fira+Code:wght@500;700&display=swap" rel="stylesheet" />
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