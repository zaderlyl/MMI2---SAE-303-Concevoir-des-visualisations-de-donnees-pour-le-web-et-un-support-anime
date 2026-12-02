// Mode AR : lit le pack de l'API, crée une ancre par tracker, puis démarre la caméra

const scene = document.querySelector('a-scene');
const statut = document.querySelector('#statut');
const panneau = document.querySelector('#panneau');

// Réglages de l'île, en largeurs de tracker (le repère d'une ancre MindAR : largeur du tracker = 1)
const ILE_ECHELLE = 0.35; // l'île fait 2 unités de large dans Blender : 0,35 la ramène à 0,7 tracker
// Le tracker est fixé droit sur son piquet : l'île tient debout devant lui, centrée.
// Le rocher descend à 1,45 × 0,35 ≈ 0,5 sous l'herbe : l'herbe à +0,25 centre l'île sur le tracker.
const ILE_Y = 0.25;
// Distance au panneau : l'île a 0,35 de rayon, 0,4 laisse un petit jour entre son dos et le bois
const ILE_Z = 0.4;
const OMBRE_TAILLE = 0.9;
// ar.html?simulation : sans caméra, pour régler l'affichage sur ordinateur (voir simulerTracker).
// ar.html?simulation=t04-sud-centre-est simule un autre tracker que le nôtre (format vérifié, sinon le nôtre).
const PARAMETRES = new URLSearchParams(location.search);
const SIMULATION = PARAMETRES.has('simulation');
const TRACKER_DE_SIMULATION = /^t\d{2}-[a-z-]+$/.test(PARAMETRES.get('simulation') || '')
    ? PARAMETRES.get('simulation')
    : MON_TRACKER;
// Les variantes de plantes de Lilian, listées par espèce (voir assets/low-poly/README.md)
const DOSSIER_MODELES = 'assets/low-poly/';
const FICHIER_VARIANTES = DOSSIER_MODELES + 'modeles.json';
const NOM_GENERIQUE = 'generique'; // la forme d'attente : le nom que classeEspece donne aux espèces inconnues
const TEINTES_GENERIQUE = ['#6f8f4e', '#86a45c', '#5a7841'];

// A-Frame initialise la scène après le chargement du script : on attend qu'elle soit prête
const scenePrete = new Promise((resoudre) => {
    if (scene.hasLoaded) resoudre();
    else scene.addEventListener('loaded', resoudre, { once: true });
});

async function demarrerAR() {
    // Le pack : un seul fichier .mind pour tous les trackers du jardin,
    // et la liste de ces trackers dans le même ordre (target_index 0, 1, 2…)
    const pack = await lireApi('/ar/packs/' + PACK);
    if (TRACKER_SIMULE) await remplacerParNotreTracker(pack);
    await scenePrete;
    // Une seule île pour tout le jardin : elle s'accroche au tracker vu (accrocherIle). maxTrack vaut 1,
    // un seul tracker est suivi à la fois : charger dix îles pèserait lourd sur un téléphone, pour rien.
    entiteIle = creerIle();
    scene.append(entiteIle);

    if (SIMULATION) {
        simulerTracker(pack);
        return;
    }

    for (const cible of pack.targets) {
        scene.append(creerAncre(cible));
    }

    const systeme = scene.systems['mindar-image-system'];
    systeme.imageTargetSrc = pack.mind.file_url;
    systeme.start();
    statut.textContent = 'Démarrage de la caméra…';
}

// Repère d'une ancre : origine au centre du tracker, largeur du tracker = 1, +Z sort du bois
function creerAncre(cible) {
    const ancre = document.createElement('a-entity');
    ancre.setAttribute('mindar-image-target', 'targetIndex: ' + cible.target_index);
    ancre.append(...creerContenu(cible));
    ancre.addEventListener('targetFound', () => trackerTrouve(cible));
    ancre.addEventListener('targetLost', () => trackerPerdu(cible));
    ancres.set(cible.tracker.slug, ancre);
    return ancre;
}

const points = new Map(); // slug du tracker -> l'entité d'où partent les branches de l'arbre
const ancres = new Map(); // slug du tracker -> l'entité qui suit ce tracker (ou le support de la simulation)

