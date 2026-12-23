import type { Metadata } from "next";
import "./globals.css";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  "https://tldr-explainer-production.up.railway.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "tldr; — Visual Architecture Explainers for GitHub",
  description:
    "Paste any public GitHub URL to generate an animated, narrated 2D & 3D architectural explainer video from first principles with verified source walkthroughs.",
  openGraph: {
    type: "website",
    siteName: "tldr;",
    url: SITE_URL,
    title: "tldr; — Understand any GitHub repo in one animated video",
    description:
      "Paste any public GitHub repository to generate an animated 2D & 3D architectural explainer video with studio narration and verified source code.",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "tldr; — Visual Architecture Explainers for GitHub",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "tldr; — Understand any GitHub repo in one animated video",
    description:
      "Paste any public GitHub repository to generate an animated 2D & 3D architectural explainer video with studio narration and verified source code.",
    creator: "@HarshitNay80531",
    images: ["/opengraph-image"],
  },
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
