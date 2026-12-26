import type { MetadataRoute } from "next";

/** Permet d'installer l'app sur l'écran d'accueil du téléphone. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Berry",
    short_name: "Berry",
    description: "Ta collection de cartes One Piece, tes classeurs et tes recherches.",
    lang: "fr",
    start_url: "/collection",
    display: "standalone",
    background_color: "#EBDDBB",
    theme_color: "#0D3245",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