// Ce que chaque tracker porte en propre : l'ombre de l'île et le point d'où part l'arbre.
// L'île elle-même est unique et vient s'accrocher au tracker vu (accrocherIle).
// Aucun texte en 3D : la police d'A-Frame est floue et sans accents, tout le texte est en HTML (ar-arbre.js).
function creerContenu(cible) {
    // Un point invisible où s'accroche l'arbre des mesures, au-dessus de l'île
    const point = document.createElement('a-entity');
    point.setAttribute('position', [0, ILE_Y + 0.15, ILE_Z].join(' '));
    points.set(cible.tracker.slug, point);
    return [point, creerOmbre()];
}

// L'île passe sous le tracker vu : elle suit alors ses mouvements, et MindAR la cache avec lui quand il est perdu.
// On déplace l'objet three.js, pas l'élément HTML : A-Frame réinitialiserait l'entité (et rechargerait le modèle).
function accrocherIle(cible) {
    const support = ancres.get(cible.tracker.slug);
    if (!support || !entiteIle) return;
    support.object3D.add(entiteIle.object3D);
    // Par A-Frame et pas par object3D.visible : son composant "visible", initialisé plus tard, l'écraserait
    entiteIle.setAttribute('visible', true);
}

// Une ombre douce portée sur le panneau, derrière l'île : un dégradé radial du noir au transparent, dessiné dans un canvas
function creerOmbre() {
    const toile = document.createElement('canvas');
    toile.width = toile.height = 128;
    const contexte = toile.getContext('2d');
    const degrade = contexte.createRadialGradient(64, 64, 0, 64, 64, 64);
    degrade.addColorStop(0, 'rgba(0, 0, 0, 0.6)');
    degrade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    contexte.fillStyle = degrade;
    contexte.fillRect(0, 0, 128, 128);

    const ombre = document.createElement('a-plane');
    ombre.setAttribute('width', OMBRE_TAILLE);
    ombre.setAttribute('height', OMBRE_TAILLE);
    // Collée au bois, un peu sous l'île : comme si la lumière venait d'en haut, devant
    ombre.setAttribute('position', '0 -0.08 0.002');
    // depthWrite false : l'ombre transparente ne doit pas cacher le bas de l'île
    ombre.setAttribute('material', 'shader: flat; transparent: true; depthWrite: false');
    ombre.addEventListener('loaded', () => {
        const matiere = ombre.getObject3D('mesh').material;
        matiere.map = new THREE.CanvasTexture(toile);
        matiere.needsUpdate = true; // une texture ajoutée après coup oblige three.js à recompiler la matière
    });
    return ombre;
}

// Une carte de plante pour le panneau, à partir du modèle de ar.html
function creerCarte(plant, numero) {
    const carte = document.querySelector('#modele-carte').content.firstElementChild.cloneNode(true);
    remplirCartePlante(carte, plant, numero);
    return carte;
}

// ---------- L'île de Lilian et ses plantes ----------

let entiteIle = null; // l'entité A-Frame de l'île, unique, accrochée au tracker vu
let ileChargee = false; // le GLB pèse lourd en 4G : tant qu'il n'est pas là, on le dit
let sol = null; // l'objet "ile" du modèle : le sol où l'on pose la copie du deuxième Ciste
let nappe = null; // l'objet "nappe" du modèle : l'eau qui monte avec l'humidité (reglerNappe, commun.js)
let givre = null; // l'objet "givre" du modèle, affiché quand le sol est froid (reglerGivre, commun.js)
// Les teintes des états, lues dans style.css comme sur le dashboard (colorerPlante, commun.js)
const couleurCss = (nom) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(nom).trim());
const PALETTE = { sec: couleurCss('--dry'), humide: couleurCss('--wet') };
const originaux = new Map(); // nom de l'objet ("ciste"…) -> la plante du modèle
const copies = new Map(); // "ciste#1" -> la copie créée pour le deuxième Ciste
let objetsParCode = new Map(); // code du plant -> son objet 3D : l'arbre y accroche ses branches
const emplacements = []; // [x, z] des places de l'île : celles des plantes de Lilian, puis les places libres
let manifeste = {}; // classe de l'espèce -> fichiers .glb de ses variantes (modeles.json)
const chargements = new Set(); // les fichiers de variantes déjà demandés : une seule fois chacun

