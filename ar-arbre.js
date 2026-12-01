// L'arbre des mesures du mode AR : au toucher, des branches partent de l'île vers une bulle par plante.
// C'est du HTML posé par-dessus la caméra (texte net, polices de la DA), pas de la 3D :
// à chaque image, on projette sur l'écran le point 3D où il s'accroche, et les bulles se placent autour.

const arbre = document.querySelector('#arbre');
const branches = arbre.querySelector('.branches'); // le <svg> des traits
const noeuds = arbre.querySelector('.noeuds');
const SVG = 'http://www.w3.org/2000/svg';

// Distance des bulles au point d'accroche, en fraction du plus petit côté de l'écran
const ECART_BRANCHES = 0.4;
// Entre 0 et 1 : la part du chemin que l'arbre fait vers sa nouvelle position à chaque image.
// 1 colle exactement à MindAR ; plus bas, on amortit le petit tremblement qui reste.
const LISSAGE = 0.35;
const MARGE_ECRAN = 8; // en pixels : une bulle ne sort jamais de l'écran

// La plante dont la carte est ouverte se soulève et grandit, pour qu'on la retrouve sur l'île
const GROSSISSEMENT_CHOISIE = 0.25; // + 25 %
const ELEVATION_CHOISIE = 0.08; // en unités du modèle (l'île en fait 2 de large)
const VITESSE_MISE_EN_AVANT = 0.15; // la part du chemin faite à chaque image, comme LISSAGE
const MOUVEMENT_REDUIT = window.matchMedia('(prefers-reduced-motion: reduce)');

let accroche = null; // l'entité A-Frame autour de laquelle se rangent les bulles, ou null si l'arbre est replié
let ecran = null; // la position lissée de ce point à l'écran, { x, y }
let elements = []; // une entrée par bulle : son élément, son trait, sa place, la plante 3D d'où part son trait
const position3D = new THREE.Vector3();

function arbreDeplie() {
    return accroche !== null;
}

// Remplit l'arbre : une bulle par plante (nom et pastille d'état), la moitié de chaque côté de l'île.
// message : un texte à afficher seul au-dessus de l'île quand il n'y a pas encore de plantes à montrer.
// objets : code du plant -> sa plante sur l'île 3D (ar.js) ; sans plante, le trait part du centre de l'île.
function remplirArbre(plants, message, objets) {
    noeuds.replaceChildren();
    branches.replaceChildren();
    elements = [];

    if (message) {
        const info = creerNoeud('noeud-message', 'unknown');
        info.bulle.append(creerTexte('span', 'nom', message));
        ajouterElement(info, 0, -1, 0);
        return;
    }

    // Deux colonnes centrées sur le point : le détail (humidité, zone idéale…) est dans la carte au toucher
    const aGauche = Math.ceil(plants.length / 2);
    plants.forEach((plant, i) => {
        const gauche = i < aGauche;
        const rangColonne = gauche ? i : i - aGauche;
        const tailleColonne = gauche ? aGauche : plants.length - aGauche;
        const dy = (rangColonne - (tailleColonne - 1) / 2) * 0.55;
        ajouterElement(creerNoeudPlante(plant), gauche ? -1 : 1, dy, i, objets.get(plant.code));
    });
}

function creerNoeudPlante(plant) {
    const noeud = creerNoeud('noeud-plante', etatDuPlant(plant));
    noeud.element.dataset.code = plant.code;
    noeud.bulle.append(creerTexte('span', 'pastille', ''), creerTexte('span', 'nom', plant.name));
    return noeud;
}

// Un nœud : un conteneur placé à chaque image (sans transition), et sa bulle, qui s'anime à l'ouverture.
// Les séparer évite que l'animation d'apparition se batte avec le déplacement image par image.
function creerNoeud(classe, etat) {
    const element = document.createElement('div');
    element.className = 'noeud ' + classe;
    element.dataset.etat = etat;
    const bulle = document.createElement('button'); // un bouton : il se touche et se sélectionne au clavier
    bulle.type = 'button';
    bulle.className = 'bulle';
    element.append(bulle);
    return { element, bulle };
}

function creerTexte(balise, classe, texte) {
    const element = document.createElement(balise);
    element.className = classe;
    element.textContent = texte;
    return element;
}

// dx, dy : la place de la bulle autour du point, en unités d'écart ; rang : son ordre d'apparition ;
// objet : la plante 3D d'où part le trait (facultatif)
function ajouterElement(noeud, dx, dy, rang, objet = null) {
    const trait = document.createElementNS(SVG, 'line');
    trait.setAttribute('class', 'branche');
    trait.setAttribute('pathLength', 1); // le trait mesure 1 quelle que soit sa longueur : le CSS le dessine de 0 à 1
    trait.style.setProperty('--rang', rang);
    noeud.element.style.setProperty('--rang', rang);
    branches.append(trait);
    noeuds.append(noeud.element);
    elements.push({ element: noeud.element, trait, dx, dy, largeur: 0, hauteur: 0, objet, depart: null });
}

