import type { Metadata, Viewport } from "next";
import { Hind_Siliguri, Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { ThemeProvider } from "next-themes";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Suspense } from "react";
import { Toaster } from "@/components/ui/sonner";
import { clientMessages } from "@/i18n/client-messages";
import { routing } from "@/i18n/routing";
import "../globals.css";

// Inter for English and Hind Siliguri for Bangla (the user's pick, 2026-12-05). One font stack serves both languages:
// the browser takes Latin letters from Inter and Bangla letters from Hind Siliguri, so mixed text just works.
const english = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});
const bangla = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hind",
  display: "swap",
});

// Sets the person's theme preset, or Aurora's accent colour, before the first paint, so there is no flash of the default.
const accentScript = `try{var d=document.documentElement,t=localStorage.getItem("mp-theme"),a=localStorage.getItem("mp-accent");if(t&&/^(pearl|emerald|midnight)$/.test(t))d.dataset.theme=t;else if(a&&/^(green|blue|orange|mint)$/.test(a))d.dataset.accent=a}catch(e){}`;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const title = t("title");
  return {
    title: { default: title, template: "%s – Mess Pro" },
    description: t("description"),
    keywords: t("keywords").split(", "),
    applicationName: "Mess Pro",
    metadataBase: new URL(
      process.env.SITE_URL ?? "https://mess-pro-app.vercel.app",
    ),
    alternates: { languages: { bn: "/bn", en: "/en" } },
    // The picture shown when a link is shared on Facebook, WhatsApp or X.
    openGraph: {
      type: "website",
      siteName: "Mess Pro",
      title,
      description: t("description"),
      locale: locale === "bn" ? "bn_BD" : "en_US",
      images: [{ url: "/og.png", width: 1280, height: 640, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: t("description"),
      images: ["/og.png"],
    },
    icons: { apple: "/icons/apple-touch-icon.png" },
    appleWebApp: {
      capable: true,
      title: "Mess Pro",
      statusBarStyle: "default",
    },
  };
}

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F1EA" },
    { media: "(prefers-color-scheme: dark)", color: "#0B1514" },
  ],
};

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${english.variable} ${bangla.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: accentScript }} />
      </head>
      <body className="min-h-full">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <NextIntlClientProvider
            messages={clientMessages(await getMessages())}
          >
            {children}
            <Toaster />
          </NextIntlClientProvider>
          {/* Real page speed from real phones (Vercel dashboard → Speed Insights). Its script exists only on
              Vercel; it reads the URL, hence Suspense. */}
          {process.env.VERCEL && (
            <Suspense fallback={null}>
              <SpeedInsights />
            </Suspense>
          )}
        </ThemeProvider>
      </body>
    </html>
  );
}