// L'île, cachée jusqu'au premier tracker vu (accrocherIle la rend visible)
function creerIle() {
    const ile = document.createElement('a-entity');
    ile.setAttribute('visible', false);
    ile.setAttribute('gltf-model', 'assets/low-poly/ile-web.glb');
    // Le modèle a son haut en +Y, comme le tracker droit : aucune rotation, l'île tient debout
    ile.setAttribute('scale', [ILE_ECHELLE, ILE_ECHELLE, ILE_ECHELLE].join(' '));
    ile.setAttribute('position', [0, ILE_Y, ILE_Z].join(' '));
    ile.addEventListener('model-loaded', (evenement) => preparerIle(evenement.detail.model));
    return ile;
}

// Même lecture du modèle que le dashboard (scene3d.js) : "ile" est le sol, "nappe" l'eau, le reste des plantes
function preparerIle(racine) {
    // Le GLB n'a pas de normales (voir assets/low-poly/README.md) : sans elles, l'île est noire
    racine.traverse((objet) => {
        if (objet.isMesh) calculerNormalesPlates(objet);
    });
    sol = racine.getObjectByName('ile');
    nappe = racine.getObjectByName('nappe') || null;
    givre = retirerDecors(racine).givre || null;
    const plantes = [];
    racine.traverse((objet) => {
        if (objet.isMesh && objet !== sol && objet !== nappe && !DECORS_ETAT.includes(objet.name)) plantes.push(objet);
    });
    plantes.forEach(preparerPlante);

    // Les places où poser un plant : celle de chaque plante de Lilian, puis les emplacements libres (commun.js)
    for (const objet of plantes) {
        objet.userData.placeModele = emplacements.length;
        emplacements.push([objet.position.x, objet.position.z]);
    }
    emplacements.push(...EMPLACEMENTS_COPIES);

    // La forme d'attente des espèces sans modèle, avec la matière des plantes de Lilian (couleurs par sommet)
    const generique = creerPlanteGenerique(plantes);
    sol.parent.add(generique);
    preparerPlante(generique);

    ileChargee = true;
    lancerAnimation();
    if (visible) {
        statut.textContent = MESSAGE_TOUCHER;
        if (plantsVisibles) placerPlantes(plantsVisibles);
        if (arbreDeplie()) remplirArbreDe(); // les branches peuvent maintenant partir des plantes
    }
}

// Une plante prête à servir, du modèle de l'île ou d'un fichier de variante : pied au sol, couleurs, gouttes
function preparerPlante(objet) {
    poserSurSaBase(objet); // pivot au pied : elle penche et grandit depuis le sol
    equiperPlante(objet);
    objet.visible = false; // affichée seulement si un plant de l'API lui correspond
    originaux.set(objet.name, objet);
}

// Un buisson à facettes, de la taille moyenne des plantes de l'île, en trois verts posés face par face.
// La même forme que sur le dashboard (scene3d.js), refaite ici avec le three.js d'A-Frame.
function creerPlanteGenerique(plantes) {
    const tailles = plantes.map((objet) => objet.geometry.boundingBox.getSize(new THREE.Vector3()));
    const moyenne = (axe) => tailles.length ? tailles.reduce((somme, taille) => somme + taille[axe], 0) / tailles.length : 0.3;
    const largeur = (moyenne('x') + moyenne('z')) / 2 * 0.7;
    const hauteur = moyenne('y') * 0.7;

    const geometrie = new THREE.IcosahedronGeometry(0.5, 0); // déjà « non indexée » : chaque face a ses sommets
    geometrie.scale(largeur, hauteur, largeur);
    geometrie.translate(0, hauteur / 2, 0);
    geometrie.computeVertexNormals(); // facettes plates : chaque face a ses propres sommets
    const couleurs = new Float32Array(geometrie.getAttribute('position').count * 3);
    const teintes = TEINTES_GENERIQUE.map((teinte) => new THREE.Color(teinte));
    for (let sommet = 0; sommet < couleurs.length / 3; sommet++) {
        teintes[Math.floor(sommet / 3) % teintes.length].toArray(couleurs, sommet * 3);
    }
    geometrie.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));

    const objet = new THREE.Mesh(geometrie, plantes.length ? plantes[0].material : new THREE.MeshStandardMaterial({ vertexColors: true }));
    objet.name = NOM_GENERIQUE;
    return objet;
}

// ---------- Les variantes de Lilian (un .glb par variante, listés dans modeles.json) ----------

