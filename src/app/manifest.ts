import type { MetadataRoute } from "next";

/**
 * Web app manifest. With this, Chrome and Edge show an "Install" button in the
 * address bar, and the app opens in its own window with the SBS icon on the
 * desktop, taskbar and Start menu (and "Add to Home screen" on phones).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SBS Tasks · Sagar B Shah & Associates",
    short_name: "SBS Tasks",
    description: "Compliance task tracker",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#4f46e5",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
