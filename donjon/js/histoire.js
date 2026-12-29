'use strict';
/* Les Braises de Valombre : personnages, lieux et nœuds du récit.
   Un nœud : { qui, t, effet, choix, combat, va, fin }. Un choix : { t, si, test, ok, ko, va, classe, race, prix }.
   Les accords s'écrivent {masculin|féminin|neutre} ; {nom}, {race} et {classe} sont remplacés à l'affichage. */

const GENS = {
  maelle: { nom: 'Maëlle', role: 'Aubergiste du Dernier Tison', fig: { race: 'humain', genre: 'f', peau: '#e5b18c', cheveux: '#8a4a22', coupe: 'chignon', c1: '#1f6d63', c2: '#cfc6b2', yeux: '#4f6a3a' } },
  tobren: { nom: 'Tobren', role: 'Conteur, buveur, menteur', fig: { race: 'gnome', genre: 'm', peau: '#f3cfb3', cheveux: '#e8edf0', coupe: 'boucles', barbe: 'longue', c1: '#7a3a6d', c2: '#c08a2e', yeux: '#2f5d73' } },
  kestrel: { nom: 'Kestrel', role: 'Guide de montagne', fig: null }, brunehaut: { nom: 'Brunehaut', role: 'Mineuse sans mine', fig: null }, odile: { nom: 'Sœur Odile', role: 'Gardienne de la chapelle', fig: null },
  dagna: { nom: 'Dagna', role: 'Forgeronne', fig: { race: 'nain', genre: 'f', peau: '#a86f47', cheveux: '#1d1512', coupe: 'chignon', c1: '#3b3a40', c2: '#c4552d', arme: 'marteau', yeux: '#4a2f1c' } },
  herault: { nom: 'Bailli Hérault', role: 'Bailli de Valombre', fig: { race: 'humain', genre: 'm', peau: '#f3cfb3', cheveux: '#8d9499', coupe: 'court', barbe: 'moustache', c1: '#2a5c8a', c2: '#c9a86a', capeC: '#8e2b2f', cape: 1, yeux: '#4a4a3a' } },
  pim: { nom: 'Pim Tartevent', role: 'Herboriste ambulant', fig: { race: 'halfelin', genre: 'm', peau: '#cf9468', cheveux: '#b5502a', coupe: 'boucles', c1: '#4d7a3a', c2: '#c08a2e', yeux: '#3a5a2c' } },
  nib: { nom: 'Nib', role: 'Gobelin, provisoirement', modele: 'nib' }, dryade: { nom: 'La Dame des Racines', role: 'Plus vieille que la route', modele: 'dryade' }, troll: { nom: 'Grumelin', role: 'Péagiste', modele: 'troll' },
  ysolde: { nom: 'Ysolde', role: 'Abbesse, morte depuis trois siècles', modele: 'spectre' }, golem: { nom: 'Le Gardien', role: 'Taillé pour attendre', modele: 'golem' }, corvane: { nom: 'Baron Corvane', role: 'Maître des Corbeaux', modele: 'corvane' }, rhaka: { nom: 'Capitaine Rhaka', role: 'Commande le camp', modele: 'capitaine' }, garde: { nom: 'Un Corbeau', role: 'Mercenaire', modele: 'corbeau' }, garde2: { nom: 'Une arbalétrière', role: 'Mercenaire', modele: 'corbeau_arc' }, servant: { nom: 'Servant', role: 'Servant de la Braise', modele: 'cultiste' },
  colin: { nom: 'Colin', role: 'Fils de Maëlle', fig: { race: 'humain', genre: 'm', peau: '#e5b18c', cheveux: '#8a4a22', coupe: 'court', c1: '#3b3a40', c2: '#8d9499', yeux: '#4f6a3a' } },
  vhaera: { nom: 'Vhaëra', role: 'Celle qui dormait', modele: 'vhaera' }, petit: { nom: 'Le petit', role: 'Trois minutes d’existence', modele: 'dragonnet' },
};
for (const k in COMPAGNONS) GENS[k].fig = { ...COMPAGNONS[k].look, race: COMPAGNONS[k].race, genre: COMPAGNONS[k].genre, classe: COMPAGNONS[k].classe };

const ENTREES = {
  soldat: 'Tu cherchais un endroit où ta solde vaudrait encore un lit.', acolyte: 'Ton ordre t’envoie. « Des feux qui ne chauffent pas », disait la lettre, et rien d’autre.', criminel: 'Tu avais une bonne raison de quitter la ville. Elle porte un uniforme.', sage: 'Tu as lu trois récits de feux froids. Deux finissaient mal, le troisième ne finissait pas.', ermite: 'Pour la première fois en dix ans, c’est le froid qui t’a fait redescendre.', artiste: 'Tu devais jouer ce soir contre un repas chaud. Le repas, au moins, était une promesse.', noble: 'On t’avait promis un séjour discret. La vallée a d’autres projets.', sauvage: 'Les bêtes fuyaient toutes dans le même sens. Tu as marché dans l’autre.',
};

/* ------------------------------------------------------------------ lieux */
const CARTE = {
  taverne: { x: 16, y: 79, voisins: ['village'] }, village: { x: 28, y: 69, voisins: ['taverne', 'foret'] }, foret: { x: 37, y: 52, voisins: ['village', 'pont'] }, pont: { x: 54, y: 62, voisins: ['foret', 'abbaye', 'camp'] }, abbaye: { x: 76, y: 78, voisins: ['pont'] }, camp: { x: 76, y: 51, voisins: ['pont', 'mines'] }, mines: { x: 53, y: 35, voisins: ['camp', 'col'] }, col: { x: 77, y: 25, voisins: ['mines', 'antre'] }, antre: { x: 52, y: 12, voisins: ['col'] },
};
const ouvert = (e, l) => ({ taverne: 1, village: e.d.prologue, foret: e.d.depart, pont: e.d.foretFinie, abbaye: e.d.pontPasse, camp: e.d.pontPasse, mines: e.d.clef, col: e.d.corvaneFini, antre: e.d.bivouac })[l];

const SCENES = {
  taverne: { entree: 'prologue', depart: [5, 6], gens: [{ id: 'maelle', x: 8.4, y: -0.55, r: 0 }, { id: 'tobren', x: 3, y: 2, r: 2.6 }, { id: 'kestrel', x: 9, y: 3, r: -0.5, si: e => !e.d.recrue }, { id: 'brunehaut', x: 7, y: 6, r: 2.8, si: e => !e.d.recrue }, { id: 'colin', x: 6, y: 1, r: 0.6, si: e => e.d.colinLibre && !e.d.colinMort }],
    points: [{ id: 'atre', nom: 'L’âtre froid', ic: 'flamme', x: 2, y: 0.4, h: 1.2, va: 'atre' }, { id: 'des', nom: 'La table de dés', ic: 'des', x: 8, y: 4.9, h: 1, va: 'des', si: e => e.d.prologue }, { id: 'dormir', nom: 'Une chambre', ic: 'lune', x: 10, y: 6, h: 1.2, va: 'dormir', si: e => e.d.prologue }] },
  village: { entree: 'village', depart: [5, 7], gens: [{ id: 'herault', x: 3, y: 4, r: 0.8 }, { id: 'dagna', x: 8, y: 7, r: -0.8 }, { id: 'odile', x: 6, y: 1, r: -0.1, si: e => !e.d.odile }, { id: 'pim', x: 1, y: 6, r: 0.8 }], points: [{ id: 'puits', nom: 'Le puits', ic: 'goutte', x: 5, y: 3.6, h: 1.2, va: 'puits' }, { id: 'chapelle', nom: 'La chapelle', ic: 'soleil', x: 7.6, y: -1, h: 2.4, va: 'chapelle', si: e => e.d.odile }] },
  foret: { entree: 'foret', depart: [2, 5], gens: [{ id: 'nib', x: 6, y: 6, r: -1, si: e => e.d.nib === 'la' }, { id: 'dryade', x: 3, y: 1, r: 0.3, si: e => e.d.dryade }], points: [{ id: 'chariot', nom: 'Le chariot renversé', ic: 'coffre', x: 4, y: 6.5, h: 1, va: 'chariot' }, { id: 'champignons', nom: 'Le cercle', ic: 'spirale', x: 8.4, y: 5.4, h: 0.8, va: 'cercle' }, { id: 'pierres', nom: 'Les pierres levées', ic: 'runes', x: 5, y: 0.6, h: 1.7, va: 'pierres' }, { id: 'chene', nom: 'Le grand chêne', ic: 'feuille', x: 1.5, y: 0.6, h: 2.2, va: 'chene', si: e => !e.d.dryade && e.d.embuscade }] },
  pont: { entree: 'pont', depart: [1, 3], gens: [{ id: 'troll', x: 6, y: 3, r: -1.5, si: e => !e.d.trollMort }], points: [{ id: 'gouffre', nom: 'Le parapet', ic: 'oeil', x: 4, y: 4.4, h: 0.6, va: 'gouffre' }, { id: 'corneilles', nom: 'Les corneilles', ic: 'plume', x: 1, y: 0, h: 2, va: 'corneilles' }] },
  abbaye: { entree: 'abbaye', depart: [5, 7], gens: [{ id: 'ysolde', x: 5, y: 2, r: 0, si: e => e.d.noyes }], points: [{ id: 'cloches', nom: 'Les trois cloches', ic: 'cloche', x: 9.8, y: 4, h: 1.9, va: 'cloches', si: e => e.d.noyes }, { id: 'autel', nom: 'L’autel', ic: 'soleil', x: 6.2, y: 1, h: 1, va: 'autel', si: e => e.d.noyes }, { id: 'tombes', nom: 'Les tombes', ic: 'crane', x: 0.6, y: 4, h: 0.9, va: 'tombes', si: e => e.d.noyes }] },
  camp: { entree: 'camp', depart: [5, 8], gens: [{ id: 'rhaka', va: 'camp', x: 5, y: 2, r: 0, si: e => !e.d.campFini }, { id: 'garde', va: 'camp', x: 4, y: 3, r: 0.8, si: e => !e.d.campFini }, { id: 'garde2', va: 'camp', x: 8, y: 6, r: -0.6, si: e => !e.d.campFini }, { id: 'colin', x: 9, y: 3, r: -0.8, si: e => e.d.campFini && !e.d.colinLibre && !e.d.colinMort }], points: [{ id: 'cage', nom: 'La cage', ic: 'cadenas', x: 9.4, y: 4.6, h: 1.4, va: 'cage', si: e => e.d.campFini && !e.d.colinLibre }, { id: 'plans', nom: 'La table des plans', ic: 'carte', x: 7.4, y: 2.6, h: 1, va: 'plans', si: e => e.d.campFini }, { id: 'tente', nom: 'La grande tente', ic: 'coffre', x: 5, y: 0.6, h: 1.8, va: 'tente', si: e => e.d.campFini }] },
  mines: { entree: 'mines', depart: [5, 7], gens: [{ id: 'golem', x: 5, y: 3, r: 0, si: e => !e.d.golem }, { id: 'corvane', x: 5, y: 3, r: 0, si: e => e.d.golem && !e.d.corvaneFini && e.d.corvaneVu }, { id: 'servant', va: 'corvane', x: 3, y: 3, r: 0.4, si: e => e.d.golem && !e.d.corvaneFini && e.d.corvaneVu }], points: [{ id: 'socle', nom: 'Le socle', ic: 'oeuf', x: 5, y: 1, h: 1.7, va: 'socle', si: e => e.d.golem }, { id: 'wagonnet', nom: 'Le wagonnet', ic: 'coffre', x: 2, y: 7, h: 0.9, va: 'wagonnet', si: e => e.d.golem }, { id: 'statues', nom: 'Les rois nains', ic: 'couronne', x: 8.4, y: -0.6, h: 2.6, va: 'statues' }] },
  col: { entree: 'col', depart: [5, 6], gens: [], points: [{ id: 'autelcol', nom: 'L’autel du Croc', ic: 'ailes', x: 5, y: 0.7, h: 1.5, va: 'autelcol', si: e => e.d.loups }, { id: 'feucol', nom: 'Le bivouac', ic: 'flamme', x: 3.4, y: 5, h: 0.9, va: 'bivouac', si: e => e.d.loups }] },
  antre: { entree: 'antre', depart: [6, 8], gens: [{ id: 'vhaera', x: 6, y: 3, r: 0 }, { id: 'petit', va: 'eclosion', x: 5, y: 6, r: 0.4, si: e => e.d.eclos }], points: [] },
};

/* Événements de route : un par trajet au plus, jamais deux fois. */
const VOYAGES = ['v_marchand', 'v_renard', 'v_enfant', 'v_feu', 'v_corbeaux', 'v_pluie', 'v_source'];

