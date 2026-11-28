import type { Metadata, Viewport } from "next";
import { Noto_Sans_Bengali } from "next/font/google";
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

// Noto Sans Bengali (the user asked for a clearer Bangla font, 2026-11-25): one variable file covers every weight,
// it reads well on cheap Android phones and matches Android's own Bangla font, so the fallback looks the same.
const bangla = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  variable: "--font-body",
  display: "swap",
});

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
    { media: "(prefers-color-scheme: light)", color: "#F6F7FB" },
    { media: "(prefers-color-scheme: dark)", color: "#11142A" },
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
      className={`${bangla.variable} h-full antialiased`}
    >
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
