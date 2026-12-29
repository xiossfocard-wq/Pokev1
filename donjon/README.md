# Les Braises de Valombre

Jeu de rôle solo en français, jouable dans le navigateur, sur téléphone comme sur ordinateur. Règles dans l'esprit du d20 (SRD 5.1), décors et figurines en 3D, musique et effets entièrement produits par le code.

- **Le héros** : neuf personnages prêts à jouer, ou un personnage créé pas à pas (neuf peuples, douze classes, origines, caractéristiques, apparence).
- **L'aventure** : neuf lieux à explorer, une histoire à cinq fins, des compagnons à recruter, des épreuves au d20 et des combats au tour par tour sur une grille.
- **Le maître du jeu** : le champ « Faire autre chose… » accepte n'importe quelle action. Dans claude.ai, Claude l'interprète et improvise aussi de nouveaux contes ; ailleurs, des règles locales prennent le relais.

## Lancer

Aucune compilation. Servir le dossier puis ouvrir la page :

```sh
npx serve donjon
```

## Organisation

| Fichier | Rôle |
| --- | --- |
| `js/regles.js`, `js/combat.js` | Règles et moteur de combat, sans affichage |
| `js/histoire.js` | Scènes, dialogues, carte, fins |
| `js/formes.js`, `js/lieux.js`, `js/scene.js` | Sculpture des figurines, décors, rendu, caméra, dés |
| `js/son.js`, `js/icones.js` | Musique et effets synthétisés, icônes |
| `js/interface.js`, `js/creation.js`, `js/arene.js` | Panneaux, création du héros, vue du combat |
| `js/mj.js`, `js/jeu.js` | Maître du jeu, déroulement de la partie, sauvegarde |
| `vendor/three.bundle.js` | three.js 0.170 (licence MIT) |

## Vérifier

```sh
node donjon/tests/recit.js       # liens, conditions et fins de l'histoire
node donjon/tests/simulation.js  # équilibre des combats, classe par classe
```

## Mentions

Contient des éléments du System Reference Document 5.1 (« SRD 5.1 ») de Wizards of the Coast LLC, sous licence Creative Commons Attribution 4.0 International. Univers, textes et personnages originaux.
