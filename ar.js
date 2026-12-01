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

// L'île de Lilian, posée sur notre tracker seulement
function creerIle() {
    const ile = document.createElement('a-entity');
    ile.setAttribute('gltf-model', 'assets/low-poly/ile-web.glb');
    // Le modèle a son haut en +Y ; on le couche pour qu'il sorte du bois (+Z)
    ile.setAttribute('rotation', '90 0 0');
    ile.setAttribute('scale', [ILE_ECHELLE, ILE_ECHELLE, ILE_ECHELLE].join(' '));
    ile.setAttribute('position', '0 0 ' + ILE_HAUTEUR);

    // Le GLB n'a pas de normales (voir assets/low-poly/README.md) : sans elles, l'île est noire
    ile.addEventListener('model-loaded', (evenement) => {
        evenement.detail.model.traverse((objet) => {
            if (objet.isMesh) calculerNormalesPlates(objet);
        });
    });
    return ile;
}

// ---------- Les mesures du tracker visé : l'arbre, puis la carte d'une plante ----------

const MESSAGE_VISER = 'Visez un tracker du jardin';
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

function titreDe(cible) {
    return cible.tracker.slug === MON_TRACKER
        ? 'Notre massif'
        : cible.tracker.name + ' (' + cible.tracker.group + ')';
}

async function afficherPlants(cible) {
    try {
        const plants = await lirePlantsDuTracker(cible);
        // Pendant l'attente, on a pu viser un autre tracker : on n'écrase pas ses mesures
        if (visible !== cible) return;
        plantsVisibles = plants;
        lectureEchouee = false;
    } catch (erreur) {
        console.error(erreur);
        if (visible !== cible) return;
        lectureEchouee = true;
    }
    // L'arbre et la carte déjà ouverts prennent les nouvelles valeurs
    if (arbreDeplie()) remplirArbreDe(cible);
    if (planteOuverte) ouvrirCarte(planteOuverte);
}

// Le contenu de l'arbre : la phrase-bilan du massif dans la racine, puis une bulle par plante
function remplirArbreDe(cible) {
    let texte = composerVerdict(plantsVisibles || []);
    if (lectureEchouee) texte = 'Mesures indisponibles pour le moment';
    else if (!plantsVisibles) texte = 'Lecture des mesures…';
    const etat = plantsVisibles ? etatDuMassif(plantsVisibles) : 'unknown';
    remplirArbre(titreDe(cible), texte, etat, lectureEchouee ? [] : plantsVisibles || []);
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

function trackerTrouve(cible) {
    if (visible !== cible) {
        plantsVisibles = null;
        lectureEchouee = false;
    }
    visible = cible;
    statut.textContent = MESSAGE_TOUCHER;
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
}

// Un toucher fait avancer d'un pas : déplier l'arbre, ouvrir la carte d'une plante, puis tout refermer.
// On touche n'importe où, pas l'île elle-même : dehors, bras tendu, viser un petit objet 3D qui bouge est pénible.
document.addEventListener('click', (evenement) => {
    if (!visible) return;
    if (evenement.target.closest('.retour, #panneau')) return; // le lien de retour et la carte gardent leur rôle

    const noeud = evenement.target.closest('.noeud-plante');
    if (noeud) {
        if (noeud.dataset.code === planteOuverte) fermerCarte();
        else ouvrirCarte(noeud.dataset.code);
    } else if (planteOuverte) {
        fermerCarte();
    } else if (arbreDeplie()) {
        replierArbre();
        statut.hidden = false;
    } else {
        remplirArbreDe(visible);
        deplierArbre(points.get(visible.tracker.slug));
        statut.hidden = true;
    }
});

// Chaque minute, on met à jour le panneau du tracker visé (rien si on ne vise rien)
setInterval(() => {
    if (visible) afficherPlants(visible);
}, DELAI_RAFRAICHISSEMENT);

// ---------- Caméra : messages et sortie ----------

scene.addEventListener('arReady', () => {
    statut.textContent = MESSAGE_VISER;
});

scene.addEventListener('arError', () => {
    panneau.hidden = true;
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
