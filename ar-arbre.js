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

let accroche = null; // l'entité A-Frame d'où partent les branches, ou null si l'arbre est replié
let ecran = null; // la position lissée de ce point à l'écran, { x, y }
let elements = []; // une entrée par bulle : son élément, son trait, sa place autour du point
const position3D = new THREE.Vector3();

function arbreDeplie() {
    return accroche !== null;
}

// Remplit l'arbre : une bulle racine (titre et phrase-bilan) au-dessus, une bulle par plante sur les côtés
function remplirArbre(titre, texte, etatMassif, plants) {
    noeuds.replaceChildren();
    branches.replaceChildren();
    elements = [];

    const racine = creerNoeud('noeud-racine', etatMassif);
    racine.bulle.append(creerTexte('span', 'etiquette', titre), creerTexte('span', 'verdict', texte));
    ajouterElement(racine, 0, -1, 0);

    // La moitié des plantes à gauche de l'île, l'autre à droite, en colonnes centrées un peu sous le point
    const aGauche = Math.ceil(plants.length / 2);
    plants.forEach((plant, i) => {
        const gauche = i < aGauche;
        const rangColonne = gauche ? i : i - aGauche;
        const tailleColonne = gauche ? aGauche : plants.length - aGauche;
        const dy = 0.15 + (rangColonne - (tailleColonne - 1) / 2) * 0.55;
        ajouterElement(creerNoeudPlante(plant), gauche ? -1 : 1, dy, i + 1);
    });
}

function creerNoeudPlante(plant) {
    const noeud = creerNoeud('noeud-plante', etatDuPlant(plant));
    noeud.element.dataset.code = plant.code;
    noeud.bulle.append(
        creerTexte('span', 'pastille', ''),
        creerTexte('span', 'nom', plant.name),
        creerTexte('span', 'valeur', formaterValeur(trouverMesure(plant, 'soil_moisture'), 0)),
    );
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

// dx, dy : la place de la bulle autour du point, en unités d'écart ; rang : son ordre d'apparition
function ajouterElement(noeud, dx, dy, rang) {
    const trait = document.createElementNS(SVG, 'line');
    trait.setAttribute('class', 'branche');
    trait.setAttribute('pathLength', 1); // le trait mesure 1 quelle que soit sa longueur : le CSS le dessine de 0 à 1
    trait.style.setProperty('--rang', rang);
    noeud.element.style.setProperty('--rang', rang);
    branches.append(trait);
    noeuds.append(noeud.element);
    elements.push({ element: noeud.element, trait, dx, dy, largeur: 0, hauteur: 0 });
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
    accroche.object3D.getWorldPosition(position3D).project(scene.camera);
    // project() donne des coordonnées de -1 à 1 (y vers le haut) : on les convertit en pixels (y vers le bas)
    const x = cadre.left + (position3D.x + 1) / 2 * cadre.width;
    const y = cadre.top + (1 - position3D.y) / 2 * cadre.height;
    ecran = ecran
        ? { x: ecran.x + (x - ecran.x) * LISSAGE, y: ecran.y + (y - ecran.y) * LISSAGE }
        : { x, y };

    const ecart = Math.min(innerWidth, innerHeight) * ECART_BRANCHES;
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
        element.trait.setAttribute('x1', ecran.x);
        element.trait.setAttribute('y1', ecran.y);
        element.trait.setAttribute('x2', bx);
        element.trait.setAttribute('y2', by);
    }
}

function borner(valeur, min, max) {
    return Math.min(Math.max(valeur, min), max);
}
