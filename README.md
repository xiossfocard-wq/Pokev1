# Berry

Ta collection de cartes **One Piece**, dans ta poche. L'app s'installe sur
téléphone (menu du navigateur, « Ajouter à l'écran d'accueil ») et marche
aussi sur ordinateur.

| Onglet | Ce qu'on y fait |
|---|---|
| Collection | Valeur totale et courbe jour par jour, cartes qui montent ou chutent, tri, doubles, cartes à vendre avec annonce prête à coller, ventes et bénéfice, import et sauvegarde CSV |
| Classeurs | Classeurs automatiques (belles cartes, un personnage, une couleur), extension complète avec les manquantes, ou classeur libre où l'on pose ses cartes. Chaque fiche de carte dit où elle se trouve : classeur, page, case |
| Scanner | La caméra reconnaît une carte à la fois, ou une page de classeur entière. Les cartes lues s'ajoutent à la collection et se rangent à leur place dans le classeur |
| Recherche | **Mes recherches** : par code (`OP05-119`), nom, couleur ou version (`luffy manga`, `zoro sp`), puis « Je la cherche » avec un prix maximum. **Vérifier** : colle ou partage une annonce Vinted, l'app dit si le prix est bon et quoi proposer. **Radar** : les annonces Vinted comparées au prix du marché, notées sur 100. Quand Vinted refuse le serveur (HTTP 403, le cas en production), l'écran devient une tournée des favoris : chaque carte ouvre Vinted sur ton appareil, recherche et prix déjà remplis |
| Catalogue | Extensions, personnages et équipages avec l'avancement dans chacun, et des idées de belles cartes par fourchette de prix, avec un bouton « Actualiser » qui relit les prix et en montre d'autres. Chaque extension a son onglet « Boosters », « Deck scellé » pour un deck : prix du booster et du display, liens Vinted et Cardmarket, et un score de rentabilité sur 100 : « Rentable », « Cher mais rentable », « Accessible » ou « Pas rentable ». La liste des extensions le rappelle et se trie aussi de la plus rentable à la moins rentable. Sous chaque carte, la case « Je l'ai » la met dans la collection et le cœur en fait une favorite, donc une recherche. « Ajout rapide » enregistre un exemplaire par appui. Chaque appui est gardé sur l'appareil jusqu'à la confirmation du serveur (`lib/outbox.ts`) : fermer l'app ou perdre le réseau ne perd rien |

La collection, les classeurs et les pages déjà vues restent consultables sans
réseau. Les modifications demandent une connexion.

## Importer une collection existante

