import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Word Chain Arena",
    short_name: "WordChain",
    description: "Word-chain duel vs an AI boss. Results recorded on KUB Chain.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#141433",
    theme_color: "#141433",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
