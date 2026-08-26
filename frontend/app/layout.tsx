import type { Metadata } from "next";
import type { Viewport } from 'next';
import "./globals.css";
import { FlowSoundProvider } from "../lib/FlowSoundContext";
import GlobalToast from "../components/GlobalToast";
import TelemetryInit from "../components/TelemetryInit";
import AuthBoundary from "../components/AuthBoundary";
import { AuthProvider } from "../lib/AuthContext";
import { Caveat } from 'next/font/google';
import { createPageMetadata, SITE_NAME, SITE_URL } from "../lib/metadata";

const caveat = Caveat({ 
  subsets: ['latin'], 
  weight: '700', 
  variable: '--font-caveat', 
  display: 'swap' 
});

const homeMetadata = createPageMetadata({
  title: "Flow State Unveiled",
  description: "Stop drowning in static PDFs and scattered portals. Unify your university timetable, test your knowledge in the AI Arena, and earn XP for every module you master.",
  path: "/",
  publicPage: true,
});

export const metadata: Metadata = {
  ...homeMetadata,
  title: {
    template: '%s | FlowStudy',
    default: 'FlowStudy | Flow State Unveiled',
  },
  applicationName: SITE_NAME,
  keywords: ['student dashboard', 'university timetable', 'gamified study', 'study tracker', 'pomodoro timer', 'academic workflow', 'UK university'],
  authors: [{ name: 'Kazım Güneş Bozan' }],
  creator: 'Kazım Güneş Bozan',
  publisher: SITE_NAME,
  metadataBase: SITE_URL,
  manifest: "/manifest.json",
  icons: {
    apple: "/icon-192x192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: SITE_NAME,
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
    <html 
      lang="en" 
      className={`${caveat.variable}`} 
      suppressHydrationWarning
    >
      <head>
        <script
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
      <body className="bg-theme-main text-theme-text antialiased selection:bg-theme-primary/30 min-h-dvh">
        <AuthProvider>
          <TelemetryInit /> 
          <FlowSoundProvider>
            <AuthBoundary>{children}</AuthBoundary>
            <GlobalToast />
          </FlowSoundProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