// Lu une fois au démarrage. Absent ou illisible : pas de variante, la forme générique reste.
fetch(FICHIER_VARIANTES)
    .then((reponse) => (reponse.ok ? reponse.json() : {}))
    .then((lu) => {
        manifeste = lu;
        if (visible && plantsVisibles) placerPlantes(plantsVisibles); // le tracker déjà vu prend ses variantes
    })
    .catch((erreur) => console.warn('Pas de variantes de plantes :', erreur.message));

// Seulement les variantes des espèces du tracker vu, et une seule fois chacune
function chargerVariantes(plants) {
    for (const classe of new Set(plants.map(classeEspece))) {
        for (const fichier of manifeste[classe] || []) {
            if (chargements.has(fichier)) continue;
            chargements.add(fichier);
            chargerVariante(fichier);
        }
    }
}

// L'objet porte le nom complet du fichier ("ciste-2.glb") : l'île a déjà un objet "ciste-2"
async function chargerVariante(fichier) {
    try {
        const gltf = await new THREE.GLTFLoader().loadAsync(DOSSIER_MODELES + fichier);
        let objet = null;
        gltf.scene.traverse((enfant) => {
            if (!objet && enfant.isMesh) objet = enfant; // une plante par fichier
        });
        if (!objet) throw new Error('aucune forme dans le fichier');
        objet.name = fichier;
        sol.parent.add(objet); // à côté des plantes de l'île, dans le même repère
        calculerNormalesPlates(objet);
        preparerPlante(objet);
        if (visible && plantsVisibles) placerPlantes(plantsVisibles); // remplace la forme générique tout de suite
    } catch (erreur) {
        console.warn('Variante ' + fichier + ' illisible, la forme générique reste :', erreur.message);
    }
}

// Ce que le dashboard prépare aussi (scene3d.js) : les couleurs de Lilian à garder, et trois gouttes
function equiperPlante(objet) {
    // Le GLB allégé range ses couleurs en entiers (0 à 255…) : getX/getY/getZ les ramènent entre 0 et 1,
    // l'échelle qu'attend recolorer. Copier .array tel quel donnerait des plantes blanches.
    const couleurs = objet.geometry.getAttribute('color');
    const origine = new Float32Array(couleurs.count * 3);
    for (let i = 0; i < couleurs.count; i++) {
        origine[i * 3] = couleurs.getX(i);
        origine[i * 3 + 1] = couleurs.getY(i);
        origine[i * 3 + 2] = couleurs.getZ(i);
    }
    objet.userData.couleursOrigine = origine;
    const boite = objet.geometry.boundingBox; // calculée par poserSurSaBase, pivot au pied
    const largeur = boite.max.x - boite.min.x;
    const gouttes = new THREE.Group();
    const forme = new THREE.OctahedronGeometry(0.025);
    const matiere = new THREE.MeshBasicMaterial({ color: PALETTE.humide }); // un aplat de la couleur « trop humide »
    for (const decalage of [-0.6, 0, 0.6]) {
        const goutte = new THREE.Mesh(forme, matiere);
        goutte.position.x = decalage * largeur / 2;
        goutte.scale.y = 1.5; // une goutte étirée vers le bas plutôt qu'un diamant
        gouttes.add(goutte);
    }
    gouttes.visible = false;
    gouttes.name = 'gouttes';
    objet.add(gouttes);
    objet.userData.gouttes = gouttes;
    objet.userData.hauteur = boite.max.y;
    objet.userData.inclinaisonVoulue = 0;
}

// À chaque image : la plante sèche penche doucement, les gouttes tombent (même rythme que le dashboard).
// La boucle s'arrête quand aucun tracker n'est vu (rien à animer, la batterie compte) et repart au suivant.
let animationEnCours = false;

function lancerAnimation() {
    if (animationEnCours || !ileChargee) return;
    animationEnCours = true;
    requestAnimationFrame(animerPlantes);
}

function animerPlantes(maintenant) {
    if (!visible) {
        animationEnCours = false;
        return;
    }
    const mouvement = dureeAnimation() > 0; // 0 si le téléphone demande de réduire les animations
    for (const objet of objetsParCode.values()) {
        objet.rotation.z += (objet.userData.inclinaisonVoulue - objet.rotation.z) * (mouvement ? 0.05 : 1);
        if (objet.userData.gouttes.visible) faireTomberGouttes(objet, mouvement ? maintenant : 0);
    }
    requestAnimationFrame(animerPlantes);
}

