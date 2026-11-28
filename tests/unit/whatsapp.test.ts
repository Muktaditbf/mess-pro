import { describe, expect, it } from "vitest";
import { mealUpdateText, whatsappShareLink } from "@/lib/whatsapp";

const words = {
  title: "Meal Update",
  date: "Date",
  meal: (m: "breakfast" | "dinner") =>
    m === "breakfast" ? "Breakfast" : "Dinner",
  state: (v: number) => (v === 1 ? "On" : v === 0.5 ? "Half" : "Off"),
  guests: (n: number) => `+${n} guests`,
  day: (d: string) => `${Number(d.slice(8))} November`,
};

describe("the WhatsApp meal update", () => {
  it("matches the mess's format", () => {
    expect(
      mealUpdateText(
        "Arif",
        [{ date: "2026-11-29", meal: "dinner", value: 0, guests: 0 }],
        words,
      ),
    ).toBe("*Meal Update*\n\n👤 Arif\n📅 Date: 29 November\n🌙 Dinner Off");
  });

  it("groups several changes by day, breakfast first, with guests", () => {
    expect(
      mealUpdateText(
        "Rafi",
        [
          { date: "2026-11-30", meal: "dinner", value: 1, guests: 2 },
          { date: "2026-11-29", meal: "dinner", value: 0.5, guests: 0 },
          { date: "2026-11-29", meal: "breakfast", value: 0, guests: 0 },
        ],
        words,
      ),
    ).toBe(
      "*Meal Update*\n\n👤 Rafi\n📅 Date: 29 November\n☀️ Breakfast Off\n🌙 Dinner Half\n📅 Date: 30 November\n🌙 Dinner On, +2 guests",
    );
    expect(whatsappShareLink("a b")).toBe(
      "https://api.whatsapp.com/send?text=a%20b",
    );
  });
});
