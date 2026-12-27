import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { LoginForm } from "./login-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/login">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "login" });
  return { title: t("title") };
}

export default async function LoginPage({
  params,
  searchParams,
}: PageProps<"/[locale]/login">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("login");
  const google = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === "on";

  return (
    <div className="mx-auto w-full max-w-sm pt-8 sm:pt-16">
      <h1 className="font-heading text-[28px] font-semibold">{t("title")}</h1>
      <p className="mt-2 text-[16px] text-ink-muted">
        {t(google ? "introGoogle" : "intro")}
      </p>
      <Suspense>
        <LoginFormWithParams searchParams={searchParams} />
      </Suspense>
      <Link
        href="/view"
        className="mt-8 inline-flex min-h-11 items-center text-[15px] font-medium underline underline-offset-4"
      >
        {t("viewCode")}
      </Link>
    </div>
  );
}

async function LoginFormWithParams({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/login">["searchParams"];
}) {
  const query = await searchParams;
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  return (
    <LoginForm
      next={one(query.next) ?? "/today"}
      linkError={
        one(query.error) === "google" || one(query.error) === "link"
          ? (one(query.error) as "google" | "link")
          : undefined
      }
      googleEnabled={process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === "on"}
    />
  );
}
