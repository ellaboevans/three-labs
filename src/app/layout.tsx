import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Playfair_Display } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The video editor's serif titles (PRD-008; ASSETS.md). Built into the site, never fetched from Google
// by the browser; not preloaded, so it downloads only when a title is drawn with it.
const titleSerif = Playfair_Display({
  variable: "--font-title-serif",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  // The name is Big Studio (owner, 2026-12-03). A page sets its own part ("Photo studio"), the rest follows.
  title: { default: "Big Studio", template: "%s · Big Studio" },
  description:
    "A photo studio in your browser. Light a product, move the camera, and take the picture. No account; everything stays on your device.",
};

// Edge to edge on a phone with a notch, with the status bar matching the page in light and dark
// (docs/studio/LANDING.md, M4). Zoom is never disabled.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f4f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0d0d" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} ${titleSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
