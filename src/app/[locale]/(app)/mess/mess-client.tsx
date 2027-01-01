"use client";

import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  MessageCircle,
  MoreHorizontal,
  Phone,
  RefreshCw,
  UserPlus,
  X,
  LogOut,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { FieldError, useActionToast } from "@/components/action-feedback";
import { Button } from "@/components/ui/button";
import { useAnswer } from "@/components/use-answer";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { attempt, safe, type ActionResult } from "@/lib/errors";
import { formatCount, formatDate } from "@/lib/format";
import { telLink, whatsappLink } from "@/lib/phone";
import { deleteAccount } from "@/actions/account";
import { leaveMess } from "@/actions/months";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { RegularMeals } from "../meals/my-meals";
import {
  addContact,
  addOfflineMember,
  cancelInvite,
  deleteContact,
  moveMember,
  decideJoin,
  inviteByEmail,
  makeNewInviteCode,
  removeMember,
  renameMember,
  setGuestView,
  setMemberLastDay,
  setMemberRole,
} from "./actions";
import { signOut } from "../../(public)/login/actions";

const safeAddOfflineMember = safe(addOfflineMember);
const safeInviteByEmail = safe(inviteByEmail);
const safeAddContact = safe(addContact);

/** Runs a server action and toasts the outcome. */
function useRun() {
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  const run = (action: () => Promise<ActionResult>, success: string) =>
    start(async () => {
      const result = await attempt(action);
      if (result.ok) toast.success(success);
      else toast.error(te(result.error));
    });
  return { pending, run };
}

