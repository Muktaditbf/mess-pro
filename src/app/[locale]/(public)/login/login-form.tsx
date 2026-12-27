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
      {googleEnabled && (
        <>
          <form action={signInWithGoogle}>
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="locale" value={locale} />
            {/* Google's own button rules: white, grey edge, the coloured G. */}
            <button
              type="submit"
              className="flex h-13 w-full items-center justify-center gap-3 rounded-full border border-[#747775] bg-white text-[16px] font-semibold text-[#1f1f1f]"
            >
              <GoogleIcon />
              {t("google")}
            </button>
          </form>
          <p className="flex items-center gap-3.5 text-[14px] text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
            {t("or")}
          </p>
        </>
      )}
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
            autoFocus={!googleEnabled}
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
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="size-5">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
