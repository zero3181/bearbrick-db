import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { GoogleAnalytics } from "@next/third-parties/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import OfflineSupport from "@/components/OfflineSupport";
import "./globals.css";
import AuthProvider from "@/components/AuthProvider";
import Footer from "@/components/Footer";

const SITE_TITLE = "GomBrick";

// Third-party font stylesheets. All of them use font-display: swap, so text
// renders straight away in the fallback font and switches when the web font
// arrives. They are attached by a tiny inline script instead of <link> tags or
// a CSS @import, because both of those block the first paint until every one
// has downloaded - on a slow connection the Google CJK stylesheet alone kept
// the screen blank for seconds, before any skeleton could show.
const FONT_STYLESHEETS = [
  "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css",
  "https://fonts.cdnfonts.com/css/conthrax",
  // CJK fallback for Chinese/Japanese glyphs Pretendard doesn't cover
  "https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&family=Noto+Sans+JP:wght@400;500;700&display=swap",
];
const LOAD_FONTS_SCRIPT = `${JSON.stringify(FONT_STYLESHEETS)}.forEach(function(h){var l=document.createElement("link");l.rel="stylesheet";l.href=h;document.head.appendChild(l)})`;
const SITE_DESCRIPTION = "Bearbrick database - a collection management platform";

export const metadata: Metadata = {
  metadataBase: new URL("https://gom.favorite.kr"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  // Favicon/apple touch icon come from the src/app/icon.png and
  // src/app/apple-icon.png file-convention instead of an explicit `icons`
  // entry here - Next.js serves and links those automatically.
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: SITE_TITLE,
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    siteName: SITE_TITLE,
    images: [{ url: "/og-image.jpg", width: 1200, height: 630 }],
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og-image.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#2563eb",
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();

  return (
    <html lang={locale}>
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <script dangerouslySetInnerHTML={{ __html: LOAD_FONTS_SCRIPT }} />
      </head>
      <body className="antialiased bg-white text-gray-900">
        <NextIntlClientProvider>
          <OfflineSupport />
          <AuthProvider>{children}</AuthProvider>
          <Footer />
        </NextIntlClientProvider>
        <Analytics />
      </body>
      {process.env.NEXT_PUBLIC_GA_ID && <GoogleAnalytics gaId={process.env.NEXT_PUBLIC_GA_ID} />}
    </html>
  );
}
