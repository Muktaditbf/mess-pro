import type { MetadataRoute } from "next";

const site = process.env.SITE_URL ?? "https://mess-pro-app.vercel.app";

// Search engines may list the public pages only; a mess's own pages and guest views stay out.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/bn$", "/en$", "/bn/login", "/en/login"],
      disallow: ["/"],
    },
    sitemap: `${site}/sitemap.xml`,
  };
}