/* ------------------------------------------------------------------ récit */
const NOEUDS = {
  /* ---- prologue */
  prologue: { t: `Depuis neuf nuits, les feux de Valombre brûlent froid. Le bois noircit, la flamme danse, verte comme le fond d’un lac, et ne chauffe rien. On éclaire les maisons avec des lucioles en bocal. On dort tout habillé.

{entree}

Alors tu pousses la porte du Dernier Tison. Dehors, il gèle à pierre fendre. On est en septembre.`, choix: [{ t: 'Entrer et refermer vite', va: 'prologue2' }] },
  prologue2: { qui: 'maelle', t: `« Entre, entre. Et garde ton manteau, {l’ami|l’amie|l’ami·e}. »

La patronne pose devant toi un bol de soupe. Froide, avec des glaçons qui tintent. Elle hausse les épaules, l’air de s’excuser pour la saison.

« Si tu viens pour te réchauffer, tu t’es trompé de vallée. Si tu viens pour autre chose, assieds-toi. »`, choix: [{ t: '« Pour autre chose. »', va: 'prologue3' }, { t: '« Qu’est-il arrivé à vos feux ? »', va: 'prologue3' }] },
  prologue3: { t: `La porte claque avant sa réponse. Un homme fait trois pas dans la salle, blanc de givre des cils aux bottes. Son manteau est noir. Une broche d’argent le ferme : une aile de corbeau.

Il te regarde, toi, comme s’il t’avait {cherché|cherchée|cherché·e} toute la nuit. « La Braise… », souffle-t-il. « Elle *bouge*. »

Puis il tombe, et il se brise presque.`, choix: [{ t: 'Le retenir et chercher son souffle', test: ['medecine', 11], ok: 'p_medecine', ko: 'p_mort' }, { t: 'Fouiller son manteau', test: ['investigation', 11], ok: 'p_fouille', ko: 'p_mort' }, { t: 'Fermer ses yeux et dire une prière', test: ['religion', 10], ok: 'p_priere', ko: 'p_mort' }] },
  p_medecine: { t: `Tu glisses tes doigts sous sa mâchoire. Rien. Mais sa main droite est tiède. La seule chose tiède de toute la salle.

Dans sa paume, une écaille grande comme l’ongle, rouge sombre. Elle palpite une fois, puis refroidit.`, effet: { xp: 20, drap: 'ecaille', chro: 'Tu avais senti l’écaille battre comme un cœur.' }, va: 'p_suite' },
  p_fouille: { t: `Quarante pièces d’or neuves, frappées d’un profil d’homme couronné. Un croquis de galerie de mine. Et dans sa paume fermée, une écaille rouge sombre, tiède, la seule chose tiède de toute la salle.`, effet: { xp: 20, or: 20, drap: 'ecaille' }, va: 'p_suite' },
  p_priere: { t: `Tu dis les mots qu’on dit. À la dernière syllabe, toutes les flammes de l’auberge se penchent vers le mort, ensemble, comme on tend l’oreille. Puis elles se redressent.

Personne d’autre ne l’a remarqué. Sauf un vieux gnome, près de l’âtre, qui te fixe.`, effet: { xp: 20, drap: 'flammes' }, va: 'p_suite' },
  p_mort: { t: `Trop tard. Le givre a gagné ses lèvres. Dans la salle, plus personne ne mange.`, effet: { xp: 10 }, va: 'p_suite' },
  p_suite: { qui: 'maelle', t: `Maëlle a reconnu la broche avant toi. Elle s’appuie au comptoir.

« Les Corbeaux du baron Corvane. Mon Colin s’est engagé chez eux au printemps. Pour la solde. » Elle plie son torchon en quatre, puis encore. « Le bailli paie pour qu’on aille voir ce qui ne va pas avec les feux. Personne n’est revenu. Moi, je paie pour qu’on me dise si mon fils a froid. »`, effet: { drap: 'prologue', quete: ['feux', 'Découvrir pourquoi les feux de Valombre brûlent froid.'], quete2: ['colin', 'Retrouver Colin, le fils de Maëlle, engagé chez les Corbeaux.'], journal: 'Neuvième nuit de feux froids. Un Corbeau est mort gelé au Dernier Tison en parlant d’une « Braise » qui bouge.' }, choix: [{ t: '« Je le trouverai. »', va: 'p_promesse' }, { t: '« Combien ? »', va: 'p_combien' }] },
  p_promesse: { qui: 'maelle', t: `Elle te regarde longtemps. Puis elle décroche une clef et la pose près du bol.

« La chambre du haut. Pour toi, elle ne coûtera jamais rien. »

Dans la salle, deux têtes se sont tournées. Quelqu’un qui affûte des flèches. Une naine qui affûte une rancune.`, effet: { drap: { promesse: 1, chambre: 1 } }, choix: [] },
  p_combien: { qui: 'maelle', t: `« Tout ce que j’ai. » Elle retourne la caisse sur le comptoir. Douze pièces, et un bouton.

Dans la salle, deux têtes se sont tournées. Quelqu’un qui affûte des flèches. Une naine qui affûte une rancune.`, effet: { or: 12 }, choix: [] },

  /* ---- taverne */
  maelle: { qui: 'maelle', t: e => e.d.fini ? `« C’est chaud », dit-elle en te tendant le bol. Elle n’ajoute rien. Il n’y a rien à ajouter.` : e.d.colinLibre && !e.d.colinMort ? `Colin dort sur un banc, enroulé dans trois couvertures. Maëlle passe derrière lui toutes les deux minutes pour vérifier qu’il respire.

« Je n’ai pas assez de mots, alors je vais te faire à manger. »` : e.d.colinMort ? `Elle sert, elle essuie, elle sert. Quand tu ouvres la bouche, elle secoue la tête. « Pas ce soir. »` : `« Ils ont levé un camp au-delà du pont, les Corbeaux. On voit leurs feux la nuit. Verts, comme les nôtres. Ça m’a presque consolée. »`, choix: [{ t: '« Parle-moi de Colin. »', si: e => !e.d.colinLibre && !e.d.colinMort, va: 'maelle_colin' }, { t: '« Et ce baron Corvane ? »', va: 'maelle_baron', si: e => !e.d.corvaneFini }, { t: 'Boire quelque chose de fort', prix: 2, va: 'maelle_boire' }] },
  maelle_colin: { qui: 'maelle', t: `« Dix-neuf ans. Grand comme la porte, et peur des oies. Il voulait m’offrir un toit qui ne fuit pas. »

Elle montre le plafond. Il fuit.

« S’il fait semblant de ne pas te connaître, dis-lui que l’oie s’appelait Marguerite. »`, effet: { drap: 'marguerite' }, retour: 'maelle' },
  maelle_baron: { qui: 'maelle', t: `« Il dit descendre du roi Aldric. Celui de la légende, avec la Braise. Il a racheté les dettes de la moitié de la vallée, puis les gens qui allaient avec. »

Elle baisse la voix. « Il sourit tout le temps. Même quand il parle des morts. Surtout. »`, retour: 'maelle' },
  maelle_boire: { t: `L’alcool brûle, lui. C’est la seule chose de la vallée qui s’en souvienne. Autour de toi, on trinque avec des moufles.`, effet: { soin: 3 }, retour: 'maelle' },
  tobren: { qui: 'tobren', t: e => e.d.fini ? `« Alors ? » dit le vieux gnome en ouvrant son carnet. « Raconte. Et cette fois, je note *exactement* ce qui s’est passé. »

Il a déjà commencé à inventer.` : e.d.tobren ? `« J’ai d’autres histoires, mais aucune n’est aussi vraie. Va écouter les vieilles pierres dans la forêt, au nord. Elles mentent moins que moi. »` : `Il a les pieds dans l’âtre et l’âtre est glacé. L’habitude.

« Tu as vu les flammes, hein ? Elles *écoutent*. Assieds-toi. Je raconte bien, et je ne facture que si tu ris. »`, choix: [{ t: '« Raconte la légende du roi Aldric. »', si: e => !e.d.fini, va: 'tobren_legende' }, { t: '« Tu y crois, toi ? »', si: e => e.d.tobren && !e.d.fini, va: 'tobren_croire' }, { t: 'Improviser une fin à son histoire', classe: ['barde'], test: ['representation', 11], ok: 'tobren_barde', ko: 'tobren_rate', si: e => e.d.tobren && !e.d.tobrenBarde && !e.d.fini }] },
  tobren_legende: { qui: 'tobren', t: `« Il y a trois cents ans, la vallée mourait de froid. Le roi Aldric est monté seul au Croc, là où dort la dragonne Vhaëra. Il lui a volé une braise grosse comme un tonneau. La Braise-mère. Les nains de Grisacier ont bâti une forge autour. Tous les feux de Valombre en descendent, d’âtre en âtre, comme des cousins. »

Il tourne ses mains au-dessus de la flamme verte.

« Moi, il y a un détail qui m’a toujours chiffonné. Pourquoi une dragonne garderait-elle une *braise* ? »`, effet: { drap: 'tobren', xp: 10, journal: 'Légende : le roi Aldric vola la « Braise-mère » à la dragonne Vhaëra. Tous les feux de la vallée en descendent. La forge des nains, à Grisacier, l’abrite encore.' }, retour: 'tobren' },
  tobren_croire: { qui: 'tobren', t: `« Je crois tout ce que je raconte pendant que je le raconte. C’est le métier. »

Il se penche. « Mais ce froid-là, c’est pas un feu qui meurt. J’ai vu mourir des feux. Ça, c’est un feu qui *retient son souffle*. »`, retour: 'tobren' },
  tobren_barde: { qui: 'tobren', t: `Tu reprends où il s’est arrêté. Dans ta version, le roi redescend de la montagne et s’aperçoit que la braise lui a tenu chaud tout le long, exprès.

Le gnome ne rit pas. Il s’essuie un œil, fouille sa poche et te tend une plume noire.

« Tiens. Elle porte chance aux menteurs honnêtes. »`, effet: { objet: 'plume', xp: 15, drap: 'tobrenBarde' }, retour: 'tobren' },
  tobren_rate: { qui: 'tobren', t: `« Non », dit-il doucement après un silence. « Mais tu as le geste. »`, effet: { drap: 'tobrenBarde' }, retour: 'tobren' },
  kestrel: { qui: 'kestrel', t: `« Tu vas monter. » Ce n’est pas une question. Kestrel compte ses flèches sans te regarder.

« J’ai guidé quatre personnes vers les mines ce mois-ci. J’en ai ramené zéro. J’aimerais améliorer ma moyenne. »`, choix: [{ t: '« Viens avec moi. »', va: 'kestrel_oui' }, { t: '« Pourquoi toi ? »', va: 'kestrel_pq' }] },
  kestrel_pq: { qui: 'kestrel', t: `« Parce que je sais où dorment les loups, quel arbre ment, et quand se taire. » Un silence le prouve.`, choix: [{ t: '« Convaincu. En route. »', va: 'kestrel_oui' }, { t: '« Je réfléchis. »', va: null }] },
  kestrel_oui: { qui: 'kestrel', t: `Kestrel range la dernière flèche. « Je marche devant. Si je m’arrête, tu t’arrêtes. Si je cours, tu ne poses pas de question. »

Au fond, la naine lève sa chope. « Et moi, je me débrouillerai, comme d’habitude ! »`, effet: { rejoint: 'kestrel', drap: 'recrue', chro: 'Kestrel ouvrait la marche.' }, choix: [] },
  brunehaut: { qui: 'brunehaut', t: `« Tu sais ce qu’il y a derrière la porte de Grisacier ? Ma chambre. » Elle boit. « Trois cents ans que ma famille en parle. Mon arrière-grand-père a laissé un ragoût sur le feu. »

Elle te toise. « Moi je porte un bouclier et je connais les runes. Toi, tu as l’air d’avoir une direction. »`, choix: [{ t: '« Allons voir ce ragoût. »', va: 'brunehaut_oui' }, { t: '« Pourquoi vos aïeux sont-ils partis ? »', va: 'brunehaut_pq' }] },
  brunehaut_pq: { qui: 'brunehaut', t: `Elle fait tourner la chope. « On dit qu’ils ont scellé la forge une nuit, d’un coup, sans prendre les outils. Un nain ne laisse *jamais* ses outils. Ils avaient entendu quelque chose, dans la Braise. Ils n’ont jamais voulu dire quoi. »`, effet: { drap: 'nains', journal: 'Les nains ont scellé la forge de Grisacier en une nuit, après avoir « entendu quelque chose » dans la Braise.' }, choix: [{ t: '« Viens. On ira leur demander. »', va: 'brunehaut_oui' }, { t: '« Je réfléchis. »', va: null }] },
  brunehaut_oui: { qui: 'brunehaut', t: `Elle abat sa main dans la tienne. Quelque chose craque, sans doute toi.

« Je passe devant, je cogne, tu fais le reste. »

Près du mur, quelqu’un remet ses flèches au carquois. « Bon vent. Au col, évitez la gauche. »`, effet: { rejoint: 'brunehaut', drap: 'recrue', chro: 'Brunehaut rentrait chez elle, et tenait à frapper avant d’entrer.' }, choix: [] },
  colin: { qui: 'colin', t: e => e.lieu === 'taverne' ? `Il a l’air plus jeune sans le manteau noir. « On nous disait que c’était une mine. Juste une mine. Mais la nuit, quand on collait l’oreille à la porte… ça *respirait*. »` : `Colin se redresse dans la cage. Grand comme une porte, en effet.`, choix: [] },
  atre: { t: e => e.d.fini ? `Le feu est orange. Tu tends les mains, et tu restes là plus longtemps que nécessaire.` : `Tu passes la main dans la flamme. Elle est verte, soyeuse, et froide comme un ruisseau. Le bois se consume pourtant : la chaleur va quelque part.`, choix: [{ t: 'Sentir où part la chaleur', test: ['arcanes', 12], ok: 'atre_ok', ko: 'atre_ko', si: e => !e.d.atre && !e.d.fini }, { t: 'Écouter le feu', race: ['tieffelin', 'drakeide'], test: ['nature', 9], ok: 'atre_sang', ko: 'atre_ko', si: e => !e.d.atre && !e.d.fini }] },
  atre_ok: { t: `Tu fermes les yeux. La chaleur ne s’éteint pas, elle s’en va, fine comme un fil, vers le nord-est. Vers les mines. Tous les âtres de la vallée tirent sur le même écheveau.

Quelque chose, là-bas, rassemble ses forces.`, effet: { xp: 20, drap: 'atre', journal: 'La chaleur des feux ne meurt pas : elle s’écoule vers les mines de Grisacier, comme rappelée.' }, choix: [] },
  atre_sang: { t: `Ton sang connaît cette langue. Ce n’est pas un crépitement. C’est un mot, un seul, répété par un tout petit feu dans le noir.

*Dehors. Dehors. Dehors.*`, effet: { xp: 25, drap: { atre: 1, dehors: 1 }, journal: 'Dans la flamme, une voix minuscule répète « dehors ».' }, choix: [] },
  atre_ko: { t: `La flamme se tortille entre tes doigts. Elle ne dira rien ce soir.`, effet: { drap: 'atre' }, choix: [] },
  des: { t: `Trois joueurs, des mitaines, une pile de pièces. Le jeu s’appelle « le Gouffre » : chacun lance, le plus haut rafle, mais un 1 fait tomber tout le monde. On mise cinq pièces.`, choix: [{ t: 'Miser 5 pièces', jeu: 1, si: e => e.heros.or >= 5, va: 'des' }] },
  dormir: { t: e => e.d.chambre || e.d.colinLibre ? `La chambre du haut. Le lit est bosselé, les couvertures innombrables. Quelqu’un a posé un bocal de lucioles sur l’appui, tourné vers toi.` : `Une chambre, six couvertures, dix pièces. « Les lucioles sont comprises », précise l’ardoise.`, choix: [{ t: 'Dormir jusqu’au matin', si: e => e.d.chambre || e.d.colinLibre, va: 'dormi' }, { t: 'Dormir jusqu’au matin', si: e => !(e.d.chambre || e.d.colinLibre), prix: 10, va: 'dormi' }, { t: 'S’allonger dans la grange, gratis', si: e => !(e.d.chambre || e.d.colinLibre), va: 'dormi2' }] },
  dormi: { t: e => pioche([`Tu rêves d’une coquille, de l’intérieur. C’est rouge, étroit et très doux. Quelqu’un chante dehors, dans une langue de montagne. Tu veux répondre.`, `Tu rêves que la vallée est une main fermée. Dedans, quelque chose pousse contre les doigts.`, `Pas de rêve. Le luxe absolu.`]), effet: { repos: 'long' }, choix: [] },
  dormi2: { t: `Le foin tient chaud, l’âne aussi. Il ronfle. Tu te réveilles {entier|entière|entier·e}, avec de la paille dans l’âme.`, effet: { repos: 'long' }, choix: [] },

  /* ---- village */
  village: { t: `Valombre s’éveille sans fumée blanche. Les cheminées soufflent un voile vert qui retombe sur les toits comme de la gaze. Les fenêtres brillent d’ambre : des lucioles, des centaines, dans des pots à confiture.

Un homme à la cape rouge compte des absents sur une liste. Au nord, la route entre dans la forêt.`, effet: { drap: 'depart' }, choix: [] },
  herault: { qui: 'herault', t: e => e.d.fini ? `Le bailli ôte son chapeau. Il ne l’ôte jamais. « La vallée te doit un hiver. Et tous les suivants. »` : e.d.herault ? `« Du neuf ? Non ? Alors ne me dis rien, dis-le aux feux. »` : `« Bailli Hérault. Je tiens les comptes. » Il montre sa liste. « Voici les gens que j’ai envoyés aux mines. Voici ceux qui sont revenus. »

La seconde colonne est très propre.

« Cent cinquante pièces à qui rallume Valombre. Cinquante d’avance, parce que je suis réaliste. »`, choix: [{ t: 'Prendre l’avance', si: e => !e.d.herault, va: 'herault_oui' }, { t: 'Négocier', si: e => !e.d.herault, test: ['persuasion', 13], ok: 'herault_plus', ko: 'herault_oui' }, { t: '« Vous ne me dites pas tout. »', si: e => !e.d.heraultVrai && !e.d.fini, test: ['intuition', 13], ok: 'herault_vrai', ko: 'herault_non' }] },
  herault_oui: { qui: 'herault', t: `Il compte cinquante pièces, deux fois. « Le chemin passe par la forêt, puis le pont. Le pont a un… employé. Soyez {courtois|courtoise|courtois·e}. »`, effet: { or: 50, drap: 'herault' }, choix: [] },
  herault_plus: { qui: 'herault', t: `Vous vous regardez comme deux marchands de tapis. Il cède le premier : quatre-vingts d’avance, et une fiole que son médecin lui réservait.`, effet: { or: 80, objet: 'potion', drap: 'herault', xp: 10 }, choix: [] },
  herault_vrai: { qui: 'herault', t: `Sa moustache tremble. « J’ai vendu la clef de Grisacier. À Corvane, au printemps. Il a dit que c’était pour l’*histoire*. J’avais des toits à refaire. »

Il range la liste. « Il l’a confiée au capitaine de son camp. Si tu l’as retrouvée, tu entres. »`, effet: { drap: 'heraultVrai', xp: 20, journal: 'Le bailli a vendu la clef des mines au baron Corvane. Le capitaine du camp des Corbeaux la garde.' }, choix: [] },
  herault_non: { qui: 'herault', t: `« Je vous dis ce que je sais, et je sais compter. » Il se remet à compter, plus fort.`, effet: { drap: 'heraultVrai' }, choix: [] },
  dagna: { qui: 'dagna', t: e => e.d.fini ? `La forge rugit, orange, et Dagna rugit plus fort qu’elle. De joie, probablement.` : `« Forger à froid, tu connais ? Non, parce que ça n’existe pas ! » Elle frappe quand même. « Je n’ai plus que mon stock d’avant. Regarde, mais regarde vite, ça m’énerve. »`, choix: [{ t: 'Voir ce qu’elle vend', boutique: 'forge' }, { t: '« Et la forge de Grisacier ? »', va: 'dagna_forge', si: e => !e.d.fini }] },
  dagna_forge: { qui: 'dagna', t: `Elle s’arrête, marteau en l’air. « Mon feu vient de là-bas. Le tien aussi, où que tu sois {né|née|né·e} dans cette vallée. Une braise dans un seau, de mère en fille, depuis la première. »

« Le Gardien ne laisse passer que ce qui *rend*. Ma grand-mère disait ça. Je n’ai jamais su quoi. »`, effet: { drap: 'rendre', journal: 'Dagna : « Le Gardien de Grisacier ne laisse passer que ce qui rend. »' }, retour: 'dagna' },
  pim: { qui: 'pim', t: e => `« Potions ! Onguents ! Baies ! Moufles pour lutins ! » L’étal tangue. « ${e.d.fini ? 'Rupture de moufles. Tu as ruiné mon hiver, bravo.' : 'Le malheur est un excellent client, mais je ne souhaite rien à personne.'} »`, choix: [{ t: 'Voir l’étal', boutique: 'herbes' }, { t: 'Glisser une fiole dans ta manche', classe: ['roublard'], test: ['escamotage', 13], ok: 'pim_vol', ko: 'pim_pris', si: e => !e.d.pim }] },
  pim_vol: { t: `La fiole change de poche. Pim continue de parler de moufles. Tu n’es pas {fier|fière|fier·e}, mais tu es {équipé|équipée|équipé·e}.`, effet: { objet: 'potion', drap: { pim: 1, voleur: 1 }, xp: 10 }, choix: [] },
  pim_pris: { qui: 'pim', t: `« Celle-là, c’est du vinaigre », dit-il sans se retourner. « Je la laisse devant exprès. Mais j’apprécie le geste, c’était souple. »`, effet: { drap: 'pim' }, choix: [] },
  odile: { qui: 'odile', t: `Elle répare une marche de la chapelle à coups de masse. Bénie, la masse, à en juger par les étincelles.

« Je prie depuis neuf nuits. Hier, on m’a répondu. » Elle essuie son front. « Une voix de femme, sous l’eau : *rends-la-lui*. Je ne sais ni quoi, ni à qui. Mais j’aime les ordres clairs, alors je cherche quelqu’un qui parte. »`, choix: [{ t: '« Je pars. Viens. »', va: 'odile_oui' }, { t: '« Sous l’eau ? »', va: 'odile_eau' }] },
  odile_eau: { qui: 'odile', t: `« L’abbaye Sainte-Ysolde. Noyée depuis trois siècles, au bas de la vallée. On dit que la digue a cédé. » Elle soupèse la masse. « On dit beaucoup que les choses *cèdent*, quand quelqu’un les a cassées. »`, effet: { drap: 'ysoldeIndice', journal: 'Odile entend une voix sous l’eau : « Rends-la-lui. » L’abbaye Sainte-Ysolde a été noyée il y a trois siècles.' }, choix: [{ t: '« Allons lui parler. »', va: 'odile_oui' }, { t: '« Plus tard. »', va: null }] },
  odile_oui: { qui: 'odile', t: `Elle laisse la marche à moitié réparée et accroche une pancarte à la porte : *Dieu est là. Moi, je reviens.*`, effet: { rejoint: 'odile', drap: 'odile', xp: 10, chro: 'Sœur Odile priait en marchant, et cognait en priant.' }, choix: [] },
  chapelle: { t: `La pancarte se balance. *Dieu est là. Moi, je reviens.* À l’intérieur, des lucioles se sont posées sur les bancs, en rangs, comme des fidèles.`, choix: [{ t: 'S’asseoir un moment', va: 'chapelle2', si: e => !e.d.chapelle }] },
  chapelle2: { t: `Tu t’assieds parmi elles. Elles s’éteignent une à une, et se rallument au rythme de ton souffle.`, effet: { soin: 99, drap: 'chapelle' }, choix: [] },
  puits: { t: e => e.d.puits ? `L’eau est noire et tranquille. Au fond, plus rien ne brille.` : `Des lueurs tournent au fond du puits, bleues, joueuses. Le seau remonte plein de givre. Une petite voix imite la tienne, en plus bête.`, choix: [{ t: 'Descendre voir', si: e => !e.d.puits, test: ['athletisme', 11], ok: 'puits_bas', ko: 'puits_chute' }, { t: 'Leur chanter quelque chose', si: e => !e.d.puits, test: ['representation', 13], ok: 'puits_chant', ko: 'puits_combat' }, { t: 'Leur parler la langue des lumières', si: e => !e.d.puits, classe: ['druide', 'magicien', 'ensorceleur', 'occultiste'], test: ['arcanes', 11], ok: 'puits_chant', ko: 'puits_combat' }] },
  puits_bas: { t: `Tu descends, un pied sur chaque paroi. Les follets s’écartent, vexés d’être surpris par quelqu’un d’aussi bas. Puis ils décident que c’est toi, le jeu.`, va: 'puits_combat' },
  puits_chute: { t: `La corde est gelée. Toi aussi, à l’arrivée. Les follets applaudissent avec le bruit de verres qu’on casse.`, effet: { pv: '1d4' }, va: 'puits_combat' },
  puits_combat: { t: `Ils remontent en spirale et jaillissent sur la place. De près, ils ont des dents.`, combat: { ennemis: ['follet', 'follet'], gagne: 'puits_fin' } },
  puits_chant: { t: `Ils se taisent. Ils reprennent ta mélodie, à trois voix, presque juste. Puis ils filent par-dessus les toits, vers l’abbaye, et le puits redevient un puits.

Dans le seau, une broche.`, effet: { objet: 'luciole', xp: 40, drap: 'puits' }, choix: [] },
  puits_fin: { t: `Le dernier follet s’éteint avec un *plop* outré. Dans le seau, entre deux glaçons, une broche en forme de luciole. Elle éclaire quand on cherche quelque chose.`, effet: { objet: 'luciole', xp: 15, drap: 'puits' }, choix: [] },

  /* ---- forêt */
  foret: { t: `Sous les grands arbres, il fait moins froid. La mousse luit. Des champignons bleus s’allument quand tu passes et s’éteignent derrière toi, comme des voisins à leurs rideaux.

Un chariot est couché en travers du chemin. Trop bien couché.`, choix: [{ t: 'Guetter les buissons', test: ['perception', 12], ok: 'emb_vu', ko: 'emb_non' }, { t: 'Contourner sans un bruit', test: ['discretion', 13], ok: 'emb_ombre', ko: 'emb_non' }, { t: '« C’est une embuscade ! Mal faite, en plus ! »', test: ['intimidation', 13], ok: 'emb_peur', ko: 'emb_non' }] },
  emb_vu: { t: `Trois paires d’oreilles dépassent des fougères. L’une d’elles porte un bonnet. Tu as le temps de choisir où tu mets les pieds.`, effet: { xp: 15 }, combat: { ennemis: ['gobelin', 'gobelin', 'gobelin_arc'], gagne: 'emb_fin', surprise: 1 } },
  emb_ombre: { t: `Tu passes derrière eux. Ils sont trois, à plat ventre, et chuchotent très fort. « Il vient, le voyageur ? — Chut ! — C’est toi, chut ! »`, effet: { xp: 20 }, choix: [{ t: 'Attaquer dans leur dos', combat: { ennemis: ['gobelin', 'gobelin'], gagne: 'emb_fin', surprise: 1 } }, { t: '« Bonsoir. »', va: 'emb_peur' }] },
  emb_non: { t: `Une flèche se plante dans le chariot, à un doigt de ton oreille. « Loupé ! — Tais-toi, Nib ! »`, combat: { ennemis: ['gobelin', 'gobelin', 'gobelin_arc'], gagne: 'emb_fin' } },
  emb_peur: { t: `Un silence. Puis le bruit de deux gobelins qui courent, et d’un troisième qui trébuche. Celui-là reste assis, son bonnet dans les mains.`, effet: { xp: 45, drap: { embuscade: 1, nib: 'la', gobSauves: 1 } }, va: 'nib' },
  emb_fin: { t: `Le dernier lâche son arme et se roule en boule sous son bonnet. « Pas tapé ! J’ai *loupé* exprès ! »

C’est plausible. C’était une flèche affreuse.`, effet: { drap: { embuscade: 1, nib: 'la' } }, va: 'nib' },
  nib: { qui: 'nib', t: e => e.d.nib === 'ami' ? `« Chef ! » Il salue avec la mauvaise main.` : `« Nib », dit-il en se désignant. « Les Corbeaux ont pris notre grotte. Ils ont dit : dévalisez ou dehors. Nous, avant, on faisait du fromage. »`, choix: [{ t: 'Le laisser partir, avec un peu d’or', si: e => e.d.nib === 'la', prix: 5, va: 'nib_or' }, { t: '« Que font les Corbeaux dans la montagne ? »', si: e => e.d.nib === 'la', test: ['persuasion', 10], ok: 'nib_info', ko: 'nib_info2' }, { t: 'Le chasser', si: e => e.d.nib === 'la', va: 'nib_part' }] },
  nib_or: { qui: 'nib', t: `Il regarde les pièces comme si elles allaient mordre. « Pour… rien ? » Il réfléchit si fort qu’on l’entend.

« Alors, Nib aussi, un truc pour rien : le camp, la palissade, derrière la tente noire, y a une planche. Elle tourne. Nib l’a fait tourner. Pour le fromage. »`, effet: { drap: { nib: 'ami', planche: 1 }, xp: 25, journal: 'Nib : une planche pivote dans la palissade du camp, derrière la tente noire.', chro: 'Un gobelin nommé Nib avait appris, ce jour-là, le mot « rien ».' }, choix: [] },
  nib_info: { qui: 'nib', t: `« Ils creusent pas. Ils *chantent*. Devant une grosse pierre rouge, la nuit, avec un monsieur qui a une couronne vide. » Il mime. « Et la pierre fait toc toc. »

Il hésite. « Derrière la tente noire, y a une planche qui tourne. T’as été {gentil|gentille|gentil·le}. »`, effet: { drap: { nib: 'ami', planche: 1 }, xp: 25, journal: 'Nib : les Corbeaux chantent devant une pierre rouge qui « fait toc toc ». Et une planche pivote derrière la tente noire de leur camp.' }, choix: [] },
  nib_info2: { qui: 'nib', t: `« Font des trucs de grands ! » Il se carapate, revient chercher son bonnet, se carapate encore.`, effet: { drap: { nib: 'parti' } }, choix: [] },
  nib_part: { t: `Il court droit devant lui et heurte un arbre. Puis il court à côté de l’arbre.`, effet: { drap: { nib: 'parti' } }, choix: [] },
  chariot: { t: e => e.d.chariot ? `Des caisses vides, et une odeur persistante de fromage.` : `Des caisses au sceau de Valombre, et une petite malle à serrure de laiton que les gobelins n’ont pas su ouvrir. On voit des traces de dents.`, choix: [{ t: 'Crocheter la malle', si: e => !e.d.chariot, test: ['escamotage', 12], ok: 'chariot_ok', ko: 'chariot_ko' }, { t: 'La fracasser', si: e => !e.d.chariot, test: ['athletisme', 13], ok: 'chariot_ok', ko: 'chariot_ko' }] },
  chariot_ok: { t: `Elle cède. Trente pièces, une potion, et une fiole d’huile qui, contrairement aux feux d’ici, a l’air très motivée.`, effet: { or: 30, objet: ['potion', 'huile'], xp: 15, drap: 'chariot' }, choix: [] },
  chariot_ko: { t: `Quelque chose se brise à l’intérieur. Tu récupères quinze pièces collantes et une leçon.`, effet: { or: 15, drap: 'chariot' }, choix: [] },
  cercle: { t: e => e.d.cercle ? `Le cercle a refermé ses lumières. Un seul champignon te fait un clin d’œil, si c’est possible.` : `Les champignons forment un cercle parfait. Au milieu, l’herbe est couchée dans le sens d’une danse. L’air y est tiède.`, choix: [{ t: 'Entrer et danser', si: e => !e.d.cercle, test: ['acrobaties', 12], ok: 'cercle_ok', ko: 'cercle_ko' }, { t: 'Lire les traces', si: e => !e.d.cercle, test: ['nature', 12], ok: 'cercle_lu', ko: 'cercle_ko' }] },
  cercle_ok: { t: `Tu poses un pied, puis l’autre. Le sol te rattrape chaque fois un peu avant la chute. Quand tu ressors, il s’est écoulé une seconde, et tes jambes ont vingt ans.`, effet: { objet: 'baies', soin: 99, xp: 25, drap: 'cercle', chro: 'Tu avais dansé dans le cercle, et le cercle s’en souvenait.' }, choix: [] },
  cercle_lu: { t: `Des pas de biche, de renard, de gobelin, et un seul pas humain, il y a longtemps, en sandale. Il s’arrête au centre. À cet endroit poussent des baies couleur d’argent.`, effet: { objet: ['baies', 'baies'], xp: 25, drap: 'cercle' }, choix: [] },
  cercle_ko: { t: `Tu trébuches sur quelque chose qui rit. Quand tu te relèves, tes lacets sont noués. À un arbre.`, effet: { pv: '1d4', drap: 'cercle' }, choix: [] },
  pierres: { t: e => e.d.pierres ? `Quatre pierres, un vide, comme une dent tombée. Les runes disent toujours la même chose.` : `Quatre pierres levées, et la place d’une cinquième. Les runes sont naines, mais la main tremblait.`, choix: [{ t: 'Déchiffrer', si: e => !e.d.pierres, test: ['histoire', 12], ok: 'pierres_ok', ko: 'pierres_ko' }, { t: 'Lire à voix haute, en nain', si: e => !e.d.pierres && (e.heros.race === 'nain' || e.equipe.includes('brunehaut')), va: 'pierres_ok' }] },
  pierres_ok: { t: `« NOUS AVONS FORGÉ TROIS SIÈCLES DE CHALEUR AUTOUR D’UN VOL. QUAND ELLE FRAPPERA À LA PORTE, NE LUI RÉPONDEZ PAS AVEC UN MARTEAU. »

*Elle.* Tu relis. Les nains accordent les pierres au masculin.`, effet: { xp: 25, drap: 'pierres', journal: 'Les pierres levées, gravées par les nains de Grisacier : « Quand elle frappera à la porte, ne lui répondez pas avec un marteau. »' }, choix: [] },
  pierres_ko: { t: `Il est question de chaleur, d’un vol, et peut-être de marteaux. Ou de canards. Les deux runes se ressemblent.`, effet: { drap: 'pierres' }, choix: [] },
  chene: { t: `Un chêne large comme une maison. Une lueur bleu-vert respire dans son tronc fendu. Tu as la nette impression d’entrer chez quelqu’un.`, choix: [{ t: 'S’incliner et attendre', va: 'dryade_bien' }, { t: 'Lui parler comme à un arbre', classe: ['druide', 'rodeur'], va: 'dryade_ami' }, { t: 'Frapper trois coups à l’écorce', va: 'dryade_mal' }] },
  dryade_bien: { t: `Tu attends. Longtemps. Un gland tombe sur ta tête, avec précision. Puis l’écorce se déplie en épaules, en mains, en visage.`, effet: { drap: 'dryade', xp: 15 }, va: 'dryade' },
  dryade_ami: { t: `Tu dis les mots que disent les racines, qui n’en sont pas vraiment. L’écorce frissonne de surprise. On ne lui avait pas parlé correctement depuis la dernière glaciation.`, effet: { drap: { dryade: 1, dryadeAmie: 1 }, xp: 25 }, va: 'dryade' },
  dryade_mal: { t: `L’arbre ouvre un œil. Il y a, dans les hautes branches, des locataires qui n’aiment pas qu’on frappe.`, combat: { ennemis: ['araignee', 'loup', 'loup'], gagne: 'dryade_mal2' } },
  dryade_mal2: { t: `Le silence revient, froissé. L’écorce se déplie enfin, avec un soupir de tiroir. « Une sonnette », dit une voix, « il faudrait que je mette une sonnette. »`, effet: { drap: 'dryade' }, va: 'dryade' },
  dryade: { qui: 'dryade', t: e => e.d.foretFinie ? `« Va, {petit|petite|petit·e} qui marche. Moi, je reste. C’est mon talent. »` : `« Tu cherches la chaleur. Elle n’est pas perdue, elle est *rappelée*. » Sa voix a le grain du bois. « Ce que vous nommez Braise rêve depuis trois cents hivers. À présent, elle se réveille, et elle a besoin de tout son souffle. »

« Le petit roi l’a prise dans un manteau. Il marchait vite. Il croyait porter un feu. »`, choix: [{ t: '« Que portait-il, alors ? »', si: e => !e.d.foretFinie, va: 'dryade_quoi' }, { t: '« Comment rallumer les feux ? »', si: e => !e.d.foretFinie, va: 'dryade_feux' }] },
  dryade_quoi: { qui: 'dryade', t: `Elle te regarde comme on regarde un gland : avec patience, et une certaine idée de la suite.

« Demande à celle qu’on a noyée pour l’avoir dit. »`, effet: { drap: 'noyee' }, choix: [{ t: '« Et les feux ? »', va: 'dryade_feux' }] },
  dryade_feux: { qui: 'dryade', t: `« On ne rallume pas un cœur. On le ramène chez lui. »

Elle casse un de ses propres doigts, sans douleur, comme une brindille. Une goutte d’argent perle, se fige. « De la sève. Quand quelque chose aura trop mal pour écouter, verse-la. »

Derrière toi, les ronces s’écartent. Le chemin du pont est ouvert.`, effet: { objet: 'seve', drap: 'foretFinie', niveau: 2, quete: ['pont', 'Franchir le Pont aux Corneilles et découvrir ce que cherchent les Corbeaux.'], journal: 'La Dame des Racines : « Ce que vous nommez Braise rêve et se réveille. On ne rallume pas un cœur. On le ramène chez lui. »', chro: 'La Dame des Racines t’avait confié une goutte de sa sève.' }, choix: [] },

  /* ---- pont */
  pont: { qui: 'troll', t: `Le pont est vieux, la cascade derrière lui plus vieille encore, et la chose assise au milieu n’a pas l’air née d’hier non plus.

« PÉAGE », dit le troll. Il a une pancarte. Elle dit PÉAJE. « Vingt pièces. Ou un bras. Ou une DEVINETTE, mais personne prend la devinette. »

Il a l’air d’en souffrir.`, choix: [{ t: '« La devinette. »', va: 'troll_dev' }, { t: 'Payer', prix: 20, va: 'troll_paye' }, { t: 'Tirer ton arme', va: 'troll_combat' }, { t: 'Passer sous le pont, par les corniches', test: ['acrobaties', 14], ok: 'troll_dessous', ko: 'troll_tombe' }, { t: 'Lui chanter la ballade du Péagiste', classe: ['barde'], test: ['representation', 11], ok: 'troll_chant', ko: 'troll_dev' }] },
  troll: { qui: 'troll', t: e => e.d.pontPasse ? `« PASSE, PASSE. T’es dans la colonne des GENTILS. » Il a bel et bien fait deux colonnes. L’autre est vide aussi.` : `« ALORS ? »`, choix: [{ t: 'Revenir au péage', si: e => !e.d.pontPasse, va: 'pont' }, { t: '« Tu as vu passer des Corbeaux ? »', si: e => e.d.pontPasse && !e.d.lettre, va: 'troll_lettre' }] },
  troll_dev: { qui: 'troll', t: `Il se redresse. Il a attendu ce moment toute sa vie. Il récite, les yeux fermés :

« *Je dors dans la pierre et je mange du bois.*
*On me prend sans me voir, on me donne sans me perdre.*
*Cette semaine, je suis malade.*
*Qui je suis ?* »`, choix: [{ t: '« Le feu. »', va: 'troll_juste' }, { t: '« Un ver. »', va: 'troll_faux' }, { t: '« Le temps. »', va: 'troll_faux' }, { t: '« Toi. »', va: 'troll_toi' }] },
  troll_juste: { qui: 'troll', t: `« OUI ! LE FEU ! » Il pleure un peu. « T’as vu, j’ai changé la troisième ligne. À cause de l’ACTUALITÉ. »

Il se pousse contre le parapet, qui se fend. « Passe. Et tiens. Un monsieur en noir l’a perdue en courant. Je sais pas lire, mais c’est BEAU. »`, effet: { drap: { pontPasse: 1, lettre: 1, trollAmi: 1 }, objet: 'lettre', xp: 70, niveau: 3, journal: 'Lettre de Corvane : « Faites chanter la Braise avant le solstice. La couronne fera le reste. »', quetefin: 'pont', quete: ['mines', 'Trouver la clef de Grisacier, au camp des Corbeaux. L’abbaye noyée garde peut-être la vérité.'], chro: 'Le troll du pont racontait à qui voulait l’entendre qu’on avait trouvé sa devinette.' }, choix: [] },
  troll_toi: { qui: 'troll', t: `Il réfléchit. On entend l’effort. « Je dors dans la pierre… je mange du bois… cette semaine, je suis… »

Il touche son front. « OH. »

Il s’assied, bouleversé, et te fait signe de passer. Il a besoin d’un moment.`, effet: { drap: { pontPasse: 1, trollAmi: 1 }, xp: 70, niveau: 3, quetefin: 'pont', quete: ['mines', 'Trouver la clef de Grisacier, au camp des Corbeaux. L’abbaye noyée garde peut-être la vérité.'] }, choix: [] },
  troll_faux: { qui: 'troll', t: `« NON. » Il est déçu, puis content, puis il se souvient de la suite. « Alors c’est le bras. »`, choix: [{ t: '« Vingt pièces, finalement. »', prix: 20, va: 'troll_paye' }, { t: 'Défendre ton bras', va: 'troll_combat' }, { t: '« Attends. Encore un essai. »', test: ['persuasion', 12], ok: 'troll_dev', ko: 'troll_combat' }] },
  troll_paye: { qui: 'troll', t: `Il compte sur ses doigts, recompte sur les tiens. « VINGT. Merci. Bonne journée. » Il écrit quelque chose sur la pancarte. Un bâton. Tu es {le premier|la première|la première personne}.`, effet: { drap: 'pontPasse', xp: 45, niveau: 3, quetefin: 'pont', quete: ['mines', 'Trouver la clef de Grisacier, au camp des Corbeaux. L’abbaye noyée garde peut-être la vérité.'] }, choix: [] },
  troll_chant: { qui: 'troll', t: `Tu inventes tout : le brave péagiste, l’hiver, la pancarte. Au deuxième refrain, il bat la mesure et le pont avec. Au troisième, il connaît les paroles.

« Personne m’avait jamais mis dans une CHANSON. » Il fouille sous son séant. « Tiens. Une lettre. Un monsieur en noir l’a perdue. »`, effet: { drap: { pontPasse: 1, lettre: 1, trollAmi: 1 }, objet: 'lettre', xp: 80, niveau: 3, quetefin: 'pont', quete: ['mines', 'Trouver la clef de Grisacier, au camp des Corbeaux. L’abbaye noyée garde peut-être la vérité.'], journal: 'Lettre de Corvane : « Faites chanter la Braise avant le solstice. La couronne fera le reste. »', chro: 'Il existait désormais une ballade du Péagiste, et un troll pour la chanter faux.' }, choix: [] },
  troll_dessous: { t: `Tu passes d’une corniche à l’autre, le ventre contre la pierre humide. Au-dessus, le troll fredonne. À mi-chemin, un sac noir est accroché à une racine. Son propriétaire a eu moins de chance.`, effet: { drap: { pontPasse: 1, lettre: 1 }, objet: ['lettre', 'potion'], xp: 65, niveau: 3, quetefin: 'pont', quete: ['mines', 'Trouver la clef de Grisacier, au camp des Corbeaux. L’abbaye noyée garde peut-être la vérité.'], journal: 'Lettre de Corvane : « Faites chanter la Braise avant le solstice. La couronne fera le reste. »' }, choix: [] },
  troll_tombe: { t: `Une pierre cède. Une main énorme te rattrape par le col et te repose sur le tablier.

« T’as failli MOURIR », dit le troll, sincèrement inquiet. « C’est vingt pièces. Ou un bras. »`, effet: { pv: '1d6' }, choix: [{ t: '« La devinette ? »', va: 'troll_dev' }, { t: 'Payer', prix: 20, va: 'troll_paye' }, { t: 'Se battre', va: 'troll_combat' }] },
  troll_combat: { t: `« Personne prend JAMAIS la devinette », soupire Grumelin en se levant. Il se lève longtemps.`, combat: { ennemis: ['troll'], gagne: 'troll_mort', places: { ennemis: [[6, 3]], heros: [[2, 3], [2, 2], [1, 4]] } } },
  troll_mort: { t: `Le troll bascule par-dessus le parapet. La cascade l’avale. Sa pancarte reste là, avec, au dos, écrit d’une main appliquée : *Devinettes : 41. Trouvées : 0.*

Dans son sac, une lettre au sceau noir, et de l’or.`, effet: { drap: { trollMort: 1, pontPasse: 1, lettre: 1 }, objet: 'lettre', or: 45, niveau: 3, quetefin: 'pont', quete: ['mines', 'Trouver la clef de Grisacier, au camp des Corbeaux. L’abbaye noyée garde peut-être la vérité.'], journal: 'Lettre de Corvane : « Faites chanter la Braise avant le solstice. La couronne fera le reste. »', chro: 'Le Pont aux Corneilles n’avait plus de péage, et la route semblait plus longue.' }, choix: [] },
  troll_lettre: { qui: 'troll', t: `« Oui. Ils payent pas. Ils disent *réquisition*. » Il prononce le mot comme une maladie. « Mais y en a un qui a perdu ÇA. »`, effet: { drap: 'lettre', objet: 'lettre', journal: 'Lettre de Corvane : « Faites chanter la Braise avant le solstice. La couronne fera le reste. »' }, choix: [] },
  gouffre: { t: `Le vide respire. La cascade tombe si loin qu’elle se défait en chemin et n’arrive jamais. De l’autre côté : à droite, une lueur verte sur un lac. À gauche, des fumées en rang.`, choix: [{ t: 'Observer les fumées', test: ['perception', 12], ok: 'gouffre_ok', ko: 'gouffre_ko', si: e => !e.d.gouffre }] },
  gouffre_ok: { t: `Un camp. Une palissade, une tour, quatre tentes. Une relève toutes les heures, bâclée : ils ont froid. Et quelqu’un dans une cage.`, effet: { xp: 15, drap: { gouffre: 1, releve: 1 }, journal: 'Du pont, on voit le camp des Corbeaux : la relève est bâclée, et quelqu’un est en cage.' }, choix: [] },
  gouffre_ko: { t: `De la brume, avec de la brume derrière.`, effet: { drap: 'gouffre' }, choix: [] },
  corneilles: { t: e => e.d.plume ? `Elles te saluent d’un claquement de bec. Tu fais partie des meubles.` : `Quatre corneilles sur quatre piliers. Elles t’évaluent. L’une d’elles a une pièce dans le bec et attend manifestement quelque chose.`, choix: [{ t: 'Lui lancer du pain', si: e => !e.d.plume, test: ['dressage', 11], ok: 'corneilles_ok', ko: 'corneilles_ko' }] },
  corneilles_ok: { t: `Elle attrape le pain au vol, réfléchit, et dépose dans ta main une plume, noire, parfaite. Marché conclu.`, effet: { objet: 'plume', drap: 'plume', xp: 10 }, choix: [] },
  corneilles_ko: { t: `Elle prend le pain, garde la pièce, et te regarde comme un exemple.`, effet: { drap: 'plume' }, choix: [] },

  /* ---- abbaye */
  abbaye: { t: `L’eau noire porte les étoiles et ne les rend pas. L’abbaye Sainte-Ysolde affleure : des arches, un autel, une rosace entière, intacte, que la lune traverse.

Sur les dalles, des moines se relèvent. Ils ont gardé leurs robes, pas grand-chose d’autre. Ils ne sont pas en colère. Ils font la ronde, depuis trois cents ans.`, choix: [{ t: 'Leur dire que la ronde est finie', test: ['religion', 14], ok: 'noyes_paix', ko: 'noyes_combat' }, { t: 'Les commander au nom de la lumière', classe: ['clerc', 'paladin'], test: ['religion', 10], ok: 'noyes_paix', ko: 'noyes_combat' }, { t: 'Dégainer', va: 'noyes_combat' }] },
  noyes_paix: { t: `Tu prononces la dernière phrase de l’office du soir. Celle qui renvoie chacun à sa cellule.

Les mâchoires se ferment. Un par un, ils s’agenouillent, et ne se relèvent pas. La paix fait un bruit d’os qu’on pose doucement.`, effet: { xp: 110, drap: 'noyes', chro: 'Les moines noyés dormaient enfin.' }, va: 'ysolde' },
  noyes_combat: { t: `Ils tournent vers toi des orbites pleines d’eau. La ronde a trouvé un intrus.`, combat: { ennemis: ['squelette', 'squelette', 'squelette', 'squelette', 'spectre'], gagne: 'noyes_fin' } },
  noyes_fin: { t: `Le dernier s’effondre en cliquetant. L’eau remonte entre les dalles, prend les os, et les emporte avec beaucoup de délicatesse.`, effet: { drap: 'noyes' }, va: 'ysolde' },
  ysolde: { qui: 'ysolde', t: e => e.d.verite ? `« Ramène-la-lui. C’est tout ce que j’ai jamais demandé. »` : `Elle se tient dans la lumière de la rosace, et la lumière la traverse.

« J’étais la sœur du roi. Aldric est redescendu du Croc avec son manteau en feu et un rire que je ne lui connaissais pas. J’ai posé l’oreille sur sa braise. » Elle pose la main sur son ventre, sans s’en apercevoir. « Il y avait un cœur dedans. »`, choix: [{ t: '« Un œuf. »', si: e => !e.d.verite, va: 'ysolde_oeuf' }, { t: '« Et il vous a noyée pour ça. »', si: e => !e.d.verite, va: 'ysolde_oeuf' }] },
  ysolde_oeuf: { qui: 'ysolde', t: `« Un œuf. L’enfant de Vhaëra. Je l’ai dit en chaire un dimanche. Le lundi, la digue cédait. »

« Trois siècles que cette vallée se chauffe à un cœur d’enfant. Il est l’heure qu’il naisse. Il reprend sa chaleur. Et sa mère l’a entendu. »

Au loin, quelque chose d’immense se retourne sous la montagne. L’eau du lac frémit.`, effet: { drap: 'verite', xp: 50, journal: 'La vérité : la Braise-mère est l’œuf de Vhaëra, volé il y a trois siècles. Il va éclore. Les feux sont froids parce qu’il reprend sa chaleur.', quetefin: 'feux', quete: ['oeuf', 'Reprendre l’œuf aux Corbeaux, et décider de son sort.'], chro: 'Une abbesse noyée avait enfin été crue.' }, choix: [{ t: '« Que veut Corvane ? »', va: 'ysolde_corvane' }] },
  ysolde_corvane: { qui: 'ysolde', t: `« Mon frère fit forger une couronne dans un éclat de coquille. Qui la porte commande au sang de Vhaëra. Il n’a jamais osé la mettre. Son héritier osera. À l’éclosion, il sera la première voix. »

Son regard glisse vers les trois cloches. « Les nôtres se sonnaient toujours dans l’ordre de la vie. Le reste, je l’ai caché dessous. »`, effet: { drap: 'couronneSue', journal: 'La couronne d’Aldric commande au sang du dragon. Corvane veut asservir le petit à sa naissance. Ysolde a caché quelque chose : les cloches se sonnent « dans l’ordre de la vie ».' }, choix: [] },
  cloches: { t: e => e.d.cloches ? `Les cloches se sont tues, contentes.` : `Trois cloches vertes de mousse, trois figures usées : un vieillard, un berceau, une mariée.`, choix: [{ t: 'Berceau, mariée, vieillard', si: e => !e.d.cloches, va: 'cloches_ok' }, { t: 'Vieillard, berceau, mariée', si: e => !e.d.cloches, va: 'cloches_ko' }, { t: 'Mariée, berceau, vieillard', si: e => !e.d.cloches, va: 'cloches_ko' }] },
  cloches_ok: { t: `Trois notes, claires, dans l’ordre où l’on vit. L’autel glisse. Dessous, au sec depuis trois siècles, une lame naine enveloppée dans un voile de nonne. Les runes s’allument à ton approche.`, effet: { objet: 'arme1', xp: 40, drap: 'cloches' }, choix: [] },
  cloches_ko: { t: `Les notes se cognent. Une vague glacée balaie les dalles, très personnellement.`, effet: { pv: '1d6' }, va: 'cloches' },
  autel: { t: e => e.d.larme ? `L’eau de la vasque reflète un plafond qui n’existe plus.` : `Une vasque, trois doigts d’eau tiède. *Tiède.* Au fond, une perle.`, choix: [{ t: 'Prendre la perle', si: e => !e.d.larme && e.d.verite, va: 'autel_ok' }, { t: 'Se recueillir', si: e => !e.d.recueil, va: 'autel_repos' }] },
  autel_ok: { qui: 'ysolde', t: `« Je n’ai pleuré qu’une fois, et je l’ai gardée. Vhaëra la reconnaîtra : c’était pour son petit. »`, effet: { objet: 'larme', drap: 'larme', xp: 20 }, choix: [] },
  autel_repos: { t: `Tu poses ton front contre la pierre. Quelqu’un chante, sous l’eau, une berceuse très ancienne. Tu dors sans dormir.`, effet: { repos: 'long', drap: 'recueil' }, choix: [] },
  tombes: { t: e => e.d.tombes ? `Les noms s’effacent. Tu en as retenu un ou deux.` : `Une rangée de pierres pour les sœurs, et une à l’écart, sans nom : *ALDRIC R., QUI EUT CHAUD.*`, choix: [{ t: 'Examiner la tombe du roi', si: e => !e.d.tombes, test: ['investigation', 12], ok: 'tombes_ok', ko: 'tombes_ko' }] },
  tombes_ok: { t: `Un tiroir de pierre. À l’intérieur, une amulette et un billet : *Ma sœur, je la rendrai demain.* Daté du jour, tous les jours, pendant quarante ans.`, effet: { objet: 'amulette', xp: 20, drap: { tombes: 1, billet: 1 }, journal: 'Dans la tombe du roi Aldric : « Ma sœur, je la rendrai demain. » Écrit chaque jour pendant quarante ans.' }, choix: [] },
  tombes_ko: { t: `De la mousse, un escargot. L’escargot a l’air au courant, mais il est lent à répondre.`, effet: { drap: 'tombes' }, choix: [] },

  /* ---- camp */
  camp: { t: `Une palissade, une tour, des bannières au corbeau. Les mercenaires font cercle autour d’un feu vert, par habitude, les mains tendues vers rien.

Une femme à l’armure noire lit une carte. Une clef longue comme une main pend à sa ceinture.`, choix: [{ t: 'Passer par la planche de Nib', si: e => e.d.planche, va: 'camp_planche' }, { t: 'Se glisser pendant la relève', test: ['discretion', 14], ok: 'camp_ombre', ko: 'camp_pris' }, { t: 'Entrer en recrue, manteau noir et mauvaise humeur', test: ['tromperie', 13], ok: 'camp_ruse', ko: 'camp_pris' }, { t: 'Entrer par la porte, arme au clair', va: 'camp_combat' }] },
  camp_planche: { t: `La planche tourne sans un bruit. Quelqu’un l’a graissée. Au fromage.

Tu débouches derrière la grande tente. La capitaine te tourne le dos. La clef aussi.`, effet: { xp: 30 }, choix: [{ t: 'Couper la lanière', test: ['escamotage', 12], ok: 'camp_vol', ko: 'camp_pris' }, { t: 'Assommer les sentinelles d’abord', test: ['athletisme', 12], ok: 'camp_affaibli', ko: 'camp_pris' }, { t: 'Lui parler', va: 'camp_parle' }] },
  camp_ombre: { t: `Tu passes entre deux gardes occupés à se plaindre. La capitaine est à dix pas. La clef, à neuf.`, effet: { xp: 30 }, choix: [{ t: 'Couper la lanière', test: ['escamotage', 13], ok: 'camp_vol', ko: 'camp_pris' }, { t: 'Assommer les sentinelles d’abord', test: ['athletisme', 13], ok: 'camp_affaibli', ko: 'camp_pris' }, { t: 'Lui parler', va: 'camp_parle' }] },
  camp_ruse: { t: `« Encore un ? » On te tend une soupe froide. Personne ne regarde personne : ils ont trop froid pour être méfiants. On t’envoie te présenter à la capitaine.`, effet: { xp: 30 }, va: 'camp_parle' },
  camp_parle: { qui: 'rhaka', t: `« Toi, tu n’es pas {payé|payée|payé·e} », dit-elle sans lever les yeux de la carte. Capitaine Rhaka. Une cicatrice, deux épées, aucune illusion.

« Personne ne l’est, remarque. Depuis neuf jours, le baron ne descend plus de sa mine. Il parle à sa pierre. Et elle lui *répond*. »`, choix: [{ t: '« Ce n’est pas une pierre. C’est un œuf. »', si: e => e.d.verite, test: ['persuasion', 12], ok: 'camp_ralliee', ko: 'camp_doute' }, { t: '« Vos hommes gèlent. Rentrez chez vous. »', test: ['persuasion', 15], ok: 'camp_ralliee', ko: 'camp_doute' }, { t: '« Donnez-moi la clef, ou je la prends. »', test: ['intimidation', 15], ok: 'camp_ralliee', ko: 'camp_doute' }, { t: 'Racheter leur solde', prix: 60, va: 'camp_ralliee' }] },
  camp_doute: { qui: 'rhaka', t: `« Peut-être », dit-elle. « Mais j’ai signé. Et je n’ai que ça, ma signature. » Elle tire l’épée presque à regret. « Aux armes. »`, va: 'camp_combat' },
  camp_ralliee: { qui: 'rhaka', t: `Elle regarde le feu vert, ses hommes, la montagne. Longtemps.

« On m’a engagée pour garder une mine. Pas pour bercer une bête. » Elle détache la clef et te la lance. « Corbeaux ! On plie ! »

Il y a un silence. Puis quelqu’un, quelque part, se met à applaudir avec des moufles.`, effet: { drap: { campFini: 1, clef: 1, rhakaPart: 1 }, objet: 'clef', xp: 130, journal: 'La capitaine Rhaka a levé le camp et laissé la clef de Grisacier.', chro: 'Les Corbeaux étaient partis sans un mort, ce qui ne leur était jamais arrivé.' }, choix: [] },
  camp_vol: { t: `Un coup de lame, un souffle, et la clef est dans ta main. Tu recules. La planche tourne. Tu es dehors.

Derrière toi, la capitaine tâte sa ceinture. Un juron monte, long, imagé. Le camp se vide à ta recherche, dans la mauvaise direction.`, effet: { drap: { campFini: 1, clef: 1 }, objet: 'clef', xp: 120, journal: 'La clef de Grisacier a changé de ceinture.', chro: 'On n’avait jamais su qui avait volé la clef. On avait ta silhouette.' }, choix: [] },
  camp_affaibli: { t: `Deux sentinelles s’endorment contre la palissade, avec ton aide. La troisième tourne la tête. Il faudra faire vite.`, effet: { xp: 25 }, combat: { ennemis: ['corbeau', 'corbeau_arc', 'capitaine'], gagne: 'camp_fin', surprise: 1 } },
  camp_pris: { t: `Une main se pose sur ton épaule. Elle porte un gant noir. « Tiens, tiens. »`, va: 'camp_combat' },
  camp_combat: { t: `La cloche du camp sonne. Des épées sortent des couvertures.`, combat: { ennemis: ['corbeau', 'corbeau', 'corbeau_arc', 'capitaine'], gagne: 'camp_fin' } },
  camp_fin: { t: `Rhaka pose un genou à terre. « Bien », dit-elle, comme on note un devoir. Elle te tend la clef avant de fermer les yeux. Les autres ont déjà jeté leurs manteaux noirs dans la boue.`, effet: { drap: { campFini: 1, clef: 1 }, objet: 'clef', or: 40, journal: 'La clef de Grisacier est à toi. La route des mines est ouverte.' }, choix: [] },
  cage: { qui: 'colin', t: e => `Un grand garçon est assis dans la cage, les genoux contre le menton. « Je ne vous connais pas », dit-il très vite. « Je ne connais personne. »`, choix: [{ t: '« L’oie s’appelait Marguerite. »', si: e => e.d.marguerite, va: 'colin_libre' }, { t: '« Ta mère demande si tu as froid. »', va: 'colin_libre' }, { t: 'Forcer la serrure sans un mot', test: ['escamotage', 11], ok: 'colin_libre', ko: 'colin_force' }] },
  colin_force: { t: `La serrure résiste. Le garçon, lui, ne résiste plus. « Elle est pas fermée », avoue-t-il. « J’ai juste… nulle part où aller. »`, va: 'colin_libre' },
  colin_libre: { qui: 'colin', t: `Son visage se défait. « Je me suis enfui quand j’ai entendu la pierre pleurer. Ils m’ont rattrapé. »

Il sort en se cognant à la porte. « Il y a une galerie, derrière les rois de pierre. Le baron l’ignore, moi j’y dormais. Si ça tourne mal… sortez par là. »`, effet: { drap: { colinLibre: 1, galerie: 1 }, xp: 60, quetefin: 'colin', objet: 'cape', journal: 'Colin est libre. Il rentre au Dernier Tison. Une galerie s’ouvre derrière les statues des rois nains.', chro: 'Colin était rentré. Sa mère avait crié une heure, puis fait des crêpes.' }, choix: [] },
  plans: { t: e => e.d.plans ? `Des lignes, des chiffres, un corbeau dessiné dans la marge par quelqu’un qui s’ennuyait.` : `Une carte des mines, annotée d’une écriture élégante et de plus en plus grande. *Elle me reconnaît. Elle me RECONNAÎT.*`, choix: [{ t: 'Étudier les notes', si: e => !e.d.plans, test: ['investigation', 11], ok: 'plans_ok', ko: 'plans_ko' }] },
  plans_ok: { t: `Le rituel tient à trois choses : le chant, le feu, la couronne. Que l’une manque, et le petit n’obéira pas. Dans la marge : *Le Gardien ne combat pas ce qui rend.*`, effet: { drap: { plans: 1, rendre: 1 }, xp: 20, journal: 'Notes de Corvane : « Le Gardien ne combat pas ce qui rend. »' }, choix: [] },
  plans_ko: { t: `L’écriture tourne en rond, au sens propre. Tu renonces avant d’avoir le mal de mer.`, effet: { drap: 'plans' }, choix: [] },
  tente: { t: e => e.d.tente ? `Un lit de camp, une chaise, l’odeur d’un parfum cher.` : `La tente du baron. Douze portraits de lui-même, et un coffre.`, choix: [{ t: 'Ouvrir le coffre', si: e => !e.d.tente, test: ['escamotage', 13], ok: 'tente_ok', ko: 'tente_ko' }] },
  tente_ok: { t: `Un anneau à tête de sanglier, soixante pièces, un parchemin qui crépite.`, effet: { objet: ['anneau', 'parchemin'], or: 60, xp: 15, drap: 'tente' }, choix: [] },
  tente_ko: { t: `Le coffre crache une aiguille. Tu craches un mot. Le coffre finit par céder, à coups de portrait.`, effet: { pv: '1d8', objet: 'anneau', or: 40, drap: 'tente' }, choix: [] },

  /* ---- mines */
  mines: { t: `La clef tourne avec un soupir de trois siècles. Derrière, il fait *chaud*. Tu avais oublié. Tes doigts te font mal, de bonheur.

La forge de Grisacier s’ouvre comme une cathédrale. De la lave en guise de douves. Au centre, sur un socle, une masse rouge palpite dans ses griffes de fer. Entre elle et toi, une statue tourne la tête.`, va: 'golem' },
  golem: { qui: 'golem', t: `La voix vient de partout, comme celle d’un moulin.

« **QUI VIENT POUR PRENDRE NE PASSE PAS.** »

Les poings se ferment. Du gravier tombe. Il attend une réponse. Il a tout son temps.`, choix: [{ t: '« Je viens la rendre. »', si: e => e.d.rendre || e.d.verite, va: 'golem_rend' }, { t: 'Lui parler en nain, comme une petite-fille', si: e => e.equipe.includes('brunehaut') || e.heros.race === 'nain', va: 'golem_nain' }, { t: 'Lire les runes de son torse', test: ['arcanes', 14], ok: 'golem_rend', ko: 'golem_combat' }, { t: '« Écarte-toi. »', va: 'golem_combat' }] },
  golem_rend: { qui: 'golem', t: `Un long silence de pierre. Puis, très lentement, le Gardien s’agenouille. De la poussière coule de ses yeux, et ce n’est peut-être que de la poussière.

« **ENFIN.** »`, effet: { drap: 'golem', xp: 150, niveau: 4, repos: 'court', chro: 'Le Gardien s’était agenouillé : on venait rendre.' }, va: 'corvane_arrive' },
  golem_nain: { qui: 'golem', t: `Les mots sont vieux, un peu rouillés. Il est question de foyer, de porte, d’un ragoût. Le Gardien écoute. Il penche la tête, comme un chien qui reconnaît un pas.

« **LE RAGOÛT A BRÛLÉ** », dit-il enfin. Et il s’écarte.`, effet: { drap: 'golem', xp: 150, niveau: 4, repos: 'court', chro: 'Le Gardien avait présenté ses excuses pour le ragoût.' }, va: 'corvane_arrive' },
  golem_combat: { t: `Le Gardien fait un pas. Un seul. Le sol le ressent. Des kobolds dégringolent des piliers en criant des encouragements, sans qu’on sache à qui.`, combat: { ennemis: ['golem', 'kobold', 'kobold'], gagne: 'golem_mort', places: { ennemis: [[5, 3], [3, 4], [7, 4]] } } },
  golem_mort: { t: `Il tombe en morceaux, dans l’ordre inverse de sa construction. Le dernier bloc porte une rune, usée par des mains d’enfants : *Veille.*

Tu reprends ton souffle. Quelqu’un, plus haut, applaudit lentement.`, effet: { drap: 'golem', niveau: 4, repos: 'court', objet: 'grandepotion' }, va: 'corvane_arrive' },
  corvane_arrive: { t: `Un homme descend l’escalier de la forge, une main sur la rampe, comme au bal. Il porte une armure noire, un sourire, et une couronne éteinte.

À chacun de ses pas, l’œuf bat plus vite.`, effet: { drap: 'corvaneVu' }, va: 'corvane' },
  corvane: { qui: 'corvane', t: `« Pile à l’heure. J’adore qu’on m’ouvre les portes. » Le baron Corvane s’incline. « Sais-tu ce que c’est, être le descendant d’un voleur ? On vous méprise à voix basse. Alors j’ai décidé qu’on aurait *peur* à voix haute. »

Il effleure la coquille. « Cette nuit, un dragon naîtra en m’appelant Père. Reste. Il m’en faudra un autre pour témoigner. »`, choix: [{ t: '« Il est déjà le fils de quelqu’un. »', si: e => e.d.verite, test: ['persuasion', 16], ok: 'corvane_doute', ko: 'corvane_combat' }, { t: 'Lui lire le billet d’Aldric', si: e => e.d.billet, va: 'corvane_billet' }, { t: 'Voler la couronne d’un geste', classe: ['roublard', 'moine', 'barde'], test: ['escamotage', 15], ok: 'corvane_vole', ko: 'corvane_combat' }, { t: '« Pose cette couronne. »', va: 'corvane_combat' }, { t: '« Et moi, qu’est-ce que j’y gagne ? »', va: 'corvane_offre' }] },
  corvane_offre: { qui: 'corvane', t: `Le sourire s’élargit d’un cran. « Une vallée. Je n’en ai besoin que d’une. Tu prendras celle-ci, avec ses gens, ses dettes et son froid. Il te suffit de ranger ton arme, et de regarder ailleurs. »`, choix: [{ t: 'Ranger ton arme', va: 'corvane_pacte' }, { t: '« Non. »', va: 'corvane_combat' }] },
  corvane_pacte: { t: `Tu ranges ton arme. C’est un tout petit bruit.

Le chant commence. La coquille se fend. Ce qui en sort est humide, minuscule, et cherche des yeux quelqu’un qui n’est pas là. Puis la couronne s’allume, et il cesse de chercher.`, fin: 'corbeau' },
  corvane_billet: { t: `*« Ma sœur, je la rendrai demain. »* Tu lis la date. Puis la suivante. Puis la suivante. Tu continues.

Au bout d’un moment, tu ne regardes plus le papier. Le baron non plus ne sourit plus.

« Quarante ans ? » dit-il. « Tous les jours ? »`, choix: [{ t: '« Toi, tu peux le faire aujourd’hui. »', test: ['persuasion', 12], ok: 'corvane_doute', ko: 'corvane_combat' }] },
  corvane_doute: { qui: 'corvane', t: `Il porte la main à la couronne. L’ôte. La regarde comme on regarde une main qui a frappé.

« On m’a élevé avec cette histoire. On avait oublié de me dire la fin. »

Derrière lui, ses servants, qui n’ont rien suivi, lèvent leurs sceptres.`, effet: { drap: 'corvanePaix', xp: 90, chro: 'Le baron Corvane avait ôté la couronne lui-même.' }, combat: { ennemis: ['cultiste', 'cultiste', 'cultiste'], gagne: 'corvane_fin' } },
  corvane_vole: { t: `Trois pas, une main, et la couronne est dans la tienne. Elle est chaude. Elle te connaît déjà. Le baron touche ses cheveux, et pour la première fois, il a l’air de quelqu’un.

« Rends-la-moi », dit-il. « *S’il te plaît.* » Puis il hurle.`, effet: { drap: 'sansCouronne', xp: 40 }, combat: { ennemis: ['corvane'], gagne: 'corvane_fin' } },
  corvane_combat: { t: `« Dommage. Tu avais une bonne tête de témoin. » Il met la couronne. Elle s’allume, et ses yeux aussi.`, combat: { ennemis: ['corvane', 'cultiste', 'cultiste'], gagne: 'corvane_fin' } },
  corvane_fin: { t: e => (e.d.corvanePaix ? `Corvane s’est assis sur les marches, tête nue. « Allez-y », dit-il. « Je tiens la porte. C’est un début. »` : `Le baron tombe à genoux devant le socle. La couronne roule, s’arrête contre ta botte. « Elle m’aurait aimé », dit-il, étonné. Puis plus rien.`) + `

L’œuf est là. Il te vient à la poitrine. La coquille est chaude comme un front d’enfant, et dedans, quelqu’un frappe. *Toc. Toc.*

La couronne, à tes pieds, murmure ton nom.`, effet: { drap: 'corvaneFini', quetefin: 'mines' }, choix: [{ t: 'Prendre l’œuf dans ton manteau, et la couronne aussi', va: 'prend_deux' }, { t: 'Prendre l’œuf. Jeter la couronne dans la lave', va: 'prend_oeuf' }] },
  prend_deux: { t: `Tu enveloppes l’œuf dans ton manteau. Trois siècles plus tôt, quelqu’un a fait exactement ce geste.

La couronne, dans ton sac, ne pèse rien. C’est ce qui t’inquiète.`, effet: { objet: ['oeuf', 'couronne'], drap: 'oeuf', quete: ['oeuf', 'Porter l’œuf au Nid de Vhaëra, par le Col du Croc.'], journal: 'J’ai l’œuf. J’ai aussi la couronne. Elle murmure.', chro: 'Tu avais gardé la couronne.' }, choix: [] },
  prend_oeuf: { t: `La couronne tourne sur elle-même, s’enfonce, et pousse un cri d’homme. Aldric, peut-être. Il avait eu quarante ans pour le faire.

Tu enveloppes l’œuf dans ton manteau. Aussitôt, il se calme.`, effet: { objet: 'oeuf', drap: { oeuf: 1, couronneDetruite: 1 }, xp: 40, quete: ['oeuf', 'Porter l’œuf au Nid de Vhaëra, par le Col du Croc.'], journal: 'La couronne d’Aldric a fondu dans la forge. L’œuf est contre moi. Il écoute.', chro: 'La couronne d’Aldric avait fondu avec un cri.' }, choix: [] },
  socle: { t: e => e.d.oeuf ? `Quatre griffes de fer, vides. Sur le socle, l’empreinte noire d’une chaleur de trois siècles.` : `L’œuf bat.`, choix: [{ t: 'Affronter Corvane', si: e => !e.d.corvaneFini, va: 'corvane_arrive' }, { t: 'Prendre l’œuf', si: e => e.d.corvaneFini && !e.d.oeuf, va: 'corvane_fin' }] },
  wagonnet: { t: e => e.d.wagon ? `Du charbon, et la satisfaction du travail bien fait.` : `Un wagonnet de minerai, abandonné la nuit où les nains sont partis. Une tenaille est encore posée dessus.`, choix: [{ t: 'Reforger ton arme à la flamme de l’œuf', si: e => !e.d.wagon, test: ['athletisme', 13], ok: 'wagon_ok', ko: 'wagon_ko' }, { t: 'Laisser faire Brunehaut', si: e => !e.d.wagon && e.equipe.includes('brunehaut'), va: 'wagon_ok' }] },
  wagon_ok: { t: `Trois coups, une trempe, une rune. L’arme sort de l’eau en chantant une note que tu sens dans les dents.`, effet: { objet: 'arme2', xp: 30, drap: 'wagon' }, choix: [] },
  wagon_ko: { t: `Tu te brûles les sourcils. Dans la cendre, tu trouves tout de même de l’or fondu, et une forme de respect pour les forgerons.`, effet: { or: 50, pv: '1d6', drap: 'wagon' }, choix: [] },
  statues: { t: e => e.d.statues ? `Les rois ne disent rien de plus. Ils ont déjà beaucoup parlé, pour des rois.` : `Deux rois nains tiennent une forge miniature. L’un regarde l’œuf. L’autre regarde ses propres mains.`, choix: [{ t: 'Chercher la galerie de Colin', si: e => e.d.galerie && !e.d.statues, va: 'statues_ok' }, { t: 'Tâter la pierre', si: e => !e.d.galerie && !e.d.statues, test: ['perception', 14], ok: 'statues_ok', ko: 'statues_ko' }] },
  statues_ok: { t: `Une dalle pivote. Une niche, un lit de paille, un bouclier d’apparat trop bien fait pour n’être qu’un ornement. Quelqu’un y a gravé, au clou : *COLIN DORT ICI*.`, effet: { objet: ['bouclier1', 'grandepotion'], xp: 20, drap: 'statues' }, choix: [] },
  statues_ko: { t: `De la pierre. Très bien taillée, très fermée.`, effet: { drap: 'statues' }, choix: [] },

  /* ---- col */
  col: { t: `Au-dessus des nuages, la neige efface les pas à mesure que tu les fais. L’œuf, contre toi, est la seule chaleur à dix lieues.

Tu n’es pas {seul|seule|seul·e} à l’avoir remarqué. Des yeux pâles s’allument entre les rochers, un par un.`, choix: [{ t: 'Se dresser et tenir leur regard', test: ['dressage', 15], ok: 'loups_paix', ko: 'loups_combat' }, { t: 'Leur montrer l’œuf', test: ['nature', 13], ok: 'loups_oeuf', ko: 'loups_combat' }, { t: 'Former le cercle', va: 'loups_combat' }] },
  loups_combat: { t: `La meute descend sans un bruit. Les deux plus grands soufflent du givre.`, combat: { ennemis: ['loup_blanc', 'loup_blanc', 'loup', 'loup', 'loup'], gagne: 'loups_fin' } },
  loups_paix: { t: `La louve de tête s’assied. Tu ne baisses pas les yeux, elle non plus. Au bout d’un temps qui ne se mesure pas, elle bâille.

C’est réglé. Ils vous escortent jusqu’au bivouac, de loin, en faisant semblant d’aller par là.`, effet: { xp: 160, drap: 'loups', chro: 'Des loups t’avaient fait escorte.' }, choix: [] },
  loups_oeuf: { t: `Tu ouvres le manteau. La lueur rouge tombe sur la neige. *Toc. Toc.*

Les loups s’approchent, un à un, et posent leur museau contre la coquille. Puis ils se couchent en rond autour de toi, dos au vent. Il y a des choses que toutes les bêtes savent.`, effet: { xp: 170, drap: { loups: 1, meute: 1 }, chro: 'Toute une meute avait monté la garde autour d’un œuf.' }, choix: [] },
  loups_fin: { t: `La neige est rouge, puis blanche à nouveau. Elle va vite, ici. Un louveteau, plus haut, vous regarde. Il ne vous oubliera pas.`, effet: { drap: 'loups' }, choix: [] },
  autelcol: { t: e => e.d.autelcol ? `La dragonne de pierre veille. Une plume de neige s’est posée entre ses ailes.` : `Un autel ancien, une dragonne de pierre, les ailes ouvertes. Pas menaçantes. *Ouvertes.* Devant elle, un creux de la taille d’un œuf.`, choix: [{ t: 'Y poser l’œuf un instant', si: e => !e.d.autelcol, va: 'autelcol_ok' }] },
  autelcol_ok: { t: `Il s’ajuste au creux comme une main dans une main. Sous tes pieds, très loin, quelque chose s’arrête de respirer. Puis recommence, plus vite.

Elle sait que tu viens. Elle sait avec quoi.`, effet: { drap: { autelcol: 1, prevenue: 1 }, xp: 30, journal: 'J’ai posé l’œuf sur l’autel du Croc. Vhaëra sait que j’arrive.' }, choix: [] },
  bivouac: { t: e => e.d.bivouac ? `Le feu est vert et sans chaleur, mais il est à vous.` : `La dernière halte. Le sentier du nid monte derrière l’autel, taillé pour des pas plus grands que les tiens.

L’œuf est posé près du feu vert. Pour la première fois depuis douze jours, une flamme orange hésite au bout d’une branche.`, choix: [{ t: 'Parler à l’œuf', si: e => !e.d.parleOeuf, va: 'bivouac_oeuf' }, { t: 'Parler avec tes compagnons', si: e => !e.d.parleComp && e.equipe.length, va: 'bivouac_comp' }, { t: 'Écouter la couronne', si: e => e.heros.sac.couronne && !e.d.parleCour, va: 'bivouac_cour' }, { t: 'Dormir. Demain, le Croc', va: 'bivouac_nuit' }] },
  bivouac_oeuf: { t: `Tu te sens ridicule trois secondes. Puis tu racontes la soupe froide, le troll, les cloches, le chemin. À chaque pause, il frappe un coup. *Continue.*

Tu finis par t’endormir au milieu d’une phrase. C’est lui qui frappe, longtemps, doucement, pour veiller.`, effet: { drap: 'parleOeuf', xp: 30, chro: 'Tu avais raconté toute l’histoire à un œuf, et il avait redemandé le troll.' }, retour: 'bivouac' },
  bivouac_comp: { t: e => [e.equipe.includes('kestrel') && `« Ma moyenne s’améliore », dit Kestrel. C’est la plus longue déclaration d’amitié de sa vie.`, e.equipe.includes('brunehaut') && `« J’ai vu ma chambre », dit Brunehaut. « Elle était petite. » Elle renifle. « Parfaite. »`, e.equipe.includes('odile') && `Odile a posé sa masse. « La voix me disait *rends-la-lui*. Je croyais que Dieu parlait. C’était une femme en colère. » Elle sourit. « Je ne suis pas sûre que ce soit différent. »`].filter(Boolean).join('\n\n'), effet: { drap: 'parleComp', xp: 20 }, retour: 'bivouac' },
  bivouac_cour: { t: `Tu la sors du sac. Elle est tiède. *Elle te tuera*, dit-elle, *la mère. Elles tuent toujours. Mets-moi. Une seule fois. Il t’aimera, lui. Tu seras {bon|bonne|bon·ne}, toi.*

Le pire, c’est qu’elle a l’air d’y croire.`, choix: [{ t: 'La jeter dans le vide', va: 'cour_jete' }, { t: 'La remettre dans le sac', va: 'cour_garde' }] },
  cour_jete: { t: `Elle brille, un point, puis moins qu’un point. Le silence, après, est énorme et propre.`, effet: { retire: 'couronne', drap: { couronneDetruite: 1, parleCour: 1 }, xp: 30, chro: 'Tu avais jeté la couronne du haut du col.' }, retour: 'bivouac' },
  cour_garde: { t: `*Sage décision*, dit la couronne.`, effet: { drap: 'parleCour' }, retour: 'bivouac' },
  bivouac_nuit: { t: `Tu rêves d’une aile qui se referme sur toi, sans poids. Au réveil, la neige a fondu en cercle parfait autour du camp.

Le chemin du Nid est ouvert.`, effet: { repos: 'long', drap: 'bivouac', niveau: 5 }, choix: [] },

  /* ---- antre */
  antre: { t: `Au cœur du Croc, le ciel est rouge et la pierre est chaude. Trois siècles de trésors se sont changés en gravier sous les pas de quelqu’un qui tournait en rond.

Ce que tu prenais pour la paroi ouvre un œil.`, va: 'vhaera' },
  vhaera: { qui: 'vhaera', t: e => `Vhaëra se déplie. Il y en a encore, et encore. Sa tête descend à hauteur de la tienne. Son souffle sent l’orage et le fer.

« **ENCORE UN MANTEAU** », dit-elle. « **LE DERNIER RIAIT.** »

${e.d.prevenue ? 'Elle ne regarde pas ton arme. Elle regarde ce que tu tiens. Elle le regardait déjà avant que tu entres.' : 'Ses yeux vont de ton arme à ta poitrine, et le monde retient son souffle.'}`, choix: [{ t: 'Poser l’œuf entre vous et reculer', va: 'rend' }, { t: '« Trois cents ans, c’est trop long pour des excuses. Je t’ai apporté mieux. »', test: ['persuasion', 14], ok: 'rend_voix', ko: 'rend' }, { t: 'Négocier : l’œuf contre la chaleur de la vallée', va: 'marche' }, { t: 'Mettre la couronne', si: e => e.heros.sac.couronne, va: 'couronne' }, { t: 'La combattre', va: 'combat_v' }] },
  rend: { t: `Tu poses l’œuf sur la pierre chaude. Tu recules, les mains ouvertes. C’est la chose la plus courageuse que tu aies faite, et personne ne te menace.

Vhaëra ne bouge pas. Sa gorge s’allume. Trois siècles de colère cherchent une sortie, et tu es la seule porte.`, choix: [{ t: 'Verser la sève d’argent', si: e => e.heros.sac.seve, va: 'apaise_seve' }, { t: 'Montrer la larme d’Ysolde', si: e => e.heros.sac.larme || e.heros.bijou === 'larme', va: 'apaise_larme' }, { t: 'Ne pas fuir', test: ['intuition', 15], ok: 'eclosion', ko: 'colere' }, { t: 'Fredonner la berceuse de l’abbaye', si: e => e.d.recueil, va: 'apaise_chant' }] },
  apaise_seve: { t: `La goutte tombe sur sa patte. Elle s’étale comme un anneau d’argent dans l’eau, monte le long des écailles, passe sur le cœur. La lueur, dans sa gorge, vacille.

« **LA VIEILLE DES RACINES** », dit-elle. « **ELLE EST TOUJOURS LÀ, ELLE.** »`, effet: { retire: 'seve' }, va: 'eclosion' },
  apaise_larme: { t: `La larme luit dans ta paume. Vhaëra la reconnaît avant de la voir.

« **QUELQU’UN A PLEURÉ POUR LUI.** » Un silence. « **PARMI VOUS.** »

La lueur, dans sa gorge, s’éteint d’un coup, comme on repose une arme.`, va: 'eclosion' },
  apaise_chant: { t: `Tu n’as que l’air, pas les paroles. Ça suffit. Dans la coquille, on frappe la mesure. La dragonne ferme les yeux. Elle connaît la chanson : on la lui avait volée aussi.`, va: 'eclosion' },
  rend_voix: { qui: 'vhaera', t: `Un grondement. Il te faut un instant pour comprendre que c’est un rire, et qu’il n’a pas servi depuis longtemps.

« **POSE-LE. DOUCEMENT.** »`, effet: { drap: 'respect', xp: 40 }, va: 'eclosion' },
  colere: { t: `Tu tiens bon. Ce n’est pas toi qui flanches, c’est elle. Trois cents ans sortent d’un coup.`, choix: [{ t: 'Se défendre sans la tuer', va: 'combat_colere' }] },
  combat_colere: { t: `« **TU TIENS DEBOUT ?** » rugit-elle. « **ON VERRA.** »`, combat: { ennemis: ['vhaera'], gagne: 'colere_fin', places: { ennemis: [[6, 3]], heros: [[6, 8], [4, 7], [8, 7]] } } },
  colere_fin: { t: `Elle vacille, une patte à terre. Tu baisses ton arme. Dans le silence, un bruit minuscule.

*Toc. Toc. Crac.*

Vous tournez la tête ensemble.`, va: 'eclosion' },
  eclosion: { t: `Une fêlure court sur la coquille. Puis deux. Un museau apparaît, coiffé d’un éclat rouge comme d’un chapeau. Il éternue. Une étincelle orange tombe sur la pierre.

*Orange.*

Le petit regarde Vhaëra. Puis toi. Puis Vhaëra. Il fait trois pas, tombe, et décide que c’était voulu.`, effet: { drap: 'eclos' }, choix: [{ t: 'S’en aller sur la pointe des pieds', va: 'fin_aube' }, { t: '« Et la vallée ? Ils ont froid, en bas. »', va: 'fin_vallee' }, { t: '« Je peux rester, si tu veux. Pour lui raconter la suite. »', si: e => e.d.parleOeuf || e.d.respect, va: 'fin_voix' }] },
  fin_vallee: { qui: 'vhaera', t: `« **TROIS SIÈCLES, ILS SE SONT CHAUFFÉS À LUI.** » Elle regarde le petit mâchouiller ta botte. « **ILS NE SAVAIENT PAS.** » Ce n’est pas tout à fait une question.

« **DIS-LEUR.** » Elle souffle sur une pierre, longuement, et la pousse vers toi du bout de la griffe. La pierre est chaude. Elle le restera.`, effet: { drap: 'pierreChaude', chro: 'Une pierre avait remplacé l’œuf dans la forge. Donnée, cette fois.' }, va: 'fin_aube' },
  fin_aube: { t: `Tu redescends. À mi-pente, l’air change d’odeur. Au loin, une cheminée fume, blanche. Puis dix. Puis toutes.`, fin: 'aube' },
  fin_voix: { qui: 'vhaera', t: `Elle réfléchit le temps d’un nuage. Le petit s’est endormi sur tes pieds.

« **IL Y A TOUJOURS EU UNE VOIX, AU CROC, ENTRE EUX ET MOI. AVANT LES ROIS.** » Une aile s’abaisse, immense, et fait de l’ombre. « **RESTE.** »`, fin: 'voix' },
  marche: { qui: 'vhaera', t: `Le museau se rapproche. Très près. « **TU TIENS MON ENFANT, ET TU MARCHANDES.** »

Quelque part, un collier d’or fond et goutte.`, choix: [{ t: '« Non. Je demande. »', test: ['persuasion', 15], ok: 'rend_voix', ko: 'colere' }, { t: 'Lui tendre l’œuf d’abord', va: 'rend' }, { t: 'Serrer l’œuf plus fort', va: 'combat_v' }] },
  couronne: { t: `Tu la poses sur ton front. Elle est exactement à ta taille. Elle l’a toujours été.

Vhaëra s’arrête au milieu d’un pas. Dans ses yeux, quelque chose lutte, puis s’assied. L’œuf éclot dans tes bras, sans bruit. Le petit te regarde, toi, seulement toi.

*Alors*, dit la couronne avec ta voix, *que veux-tu ?*`, choix: [{ t: '« Que tout le monde ait chaud. »', va: 'fin_couronne' }, { t: 'L’arracher', test: ['intuition', 14], ok: 'couronne_ote', ko: 'fin_couronne' }] },
  couronne_ote: { t: `Elle s’accroche. Elle emporte un peu de peau, et beaucoup d’avenir. Tu la jettes aux pieds de la dragonne, qui pose dessus une griffe. *Clic.*

« **AUCUN ROI N’A JAMAIS FAIT ÇA** », dit Vhaëra.`, effet: { retire: 'couronne', drap: { respect: 1, couronneDetruite: 1 }, xp: 60, chro: 'Tu avais porté la couronne le temps d’un battement de cœur, puis tu l’avais rendue au néant.' }, va: 'eclosion' },
  fin_couronne: { t: `Ils auront chaud. Tu y veilleras. Tu veilleras à tout.`, fin: 'couronne' },
  combat_v: { t: `Tu poses l’œuf derrière toi. Elle a compris avant que ta main ne touche ton arme.

« **ALORS COMME LUI** », dit Vhaëra, et le ciel s’allume.`, combat: { ennemis: ['vhaera'], gagne: 'v_vaincue', places: { ennemis: [[6, 3]], heros: [[6, 8], [4, 7], [8, 7]] } } },
  v_vaincue: { t: `Elle s’affaisse comme une montagne qui s’assied. Ses yeux ne te cherchent pas. Ils cherchent derrière toi.

*Toc. Toc.*

« **IL… A… CHAUD ?** »`, choix: [{ t: 'Lui apporter l’œuf', va: 'v_epargne' }, { t: 'L’achever', va: 'fin_orpheline' }] },
  v_epargne: { t: `Tu portes l’œuf jusqu’à elle, et tu t’assieds contre son flanc, parce que tes jambes ne tiennent plus non plus. Vous attendez ensemble. Ce n’est pas la paix. C’est mieux que rien, et ça commence par *crac*.`, effet: { chro: 'Tu l’avais vaincue, puis tu t’étais assis contre elle.' }, va: 'eclosion' },
  fin_orpheline: { t: `C’est fait. Le silence est immense, et il n’est pas fier.

La coquille se fend.`, fin: 'orpheline' },

  /* ---- événements de route */
  v_marchand: { t: `Un colporteur a perdu une roue. Son âne a perdu patience. « Je vous échangerais bien un coup de main contre… un coup de main ? »`, choix: [{ t: 'Remettre la roue', test: ['athletisme', 11], ok: 'v_marchand_ok', ko: 'v_marchand_ko' }, { t: 'Calmer l’âne', test: ['dressage', 10], ok: 'v_marchand_ok', ko: 'v_marchand_ko' }, { t: 'Continuer ta route', va: null }] },
  v_marchand_ok: { t: `La roue tourne, l’âne aussi, dans le bon sens. Le colporteur te glisse une potion et un clin d’œil. L’âne, rien.`, effet: { objet: 'potion', xp: 15 }, choix: [] },
  v_marchand_ko: { t: `La roue s’échappe et dévale la pente, joyeuse, libre. Le colporteur la regarde partir. « Elle a toujours eu ça en elle. »`, effet: { xp: 5 }, choix: [] },
  v_renard: { t: `Un renard blanc est assis au milieu du chemin. Il a dans la gueule une bourse qui n’est pas à lui. Il attend de voir si tu es drôle.`, choix: [{ t: 'Lui faire une révérence', test: ['representation', 11], ok: 'v_renard_ok', ko: 'v_renard_ko' }, { t: 'Le suivre dans les fourrés', test: ['survie', 12], ok: 'v_renard_ok', ko: 'v_renard_ko' }, { t: 'Passer ton chemin', va: null }] },
  v_renard_ok: { t: `Le renard pose la bourse, s’incline à son tour, et disparaît comme une phrase qu’on n’a pas finie.`, effet: { or: 28, xp: 15 }, choix: [] },
  v_renard_ko: { t: `Le renard soupire. Tu ne savais pas qu’ils le faisaient. Il repart avec la bourse, et avec ton gant gauche.`, choix: [] },
  v_enfant: { t: `Une petite fille est assise sur une borne, un bocal vide sur les genoux. « Elles sont parties, mes lucioles. Elles disent que quelqu’un les appelle. »`, choix: [{ t: 'Lui raconter pourquoi', test: ['persuasion', 10], ok: 'v_enfant_ok', ko: 'v_enfant_ok' }, { t: 'En rattraper une pour elle', test: ['acrobaties', 12], ok: 'v_enfant_ok', ko: 'v_enfant_ko' }] },
  v_enfant_ok: { t: `Elle t’écoute, le menton sur le bocal. « Alors faut les laisser partir », conclut-elle, et elle te donne le bocal. « Pour la route. Il reste un peu de lumière au fond. »`, effet: { soin: 8, xp: 20, chro: 'Une petite fille t’avait prêté un bocal de lumière.' }, choix: [] },
  v_enfant_ko: { t: `Tu tombes dans une haie. Elle rit tellement qu’elle en oublie ses lucioles. C’était peut-être ça, la solution.`, effet: { pv: '1d4', xp: 15 }, choix: [] },
  v_feu: { t: `Un feu de camp abandonné, vert et froid. Autour, des empreintes de quatre voyageurs. Elles arrivent. Elles ne repartent pas.`, choix: [{ t: 'Chercher ce qui s’est passé', test: ['survie', 13], ok: 'v_feu_ok', ko: 'v_feu_ko' }, { t: 'Enterrer leurs affaires', test: ['religion', 9], ok: 'v_feu_prie', ko: 'v_feu_prie' }] },
  v_feu_ok: { t: `Ils sont repartis par les branches. Des gens prudents. L’un d’eux a oublié son sac.`, effet: { or: 18, objet: 'huile', xp: 15 }, choix: [] },
  v_feu_ko: { t: `Tu suis une piste, qui en suit une autre, qui te ramène au feu. Tu y as mis une heure et les deux genoux.`, effet: { xp: 5 }, choix: [] },
  v_feu_prie: { t: `Tu creuses. La terre est dure. En partant, tu as l’impression que le feu, derrière toi, est un peu moins vert.`, effet: { soin: 6, xp: 15 }, choix: [] },
  v_corbeaux: { t: `Deux manteaux noirs te barrent la route. Le plus jeune claque des dents. « La b-bourse ou la v-vie. Ou une écharpe. »`, choix: [{ t: 'Donner une écharpe et 5 pièces', prix: 5, va: 'v_corbeaux_paix' }, { t: '« Rentrez chez vous. »', test: ['intimidation', 12], ok: 'v_corbeaux_paix', ko: 'v_corbeaux_combat' }, { t: 'Se battre', va: 'v_corbeaux_combat' }], si: e => !e.d.campFini },
  v_corbeaux_paix: { t: `Ils se regardent. Le jeune ôte sa broche et te la donne. « Elle est en argent. Moi je suis en laine, maintenant. »`, effet: { or: 25, xp: 30 }, choix: [] },
  v_corbeaux_combat: { t: `« D-désolé », dit-il en tirant son épée.`, combat: { ennemis: ['corbeau', 'corbeau_arc'], gagne: 'v_corbeaux_fin' } },
  v_corbeaux_fin: { t: `Le jeune court encore. L’écharpe est restée, accrochée à une branche.`, effet: { or: 22 }, choix: [] },
  v_pluie: { t: `Il pleut de la cendre tiède. Trois minutes, pas davantage. Vers le nord, la montagne vient de tousser.`, choix: [{ t: 'Tendre les mains', va: 'v_pluie2' }] },
  v_pluie2: { t: `Dans ta paume, un flocon gris reste rouge en son centre. Il bat deux fois. Tu refermes les doigts avec précaution, comme sur une bête.`, effet: { soin: 10, xp: 15 }, choix: [] },
  v_source: { t: `Une source fume au bord du chemin, vraiment chaude. Une pancarte prévient : *PROPRIÉTÉ DES FÉES. SOYEZ POLIS.*`, choix: [{ t: 'Demander la permission, puis se baigner', va: 'v_source_ok' }, { t: 'Se baigner sans demander', va: 'v_source_ko' }] },
  v_source_ok: { t: `« Merci de demander », dit une voix d’eau, « personne ne demande. » Tu ressors {neuf|neuve|neuf·ve}, tes vêtements secs et pliés.`, effet: { repos: 'court', soin: 99 }, choix: [] },
  v_source_ko: { t: `L’eau devient glacée au pire moment. Tes vêtements sont en haut d’un pin. Pliés, tout de même.`, effet: { pv: '1d6' }, choix: [] },
};

