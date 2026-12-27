import { attention } from "@/actions/attention";

// The bell reads its counts here, not as a server action: Next.js runs actions one at a time, so on a slow
// connection a meal tapped right after opening the page waited for the bell, and could be lost on leaving.
export async function GET() {
  return Response.json(await attention(), {
    headers: { "Cache-Control": "no-store" },
  });
}