// Cache toutes les plantes : entre deux trackers, l'île ne garde pas les plants du précédent
function masquerPlantes() {
    for (const objet of [...originaux.values(), ...copies.values()]) objet.visible = false;
    objetsParCode = new Map();
}

// Chaque plant du tracker vu prend sa forme (même règle que le dashboard, scene3d.js), avec la teinte,
// l'inclinaison et les gouttes de son état. La nappe suit l'humidité de la sonde.
function placerPlantes(plants) {
    if (!ileChargee || !visible) return;
    chargerVariantes(plants); // en tâche de fond : chaque variante arrivée replace les plantes
    const reference = plantDeReference(plants); // la sonde est commune, comme sur le dashboard
    const humidite = reference ? trouverMesure(reference, 'soil_moisture') : null;
    reglerNappe(nappe, humidite ? humidite.v : null);
    const temperature = reference ? trouverMesure(reference, 'soil_temperature') : null;
    reglerGivre(givre, temperature ? temperature.v : null);
    masquerPlantes();
    const deNotreZone = visible.tracker.slug === MON_TRACKER;
    const exemplairesPris = new Map(); // nom de l'objet -> nombre de plants qui l'utilisent déjà
    const associations = plants.map((plant) => {
        const { nom, varie } = formeDuPlant(plant, deNotreZone);
        const rang = exemplairesPris.get(nom) || 0;
        exemplairesPris.set(nom, rang + 1);
        return { plant, objet: exemplaire(nom, rang, varie) };
    });
    placerSurIle(associations.map(({ objet }) => objet));
    for (const { plant, objet } of associations) {
        if (objet.userData.sansPlace) continue; // sa branche de l'arbre partira du centre de l'île
        const etat = etatDuPlant(plant);
        objet.visible = true;
        colorerPlante(objet, etat, PALETTE);
        objet.userData.inclinaisonVoulue = etat === 'dry' ? INCLINAISON_SECHE : 0;
        objet.userData.gouttes.visible = etat === 'wet';
        objetsParCode.set(plant.code, objet);
    }
}

// La forme d'un plant : une variante tirée d'après son code (toujours la même), le modèle de l'espèce,
// ou la forme générique. Notre tracker (T10) garde les plantes de l'île, sans tirage.
function formeDuPlant(plant, deNotreZone) {
    const classe = classeEspece(plant);
    const choix = deNotreZone && originaux.has(classe) ? [classe] : variantesDisponibles(classe);
    if (choix.length > 1) return { nom: choix[empreinte(plant.code) % choix.length], varie: true };
    if (choix.length === 1) return { nom: choix[0], varie: false };
    return { nom: NOM_GENERIQUE, varie: false };
}

// Le modèle de l'île compte comme première variante, puis les fichiers déjà arrivés, dans l'ordre du manifeste
function variantesDisponibles(classe) {
    const fichiers = (manifeste[classe] || []).filter((fichier) => originaux.has(fichier));
    return originaux.has(classe) ? [classe, ...fichiers] : fichiers;
}

// Un nombre tiré du code du plant ("LOM-03") : le même à chaque visite, différent d'un plant à l'autre
function empreinte(code) {
    let resultat = 0;
    for (const lettre of code) resultat = (resultat * 31 + lettre.charCodeAt(0)) >>> 0;
    return resultat;
}

// Le 1er plant prend l'objet, le 2e "ciste-2" si l'île l'a, sinon une copie.
// Avec des variantes, "ciste-2" peut être tiré par un autre plant : on copie toujours.
function exemplaire(nom, rang, varie) {
    if (rang === 0) return originaux.get(nom);
    if (nom === NOM_GENERIQUE || varie) return copieDe(nom, rang);
    return originaux.get(nom + '-' + (rang + 1)) || copieDe(nom, rang);
}

// Une plante de l'île reste à sa place. Les copies, variantes et formes génériques prennent les places
// libres : celles des plantes absentes de ce tracker, puis les emplacements de commun.js.
// Sans place (plus de plants que de places), le plant est caché plutôt que posé n'importe où.
function placerSurIle(objets) {
    const occupees = new Set(objets.map((objet) => objet.userData.placeModele).filter((place) => place !== undefined));
    const libres = emplacements.filter((_, place) => !occupees.has(place));
    for (const objet of objets) {
        if (objet.userData.placeModele !== undefined) continue;
        const place = libres.shift();
        if (!place) {
            objet.userData.sansPlace = true;
            continue;
        }
        objet.userData.sansPlace = false;
        const [x, z] = place;
        objet.position.set(x, hauteurDuSol(x, z), z);
    }
}

