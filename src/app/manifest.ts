import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Party Gamer",
    short_name: "Party Gamer",
    description: "Decida com seus amigos o que jogar hoje.",
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#0f1013",
    theme_color: "#0f1013",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
