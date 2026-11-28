import { notFound } from "next/navigation";

// Any unknown address under /bn or /en gets the translated not-found page.
export default function Unknown() {
  notFound();
}
