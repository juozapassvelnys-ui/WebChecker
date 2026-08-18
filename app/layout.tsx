import type { Metadata, Viewport } from "next";
import { Inter_Tight } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font — no request to Google at runtime, so
// the font never blocks first paint. On a page selling web performance, a
// render-blocking webfont would be an unforced own goal.
const interTight = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-inter-tight",
  display: "swap",
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Velo — AI website speed agent",
  description:
    "Measures any page, explains what is slow in both business and developer language, plans the fixes, and projects the score.",
};

export const viewport: Viewport = {
  themeColor: "#071a2b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={interTight.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
