import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_NAMESPACES, clientMessages } from "@/i18n/client-messages";
import en from "@/messages/en.json";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("text sent to the browser", () => {
  it("covers every namespace a client component uses", () => {
    const used = new Set<string>();
    for (const file of files("src").filter((f) => /\.tsx?$/.test(f))) {
      const code = readFileSync(file, "utf8");
      if (!code.includes('"use client"')) continue;
      for (const m of code.matchAll(/useTranslations\("([\w.]+)"\)/g))
        used.add(m[1]);
      expect(code, file).not.toMatch(/useTranslations\(\)/); // whole-tree access would need everything
    }
    const sent = new Set<string>(CLIENT_NAMESPACES);
    for (const ns of used)
      expect(
        sent.has(ns) || sent.has(ns.split(".")[0]),
        `${ns} is used in a client component but not sent`,
      ).toBe(true);
  });

  it("sends only those parts", () => {
    const picked = clientMessages(en);
    expect(Object.keys(picked)).not.toContain("activityLog");
    expect(Object.keys((picked.today as object) ?? {})).toEqual(["meals"]);
    expect(JSON.stringify(picked).length).toBeLessThan(
      JSON.stringify(en).length * 0.8,
    );
  });
});
