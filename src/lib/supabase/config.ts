function required(name: string, value: string | undefined): string {
  if (!value)
    throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

// Read with literal names so Next.js can inline the public ones into browser code.
export const supabaseUrl = () =>
  required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
export const supabasePublishableKey = () =>
  required(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