function copieDe(nom, rang) {
    const cle = nom + '#' + rang;
    if (copies.has(cle)) return copies.get(cle);
    const original = originaux.get(nom);
    const copie = original.clone(); // les gouttes sont copiées aussi
    copie.geometry = original.geometry.clone(); // sa propre géométrie, pour avoir ses propres couleurs
    // clone() recopie userData par JSON : on le refait, avec les gouttes de la copie et sans l'état de l'original
    copie.userData = {
        couleursOrigine: original.userData.couleursOrigine,
        hauteur: original.userData.hauteur,
        gouttes: copie.getObjectByName('gouttes'),
        inclinaisonVoulue: 0,
        // pas de placeModele : placerSurIle lui donne une place libre
    };
    copie.scale.setScalar(ECHELLE_COPIE);
    copie.rotation.y = 1.3 + copies.size; // tournée : on ne voit pas tout de suite que c'est la même plante
    original.parent.add(copie);
    copies.set(cle, copie);
    return copie;
}

// La hauteur de l'herbe en (x, z), dans le repère des plantes. On lâche un rayon vertical sur une copie
// du sol hors de la scène : sa position dans le monde ne compte pas, et quand MindAR a perdu le tracker,
// l'ancre est écrasée à zéro (on ne pourrait pas calculer dans le monde).
function hauteurDuSol(x, z) {
    sol.updateMatrix();
    const versLeSol = sol.matrix.clone().invert(); // du repère des plantes vers celui du sol
    const haut = new THREE.Vector3(x, 5, z).applyMatrix4(versLeSol);
    const bas = new THREE.Vector3(x, -5, z).applyMatrix4(versLeSol);
    const rayon = new THREE.Raycaster(haut, bas.sub(haut).normalize());
    const impact = rayon.intersectObject(new THREE.Mesh(sol.geometry, sol.material), false)[0];
    return impact ? impact.point.applyMatrix4(sol.matrix).y : 0;
}

// ---------- Les mesures du tracker visé : l'arbre, puis la carte d'une plante ----------

const MESSAGE_VISER = 'Cadrez un tracker du jardin';
const viseur = document.querySelector('#viseur');
const MESSAGE_TOUCHER = 'Touchez l\'écran pour voir les mesures';

let visible = null; // le tracker affiché en ce moment, ou null
let plantsVisibles = null; // ses plants, une fois lus à l'API
let lectureEchouee = false; // la dernière lecture de ses plants a échoué
let planteOuverte = null; // le code du plant dont la carte est ouverte, ou null
const memoire = new Map(); // slug du tracker -> { plants, date } : la dernière lecture de l'API

// Les plants d'un tracker, relus à l'API au plus une fois par minute
async function lirePlantsDuTracker(cible) {
    const slug = cible.tracker.slug;
    const deja = memoire.get(slug);
    // 1 s de marge : le minuteur tombe à peine plus d'une minute après la lecture précédente
    if (deja && Date.now() - deja.date < DELAI_RAFRAICHISSEMENT - 1000) return deja.plants;

    const date = Date.now(); // la date de la demande, pas de la réponse
    // Une requête par sonde plutôt qu'une par plant : l'API limite à 120 requêtes par minute pour tout le réseau
    const plants = await lirePlantsParSonde(cible.plants);
    memoire.set(slug, { plants, date });
    return plants;
}

async function afficherPlants(cible) {
    try {
        const plants = await lirePlantsDuTracker(cible);
        // Pendant l'attente, on a pu viser un autre tracker : on n'écrase pas ses mesures
        if (visible !== cible) return;
        plantsVisibles = plants;
        lectureEchouee = false;
        placerPlantes(plants);
    } catch (erreur) {
        console.error(erreur);
        if (visible !== cible) return;
        lectureEchouee = true;
    }
    // L'arbre et la carte déjà ouverts prennent les nouvelles valeurs
    if (arbreDeplie()) remplirArbreDe();
    if (planteOuverte) ouvrirCarte(planteOuverte);
}