/* ------------------------------------------------------------------ fins */
const FINS = {
  aube: { nom: 'L’aube orange', ton: 'chaud', t: e => `Au Dernier Tison, on a mis des bûches dans l’âtre sans y croire. Elles ont pris d’un coup. Orange. Quelqu’un a crié, puis tout le monde. Une soupe a bouilli, pour rien, pour le bruit.

${e.d.pierreChaude ? 'Dans la forge de Grisacier, une pierre a pris la place de l’œuf. Donnée, pas volée. Dagna dit que l’acier en sort plus doux.' : 'Les feux de Valombre ne descendent plus de personne. Chacun allume le sien. On s’aperçoit que c’était possible.'}

Certains soirs d’hiver, deux ombres passent au-dessus de la vallée, une immense et une qui n’arrive pas à suivre. Les enfants leur font signe. La petite répond en éternuant.` },
  voix: { nom: 'La Voix du Croc', ton: 'chaud', t: e => `On a construit une cabane près du col, avec une porte à ta taille et une autre, bien plus grande, qui n’est jamais fermée.

Tu traduis les colères et les excuses. Tu descends au marché le mardi. On te demande des nouvelles du petit : il a brûlé la grange, il est désolé, il a grandi de deux mètres.

Le soir, il pose sa tête sur tes genoux et il frappe la pierre du bout de la griffe. *Toc. Toc.* Alors tu reprends l’histoire où tu l’avais laissée.` },
  couronne: { nom: 'Le règne tiède', ton: 'froid', t: e => `Il fait bon à Valombre. Toujours, partout, exactement pareil. Personne n’a plus jamais froid. Personne n’a plus jamais rien demandé.

Tu es {bon|bonne|bon·ne}. La couronne le répète chaque matin avec ta voix, et tout le monde acquiesce, au même instant.

Dans la forge, un jeune dragon attend tes ordres. La nuit, quand tu dors, il frappe contre le sol. Deux coups. Personne n’est censé entendre.` },
  orpheline: { nom: 'L’enfant des cendres', ton: 'froid', t: e => `On t’a fait une statue. Elle ne te ressemble pas : elle a l’air sûre d’elle.

Les feux sont revenus, ce soir-là, puis ils ont faibli. Le petit n’a pas la chaleur d’une mère, et il pleure en étincelles. Tu l’as gardé. Qui d’autre ?

Il te suit partout. Il est maladroit, il est tendre, il grandit. Un jour, il te demandera où elle est. Tu répètes la phrase, la nuit, et tu n’as pas encore trouvé comment elle commence.` },
  corbeau: { nom: 'Le témoin', ton: 'froid', t: e => `Corvane a tenu parole. Tu as eu ta vallée, ses gens, ses dettes et son froid.

Le dragon a grandi vite. Il va où on lui dit, il brûle ce qu’on lui montre. Il ne regarde jamais personne, sauf toi, parfois, comme on relit une lettre sans comprendre.

Au Dernier Tison, on sert toujours la soupe avec des glaçons. Quand tu entres, on se tait. La chambre du haut est prise. Elle sera toujours prise.` },
};

