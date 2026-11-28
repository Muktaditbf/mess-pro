import { describe, expect, it } from "vitest";
import { phoneDigits, telLink, whatsappLink } from "@/lib/phone";

describe("phone numbers", () => {
  it("turns local Bangladesh numbers into international digits", () => {
    expect(phoneDigits("01711-000111")).toBe("8801711000111");
    expect(phoneDigits("1811-222333")).toBe("8801811222333"); // 10 digits, no leading 0
    expect(phoneDigits("+880 1711 000111")).toBe("8801711000111");
    expect(phoneDigits("০১৭১১-০০০১১১")).toBe("8801711000111"); // typed in Bangla
  });

  it("builds WhatsApp and call links", () => {
    expect(whatsappLink("01711000111", "আজ ১২ জন")).toBe(
      `https://wa.me/8801711000111?text=${encodeURIComponent("আজ ১২ জন")}`,
    );
    expect(telLink("01711000111")).toBe("tel:+8801711000111");
  });
});
