import type { MetadataRoute } from "next";

/** Permet d'installer l'app sur l'écran d'accueil du téléphone. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pokéradar à pépites",
    short_name: "Pokéradar",
    description: "Ta collection de cartes Pokémon, tes classeurs et tes recherches.",
    lang: "fr",
    start_url: "/collection",
    display: "standalone",
    background_color: "#0b0d12",
    theme_color: "#0b0d12",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