Collection, puis « Importer un fichier » : un CSV exporté d'une autre
application. L'app reconnaît les intitulés de colonnes usuels en français et
en anglais (code, nom, extension, version, état, langue, quantité, prix
d'achat) et montre ce qu'elle a compris **avant** d'enregistrer : lignes
reconnues, lignes à vérifier (plusieurs versions possibles) et lignes
introuvables, à corriger d'un appui. Un fichier Excel doit d'abord être
enregistré au format CSV.

« Reprendre mon autre app » copie les cartes possédées et suivies d'une
première version de ce projet. L'autre app est seulement lue. Un second
passage n'apporte que ce qui y a été ajouté depuis.

## Le scanner

La reconnaissance se fait **sur le téléphone** : aucune photo n'est envoyée.
L'image de la carte est réduite à une empreinte, comparée à celles de tout le
catalogue (`frontend/lib/vision.ts`, `frontend/public/scan/empreintes.bin`).

- Il faut une lumière régulière, sans reflet sur la pochette, et la carte
  entière dans le cadre.
- Les réglages ont été faits sur des photos simulées : l'efficacité réelle
  dépend du téléphone et de l'éclairage.
- Beaucoup de cartes existent en plusieurs éditions avec la même illustration :
  l'app demande alors laquelle c'est.
- Une nouvelle extension est reconnue sans rien faire : le téléphone calcule
  les empreintes qui manquent au fichier. Pour lui éviter ce travail, de temps
  en temps, dans `frontend/` :
  `node scripts/empreintes.mjs https://<site> https://<backend>`.

## D'où viennent les cartes et les prix

- **Cartes** : la liste officielle de Bandai, en français et en anglais,
  relevée par le projet ouvert
  [punk-records](https://github.com/buhbbl/punk-records). Les extensions
  OP01 à OP08, EB01 et ST01 à ST14 n'existent pas en français : l'app les
  montre en anglais.
- **Prix** : les fichiers publics quotidiens de Cardmarket. Le prix affiché
  est la **tendance, toutes langues occidentales confondues**, pas un prix
  propre aux cartes françaises. « Valeur imposée » le remplace pour une carte
  gradée ou dédicacée. Certaines promos n'ont pas de cote. Les boosters,
  displays et decks scellés viennent des mêmes fichiers, l'édition d'Asie à
  part ; les promos n'en ont pas.
- **Rentabilité** : une estimation de l'app (`app/services/profitability.py`),
  la valeur moyenne des cartes d'un display ou d'un deck neuf pour 100 €
  dépensés, sans les cartes à moins de 1 € et avant frais de vente. Bandai ne
  publie pas ses taux de tirage : ceux-ci viennent de displays ouverts par des
  joueurs ([optcgquotas](https://optcgquotas.com/quotas),
  [FoilKraken](https://foilkraken.com/guides/one-piece-pull-rates),
  [WorthRipping](https://worthripping.com/onepiece/op-18/),
  [TCG Trading.Cards](https://tcgtrading.cards/one-piece-tcg/sets/prb02/box-ev)).
  À revoir quand une nouvelle extension change de quotas ou qu'un nouveau deck
  offre un booster.
- **Images** : celles du site officiel, avec leur mention « SAMPLE » pour les
  cartes. Le frontend les réduit et les garde en cache (`frontend/app/cartes`).

Tout se met à jour une fois par jour, sans clé. One Piece © Eiichiro Oda /
Shueisha, Toei Animation, Bandai. Projet personnel, sans lien avec eux.

## Alertes

Elles arrivent sur le téléphone, comme celles d'une autre application, une
fois activées dans les réglages, appareil par appareil. Telegram et l'email
restent possibles si l'un des deux est configuré sur le backend.

- **Bonne affaire** : une annonce Vinted dépasse le score choisi dans les
  réglages, ou une carte recherchée passe sous ton prix maximum.
- **Ma carte prend de la valeur** : une de tes cartes monte ou chute d'au
  moins 20 % (réglable) et 5 €.

Une annonce dont le prix paraît trop beau (une manga à 60 €) est signalée
comme contrefaçon probable et ne déclenche pas d'alerte.

## Protéger ta collection

Choisis un code dans les réglages de l'app. Sans lui, toute personne qui
connaît l'adresse du backend peut lire **et modifier** ta collection. L'app le
demande une fois par appareil.

Code oublié ? Définis la variable `ACCESS_CODE` sur le backend : elle remplace
celui de l'app.

## Limites légales du radar

Vinted ne propose pas d'API : le radar lit des pages publiques, sans
connexion à un compte, à fréquence volontairement basse, en vérifiant
`robots.txt` avant chaque requête (`app/core/robots_compliance.py`), et
recule en cas de blocage au lieu de le contourner. Les CGU de Vinted
interdisent probablement malgré tout l'extraction automatisée : c'est un
usage personnel, à faible volume, à tes risques. Le plus probable est un
blocage temporaire de l'adresse IP du serveur.

## Architecture

```
backend/   FastAPI + SQLAlchemy + APScheduler (Python)
frontend/  Next.js 14 (App Router) + Tailwind
```

- `app/collectors/` : liste des cartes, fichiers Cardmarket, lecture de Vinted.
- `app/matching/onepiece.py` : retrouve un code et une version dans un texte libre.
- `app/services/` : catalogue, collection, import, classeurs, recherches,
  idées, scanner, prix des annonces, variations de valeur, rentabilité.
- `frontend/lib/vision.ts`, `scan.worker.ts` : lecture des cartes par la caméra.
- `frontend/public/sw.js` : consultation sans réseau et réception des alertes.
- `app/scoring/`, `app/vision/` : note des annonces ; l'analyse des photos est
  facultative (`ANTHROPIC_API_KEY`).
- `app/pipeline.py`, `app/scheduler.py` : passages du radar et mise à jour
  quotidienne. `POST /api/admin/run-check-now` lance un passage à la main.

**Passage de Pokémon à One Piece.** Au premier démarrage, les annonces
Pokémon déjà en base sont masquées, et aucune table n'est supprimée. Si
`VINTED_SEARCH_TEXT` est défini chez l'hébergeur, remplace sa valeur par
`carte one piece` ou retire-le.

## Lancer en local

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
uvicorn app.main:app --reload            # http://localhost:8000/api/health
python -m unittest discover -s tests     # tests, sans réseau
```

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev                              # http://localhost:3000
```

## Déploiement (100% gratuit possible)

| Composant | Service | Pourquoi |
|---|---|---|
| Frontend (Next.js) | **Vercel** (plan Hobby, gratuit) | Fait pour Next.js, déploiement automatique depuis GitHub |
| Backend (FastAPI) | **Render** (plan Free) | Gratuit, mais se met en veille après 15 min d'inactivité (cold start ~30-60s au réveil) |
| Base de données | **Neon** (plan Free, 0,5 Go / 100h de calcul par mois) | Postgres serverless, gratuit en continu (pas d'expiration), scale-to-zero |
| Code | **GitHub** | Gratuit, connecte Vercel et Render en déploiement continu |
| Notifications | Celles du navigateur | Gratuites, sans compte |

### 1. Base de données — Neon

1. Créer un compte sur https://neon.tech (gratuit, pas de carte bancaire).
2. Créer un projet → copier la "Connection string" (commence par `postgresql://`).
3. La transformer en `postgresql+psycopg2://...` (même chaîne, juste le driver précisé) → c'est la valeur de `DATABASE_URL`.

### 2. Backend — Render

1. https://render.com → New → Blueprint → sélectionner ton repo GitHub (le fichier `render.yaml` à la racine est détecté automatiquement).
2. Renseigner les variables marquées `sync: false` dans le dashboard Render : `DATABASE_URL` (Neon), et les clés optionnelles quand tu les auras. `ACCESS_CODE` peut rester vide : le code se choisit dans l'app.
3. Noter l'URL du service déployé (ex `https://pokemon-deal-hunter-backend.onrender.com`).

**Limite du plan gratuit** : le service s'endort après 15 min sans requête. Deux options :
- **Accepter la mise en veille** : configurer le secret GitHub `BACKEND_URL` (Settings → Secrets and variables → Actions) avec l'URL Render, le workflow `.github/workflows/trigger-check.yml` réveille le backend et lance un cycle de vérification toutes les 20 min, gratuitement, via GitHub Actions.
- **Payer ~7$/mois** (plan Starter Render) pour un backend toujours actif si tu préfères la simplicité.

### 3. Frontend — Vercel

1. https://vercel.com → New Project → importer le repo GitHub → Root Directory : `frontend`.
2. Ajouter la variable d'environnement `NEXT_PUBLIC_API_URL` = URL Render du backend.
3. Déployer. Chaque push sur `main` redéploie automatiquement.

## Sécurité des dépendances (frontend)

Next.js 14.2.5, la version d'origine, traînait des failles classées
**critiques** (contournement d'autorisation dans le middleware,
empoisonnement de cache). Le projet est passé à **Next 14.2.35**, la
dernière version corrigée de la même série : c'est un correctif de patch,
sans changement d'API, et le build passe à l'identique.

`package-lock.json` est désormais versionné. Sans lui, Vercel et Render
réinstallaient les dépendances à leur guise à chaque déploiement, et rien
ne garantissait que la version corrigée soit bien celle déployée.

Il reste des alertes classées **hautes** sur `next` (`npm audit`). Elles ne
sont corrigées qu'à partir de Next 16, soit **deux versions majeures plus
loin** — une migration à part entière, pas une mise à jour. Je ne l'ai pas
faite d'office. Voici de quoi décider, sans enjoliver :

- **La plupart ne s'appliquent pas ici** : ni middleware, ni Server
  Actions, ni rewrites, ni i18n dans ce projet (vérifié). Restent des
  pages qui lisent une API.
- **Sauf celles sur l'optimiseur d'images, qui elles s'appliquent** :
  `components/ListingCard.tsx` utilise `next/image`, et `next.config.js`
  déclare des `remotePatterns` pour les CDN Vinted. Les alertes
  visant l'Image Optimizer (déni de service, cache disque non borné) sont
  donc dans le périmètre réel du projet.
- **Ce qui les atténue** : ces trois-là visent les déploiements
  *auto-hébergés*. Sur Vercel, l'optimisation d'images tourne sur leur
  infrastructure, pas sur un serveur à toi qu'on pourrait saturer. Si un
  jour tu héberges le frontend ailleurs, elles redeviennent à prendre au
  sérieux.
- Enfin, le frontend ne protège rien lui-même : l'accès à la collection est
  vérifié par le backend (code d'accès). Contourner une autorisation côté
  Next.js ne donnerait donc accès à aucune donnée.

Conclusion : rien d'urgent tant que le frontend est sur Vercel, à
reconsidérer si tu changes d'hébergeur.

À refaire de temps en temps, dans `frontend/` :

```bash
npm audit            # état des alertes
npm update next      # reste dans la série 14.x, sans risque de rupture
```
