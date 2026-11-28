import type { MetadataRoute } from "next";

const site = process.env.SITE_URL ?? "https://mess-pro-app.vercel.app";

// The public pages, in both languages.
export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number) => ({
    url: `${site}${path}`,
    changeFrequency: "monthly" as const,
    priority,
    alternates: {
      languages: {
        bn: `${site}/bn${path.slice(3)}`,
        en: `${site}/en${path.slice(3)}`,
      },
    },
  });
  return [
    page("/bn", 1),
    page("/en", 1),
    page("/bn/login", 0.5),
    page("/en/login", 0.5),
  ];
}
