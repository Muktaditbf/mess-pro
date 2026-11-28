import { asciiDigits } from "@/lib/money";

/**
 * Bangladesh phone number → international digits for WhatsApp links (wa.me/8801…) and tel: links.
 * Accepts "01711-000111", "1711000111", "+880 1711 000111", and Bangla digits ("০১৭১১-০০০১১১").
 */
export function phoneDigits(raw: string): string {
  const digits = asciiDigits(raw).replace(/\D/g, "");
  if (digits.startsWith("880")) return digits;
  if (digits.startsWith("0")) return `88${digits}`;
  if (digits.length === 10 && digits.startsWith("1")) return `880${digits}`;
  return digits;
}

export const whatsappLink = (raw: string, text?: string) =>
  `https://wa.me/${phoneDigits(raw)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

export const telLink = (raw: string) => `tel:+${phoneDigits(raw)}`;
