import type { MetadataRoute } from "next";

/** Install metadata (legacy manifest.webmanifest). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "My Reading Room",
    short_name: "Reading Room",
    description: "Private shared reading tracker, bookshelves and insights.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5efdf",
    theme_color: "#1f4131",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