// Le contenu de l'arbre : une bulle par plante, ou un message tant qu'il n'y a rien à montrer
function remplirArbreDe() {
    let message = null;
    if (lectureEchouee) message = 'Mesures indisponibles pour le moment';
    else if (!plantsVisibles) message = 'Lecture des mesures…';
    else if (plantsVisibles.length === 0) message = 'Aucun plant rattaché à ce tracker';
    remplirArbre(plantsVisibles || [], message, objetsParCode);
    marquerNoeudChoisi();
}

// La carte détaillée d'une plante, sous l'arbre
function ouvrirCarte(code) {
    const rang = (plantsVisibles || []).findIndex((plant) => plant.code === code);
    if (rang === -1) return fermerCarte(); // le plant n'est plus dans la dernière lecture
    planteOuverte = code;
    panneau.replaceChildren(creerCarte(plantsVisibles[rang], rang + 1));
    panneau.hidden = false;
    marquerNoeudChoisi();
}

function fermerCarte() {
    planteOuverte = null;
    panneau.hidden = true;
    marquerNoeudChoisi();
}

// La bulle de la plante ouverte garde un contour, pour qu'on sache de qui parle la carte
function marquerNoeudChoisi() {
    for (const noeud of document.querySelectorAll('.noeud-plante')) {
        noeud.classList.toggle('choisi', noeud.dataset.code === planteOuverte);
    }
}

// Une vibration courte quand l'île apparaît sur un tracker : dehors, on sait que c'est détecté sans regarder.
// Au plus une toutes les 3 s : un cadrage qui tremble perd et retrouve le tracker, il ne doit pas bourdonner.
// navigator.vibrate n'existe pas sur iPhone. Chrome le bloque tant qu'on n'a pas touché la page, avec une erreur
// dans la console : avant ce premier toucher, on ne l'appelle pas.
const ECART_VIBRATIONS = 3000; // en ms
let derniereVibration = 0;

function vibrer() {
    if (!navigator.vibrate || Date.now() - derniereVibration < ECART_VIBRATIONS) return;
    // userActivation manque aux vieux navigateurs : on essaie alors quand même
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    derniereVibration = Date.now();
    navigator.vibrate(40);
}

function trackerTrouve(cible) {
    if (visible !== cible) {
        plantsVisibles = null;
        lectureEchouee = false;
        masquerPlantes(); // l'île arrive vide sur ce tracker, puis prend ses plants dès qu'ils sont lus
    }
    if (!visible) vibrer();
    visible = cible;
    accrocherIle(cible);
    lancerAnimation();
    viseur.hidden = true;
    statut.textContent = ileChargee ? MESSAGE_TOUCHER : 'Chargement de l\'île…';
    statut.hidden = false;
    afficherPlants(cible);
}

function trackerPerdu(cible) {
    if (visible !== cible) return; // un autre tracker a déjà pris la place
    visible = null;
    replierArbre();
    fermerCarte();
    statut.textContent = MESSAGE_VISER;
    statut.hidden = false;
    viseur.hidden = false;
}

// Un toucher fait avancer d'un pas : déplier l'arbre, ouvrir la carte d'une plante, puis tout refermer.
// On touche n'importe où, pas l'île elle-même : dehors, bras tendu, viser un petit objet 3D qui bouge est pénible.
document.addEventListener('click', (evenement) => {
    if (!visible) return;
    if (evenement.target.closest('.retour, #panneau')) return; // le lien de retour et la carte gardent leur rôle

    const noeud = evenement.target.closest('.noeud-plante');
    const touchee = noeud ? null : planteSous(evenement);
    if (noeud) {
        if (noeud.dataset.code === planteOuverte) fermerCarte();
        else ouvrirCarte(noeud.dataset.code);
    } else if (touchee) {
        // Une plante touchée sur l'île : l'arbre se déplie s'il ne l'est pas, et sa carte s'ouvre d'un coup
        if (!arbreDeplie()) ouvrirArbre();
        if (touchee === planteOuverte) fermerCarte();
        else ouvrirCarte(touchee);
    } else if (planteOuverte) {
        fermerCarte();
    } else if (arbreDeplie()) {
        replierArbre();
        statut.hidden = false;
    } else {
        ouvrirArbre();
    }
});

// Déplie l'arbre du tracker visé ; l'indication du bas se cache, l'arbre prend la place
function ouvrirArbre() {
    remplirArbreDe();
    deplierArbre(points.get(visible.tracker.slug));
    statut.hidden = true;
}

