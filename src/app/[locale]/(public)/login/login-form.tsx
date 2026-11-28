"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { FieldError } from "@/components/action-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  type LoginState,
  sendCode,
  signInWithGoogle,
  verifyCode,
} from "./actions";

export function LoginForm({
  next,
  linkError,
  googleEnabled,
}: {
  next: string;
  /** Google sign-in or the emailed link didn't work. */
  linkError?: "google" | "link";
  googleEnabled: boolean;
}) {
  const t = useTranslations("login");
  const locale = useLocale();
  const [sent, sendAction, sending] = useActionState<LoginState, FormData>(
    sendCode,
    {
      step: "email",
      error: linkError,
    },
  );
  const [verified, verifyAction, verifying] = useActionState<
    LoginState,
    FormData
  >(verifyCode, {
    step: "code",
    email: "",
  });

  if (sent.step === "code") {
    const error = verified.error;
    return (
      <form action={verifyAction} className="mt-8 flex flex-col gap-5">
        <p className="text-[16px]">{t("codeSentTo", { email: sent.email })}</p>
        <input type="hidden" name="email" value={sent.email} />
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="locale" value={locale} />
        <div>
          <Label htmlFor="code">{t("code")}</Label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={7}
            required
            autoFocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "code-error" : undefined}
            className="mt-2 font-heading text-[22px] tracking-[0.3em]"
          />
          <FieldError id="code-error" message={error && t(`errors.${error}`)} />
        </div>
        <Button type="submit" disabled={verifying}>
          {t("verify")}
        </Button>
        <a
          href=""
          className="text-center text-[15px] text-ink-muted underline-offset-4 hover:underline"
        >
          {t("otherEmail")}
        </a>
      </form>
    );
  }

  return (
    <div className="mt-8 flex flex-col gap-5">
      <form action={sendAction} className="flex flex-col gap-5">
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="locale" value={locale} />
        <div>
          <Label htmlFor="email">{t("email")}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            aria-invalid={sent.error === "invalidEmail"}
            aria-describedby={sent.error ? "email-error" : undefined}
            className="mt-2"
          />
          <FieldError
            id="email-error"
            message={sent.error && t(`errors.${sent.error}`)}
          />
        </div>
        <Button type="submit" disabled={sending}>
          {t("sendCode")}
        </Button>
      </form>

      {googleEnabled && (
        <>
          <p className="text-center text-[14px] text-ink-muted">{t("or")}</p>
          <form action={signInWithGoogle}>
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="locale" value={locale} />
            <Button type="submit" variant="outline" className="w-full">
              {t("google")}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
