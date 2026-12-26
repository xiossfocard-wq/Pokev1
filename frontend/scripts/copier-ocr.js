// Copie les fichiers de l'OCR (tesseract.js) dans public/ocr, pour que le
// scanner les serve lui-même : il marche sans dépendre d'un CDN, y compris
// hors ligne ou derrière un réseau qui les bloque. Lancé à l'installation,
// et avant `dev` et `build`.
const fs = require("fs");
const path = require("path");

const racine = path.join(__dirname, "..");
const modules = path.join(racine, "node_modules");
const cible = path.join(racine, "public", "ocr");

function copier(source, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

try {
  copier(path.join(modules, "tesseract.js", "dist", "worker.min.js"), path.join(cible, "worker.min.js"));
  const core = path.join(modules, "tesseract.js-core");
  for (const fichier of fs.readdirSync(core)) {
    if (/^tesseract-core.*\.(js|wasm)$/.test(fichier)) copier(path.join(core, fichier), path.join(cible, "core", fichier));
  }
  copier(
    path.join(modules, "@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz"),
    path.join(cible, "lang", "eng.traineddata.gz")
  );
  console.log("OCR : fichiers copiés dans public/ocr");
} catch (erreur) {
  // Sans ces fichiers, le scanner retombe sur la saisie du code : on
  // prévient, sans bloquer l'installation.
  console.warn("OCR : copie impossible (" + erreur.message + ")");
}
