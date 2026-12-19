import type { Metadata } from "next";
import {
  Bricolage_Grotesque,
  EB_Garamond,
  Inter,
  JetBrains_Mono,
  Space_Mono,
} from "next/font/google";
import "./globals.css";

// Site fonts.
const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
});

const space = Space_Mono({
  subsets: ["latin"],
  variable: "--font-space",
  weight: ["400", "700"],
});

// Fonts used inside the video scenes (src/remotion).
const serif = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-serif",
  weight: ["400", "500", "600", "700"],
});

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "tldr; — Visual Architecture Explainers for GitHub",
  description:
    "Paste any GitHub URL to generate an animated, narrated architectural explainer video from first principles powered by Fireworks Ultra-Fast Nexus.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${space.variable} ${serif.variable} ${sans.variable} ${mono.variable}`}
    >
      <body className="min-h-screen font-display text-ink antialiased selection:bg-sun selection:text-ink">
        {children}
      </body>
    </html>
  );
}
