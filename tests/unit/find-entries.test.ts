import { expect, it } from "vitest";
import { cleanMessage } from "@/lib/error-log";
import { matchesEntry } from "@/lib/find-entries";

it("finds entries by name, note or amount, in both kinds of digits", () => {
  const texts = ["Rice and oil", null, "করিম"];
  const found = (q: string) => matchesEntry(q, texts, 125050);
  for (const q of ["", " rice ", "করিম", "1250", "১২৫০", "৳1,250", "1250.5"])
    expect(found(q), q).toBe(true);
  for (const q of ["fish", "250", "1251"]) expect(found(q), q).toBe(false);
});

it("saves errors without personal details", () => {
  expect(
    cleanMessage([
      "Sign-in email could not be sent",
      { message: "no such user a.b@mail.com", status: 500, code: "x" },
      "for 0a1b2c3d-0000-4000-8000-0123456789ab, phone 01712345678",
    ]),
  ).toBe(
    "Sign-in email could not be sent: no such user [email] x 500: for [id], phone [number]",
  );
});