export function JoinRequests({
  requests,
  offline,
}: {
  requests: { id: string; display_name: string }[];
  /** Members without an account: a request can be approved as one of them, keeping their history. */
  offline: { id: string; name: string }[];
}) {
  const t = useTranslations("messPage");
  const { gone, answer } = useAnswer();
  const [as, setAs] = useState<Record<string, string>>({});
  return (
    <section
      aria-labelledby="requests-heading"
      hidden={requests.every((r) => gone.includes(r.id))}
    >
      <h2
        id="requests-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("requests")}
      </h2>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {requests.map((r) => (
          <li
            key={r.id}
            data-gone={gone.includes(r.id) || undefined}
            inert={gone.includes(r.id)}
            className="fold"
          >
            <div>
              <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex flex-col gap-1">
                  <span className="text-[16px] font-medium">
                    {r.display_name}
                  </span>
                  {offline.length > 0 && (
                    <label className="flex flex-wrap items-center gap-2 text-[14px] text-ink-muted">
                      {t("approveAs")}
                      <select
                        value={as[r.id] ?? ""}
                        onChange={(e) =>
                          setAs((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                        className="h-11 rounded-[12px] border border-line bg-surface px-3 text-[15px] text-ink"
                      >
                        <option value="">{t("asNewMember")}</option>
                        {offline.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </span>
                <span className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() =>
                      answer(r.id, () => decideJoin(r.id, false), t("rejected"))
                    }
                  >
                    {t("reject")}
                  </Button>
                  <Button
                    onClick={() =>
                      answer(
                        r.id,
                        () => decideJoin(r.id, true, as[r.id] || undefined),
                        t("approved", { name: r.display_name }),
                      )
                    }
                  >
                    {t("approve")}
                  </Button>
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Member = {
  id: string;
  name: string;
  isManager: boolean;
  isOffline: boolean;
  isYou: boolean;
  joinedOn: string;
  leftOn: string | null;
  defaultBreakfast: boolean;
  defaultDinner: boolean;
};

export function MemberList({
  members,
  canManage,
  today,
}: {
  members: Member[];
  canManage: boolean;
  today: string;
}) {
  const t = useTranslations("messPage");
  const locale = useLocale();
  return (
    <section aria-labelledby="members-heading">
      <h2
        id="members-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("members")}
      </h2>
      {canManage && (
        <p className="mt-1 text-[15px] text-ink-muted">{t("orderHint")}</p>
      )}
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {members.map((m, i) => (
          <li key={m.id} className="flex min-h-16 items-center gap-3 py-2">
            <span className="w-6 shrink-0 text-right text-[15px] text-ink-muted tabular-nums">
              {formatCount(i + 1, locale)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex flex-wrap items-center gap-2 text-[16px] font-medium">
                {m.name}
                {m.isYou && <Badge>{t("you")}</Badge>}
                {m.isManager && <Badge tone="night">{t("manager")}</Badge>}
                {m.isOffline && <Badge>{t("noPhone")}</Badge>}
              </span>
              <span className="text-[13px] text-ink-muted">
                {m.leftOn
                  ? t("leaving", { date: formatDate(m.leftOn, locale) })
                  : t("joined", { date: formatDate(m.joinedOn, locale) })}
              </span>
            </span>
            {canManage && <MemberSheet member={m} today={today} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Badge({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone?: "night";
}) {
  return (
    <span
      className={
        tone === "night"
          ? "rounded-full bg-night px-2 py-0.5 text-[12px] font-medium text-on-night"
          : "rounded-full bg-accent px-2 py-0.5 text-[12px] font-medium text-ink"
      }
    >
      {children}
    </span>
  );
}

function MemberSheet({ member, today }: { member: Member; today: string }) {
  const t = useTranslations("messPage");
  const tm = useTranslations("mealsPage");
  const tc = useTranslations("common");
  const { pending, run } = useRun();
  const [lastDay, setLastDay] = useState(member.leftOn ?? today);
  const [name, setName] = useState(member.name);
  const [email, setEmail] = useState("");

  return (
    <Drawer>
      <DrawerTrigger
        aria-label={t("actionsFor", { name: member.name })}
        className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-ink"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </DrawerTrigger>
      <DrawerContent className="mx-auto w-full max-w-lg data-[swipe-direction=down]:rounded-t-sheet">
        <DrawerHeader className="px-5 pt-5">
          <DrawerTitle className="font-heading text-[20px] font-semibold">
            {member.name}
          </DrawerTitle>
        </DrawerHeader>
        <div className="flex flex-col gap-6 px-5 pb-[calc(24px+env(safe-area-inset-bottom))]">
          <div>
            <Label htmlFor={`name-${member.id}`}>{t("name")}</Label>
            <div className="mt-2 flex gap-2">
              <Input
                id={`name-${member.id}`}
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                disabled={
                  pending || !name.trim() || name.trim() === member.name
                }
                onClick={() =>
                  run(() => renameMember(member.id, name), t("renamed"))
                }
              >
                {tc("save")}
              </Button>
            </div>
          </div>
          {member.isOffline && (
            <div>
              <Label htmlFor={`invite-${member.id}`}>
                {t("inviteExisting", { name: member.name })}
              </Label>
              <p className="mt-1 text-[14px] text-ink-muted">
                {t("inviteExistingHint")}
              </p>
              <div className="mt-2 flex gap-2">
                <Input
                  id={`invite-${member.id}`}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button
                  disabled={pending || !email.includes("@")}
                  onClick={() => {
                    const form = new FormData();
                    form.set("email", email);
                    form.set("displayName", member.name);
                    form.set("role", "member");
                    form.set("memberId", member.id);
                    run(
                      () => inviteByEmail(null, form),
                      t("invited", { email }),
                    );
                  }}
                >
                  {t("addToMess")}
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => moveMember(member.id, "up"), t("moved"))}
            >
              <ArrowUp aria-hidden />
              {t("moveUp")}
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(() => moveMember(member.id, "down"), t("moved"))
              }
            >
              <ArrowDown aria-hidden />
              {t("moveDown")}
            </Button>
          </div>
          <RegularMeals
            memberId={member.id}
            breakfast={member.defaultBreakfast}
            dinner={member.defaultDinner}
            title={tm("regularFor", { name: member.name })}
          />
          {!member.isOffline && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    setMemberRole(
                      member.id,
                      member.isManager ? "member" : "manager",
                    ),
                  t("updated"),
                )
              }
            >
              {member.isManager ? t("removeManager") : t("makeManager")}
            </Button>
          )}
          <div>
            <Label htmlFor={`last-day-${member.id}`}>{t("leavingDate")}</Label>
            <div className="mt-2 flex gap-2">
              <Input
                id={`last-day-${member.id}`}
                type="date"
                value={lastDay}
                min={member.joinedOn}
                onChange={(e) => setLastDay(e.target.value)}
              />
              <Button
                disabled={pending || !lastDay}
                onClick={() =>
                  run(() => setMemberLastDay(member.id, lastDay), t("updated"))
                }
              >
                {t("setLeaving")}
              </Button>
            </div>
            {member.leftOn && (
              <Button
                variant="ghost"
                className="mt-2"
                disabled={pending}
                onClick={() =>
                  run(() => setMemberLastDay(member.id, null), t("updated"))
                }
              >
                {t("staying")}
              </Button>
            )}
          </div>
          <div className="border-t border-line pt-4">
            <p className="text-[14px] text-ink-muted">{t("removeHint")}</p>
            <Button
              variant="destructive"
              className="mt-2"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(t("removeConfirm", { name: member.name })))
                  return;
                run(
                  () => removeMember(member.id),
                  t("removed", { name: member.name }),
                );
              }}
            >
              {t("remove")}
            </Button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

export function InviteCard({ code }: { code: string }) {
  const t = useTranslations("messPage");
  const locale = useLocale();
  const { pending, run } = useRun();

  const copyLink = async () => {
    const link = `${window.location.origin}/${locale}/join?code=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("linkCopied"));
    } catch {
      toast.message(link);
    }
  };

  return (
    <section
      aria-labelledby="invite-heading"
      className="rounded-block bg-surface p-5 shadow-raised"
    >
      <h2
        id="invite-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("invite")}
      </h2>
      <p className="mt-1 text-[15px] text-ink-muted">{t("inviteHint")}</p>
      <p
        className="mt-4 font-heading text-[36px] leading-none font-bold tracking-[0.25em]"
        aria-live="polite"
      >
        {code}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={copyLink}>
          <Copy aria-hidden />
          {t("copyLink")}
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => run(makeNewInviteCode, t("newCodeDone"))}
        >
          <RefreshCw aria-hidden />
          {t("newCode")}
        </Button>
      </div>
    </section>
  );
}

/** Guest view: a code people can use to see the mess without an account (read-only). */
export function GuestViewCard({ code }: { code: string | null }) {
  const t = useTranslations("messPage");
  const locale = useLocale();
  const { pending, run } = useRun();
  const copyLink = async () => {
    const link = `${window.location.origin}/${locale}/view?code=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("linkCopied"));
    } catch {
      toast.message(link);
    }
  };

  return (
    <section
      aria-labelledby="guest-view-heading"
      className="rounded-block bg-surface p-5 shadow-raised"
    >
      <h2
        id="guest-view-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("guestView")}
      </h2>
      <p className="mt-1 text-[15px] text-ink-muted">{t("guestViewHint")}</p>
      {code ? (
        <>
          <p
            className="mt-4 font-heading text-[28px] leading-none font-bold tracking-[0.2em] break-all"
            aria-live="polite"
          >
            {code}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={copyLink}>
              <Copy aria-hidden />
              {t("copyLink")}
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(() => setGuestView(true), t("guestViewNewDone"))
              }
            >
              <RefreshCw aria-hidden />
              {t("newCode")}
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(() => setGuestView(false), t("guestViewOffDone"))
              }
            >
              <EyeOff aria-hidden />
              {t("guestViewOff")}
            </Button>
          </div>
        </>
      ) : (
        <Button
          className="mt-4"
          disabled={pending}
          onClick={() => run(() => setGuestView(true), t("guestViewOnDone"))}
        >
          <Eye aria-hidden />
          {t("guestViewOn")}
        </Button>
      )}
    </section>
  );
}

export function AddOfflineMember({ today }: { today: string }) {
  const t = useTranslations("messPage");
  const te = useTranslations("errors");
  const [state, action, pending] = useActionState(safeAddOfflineMember, null);
  const [name, setName] = useState("");
  useActionToast(state, t("added", { name }));

  return (
    <section aria-labelledby="offline-heading">
      <h2
        id="offline-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("addOffline")}
      </h2>
      <p className="mt-1 text-[15px] text-ink-muted">{t("addOfflineHint")}</p>
      <form
        action={action}
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <input type="hidden" name="joinedOn" value={today} />
        <div className="flex-1">
          <Label htmlFor="offline-name">{t("name")}</Label>
          <Input
            id="offline-name"
            name="displayName"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-2"
          />
        </div>
        <Button type="submit" disabled={pending}>
          <UserPlus aria-hidden />
          {t("add")}
        </Button>
      </form>
      <FieldError
        id="offline-error"
        message={state && !state.ok ? te(state.error) : undefined}
      />
    </section>
  );
}

export function EmailInvites({
  invites,
  offline,
}: {
  invites: { id: string; email: string; display_name: string; role: string }[];
  /** Members without an account (e.g. "Demo member 1"): the new person can take one over, history kept. */
  offline: { id: string; name: string }[];
}) {
  const t = useTranslations("messPage");
  const te = useTranslations("errors");
  const locale = useLocale();
  const { pending, run } = useRun();
  const [state, action, saving] = useActionState(safeInviteByEmail, null);
  const [email, setEmail] = useState("");
  useActionToast(state, t("invited", { email }));

  const copySignInLink = async () => {
    const link = `${window.location.origin}/${locale}/login`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("signInLinkCopied"));
    } catch {
      toast.message(link);
    }
  };

  return (
    <section aria-labelledby="email-invite-heading">
      <h2
        id="email-invite-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("addByEmail")}
      </h2>
      <p className="mt-1 text-[15px] text-ink-muted">{t("addByEmailHint")}</p>
      <form action={action} className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="invite-email">{t("email")}</Label>
          <Input
            id="invite-email"
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-2"
          />
        </div>
        <div>
          <Label htmlFor="invite-name">{t("name")}</Label>
          <Input
            id="invite-name"
            name="displayName"
            required
            maxLength={60}
            className="mt-2"
          />
        </div>
        {offline.length > 0 && (
          <div className="sm:col-span-2">
            <Label htmlFor="invite-who">{t("whoIsThis")}</Label>
            <select
              id="invite-who"
              name="memberId"
              defaultValue=""
              className="mt-2 h-12 w-full rounded-[14px] border border-input bg-surface px-3 text-[16px]"
            >
              <option value="">{t("asNewMember")}</option>
              {offline.map((m) => (
                <option key={m.id} value={m.id}>
                  {t("takesOver", { name: m.name })}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[14px] text-ink-muted">
              {t("whoIsThisHint")}
            </p>
          </div>
        )}
        <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">{t("role")}</legend>
          {(["member", "manager"] as const).map((role) => (
            <label
              key={role}
              className="flex min-h-11 items-center gap-2 text-[16px]"
            >
              <input
                type="radio"
                name="role"
                value={role}
                defaultChecked={role === "member"}
                className="size-5 accent-[var(--night)]"
              />
              {t(role === "member" ? "roleMember" : "roleManager")}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" disabled={saving}>
            {t("addToMess")}
          </Button>
          <Button type="button" variant="outline" onClick={copySignInLink}>
            <Copy aria-hidden />
            {t("copySignInLink")}
          </Button>
        </div>
      </form>
      <FieldError
        id="invite-error"
        message={state && !state.ok ? te(state.error) : undefined}
      />

      {invites.length > 0 && (
        <>
          <h3 className="mt-6 text-[16px] font-semibold">
            {t("pendingInvites")}
          </h3>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {invites.map((invite) => (
              <li
                key={invite.id}
                className="flex min-h-16 items-center gap-3 py-2"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2 text-[16px] font-medium">
                    {invite.display_name}
                    {invite.role === "manager" && (
                      <Badge tone="night">{t("manager")}</Badge>
                    )}
                  </span>
                  <span className="truncate text-[13px] text-ink-muted">
                    {invite.email}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={t("cancelInvite", { email: invite.email })}
                  disabled={pending}
                  onClick={() =>
                    run(() => cancelInvite(invite.id), t("inviteCancelled"))
                  }
                  className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-chili"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function LeaveMess({ messName }: { messName: string }) {
  const t = useTranslations("messPage");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const confirm = () =>
    start(async () => {
      const result = await attempt(leaveMess);
      if (result.ok) {
        toast.success(t("left", { mess: messName }));
        setOpen(false);
      } else setError(te(result.error));
    });

  return (
    <div>
      <p className="text-[15px] text-ink-muted">{t("leaveHint")}</p>
      <Button
        variant="destructive"
        className="mt-3"
        onClick={() => setOpen(true)}
      >
        {t("leave")}
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title={t("leaveTitle", { mess: messName })}
      >
        <div className="flex flex-col gap-4">
          <p className="text-[16px]">{t("leaveBody")}</p>
          <FieldError id="leave-error" message={error} />
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={pending} onClick={confirm}>
              {t("confirmLeave")}
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </div>
  );
}

/** A full page load: nothing of the person who left stays in this tab, not even for the Back button. */
const startAfresh = (locale: string) => window.location.replace(`/${locale}`);

export function SignOut() {
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await attempt(signOut);
          if (result.ok) startAfresh(locale);
          else toast.error(te(result.error));
        })
      }
      className="-mx-2 mt-6 flex min-h-12 items-center gap-3 rounded-block px-2 text-[16px] font-medium text-chili transition-colors hover:bg-accent"
    >
      <LogOut className="size-5" strokeWidth={1.75} aria-hidden />
      {tc("signOut")}
    </button>
  );
}

export function DeleteAccount() {
  const t = useTranslations("messPage");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const confirm = () =>
    start(async () => {
      const result = await attempt(deleteAccount);
      if (result.ok) startAfresh(locale);
      else setError(te(result.error));
    });

  return (
    <>
      <Button
        variant="ghost"
        className="mt-2 -ml-3 text-chili"
        onClick={() => setOpen(true)}
      >
        {t("deleteAccount")}
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title={t("deleteTitle")}
      >
        <div className="flex flex-col gap-4">
          <p className="text-[16px]">{t("deleteBody")}</p>
          <FieldError id="delete-error" message={error} />
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={pending} onClick={confirm}>
              {t("confirmDelete")}
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
          </div>
        </div>
      </ResponsiveSheet>
    </>
  );
}

export function UsefulNumbers({
  contacts,
  canManage,
}: {
  contacts: { id: string; name: string; phone: string; is_cook: boolean }[];
  canManage: boolean;
}) {
  const t = useTranslations("messPage");
  const te = useTranslations("errors");
  const [state, action, saving] = useActionState(safeAddContact, null);
  const { pending, run } = useRun();
  useActionToast(state, t("contactAdded"));

  return (
    <section aria-labelledby="contacts-heading">
      <h2
        id="contacts-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("contacts")}
      </h2>
      <p className="mt-1 text-[15px] text-ink-muted">{t("contactsHint")}</p>
      {contacts.length === 0 ? (
        <p className="mt-2 text-[15px] text-ink-muted">{t("noContacts")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {contacts.map((c) => (
            <li key={c.id} className="flex min-h-16 items-center gap-2 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex flex-wrap items-center gap-2 text-[16px] font-medium">
                  {c.name}
                  {c.is_cook && <Badge>{t("cook")}</Badge>}
                </span>
                <span className="text-[14px] text-ink-muted tabular-nums">
                  {c.phone}
                </span>
              </span>
              <a
                href={telLink(c.phone)}
                aria-label={t("call", { name: c.name })}
                className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-ink"
              >
                <Phone className="size-5" aria-hidden />
              </a>
              <a
                href={whatsappLink(c.phone)}
                target="_blank"
                rel="noreferrer"
                aria-label={t("whatsapp", { name: c.name })}
                className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-ink"
              >
                <MessageCircle className="size-5" aria-hidden />
              </a>
              {canManage && (
                <button
                  type="button"
                  aria-label={t("removeContact", { name: c.name })}
                  disabled={pending}
                  onClick={() =>
                    run(() => deleteContact(c.id), t("contactRemoved"))
                  }
                  className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-chili"
                >
                  <X className="size-5" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <form action={action} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="contact-name">{t("contactName")}</Label>
            <Input
              id="contact-name"
              name="name"
              required
              maxLength={60}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="contact-phone">{t("phone")}</Label>
            <Input
              id="contact-phone"
              name="phone"
              type="tel"
              required
              maxLength={20}
              className="mt-2"
            />
          </div>
          <label className="flex min-h-11 items-center gap-3 text-[16px] sm:col-span-2">
            <input
              type="checkbox"
              name="isCook"
              className="size-5 accent-[var(--night)]"
            />
            {t("isCook")}
          </label>
          <Button type="submit" disabled={saving} className="sm:w-fit">
            {t("addContact")}
          </Button>
          <FieldError
            id="contact-error"
            message={state && !state.ok ? te(state.error) : undefined}
          />
        </form>
      )}
    </section>
  );
}
