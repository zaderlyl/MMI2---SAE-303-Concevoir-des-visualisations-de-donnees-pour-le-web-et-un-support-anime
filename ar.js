// Mode AR : lit le pack de l'API, crée une ancre par tracker, puis démarre la caméra

const scene = document.querySelector('a-scene');
const statut = document.querySelector('#statut');
const panneau = document.querySelector('#panneau');

// Réglages de l'île, en largeurs de tracker (le repère d'une ancre MindAR : largeur du tracker = 1)
const ILE_ECHELLE = 0.35; // l'île fait 2 unités de large dans Blender : 0,35 la ramène à 0,7 tracker
// Hauteur de l'herbe au-dessus du bois. Le rocher descend à 1,45 × 0,35 ≈ 0,5 sous l'herbe :
// sous 0,5, le bas du rocher plonge dans le bois et le masque le cache.
const ILE_HAUTEUR = 0.3;
const OMBRE_TAILLE = 0.9;
// ar.html?simulation : sans caméra, pour régler l'affichage sur ordinateur (voir simulerNotreTracker)
const SIMULATION = new URLSearchParams(location.search).has('simulation');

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

    if (SIMULATION) {
        simulerNotreTracker(pack);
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
    return ancre;
}

const points = new Map(); // slug du tracker -> l'entité d'où partent les branches de l'arbre

// Ce qui s'affiche sur un tracker en 3D : l'île sur le nôtre, rien de visible sur les autres.
// Aucun texte en 3D : la police d'A-Frame est floue et sans accents, tout le texte est en HTML (ar-arbre.js).
function creerContenu(cible) {
    const notre = cible.tracker.slug === MON_TRACKER;
    // Un point invisible où s'accroche l'arbre des mesures : au-dessus de l'île, ou au centre du tracker
    const point = document.createElement('a-entity');
    point.setAttribute('position', '0 0 ' + (notre ? ILE_HAUTEUR + 0.15 : 0));
    points.set(cible.tracker.slug, point);

    if (!notre) return [point];
    return [point, creerMasque(), creerOmbre(), creerIle()];
}

// Un plan invisible juste sous la surface du tracker : il ne dessine aucune couleur (la vidéo reste visible),
// mais il cache tout ce qui passe dessous. Le rocher de l'île semble alors sortir du bois, comme d'un trou.
function creerMasque() {
    const masque = document.createElement('a-plane');
    // Plus large que le tracker : vu de biais, le rocher plongé dans le bois dépasse de son cadre
    masque.setAttribute('width', 4);
    masque.setAttribute('height', 4);
    // 1 cm sous la surface, pour ne pas cacher l'image du tracker en simulation
    masque.setAttribute('position', '0 0 -0.01');
    masque.addEventListener('loaded', () => {
        const maillage = masque.getObject3D('mesh');
        maillage.material.colorWrite = false; // n'écrit que la profondeur
        maillage.renderOrder = -1; // dessiné avant l'île, pour que cette profondeur soit déjà là
    });
    return masque;
}

// Une ombre douce au pied de l'île : un dégradé radial du noir au transparent, dessiné dans un canvas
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
    ombre.setAttribute('position', '0 0 0.002'); // juste au-dessus du bois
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

