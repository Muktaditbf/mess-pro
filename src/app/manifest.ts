import type { MetadataRoute } from "next";

// Installable app. No offline data entry in v1, so no service worker.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mess Pro",
    short_name: "Mess Pro",
    description:
      "Mess & dormitory management: meals, bazar, deposits, bills and an automatic meal rate.",
    start_url: "/",
    display: "standalone",
    background_color: "#F6F7FB",
    theme_color: "#26306E",
    lang: "bn",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
