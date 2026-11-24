import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Marichi Orbit",
    short_name: "Orbit",
    description: "Projects, tasks, time and client work in one place.",
    start_url: "/my-work",
    scope: "/",
    display: "standalone",
    background_color: "#101113",
    theme_color: "#101113",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My tasks", url: "/my-work" },
      { name: "Inbox", url: "/notifications" },
      { name: "Timesheets", url: "/timesheets" },
    ],
  };
}