// L'île, posée sur notre tracker seulement
function creerIle() {
    const ile = document.createElement('a-entity');
    ile.setAttribute('gltf-model', 'assets/low-poly/ile-web.glb');
    // Le modèle a son haut en +Y ; on le couche pour qu'il sorte du bois (+Z)
    ile.setAttribute('rotation', '90 0 0');
    ile.setAttribute('scale', [ILE_ECHELLE, ILE_ECHELLE, ILE_ECHELLE].join(' '));
    ile.setAttribute('position', '0 0 ' + ILE_HAUTEUR);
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
    for (const objet of plantes) {
        poserSurSaBase(objet); // pivot au pied : elle penche et grandit depuis le sol
        equiperPlante(objet);
        objet.visible = false; // affichée seulement si un plant de l'API lui correspond
        originaux.set(objet.name, objet);
    }

    ileChargee = true;
    lancerAnimation();
    if (visible) {
        statut.textContent = MESSAGE_TOUCHER;
        if (plantsVisibles) placerPlantes(plantsVisibles);
        if (arbreDeplie()) remplirArbreDe(); // les branches peuvent maintenant partir des plantes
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

// Chaque plant prend l'objet de son espèce (même règle que le dashboard, classeEspece dans commun.js),
// avec la teinte, l'inclinaison et les gouttes de son état. La nappe suit l'humidité de la sonde.
function placerPlantes(plants) {
    if (!ileChargee || visible.tracker.slug !== MON_TRACKER) return; // l'île n'est que sur notre tracker
    const reference = plantDeReference(plants); // la sonde est commune, comme sur le dashboard
    const humidite = reference ? trouverMesure(reference, 'soil_moisture') : null;
    reglerNappe(nappe, humidite ? humidite.v : null);
    const temperature = reference ? trouverMesure(reference, 'soil_temperature') : null;
    reglerGivre(givre, temperature ? temperature.v : null);
    for (const objet of [...originaux.values(), ...copies.values()]) objet.visible = false;
    objetsParCode = new Map();
    const exemplairesPris = new Map(); // nom de l'objet -> nombre de plants qui l'utilisent déjà
    for (const plant of plants) {
        const nom = classeEspece(plant);
        if (!originaux.has(nom)) continue; // espèce sans modèle 3D : sa branche partira du centre
        const rang = exemplairesPris.get(nom) || 0;
        exemplairesPris.set(nom, rang + 1);
        // Le 1er plant prend "ciste", le 2e "ciste-2" si Lilian l'a modélisé, sinon une copie
        const objet = rang === 0 ? originaux.get(nom) : originaux.get(nom + '-' + (rang + 1)) || copieDe(nom, rang);
        const etat = etatDuPlant(plant);
        objet.visible = true;
        colorerPlante(objet, etat, PALETTE);
        objet.userData.inclinaisonVoulue = etat === 'dry' ? INCLINAISON_SECHE : 0;
        objet.userData.gouttes.visible = etat === 'wet';
        objetsParCode.set(plant.code, objet);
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
    };
    const [x, z] = EMPLACEMENTS_COPIES[copies.size % EMPLACEMENTS_COPIES.length];
    copie.position.set(x, hauteurDuSol(x, z), z);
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
    const plants = await lirePlants(cible.plants);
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

// Une vibration courte quand notre île apparaît : dehors, on sait que c'est détecté sans regarder.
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
    }
    if (!visible && cible.tracker.slug === MON_TRACKER) vibrer();
    visible = cible;
    lancerAnimation();
    viseur.hidden = true;
    const ileAttendue = cible.tracker.slug === MON_TRACKER && !ileChargee;
    statut.textContent = ileAttendue ? 'Chargement de l\'île…' : MESSAGE_TOUCHER;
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

// ar.html?simulation : pas de caméra (donc pas besoin de HTTPS). Notre tracker est posé, fixe,
// devant l'objectif, comme si MindAR venait de le trouver : on règle l'île et le panneau sur ordinateur.
function simulerNotreTracker(pack) {
    const cible = pack.targets.find((c) => c.tracker.slug === MON_TRACKER);
    // Le même repère qu'une ancre MindAR (largeur du tracker = 1), un peu incliné comme vu en le visant
    const support = document.createElement('a-entity');
    support.setAttribute('position', '0 0.3 -2.2');
    support.setAttribute('rotation', '-35 0 0');
    // L'image du tracker sous l'île, pour juger sa taille et sa place sur le bois
    const image = document.createElement('a-image');
    image.setAttribute('src', cible.tracker.active_version.image.file_url);
    support.append(image, ...creerContenu(cible));
    scene.append(support);

    document.body.classList.add('simulation');
    trackerTrouve(cible);
}

demarrerAR().catch((erreur) => {
    console.error(erreur);
    statut.textContent = 'Impossible de charger le mode AR. Vérifiez la connexion.';
});
