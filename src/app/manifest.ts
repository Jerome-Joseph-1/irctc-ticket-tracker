import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tickets",
    short_name: "Tickets",
    description: "Your train tickets, even without internet.",
    start_url: "/",
    display: "standalone",
    background_color: "#f2f2f7",
    theme_color: "#1fa34a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
