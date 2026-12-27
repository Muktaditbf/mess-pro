/**
 * Sign-in cookies: the page's own scripts can't read them, and online they only travel over HTTPS.
 * (The browser never talks to Supabase itself, so nothing in it needs them.) Local runs use plain http.
 */
export const cookieOptions = {
  httpOnly: true,
  secure:
    !!process.env.VERCEL ||
    (process.env.SITE_URL?.startsWith("https://") ?? false),
};
