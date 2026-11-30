// Mode AR : lit le pack de l'API, crée une ancre par tracker, puis démarre la caméra

const scene = document.querySelector('a-scene');
const statut = document.querySelector('#statut');
const panneau = document.querySelector('#panneau');
// Les couleurs de la DA, lues dans style.css : un attribut A-Frame ne comprend pas var(--…)
const styles = getComputedStyle(document.documentElement);
const couleurDA = (nom) => styles.getPropertyValue(nom).trim();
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

// Ce qui s'affiche sur un tracker : l'île sur le nôtre, un bandeau avec son nom sur tous
function creerContenu(cible) {
    const notre = cible.tracker.slug === MON_TRACKER;

    const bandeau = document.createElement('a-plane');
    bandeau.setAttribute('width', 1);
    bandeau.setAttribute('height', 0.25);
    bandeau.setAttribute('position', '0 0.65 0');
    bandeau.setAttribute('opacity', 0.85);
    bandeau.setAttribute('color', notre ? couleurDA('--foret') : couleurDA('--fond'));

    const texte = document.createElement('a-text');
    texte.setAttribute('value', sansAccents(notre ? cible.tracker.name : cible.tracker.group));
    texte.setAttribute('align', 'center');
    texte.setAttribute('color', couleurDA('--texte'));
    texte.setAttribute('width', 0.95);
    texte.setAttribute('wrap-count', 30);
    texte.setAttribute('position', '0 0.65 0.01');

    return notre ? [creerIle(), bandeau, texte] : [bandeau, texte];
}

// La police 3D d'A-Frame ne connaît que l'ASCII : « Crète » s'afficherait « Crte »
function sansAccents(texte) {
    return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[–—]/g, '-');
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
    // 2 unités de large dans Blender, on la ramène à 0,7 fois la largeur du tracker
    ile.setAttribute('scale', '0.35 0.35 0.35');
    // Le rocher descend à 1,45 sous l'herbe : on avance l'île pour qu'il ne traverse pas le tracker
    ile.setAttribute('position', '0 0 0.5');

    // Le GLB n'a pas de normales (voir assets/low-poly/README.md) : sans elles, l'île est noire
    ile.addEventListener('model-loaded', (evenement) => {
        evenement.detail.model.traverse((objet) => {
            if (objet.isMesh) calculerNormalesPlates(objet);
        });
    });
    return ile;
}

// ---------- Le panneau : les plants du tracker visé ----------

let visible = null; // le tracker affiché en ce moment, ou null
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

function creerTitre(cible) {
    const titre = document.createElement('h2');
    titre.textContent = cible.tracker.slug === MON_TRACKER
        ? 'Notre massif'
        : cible.tracker.name + ' (' + cible.tracker.group + ')';
    return titre;
}

async function afficherPlants(cible) {
    try {
        const plants = await lirePlantsDuTracker(cible);
        // Pendant l'attente, on a pu viser un autre tracker : on n'écrase pas son panneau
        if (visible !== cible) return;
        const cartes = plants.map((plant, i) => creerCarte(plant, i + 1));
        panneau.replaceChildren(creerTitre(cible), ...cartes);
    } catch (erreur) {
        console.error(erreur);
        if (visible !== cible) return;
        const message = document.createElement('p');
        message.textContent = 'Mesures indisponibles pour le moment.';
        panneau.replaceChildren(creerTitre(cible), message);
    }
}

function trackerTrouve(cible) {
    visible = cible;
    statut.hidden = true;
    const attente = document.createElement('p');
    attente.textContent = 'Lecture des mesures…';
    panneau.replaceChildren(creerTitre(cible), attente);
    panneau.hidden = false;
    afficherPlants(cible);
}

function trackerPerdu(cible) {
    if (visible !== cible) return; // un autre tracker a déjà pris la place
    visible = null;
    panneau.hidden = true;
    statut.hidden = false;
}

// Chaque minute, on met à jour le panneau du tracker visé (rien si on ne vise rien)
setInterval(() => {
    if (visible) afficherPlants(visible);
}, DELAI_RAFRAICHISSEMENT);

// ---------- Caméra : messages et sortie ----------

scene.addEventListener('arReady', () => {
    statut.textContent = 'Visez un tracker du jardin';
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
