import type { MetadataRoute } from "next";

/** Permet d'installer l'app sur l'écran d'accueil du téléphone. */
export default function manifest(): MetadataRoute.Manifest {
  const manifest = {
    name: "Berry",
    short_name: "Berry",
    description: "Ta collection de cartes One Piece, ton scanner, tes classeurs et tes recherches.",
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
    // Appui long sur l'icône de l'app.
    shortcuts: [
      { name: "Scanner une carte", short_name: "Scanner", url: "/scanner" },
      { name: "Vérifier une annonce", short_name: "Vérifier", url: "/verifier" },
      { name: "Mes recherches", url: "/recherche" },
    ],
    // « Partager » depuis Vinted : l'annonce arrive dans « Vérifier ».
    share_target: {
      action: "/verifier",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  };
  // Next décrit mal share_target.params (une liste au lieu d'un objet).
  return manifest as unknown as MetadataRoute.Manifest;
}