// Le code de la plante dont le milieu, à l'écran, est le plus près du doigt (à moins de RAYON_TOUCHER), ou null.
// Plutôt qu'un rayon 3D sur le modèle : les plantes sont petites en AR, une tolérance en pixels pardonne au doigt.
const RAYON_TOUCHER = 40; // en pixels
const milieu3D = new THREE.Vector3();

function planteSous(evenement) {
    const cadre = scene.canvas.getBoundingClientRect();
    let meilleure = null;
    let meilleureDistance = RAYON_TOUCHER;
    for (const [code, objet] of objetsParCode) {
        milieu3D.set(0, objet.userData.hauteur / 2, 0); // pivot au pied : le milieu est à mi-hauteur
        const point = versEcran(objet.localToWorld(milieu3D), cadre); // ar-arbre.js
        const distance = Math.hypot(point.x - evenement.clientX, point.y - evenement.clientY);
        if (distance < meilleureDistance) {
            meilleure = code;
            meilleureDistance = distance;
        }
    }
    return meilleure;
}

// Chaque minute, on met à jour le panneau du tracker visé (rien si on ne vise rien)
setInterval(() => {
    if (visible) afficherPlants(visible);
}, DELAI_RAFRAICHISSEMENT);

// ---------- Caméra : messages et sortie ----------

scene.addEventListener('arReady', () => {
    statut.textContent = MESSAGE_VISER;
    viseur.hidden = false;
});

scene.addEventListener('arError', () => {
    panneau.hidden = true;
    viseur.hidden = true;
    statut.hidden = false;
    statut.textContent = 'Caméra inaccessible : autorisez-la pour ce site (la page doit être en HTTPS).';
});

// En quittant la page (bouton retour du site ou du téléphone), on coupe la caméra
window.addEventListener('pagehide', () => {
    const systeme = scene.systems['mindar-image-system'];
    // stop() plante si la caméra n'a jamais démarré (refusée, ou départ avant qu'elle s'allume)
    if (systeme && systeme.video && systeme.video.srcObject) systeme.stop();
});

// Une page restaurée depuis le cache du navigateur (bouton précédent) a perdu sa caméra : on la recharge
window.addEventListener('pageshow', (evenement) => {
    if (evenement.persisted) location.reload();
});

// ---------- Développement : à retirer quand le vrai pack sera annoncé ----------

// Le marqueur TRACKER_SIMULE prend le nom et les plants de notre tracker. MindAR le reconnaît
// toujours par son image (même target_index), mais le reste du code le traite comme le nôtre.
// On garde son active_version : c'est son image que l'on vise, et le nôtre n'en a pas encore.
async function remplacerParNotreTracker(pack) {
    const cible = pack.targets.find((c) => c.tracker.slug === TRACKER_SIMULE);
    if (!cible) return;
    const notre = await lireApi('/ar/trackers/' + MON_TRACKER);
    cible.tracker = { ...notre, active_version: cible.tracker.active_version };
    cible.plants = notre.plants;
}

// ar.html?simulation : pas de caméra (donc pas besoin de HTTPS). Un tracker est posé, fixe,
// devant l'objectif, comme si MindAR venait de le trouver : on règle l'île et le panneau sur ordinateur.
// Le nôtre par défaut, un autre avec ar.html?simulation=t04-sud-centre-est.
function simulerTracker(pack) {
    const cible = pack.targets.find((c) => c.tracker.slug === TRACKER_DE_SIMULATION)
        || pack.targets.find((c) => c.tracker.slug === MON_TRACKER);
    // Le même repère qu'une ancre MindAR (largeur du tracker = 1), droit comme sur son piquet,
    // un peu tourné pour voir l'écart entre l'île et le panneau
    const support = document.createElement('a-entity');
    support.setAttribute('position', '0 0 -2.2');
    support.setAttribute('rotation', '0 -25 0');
    // L'image du tracker sous l'île, pour juger sa taille et sa place sur le bois
    const image = document.createElement('a-image');
    image.setAttribute('src', cible.tracker.active_version.image.file_url);
    support.append(image, ...creerContenu(cible));
    scene.append(support);
    ancres.set(cible.tracker.slug, support); // l'île viendra s'y accrocher, comme sur une vraie ancre

    document.body.classList.add('simulation');
    trackerTrouve(cible);
}

demarrerAR().catch((erreur) => {
    console.error(erreur);
    statut.textContent = 'Impossible de charger le mode AR. Vérifiez la connexion.';
});
