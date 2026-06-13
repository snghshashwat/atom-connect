import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Atom Connect — Real-time Video Support",
  description:
    "Owned-and-operated video support platform: server-routed (SFU) calls, in-call chat, recording, file sharing, and an operations dashboard.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#08090f" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7fb" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: /public/atom-theme-init.js flips data-theme
    // before React hydrates, so the server-rendered "dark" attribute may
    // differ from what the script set client-side — that mismatch is
    // intentional and harmless.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        {/* External (not inline) so React 19 doesn't warn about scripts inside
            React components. beforeInteractive guarantees it runs before the
            page is hydrated, preventing theme flash. */}
        <Script src="/atom-theme-init.js" strategy="beforeInteractive" />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
