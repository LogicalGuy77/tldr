import type { Metadata } from "next";
import { EB_Garamond, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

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
      className={`${serif.variable} ${sans.variable} ${mono.variable} dark`}
    >
      <body className="min-h-screen bg-[#050811] text-slate-100 font-sans antialiased selection:bg-[#58C4DD]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
