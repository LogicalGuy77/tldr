import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "tldr; — Visual Architecture Explainers for GitHub",
  description:
    "Paste any GitHub URL to generate an animated, narrated architectural explainer video from first principles powered by Fireworks Ultra-Fast Nexus.",
};

const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@400;600;700;800&family=EB+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600;700&family=Space+Mono:wght@400;700&display=swap";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
      </head>
      <body className="min-h-screen font-display text-ink antialiased selection:bg-sun selection:text-ink">
        {children}
      </body>
    </html>
  );
}