// Déplie l'arbre depuis une entité A-Frame (le point au-dessus de l'île)
function deplierArbre(entite) {
    accroche = entite;
    ecran = null;
    arbre.hidden = false;
    arbre.classList.remove('ouvert');
    // Forcer le navigateur à afficher l'état replié avant d'ajouter .ouvert : sinon il n'y a pas de transition
    void arbre.offsetWidth;
    arbre.classList.add('ouvert');
    requestAnimationFrame(suivre);
}

function replierArbre() {
    remettreLesPlantes();
    accroche = null;
    arbre.hidden = true;
    arbre.classList.remove('ouvert');
}

// Chaque image tant que l'arbre est déplié : on le recale sur la position de son point à l'écran
function suivre() {
    if (!accroche) return;
    placer();
    requestAnimationFrame(suivre);
}

function placer() {
    // Le canvas de MindAR déborde de l'écran pour couvrir toute la vidéo : on calcule dans son cadre réel
    const cadre = scene.canvas.getBoundingClientRect();
    ecran = lisser(ecran, versEcran(accroche.object3D.getWorldPosition(position3D), cadre));

    const ecart = Math.min(innerWidth, innerHeight) * ECART_BRANCHES;
    const uneChoisie = elements.some((element) => element.element.classList.contains('choisi'));
    for (const element of elements) {
        if (!element.largeur) {
            element.largeur = element.element.offsetWidth;
            element.hauteur = element.element.offsetHeight;
        }
        const demiL = element.largeur / 2;
        const demiH = element.hauteur / 2;
        const bx = borner(ecran.x + element.dx * ecart, demiL + MARGE_ECRAN, innerWidth - demiL - MARGE_ECRAN);
        const by = borner(ecran.y + element.dy * ecart, demiH + MARGE_ECRAN, innerHeight - demiH - MARGE_ECRAN);
        element.element.style.transform = 'translate(' + (bx - demiL) + 'px, ' + (by - demiH) + 'px)';

        const choisie = element.element.classList.contains('choisi');
        if (element.objet) mettreEnAvant(element.objet, choisie);
        // Quand une carte est ouverte, les autres traits s'effacent : seul celui de la plante choisie reste net
        element.trait.classList.toggle('estompee', uneChoisie && !choisie);

        // Le trait part du haut de sa plante sur l'île, ou du point central si elle n'a pas de modèle 3D
        const depart = element.objet ? lisser(element.depart, hautDeLaPlante(element.objet, cadre)) : ecran;
        element.depart = depart;
        element.trait.setAttribute('x1', depart.x);
        element.trait.setAttribute('y1', depart.y);
        element.trait.setAttribute('x2', bx);
        element.trait.setAttribute('y2', by);
    }
}

// Le haut de la plante, à l'écran. Son pivot est à son pied (poserSurSaBase) : le haut est à la hauteur de sa boîte.
function hautDeLaPlante(objet, cadre) {
    position3D.set(0, objet.geometry.boundingBox.max.y, 0);
    return versEcran(objet.localToWorld(position3D), cadre);
}

// Un point 3D du monde -> des pixels dans la page
function versEcran(point, cadre) {
    // project() donne des coordonnées de -1 à 1 (y vers le haut) : on les convertit en pixels (y vers le bas)
    point.project(scene.camera);
    return {
        x: cadre.left + (point.x + 1) / 2 * cadre.width,
        y: cadre.top + (1 - point.y) / 2 * cadre.height,
    };
}

function lisser(ancien, nouveau) {
    if (!ancien) return nouveau;
    return { x: ancien.x + (nouveau.x - ancien.x) * LISSAGE, y: ancien.y + (nouveau.y - ancien.y) * LISSAGE };
}

// Fait grandir et monter la plante choisie, ou la ramène à sa place, un peu à chaque image.
// userData garde sa taille et sa hauteur de départ (la copie du deuxième Ciste est plus petite).
function mettreEnAvant(objet, choisie) {
    const memoire = objet.userData;
    if (memoire.echelleBase === undefined) {
        memoire.echelleBase = objet.scale.x;
        memoire.hauteurBase = objet.position.y;
        memoire.enAvant = 0; // de 0 (à sa place) à 1 (soulevée)
    }
    const but = choisie ? 1 : 0;
    memoire.enAvant = MOUVEMENT_REDUIT.matches ? but : memoire.enAvant + (but - memoire.enAvant) * VITESSE_MISE_EN_AVANT;
    poserPlante(objet, memoire.enAvant);
}

function poserPlante(objet, enAvant) {
    const memoire = objet.userData;
    objet.scale.setScalar(memoire.echelleBase * (1 + GROSSISSEMENT_CHOISIE * enAvant));
    objet.position.y = memoire.hauteurBase + ELEVATION_CHOISIE * enAvant;
}

// L'arbre se replie : toutes les plantes reprennent leur place d'un coup
function remettreLesPlantes() {
    for (const element of elements) {
        if (!element.objet || element.objet.userData.enAvant === undefined) continue;
        element.objet.userData.enAvant = 0;
        poserPlante(element.objet, 0);
    }
}

function borner(valeur, min, max) {
    return Math.min(Math.max(valeur, min), max);
}