/** Le but du moment, affiché en permanence. */
const objectif = e => { const d = e.d; return d.fini ? 'La vallée est libre. Tobren a d’autres contes.' : !d.prologue ? '' : !d.recrue ? 'Choisis ton compagnon de route : Kestrel ou Brunehaut.' : !d.depart ? 'Sors sur la place de Valombre.' : !d.herault ? 'Écoute le bailli, puis prends la route de la forêt.' : !d.embuscade ? 'Prends la route de la forêt, au nord.' : !d.foretFinie ? 'Une lueur respire dans le grand chêne. Approche.' : !d.pontPasse ? 'Franchis le Pont aux Corneilles.' : !d.clef ? d.verite ? 'La clef des mines est au camp des Corbeaux.' : 'La vérité dort à l’abbaye noyée. La clef des mines, au camp des Corbeaux.' : !d.corvaneFini ? 'Ouvre les mines de Grisacier.' : !d.oeuf ? 'Prends l’œuf sur le socle.' : !d.loups ? 'Porte l’œuf jusqu’au Col du Croc.' : !d.bivouac ? 'Repose-toi au bivouac avant le Nid.' : 'Monte au Nid de Vhaëra.'; };

/* Deux boutiques, une seule source de prix : OBJETS. */
const BOUTIQUES = { forge: { nom: 'La forge de Dagna', qui: 'dagna', l: ['arme1', 'bouclier1', 'huile'] }, herbes: { nom: 'L’étal de Pim', qui: 'pim', l: ['potion', 'grandepotion', 'baies', 'parchemin', 'amulette', 'luciole'] } };

if (typeof module !== 'undefined') Object.assign(globalThis, { objectif, GENS, CARTE, SCENES, NOEUDS, FINS, VOYAGES, BOUTIQUES, ENTREES, ouvert });
