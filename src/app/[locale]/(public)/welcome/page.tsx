import type { Metadata } from "next";
import { ChevronRight, Clock, Home, KeyRound } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { Link, redirect } from "@/i18n/navigation";
import { requireUser } from "@/lib/auth";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/welcome">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "welcome" });
  return { title: t("title") };
}

export default async function WelcomePage({
  params,
}: PageProps<"/[locale]/welcome">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("welcome");

  return (
    <div className="mx-auto w-full max-w-md pt-8 sm:pt-16">
      <h1 className="font-heading text-[28px] font-semibold">{t("title")}</h1>
      <Suspense>
        <WelcomeChoices locale={locale} />
      </Suspense>
    </div>
  );
}

async function WelcomeChoices({ locale }: { locale: string }) {
  const session = await requireUser(locale);
  if (session.member) redirect({ href: "/today", locale });
  // Invited by email after they signed in? Join now.
  const { data: joined } = await session.supabase.rpc("accept_email_invite");
  if (joined) redirect({ href: "/today", locale });
  const t = await getTranslations("welcome");
  const { data: pending } = await session.supabase.rpc("my_join_request");
  const request = pending?.[0];

  const choices = [
    {
      href: "/welcome/create",
      icon: Home,
      title: t("create"),
      hint: t("createHint"),
    },
    { href: "/join", icon: KeyRound, title: t("join"), hint: t("joinHint") },
  ];

  return (
    <>
      {request ? (
        <div className="mt-6 flex gap-3 rounded-block bg-surface p-4 shadow-raised">
          <Clock
            className="mt-0.5 size-5 shrink-0 text-ink-muted"
            strokeWidth={1.75}
            aria-hidden
          />
          <div>
            <p className="text-[16px] font-medium">
              {t("waiting", { mess: request.mess_name })}
            </p>
            <p className="mt-1 text-[15px] text-ink-muted">
              {t("waitingHint")}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-[16px] text-ink-muted">{t("intro")}</p>
      )}
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {choices.map(({ href, icon: Icon, title, hint }) => (
          <li key={href}>
            <Link href={href} className="flex min-h-20 items-center gap-4 py-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface shadow-raised">
                <Icon className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="flex flex-1 flex-col">
                <span className="text-[17px] font-medium">{title}</span>
                <span className="text-[14px] text-ink-muted">{hint}</span>
              </span>
              <ChevronRight className="size-5 text-ink-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
