// L'île 3D du dashboard : le modèle low-poly de Lilian, rendu avec three.js.
// C'est un module ES (pour importer three.js) : il s'exécute après les scripts classiques
// et réutilise leurs fonctions (classeEspece, etatDuPlant, adoucir, remplacerVueIle…).
// Si WebGL manque ou si le modèle ne se charge pas, il ne fait rien : l'île SVG reste affichée.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { creerEssaim, animerEssaims } from './lucioles.js';

// Version allégée du modèle de Lilian (7-ile-complete-water.glb), voir assets/low-poly/README.md
const FICHIER_MODELE = 'assets/low-poly/ile-web.glb';
// Les variantes de plantes que Lilian dépose à côté, une par fichier, listées par espèce dans ce manifeste
const DOSSIER_MODELES = 'assets/low-poly/';
const FICHIER_VARIANTES = DOSSIER_MODELES + 'modeles.json';

// Vue de départ : trois-quarts, depuis l'avant-droite et au-dessus
const DIRECTION_CAMERA = new THREE.Vector3(1, 0.95, 1.6).normalize();
const MARGE_MASSIF = 0.72; // < 1 : la sphère englobante est plus large que l'île vue de biais, on resserre
const MARGE_PLANTE = 1.2; // la plante zoomée occupe à peu près le tiers du cadre, comme en SVG

// Faire tourner l'île au doigt : de presque au-dessus jusqu'à un peu sous l'horizon (pour voir le cône rocheux)
const ANGLE_MIN_ROTATION = 0.3; // en radians, mesuré depuis la verticale
const ANGLE_MAX_ROTATION = 1.75;
const SEUIL_GLISSER = 6; // en pixels : au-delà, le geste fait tourner l'île, ce n'est plus un toucher

const AMPLITUDE_FLOTTEMENT = 0.03;
const PERIODE_FLOTTEMENT = 6000; // en ms, la même que l'animation CSS de l'île SVG

// Le rendu « illustration » : contour fin, ombrage en trois tons doux, lumière chaude de fin de journée
const EPAISSEUR_CONTOUR = 1.2; // en pixels d'écran, la même à tous les niveaux de zoom
const ANGLE_ARETES = 35; // en degrés : on trace les arêtes de l'île plus vives que ça
const DESATURATION = 0.2; // 0 : les couleurs de Lilian telles quelles, 1 : tout en gris
const VERS_LA_LUMIERE = 0.06; // un voile chaud sur toutes les couleurs, pour les accorder entre elles
const TONS_OMBRAGE = [125, 200, 255]; // trois paliers de lumière, comme des aplats peints

const COULEUR_GIVRE = new THREE.Color('#ffffff');

// La forme générique : son nom est celui que classeEspece (commun.js) donne aux espèces inconnues
const NOM_GENERIQUE = 'generique';
const TEINTES_GENERIQUE = ['#6f8f4e', '#86a45c', '#5a7841'].map((teinte) => new THREE.Color(teinte));

// Les couleurs viennent de style.css : une seule source pour la page et l'île
const couleurCss = (nom) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(nom).trim());
const LUMIERE = couleurCss('--lumiere');
const ENCRE = couleurCss('--encre');
const LUCIOLE = couleurCss('--luciole'); // les lucioles de nuit (lucioles.js)
const LUCIOLES_PAR_ILE = 8;
const LUCIOLES_PAR_ILE_JARDIN = 5; // dix îles : moins par île, pour que le jardin reste léger
const SEC = couleurCss('--dry');
const HUMIDE = couleurCss('--wet');
const PALETTE = { sec: SEC, humide: HUMIDE }; // pour colorerPlante (commun.js)

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 600 / 520, 0.05, 50);
const visee = new THREE.Vector3(); // le point que la caméra regarde
const modele = new THREE.Group(); // tout ce qui flotte : l'île et ses plantes
const rayon = new THREE.Raycaster();
const pointeur = new THREE.Vector2();

let canvas = null;
let renderer = null;
let controles = null; // la rotation de l'île au doigt ou à la souris
let departPointeur = null; // où le dernier appui a commencé, pour distinguer toucher et rotation
let ile = null; // l'objet "ile" du modèle
let nappe = null; // l'objet "nappe" du modèle, ou null si le modèle n'en a pas
let givre = null; // l'objet "givre" du modèle, affiché sous SEUIL_GIVRE (commun.js)
let herbe = []; // pour chaque sommet de l'île : est-ce de l'herbe ?
let sphereMassif = null;
const originaux = new Map(); // nom de l'objet ("ciste"…) → l'objet du modèle
const copies = new Map(); // "ciste#1" → la copie créée pour le deuxième Ciste
const emplacements = []; // [x, z] des places de l'île : celles des plantes de Lilian, puis les places libres
let manifeste = {}; // classe de l'espèce ("scabieuse") → fichiers .glb de ses variantes, lu dans modeles.json
const chargements = new Set(); // les fichiers de variantes déjà demandés : on ne les charge qu'une fois
let matiereGravure = null; // la matière commune à l'île et aux plantes, réutilisée pour les variantes
let derniereVue = null; // { plants, mesures } du dernier dessin : on redessine quand une variante arrive
// La vue « Jardin » (dashboard.js, ?zone=jardin) : les dix zones, chacune sur sa propre île
const ECART_ILES = 1.25; // l'écart entre deux îles voisines, en largeurs d'île
let modeJardin = false;
let jardin = null; // { groupe, socles : "T04" → { groupe, sol, nappe, objets } }, construit au premier passage
let sphereJardin = null; // la sphère qui englobe les dix îles, pour le cadrage
let etiquettesJardin = null; // "T04" → l'étiquette HTML sous son île
let objetsParCode = new Map(); // code du plant → son objet 3D
let zonesTactiles = []; // les boîtes invisibles que le rayon du toucher interroge
let codeCadre = null; // la plante cadrée, ou null pour le massif
let animation = null; // le déplacement de caméra en cours
let amplitude = AMPLITUDE_FLOTTEMENT;
let codeSurvole = null; // la plante sous la souris, pour la mettre en avant
let infoSurvol = null; // l'étiquette HTML accrochée au-dessus de la plante survolée

// Montrer que les plantes se touchent : au survol, la plante grossit un peu, son contour s'éclaire
// et une étiquette s'accroche au-dessus d'elle
const GROSSISSEMENT_SURVOL = 0.06; // + 6 %
const EPAISSEUR_SURLIGNAGE = 2.6; // le contour éclairé, en pixels

// ---------- Démarrage ----------

async function demarrer() {
    if (!webglDisponible()) return;
    try {
        // Le manifeste est lu en même temps que l'île : il ne retarde pas son arrivée
        const [gltf, variantes] = await Promise.all([new GLTFLoader().loadAsync(FICHIER_MODELE), lireManifeste()]);
        manifeste = variantes;
        preparerModele(gltf.scene);
        installerRendu();
    } catch (erreur) {
        // Pas une panne : l'île SVG est déjà là et reste en place
        console.warn('Île 3D indisponible, on garde l\'île SVG.', erreur.message);
        if (canvas) canvas.remove();
        if (infoSurvol) infoSurvol.remove();
        return;
    }
    // tourneAuDoigt : le glisser fait tourner l'île, zoom.js ne s'en sert donc pas pour changer de plante
    // partir : appelé par dashboard.js quand on change de zone, avant que la nouvelle zone soit lue
    remplacerVueIle({ dessiner, cadrerPlante, cadrerMassif, planteSous, partir, tourneAuDoigt: true });
}

function webglDisponible() {
    try {
        const essai = document.createElement('canvas');
        return Boolean(essai.getContext('webgl2') || essai.getContext('webgl'));
    } catch (erreur) {
        return false;
    }
}

// ---------- Préparer le modèle (une seule fois) ----------

function preparerModele(racine) {
    modele.add(racine);
    scene.add(modele);

    ile = racine.getObjectByName('ile');
    if (!ile) throw new Error('objet "ile" absent du modèle');
    // Ajoutée avant le reste de la préparation : elle sera traitée comme les plantes de Lilian
    ile.parent.add(creerPlanteGenerique(racine));
    racine.traverse((objet) => {
        if (objet.isMesh) calculerNormalesPlates(objet);
    });
    herbe = repererHerbe(ile); // avant d'accorder les couleurs : on reconnaît l'herbe à son vert d'origine
    garderCouleursOrigine(ile);

    // Tous les autres objets du modèle sont des plantes. On les liste d'abord :
    // equiperPlante leur ajoute des enfants, que traverse() visiterait sinon.
    nappe = racine.getObjectByName('nappe') || null; // garde sa propre matière, "eau"
    givre = retirerDecors(racine).givre || null; // garde sa matière du GLB : blanche, translucide
    const plantes = [];
    racine.traverse((objet) => {
        if (objet.isMesh && objet !== ile && objet !== nappe && !DECORS_ETAT.includes(objet.name)) plantes.push(objet);
    });
    plantes.forEach(preparerPlante);

    // Les places où poser un plant : celle de chaque plante de Lilian, puis les emplacements libres (commun.js)
    for (const objet of plantes) {
        if (objet.name === NOM_GENERIQUE) continue;
        objet.userData.placeModele = emplacements.length;
        emplacements.push([objet.position.x, objet.position.z]);
    }
    emplacements.push(...EMPLACEMENTS_COPIES);

    // Le trait de l'île, ajouté seulement maintenant : traverse() l'aurait pris pour une plante
    ile.add(creerAretes(ile.geometry), creerContour(ile.geometry));

    // Une seule matière pour tout le modèle, à la place de celle du GLB
    matiereGravure = creerMatiereGravure();
    for (const objet of [ile, ...plantes]) objet.material = matiereGravure;

    const boite = new THREE.Box3().setFromObject(modele);
    sphereMassif = boite.getBoundingSphere(new THREE.Sphere());

    // Les lucioles de nuit, ajoutées en dernier : traverse() les aurait prises pour des plantes, et elles
    // dépassent au-dessus de l'île, ce qui aurait agrandi la sphère du cadrage
    ile.parent.add(creerEssaim(boiteDeLIle(), LUCIOLES_PAR_ILE, LUCIOLE));
}

// La boîte de l'île dans le repère de son groupe : l'espace où voler, pour l'île du modèle comme pour celles du jardin
function boiteDeLIle() {
    ile.updateMatrix();
    if (!ile.geometry.boundingBox) ile.geometry.computeBoundingBox();
    return ile.geometry.boundingBox.clone().applyMatrix4(ile.matrix);
}



// Une plante prête à servir : ses couleurs d'origine gardées, son pied au sol, sa zone tactile, ses gouttes
// et son contour. Le même traitement pour les plantes du modèle de l'île et pour les variantes chargées ensuite.
function preparerPlante(objet) {
    garderCouleursOrigine(objet);
    poserSurSaBase(objet);
    equiperPlante(objet);
    objet.add(creerContour(objet.geometry));
    objet.visible = false; // affichée seulement si un plant de l'API lui correspond
    originaux.set(objet.name, objet);
}

// ---------- Les variantes de Lilian (un .glb par variante) ----------

// modeles.json : { "scabieuse": ["scabieuse-1.glb", "scabieuse-2.glb"], … }. Absent ou illisible :
// pas de variante, l'île garde ses plantes et la forme générique.
async function lireManifeste() {
    try {
        const reponse = await fetch(FICHIER_VARIANTES);
        if (!reponse.ok) throw new Error(FICHIER_VARIANTES + ' a répondu ' + reponse.status);
        return await reponse.json();
    } catch (erreur) {
        console.warn('Pas de variantes de plantes :', erreur.message);
        return {};
    }
}

// Seulement les variantes des espèces de la zone affichée, et une seule fois chacune
function chargerVariantes(plants) {
    for (const classe of new Set(plants.map(classeEspece))) {
        for (const fichier of manifeste[classe] || []) {
            if (chargements.has(fichier)) continue;
            chargements.add(fichier);
            chargerVariante(fichier);
        }
    }
}

// L'objet chargé est nommé d'après son fichier complet ("ciste-2.glb") : l'île a déjà un objet "ciste-2",
// le nom de fichier évite qu'une variante de Lilian soit confondue avec lui
async function chargerVariante(fichier) {
    const nom = fichier;
    try {
        const gltf = await new GLTFLoader().loadAsync(DOSSIER_MODELES + fichier);
        let objet = null;
        gltf.scene.traverse((enfant) => {
            if (!objet && enfant.isMesh) objet = enfant; // la première forme du fichier : une plante par fichier
        });
        if (!objet) throw new Error('aucune forme dans le fichier');
        objet.name = nom;
        ile.parent.add(objet); // à côté des plantes de l'île, dans le même repère
        calculerNormalesPlates(objet);
        preparerPlante(objet);
        objet.material = matiereGravure;
        // La variante remplace aussitôt la forme générique, sans attendre le prochain rafraîchissement
        if (derniereVue) dessiner(derniereVue.plants, derniereVue.mesures);
    } catch (erreur) {
        console.warn('Variante ' + fichier + ' illisible, la forme générique reste :', erreur.message);
    }
}

// La forme d'attente des espèces que Lilian n'a pas encore modélisées (Scabieuse, Sauges, Menthe…) :
// un buisson à facettes, de la taille moyenne des plantes du modèle, en trois verts posés face par face.
// Quand le modèle de l'espèce arrivera, il prendra sa place sans changer ce code.
function creerPlanteGenerique(racine) {
    const tailles = [];
    racine.traverse((objet) => {
        if (!objet.isMesh || objet === ile || objet.name === 'nappe' || DECORS_ETAT.includes(objet.name)) return;
        objet.geometry.computeBoundingBox();
        tailles.push(objet.geometry.boundingBox.getSize(new THREE.Vector3()));
    });
    const moyenne = (axe) => tailles.length ? tailles.reduce((somme, taille) => somme + taille[axe], 0) / tailles.length : 0.3;
    const largeur = (moyenne('x') + moyenne('z')) / 2 * 0.7;
    const hauteur = moyenne('y') * 0.7;

    // 20 facettes : assez pour le low-poly. Elle est déjà « non indexée » : chaque face a ses propres sommets
    const geometrie = new THREE.IcosahedronGeometry(0.5, 0);
    geometrie.scale(largeur, hauteur, largeur);
    geometrie.translate(0, hauteur / 2, 0); // le pied au sol, comme les plantes après poserSurSaBase

    const couleurs = new Float32Array(geometrie.getAttribute('position').count * 3);
    for (let sommet = 0; sommet < couleurs.length / 3; sommet++) {
        const face = Math.floor(sommet / 3); // les trois sommets d'une face ont la même couleur : un aplat
        TEINTES_GENERIQUE[face % TEINTES_GENERIQUE.length].toArray(couleurs, sommet * 3);
    }
    geometrie.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));

    const objet = new THREE.Mesh(geometrie, new THREE.MeshBasicMaterial());
    objet.name = NOM_GENERIQUE;
    return objet;
}

// On recolore les sommets à chaque état : on garde à côté les couleurs de Lilian, accordées à la planche
function garderCouleursOrigine(objet) {
    const couleurs = objet.geometry.getAttribute('color');
    const origine = new Float32Array(couleurs.count * 3);
    const couleur = new THREE.Color();
    for (let i = 0; i < couleurs.count; i++) {
        couleur.setRGB(couleurs.getX(i), couleurs.getY(i), couleurs.getZ(i));
        griser(couleur, DESATURATION);
        couleur.lerp(LUMIERE, VERS_LA_LUMIERE);
        couleur.toArray(origine, i * 3);
    }
    objet.userData.couleursOrigine = origine;
}

// L'herbe : les sommets verts de l'île (la terre est brune, l'eau bleue).
// Par la couleur plutôt que par l'orientation, pour attraper aussi la bordure d'herbe sur le flanc.
function repererHerbe(objet) {
    const couleurs = objet.geometry.getAttribute('color');
    const resultat = [];
    for (let i = 0; i < couleurs.count; i++) {
        const [r, g, b] = [couleurs.getX(i), couleurs.getY(i), couleurs.getZ(i)];
        resultat.push(g > r * 1.15 && g > b * 1.15);
    }
    return resultat;
}

// ---------- Le rendu gravure ----------

// L'ombrage « toon » : la lumière tombe par paliers nets au lieu d'un dégradé, comme des aplats d'encre
function creerMatiereGravure() {
    const paliers = new THREE.DataTexture(new Uint8Array(TONS_OMBRAGE), TONS_OMBRAGE.length, 1, THREE.RedFormat);
    paliers.minFilter = THREE.NearestFilter;
    paliers.magFilter = THREE.NearestFilter; // sans ça, la carte serait lissée et les paliers fondus
    paliers.needsUpdate = true;
    return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: paliers, side: THREE.DoubleSide });
}

// Le contour, technique de la « coque inversée » : une copie de l'objet en noir, gonflée de quelques pixels,
// dont on ne dessine que l'intérieur (BackSide). Elle dépasse derrière l'objet et forme un trait autour.
const matiereContour = new THREE.ShaderMaterial({
    uniforms: {
        couleur: { value: ENCRE },
        epaisseur: { value: EPAISSEUR_CONTOUR },
        resolution: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: `
        uniform float epaisseur;
        uniform vec2 resolution;
        void main() {
            vec4 position_ecran = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            // On pousse chaque sommet le long de sa normale, mesurée à l'écran : le trait garde la même épaisseur en pixels
            vec3 normale_vue = normalize(normalMatrix * normal);
            vec2 direction = normalize((projectionMatrix * vec4(normale_vue, 0.0)).xy + 1e-6);
            position_ecran.xy += direction * epaisseur * 2.0 / resolution * position_ecran.w;
            gl_Position = position_ecran;
        }`,
    fragmentShader: `
        uniform vec3 couleur;
        void main() { gl_FragColor = vec4(couleur, 1.0); }`,
    side: THREE.BackSide,
});

// La même coque, en plus épais et dans la couleur de la lumière : le contour d'une plante mise en avant
const matiereSurlignage = matiereContour.clone(); // clone() copie aussi les uniforms : chacun garde les siens
matiereSurlignage.uniforms.couleur.value = LUMIERE;
matiereSurlignage.uniforms.epaisseur.value = EPAISSEUR_SURLIGNAGE;

function creerContour(geometrie) {
    // Le modèle est en facettes plates : chaque triangle a ses propres sommets, donc ses propres normales.
    // Gonflée telle quelle, la coque se fendrait à chaque arête. On soude les sommets et on lisse les normales.
    const forme = new THREE.BufferGeometry();
    forme.setAttribute('position', geometrie.getAttribute('position').clone());
    const soudee = mergeVertices(forme);
    soudee.computeVertexNormals();
    const contour = new THREE.Mesh(soudee, matiereContour);
    contour.name = 'contour';
    contour.raycast = () => {}; // le toucher l'ignore
    return contour;
}

// Les arêtes vives de l'île, en trait fin : on garde la lecture des facettes
function creerAretes(geometrie) {
    const aretes = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometrie, ANGLE_ARETES),
        new THREE.LineBasicMaterial({ color: ENCRE, transparent: true, opacity: 0.25 }),
    );
    aretes.name = 'aretes';
    aretes.raycast = () => {};
    return aretes;
}

// Chaque plante reçoit une zone tactile (une boîte invisible plus large qu'elle) et trois gouttes
function equiperPlante(objet) {
    const boite = objet.geometry.boundingBox;
    const taille = boite.getSize(new THREE.Vector3());

    const zone = new THREE.Mesh(
        new THREE.BoxGeometry(taille.x * 1.3, taille.y * 1.3, taille.z * 1.3),
        new THREE.MeshBasicMaterial({ visible: false }), // invisible, mais le rayon la touche quand même
    );
    zone.position.copy(boite.getCenter(new THREE.Vector3()));
    zone.name = 'zone';

    const gouttes = new THREE.Group();
    const forme = new THREE.OctahedronGeometry(0.025);
    const matiere = new THREE.MeshBasicMaterial({ color: HUMIDE }); // un aplat de la couleur « trop humide »
    for (const decalage of [-0.6, 0, 0.6]) {
        const goutte = new THREE.Mesh(forme, matiere);
        goutte.position.x = decalage * taille.x / 2;
        goutte.scale.y = 1.5; // une goutte étirée vers le bas plutôt qu'un diamant
        gouttes.add(goutte);
    }
    gouttes.visible = false;
    gouttes.name = 'gouttes';

    objet.add(zone, gouttes);
    objet.userData.zone = zone;
    objet.userData.gouttes = gouttes;
    objet.userData.hauteur = taille.y;
    objet.userData.inclinaisonVoulue = 0;
    objet.userData.echelleBase = objet.scale.x;
    objet.userData.grossissement = 0;
}

// ---------- Le rendu ----------

function installerRendu() {
    const svg = document.querySelector('#ile');
    canvas = document.createElement('canvas');
    canvas.id = 'ile3d';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', svg.getAttribute('aria-label'));
    svg.before(canvas);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); // alpha : le quadrillage de la planche reste visible
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    scene.add(
        new THREE.HemisphereLight('#cfe0c0', '#2a2a22', 1.3), // ciel vert pâle au-dessus, sous-bois sombre dessous
        creerSoleil(),
    );

    new ResizeObserver(ajusterTaille).observe(canvas);
    ajusterTaille();
    appliquerCadre(cadreDuMassif());
    installerRotation();
    canvas.addEventListener('pointermove', changerCurseur);
    canvas.addEventListener('pointerleave', () => montrerSurvol(null));
    // Vue Jardin : toucher une île (pas une plante) ouvre sa zone (changerDeZone, dashboard.js)
    canvas.addEventListener('click', (evenement) => {
        if (plantePointee(evenement)) return; // une plante : zoom.js s'en occupe
        const numero = ileSous(evenement);
        if (!numero || !derniereVue) return;
        const plant = derniereVue.plants.find((p) => p.tracker && p.tracker.slug.slice(0, 3).toUpperCase() === numero);
        if (plant) changerDeZone(plant.tracker.slug, true);
    });
    infoSurvol = document.createElement('p');
    infoSurvol.className = 'info-survol';
    infoSurvol.hidden = true;
    canvas.after(infoSurvol);

    // En tout dernier : on ne cache l'île SVG qu'une fois sûr que la 3D a démarré.
    // Si une étape au-dessus échoue, demarrer() retire le canvas et le SVG est encore là.
    document.querySelector('#scene').classList.add('en-3d');
    renderer.setAnimationLoop(rendreImage);
}

// OrbitControls fait tourner la caméra autour de l'île : on a l'impression de tourner l'objet lui-même
function installerRotation() {
    controles = new OrbitControls(camera, canvas);
    controles.target = visee; // la même visée que le zoom : les deux restent d'accord
    controles.enableDamping = true; // l'île continue un peu sur sa lancée, comme un objet qui a du poids
    controles.dampingFactor = 0.08;
    controles.enablePan = false; // l'île reste au centre
    controles.enableZoom = false; // la molette fait défiler la page ; on zoome en touchant une plante
    controles.minPolarAngle = ANGLE_MIN_ROTATION;
    controles.maxPolarAngle = ANGLE_MAX_ROTATION;
    canvas.addEventListener('pointerdown', (evenement) => {
        departPointeur = { x: evenement.clientX, y: evenement.clientY };
    });
}

function creerSoleil() {
    const soleil = new THREE.DirectionalLight(LUMIERE, 2.8); // soleil chaud, qui détache l'île du fond sombre
    soleil.position.set(-2, 4, 3); // en haut à gauche, comme la lumière de l'île SVG
    return soleil;
}

function ajusterTaille() {
    const largeur = canvas.clientWidth;
    const hauteur = canvas.clientHeight;
    if (largeur === 0 || hauteur === 0) return;
    renderer.setSize(largeur, hauteur, false);
    matiereContour.uniforms.resolution.value.set(largeur, hauteur);
    matiereSurlignage.uniforms.resolution.value.set(largeur, hauteur);
    camera.aspect = largeur / hauteur;
    camera.updateProjectionMatrix();
    // Le cadre dépend des proportions de l'écran : on le recalcule (sauf pendant un zoom, qui y arrivera seul)
    if (!animation) appliquerCadre(codeCadre ? cadreDeLaPlante(codeCadre) : cadreDuMassif());
}

// Une image : flottement, caméra, plantes qui penchent, gouttes qui tombent
function rendreImage(maintenant) {
    const mouvement = dureeAnimation() > 0;

    // Le flottement s'arrête doucement pendant le zoom, comme l'île SVG
    const amplitudeVoulue = codeCadre || !mouvement ? 0 : AMPLITUDE_FLOTTEMENT;
    amplitude += (amplitudeVoulue - amplitude) * 0.05;
    modele.position.y = Math.sin(maintenant / PERIODE_FLOTTEMENT * Math.PI * 2) * amplitude + decalageTransition(maintenant);

    if (animation) avancerCamera(maintenant);
    // Rotation libre sur le massif comme en vue plante (autour de la plante zoomée), sauf pendant un zoom
    controles.enabled = !animation;
    if (controles.enabled) controles.update();
    else camera.lookAt(visee);

    for (const [code, objet] of objetsParCode) {
        objet.rotation.z += (objet.userData.inclinaisonVoulue - objet.rotation.z) * (mouvement ? 0.05 : 1);
        if (objet.userData.gouttes.visible) faireTomberGouttes(objet, mouvement ? maintenant : 0);
        mettreEnAvant(objet, code === codeSurvole && code !== codeCadre, mouvement);
    }
    placerInfoSurvol();
    if (jardin) placerEtiquettesJardin();
    animerEssaims(maintenant, mouvement, nuitForceeParLaDemo()); // demo.js : la nuit forcée, ou undefined

    renderer.render(scene, camera);
}

// La plante survolée grossit et son contour s'éclaire. En vue plante aussi, pour les autres plantes :
// on voit qu'on peut passer de l'une à l'autre. La plante cadrée, elle, n'est jamais mise en avant (rendreImage).
function mettreEnAvant(objet, survolee, mouvement) {
    const enAvant = survolee;
    // L'échelle avance de 15 % vers la valeur voulue à chaque image : la plante grossit en douceur
    objet.userData.grossissement += ((enAvant ? GROSSISSEMENT_SURVOL : 0) - objet.userData.grossissement) * (mouvement ? 0.15 : 1);
    objet.scale.setScalar(objet.userData.echelleBase * (1 + objet.userData.grossissement));
    objet.getObjectByName('contour').material = enAvant ? matiereSurlignage : matiereContour;
}

// ---------- Dessiner les données (appelé à chaque rafraîchissement) ----------

// ---------- Changer de zone : l'île plonge, puis la nouvelle remonte ----------

// L'île descend en accélérant pendant que la nouvelle zone se lit, puis la nouvelle remonte et se pose
// avec un petit rebond amorti. Tout se passe dans la scène : la page autour ne bouge pas.
// Le fondu, lui, est fait en CSS sur le canvas (.change-de-zone, style.css).
const PROFONDEUR_PLONGEE = 0.35; // en unités du modèle : l'île fait environ 2 de large
const DUREE_PLONGEE = 300; // ms
const DUREE_REMONTEE = 550; // ms
let transition = null; // { sens: 'part' | 'arrive', debut } ou null

function partir() {
    if (dureeAnimation() === 0) return; // le téléphone demande de réduire les animations
    transition = { sens: 'part', debut: performance.now() };
}

// Le décalage vertical de l'île à cet instant, ajouté au flottement (rendreImage)
function decalageTransition(maintenant) {
    if (!transition) return 0;
    const t = Math.min(1, (maintenant - transition.debut) / (transition.sens === 'part' ? DUREE_PLONGEE : DUREE_REMONTEE));
    if (transition.sens === 'part') return -PROFONDEUR_PLONGEE * t * t; // accélère vers le bas, reste en bas
    if (t === 1) transition = null;
    // Remonte depuis là où elle était : si la zone était déjà en mémoire, la plongée n'a pas fini
    return transition ? transition.depart * (1 - sortieAvecRebond(t)) : 0;
}

// Arrive un peu au-dessus de sa place puis s'y pose (courbe « ease-out-back »)
function sortieAvecRebond(t) {
    const elan = 1.6;
    return 1 + (elan + 1) * Math.pow(t - 1, 3) + elan * Math.pow(t - 1, 2);
}

function dessiner(plants, mesures) {
    // La nouvelle zone arrive pendant que l'ancienne île est en bas : elle remonte
    if (transition && transition.sens === 'part') {
        const maintenant = performance.now();
        transition = { sens: 'arrive', debut: maintenant, depart: decalageTransition(maintenant) };
    }
    derniereVue = { plants, mesures };
    chargerVariantes(plants); // en tâche de fond : chaque variante arrivée redessine l'île
    canvas.dataset.etat = mesures.etat;
    colorerIle(mesures); // les îles du jardin partagent la géométrie de celle-ci : même herbe pour toutes
    reglerGivre(givre, mesures.temperature);

    for (const objet of [...originaux.values(), ...copies.values()]) objet.visible = false;
    objetsParCode = new Map();
    zonesTactiles = [];

    const changeDeVue = Boolean(mesures.jardin) !== modeJardin;
    modeJardin = Boolean(mesures.jardin);
    ile.parent.visible = !modeJardin;
    if (jardin) jardin.groupe.visible = modeJardin;

    if (modeJardin) {
        dessinerJardin(plants);
    } else {
        reglerNappe(nappe, mesures.humidite);
        for (const { plant, objet } of associerPlants(plants)) montrerPlant(plant, objet);
    }
    // Passer d'une zone au jardin (ou l'inverse) change ce qu'il faut voir : la caméra recadre
    if (changeDeVue && !codeCadre) animerCamera(cadreDuMassif());
}

// Un plant sur son île : visible, avec la teinte, l'inclinaison et les gouttes de son état
function montrerPlant(plant, objet) {
    const etat = etatDuPlant(plant);
    objet.visible = true;
    colorerPlante(objet, etat, PALETTE);
    objet.userData.inclinaisonVoulue = etat === 'dry' ? INCLINAISON_SECHE : 0;
    objet.userData.gouttes.visible = etat === 'wet';
    objet.userData.zone.userData.code = plant.code;
    objet.userData.nom = plant.name; // pour l'étiquette de survol
    objet.userData.etat = etat;
    objetsParCode.set(plant.code, objet);
    zonesTactiles.push(objet.userData.zone);
}

// ---------- La vue « Jardin » : dix îles, une par zone, rangées comme le bac ----------

// Le bac a deux rangées de cinq zones : sud (T01 à T05) devant, nord (T06 à T10) derrière, d'ouest en est.
// Chaque île est une copie de celle du modèle (sol, nappe, contour) : sa géométrie est partagée, rien à charger.
function construireJardin() {
    const base = ile.parent; // le groupe du modèle : l'île, sa nappe et ses plantes
    const largeurIle = new THREE.Box3().setFromObject(ile).getSize(new THREE.Vector3()).x;
    const ecart = largeurIle * ECART_ILES;
    const groupe = new THREE.Group();
    base.parent.add(groupe);
    const socles = new Map();
    for (let numero = 1; numero <= 10; numero++) {
        const socle = new THREE.Group();
        socle.position.copy(base.position);
        socle.quaternion.copy(base.quaternion);
        socle.scale.copy(base.scale);
        const colonne = (numero - 1) % 5; // 0 à l'ouest, 4 à l'est
        const nord = numero > 5;
        socle.position.x += (colonne - 2) * ecart;
        socle.position.z += (nord ? -0.5 : 0.5) * ecart;
        const sol = ile.clone(); // ses arêtes et son contour suivent : ce sont ses enfants
        // Sa propre géométrie, pour que son herbe prenne l'état de sa zone et pas celui du jardin entier.
        // clone() recopie userData en JSON : on remet le tableau des couleurs d'origine tel quel.
        sol.geometry = ile.geometry.clone();
        sol.userData = { couleursOrigine: ile.userData.couleursOrigine };
        socle.add(sol);
        const eau = nappe ? nappe.clone() : null;
        if (eau) socle.add(eau);
        const numeroTexte = 'T' + String(numero).padStart(2, '0');
        sol.userData.zoneJardin = numeroTexte; // le rayon du toucher retrouve la zone d'après l'île touchée
        groupe.add(socle);
        socles.set(numeroTexte, { groupe: socle, sol, nappe: eau, objets: new Map() });
    }
    groupe.visible = false;
    jardin = { groupe, socles };
    const boite = new THREE.Box3().setFromObject(groupe);
    sphereJardin = boite.getBoundingSphere(new THREE.Sphere());

    // Les lucioles, une fois le cadrage calculé : elles dépassent au-dessus des îles
    const boiteIle = boiteDeLIle();
    for (const { groupe: ilot } of socles.values()) ilot.add(creerEssaim(boiteIle, LUCIOLES_PAR_ILE_JARDIN, LUCIOLE));
}

function dessinerJardin(plants) {
    if (!jardin) construireJardin();
    jardin.groupe.visible = true;
    for (const socle of jardin.socles.values()) {
        for (const objet of socle.objets.values()) objet.visible = false;
    }

    // Les plants rangés par zone, d'après leur tracker ("t04-sud-centre-est" → "T04")
    const parZone = new Map();
    for (const plant of plants) {
        const numero = plant.tracker ? plant.tracker.slug.slice(0, 3).toUpperCase() : null;
        if (!jardin.socles.has(numero)) continue;
        if (!parZone.has(numero)) parZone.set(numero, []);
        parZone.get(numero).push(plant);
    }

    for (const [numero, plantsZone] of parZone) {
        const socle = jardin.socles.get(numero);
        const exemplairesPris = new Map();
        const associations = plantsZone.map((plant) => {
            const { nom, varie } = formeDuPlant(plant);
            const rang = exemplairesPris.get(nom) || 0;
            exemplairesPris.set(nom, rang + 1);
            return { plant, objet: exemplaireDuSocle(socle, nom, rang, varie) };
        });
        placerSurIle(associations.map(({ objet }) => objet));
        for (const { plant, objet } of associations) montrerPlant(plant, objet);
        // L'herbe de chaque île prend l'état de sa zone, sa nappe suit la sonde de sa zone
        const reference = plantDeReference(plantsZone);
        const humidite = reference ? trouverMesure(reference, 'soil_moisture') : null;
        const temperature = reference ? trouverMesure(reference, 'soil_temperature') : null;
        colorerSol(socle.sol, etatDuMassif(plantsZone), temperature ? temperature.v : null);
        if (socle.nappe) reglerNappe(socle.nappe, humidite ? humidite.v : null);
    }
}

// La plante d'un plant sur une île du jardin : chaque île a les siennes, puisqu'une espèce peut pousser
// dans plusieurs zones à la fois. Même règle que exemplaire() pour savoir laquelle et où la poser.
function exemplaireDuSocle(socle, nom, rang, varie) {
    const cle = nom + '#' + rang;
    if (socle.objets.has(cle)) return socle.objets.get(cle);
    let source = originaux.get(nom);
    let garderPlace = rang === 0;
    if (rang > 0 && nom !== NOM_GENERIQUE && !varie && originaux.has(nom + '-' + (rang + 1))) {
        source = originaux.get(nom + '-' + (rang + 1)); // le deuxième Ciste de Lilian, à sa place
        garderPlace = true;
    }
    const objet = dupliquer(source, garderPlace);
    if (!garderPlace || objet.userData.placeModele === undefined) {
        objet.scale.setScalar(source.userData.echelleBase * (rang > 0 ? ECHELLE_COPIE : 1));
        objet.userData.echelleBase = objet.scale.x;
        objet.rotation.y = 1.3 + rang; // tournée : deux exemplaires voisins ne se ressemblent pas trait pour trait
    }
    socle.groupe.add(objet);
    socle.objets.set(cle, objet);
    return objet;
}

// Toucher une île (hors plante) en vue Jardin ouvre sa zone. La plante, elle, s'ouvre comme d'habitude (zoom.js).
function ileSous(evenement) {
    if (!modeJardin || !jardin || evenement.target !== canvas) return null;
    if (departPointeur && Math.hypot(evenement.clientX - departPointeur.x, evenement.clientY - departPointeur.y) > SEUIL_GLISSER) {
        return null; // la fin d'une rotation n'est pas un toucher
    }
    const rect = canvas.getBoundingClientRect();
    pointeur.set(
        ((evenement.clientX - rect.left) / rect.width) * 2 - 1,
        -((evenement.clientY - rect.top) / rect.height) * 2 + 1,
    );
    rayon.setFromCamera(pointeur, camera);
    const sols = [...jardin.socles.values()].map((socle) => socle.sol);
    const touche = rayon.intersectObjects(sols, false)[0];
    return touche ? touche.object.userData.zoneJardin : null;
}

// Le numéro de chaque zone flotte au-dessus de son île, en HTML (net à toutes les tailles)
function placerEtiquettesJardin() {
    if (!etiquettesJardin) {
        etiquettesJardin = new Map();
        for (const numero of jardin.socles.keys()) {
            const etiquette = document.createElement('p');
            etiquette.className = 'etiquette-ile';
            etiquette.textContent = numero;
            canvas.after(etiquette);
            etiquettesJardin.set(numero, etiquette);
        }
    }
    for (const [numero, etiquette] of etiquettesJardin) {
        etiquette.hidden = !modeJardin;
        if (!modeJardin) continue;
        const { sol } = jardin.socles.get(numero);
        // Sous la pointe de l'île : l'étiquette ne cache aucune plante
        const pointe = new THREE.Vector3(0, sol.geometry.boundingBox.min.y, 0);
        const point = sol.localToWorld(pointe).project(camera);
        etiquette.style.left = ((point.x + 1) / 2 * canvas.clientWidth) + 'px';
        etiquette.style.top = ((1 - point.y) / 2 * canvas.clientHeight) + 'px';
    }
}

// Chaque plant prend la forme de son espèce, reconnue par son nom scientifique (classeEspece, commun.js).
// Une espèce sans modèle prend la forme générique : tous les plants de la zone sont sur l'île.
function associerPlants(plants) {
    const exemplairesPris = new Map(); // nom de l'objet → nombre de plants qui l'utilisent déjà
    const associations = plants.map((plant) => {
        const { nom, varie } = formeDuPlant(plant);
        const rang = exemplairesPris.get(nom) || 0;
        exemplairesPris.set(nom, rang + 1);
        return { plant, objet: exemplaire(nom, rang, varie) };
    });
    placerSurIle(associations.map(({ objet }) => objet));
    return associations;
}

// La forme d'un plant. Plusieurs variantes chargées : on en tire une d'après son code, toujours la même
// pour le même plant. Une seule : c'est elle. Aucune : la forme générique.
// Les plants de notre zone (T10) gardent les plantes de l'île, celles de la RA : pas de tirage pour eux.
function formeDuPlant(plant) {
    const classe = classeEspece(plant);
    const deNotreZone = plant.tracker && plant.tracker.slug === MON_TRACKER;
    const choix = deNotreZone && originaux.has(classe) ? [classe] : variantesDisponibles(classe);
    if (choix.length > 1) return { nom: choix[empreinte(plant.code) % choix.length], varie: true };
    if (choix.length === 1) return { nom: choix[0], varie: false };
    return { nom: NOM_GENERIQUE, varie: false };
}

// Le modèle de l'île compte comme première variante ("ciste"), puis les fichiers du manifeste déjà arrivés,
// dans l'ordre du manifeste : l'ordre d'arrivée des fichiers ne change pas le tirage.
function variantesDisponibles(classe) {
    const fichiers = (manifeste[classe] || []).filter((fichier) => originaux.has(fichier)); // ceux déjà arrivés
    return originaux.has(classe) ? [classe, ...fichiers] : fichiers;
}

// Un nombre tiré du code du plant ("LOM-03") : le même à chaque visite, différent d'un plant à l'autre
function empreinte(code) {
    let resultat = 0;
    for (const lettre of code) resultat = (resultat * 31 + lettre.charCodeAt(0)) >>> 0; // >>> 0 : reste un entier positif
    return resultat;
}

// Une plante de Lilian reste à sa place dans le modèle. Les copies et les formes génériques prennent
// les places restées libres : celles des plantes absentes de la zone, puis les emplacements de commun.js.
function placerSurIle(objets) {
    const occupees = new Set(objets.map((objet) => objet.userData.placeModele).filter((place) => place !== undefined));
    const libres = emplacements.filter((_, place) => !occupees.has(place));
    for (const objet of objets) {
        if (objet.userData.placeModele !== undefined) continue;
        const place = libres.shift();
        if (!place) {
            console.warn('Plus de place libre sur l\'île pour un plant de cette zone.');
            continue;
        }
        const [x, z] = place;
        // La hauteur se mesure sur l'île du modèle : chaque île du jardin en est une copie, posée dans
        // un repère identique, donc la hauteur locale est la même pour toutes
        objet.position.set(x, hauteurDuSol(x, z, ile.parent), z);
    }
}

// Le 1er plant prend l'objet "ciste", le 2e prend "ciste-2" si Lilian l'a modélisé, sinon une copie.
// Avec des variantes, "ciste-2" est déjà une variante qu'un autre plant peut tirer : on copie toujours.
function exemplaire(nom, rang, varie) {
    if (rang === 0) return originaux.get(nom);
    if (nom === NOM_GENERIQUE || varie) return copieDe(nom, rang);
    return originaux.get(nom + '-' + (rang + 1)) || copieDe(nom, rang);
}

function copieDe(nom, rang) {
    const cle = nom + '#' + rang;
    if (copies.has(cle)) return copies.get(cle);

    const original = originaux.get(nom);
    const copie = dupliquer(original, false);
    copie.scale.setScalar(ECHELLE_COPIE);
    copie.userData.echelleBase = ECHELLE_COPIE;
    copie.rotation.y = 1.3 + copies.size; // tournée : on ne voit pas tout de suite que c'est la même plante
    original.parent.add(copie);
    copies.set(cle, copie);
    return copie;
}

// Une plante indépendante de l'original : sa propre géométrie (donc ses propres couleurs d'état),
// sa zone tactile et ses gouttes. garderPlace : elle reprend la place de l'original dans le modèle.
function dupliquer(original, garderPlace) {
    const copie = original.clone(); // les enfants (zone, gouttes, contour) sont copiés aussi
    copie.geometry = original.geometry.clone();
    copie.userData = {
        ...original.userData,
        zone: copie.getObjectByName('zone'),
        gouttes: copie.getObjectByName('gouttes'),
        inclinaisonVoulue: 0,
        grossissement: 0,
        // sans place dans le modèle, placerSurIle lui en donne une libre
        placeModele: garderPlace ? original.userData.placeModele : undefined,
    };
    copie.userData.zone.userData = {};
    return copie;
}

// La hauteur du dessus de l'île en (x, z), dans le repère de parent : on lâche un rayon vertical depuis le ciel
function hauteurDuSol(x, z, parent) {
    modele.updateMatrixWorld(true);
    const sonde = new THREE.Raycaster(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
    const impact = sonde.intersectObject(ile, false)[0];
    return impact ? parent.worldToLocal(impact.point).y : 0;
}

// ---------- Les couleurs selon l'état ----------

// L'herbe prend la couleur de l'état du massif (variables --herbe-2 de style.css), le givre la blanchit sous 5 °C
function colorerIle(mesures) {
    colorerSol(ile, mesures.etat, mesures.temperature);
}

// Le même coloriage pour n'importe quelle île : celle du modèle, ou une île du jardin selon l'état de sa zone
function colorerSol(sol, etat, temperature) {
    const couleurHerbe = couleurHerbePour(etat);
    const froid = temperature !== null && temperature < SEUIL_GIVRE;
    recolorer(sol, new THREE.Color(), (couleur, i) => {
        if (etat === 'unknown') {
            griser(couleur, 0.8); // sans données, toute l'île passe au gris
            return;
        }
        if (!herbe[i]) return;
        // Même quand tout va bien : le vert de Lilian est ramené vers celui de la page
        couleur.lerp(couleurHerbe, etat === 'ok' ? 0.55 : 0.7);
        if (froid) couleur.lerp(COULEUR_GIVRE, 0.5);
    });
}

// Le vert d'herbe d'un état, lu dans style.css (#ile3d[data-etat=…]) : on pose l'état le temps de la lecture
function couleurHerbePour(etat) {
    const avant = canvas.dataset.etat;
    canvas.dataset.etat = etat;
    const couleur = new THREE.Color(getComputedStyle(canvas).getPropertyValue('--herbe-2').trim());
    canvas.dataset.etat = avant;
    return couleur;
}

// ---------- Le zoom : la caméra glisse vers la plante ----------

function cadreDuMassif() {
    const sphere = modeJardin && sphereJardin ? sphereJardin : sphereMassif;
    return cadreAutourDe(sphere.center, sphere.radius * MARGE_MASSIF);
}

function cadreDeLaPlante(code) {
    const objet = objetsParCode.get(code);
    if (!objet) return cadreDuMassif(); // plant sans modèle 3D : on reste sur le massif
    modele.updateMatrixWorld(true);
    const boite = objet.geometry.boundingBox.clone().applyMatrix4(objet.matrixWorld);
    const sphere = boite.getBoundingSphere(new THREE.Sphere());
    return cadreAutourDe(sphere.center, sphere.radius * MARGE_PLANTE);
}

// Recule la caméra juste assez pour qu'une sphère de ce rayon tienne dans l'écran, en largeur comme en hauteur
function cadreAutourDe(centre, rayonSphere) {
    const demiAngleVertical = THREE.MathUtils.degToRad(camera.fov) / 2;
    const demiAngleHorizontal = Math.atan(Math.tan(demiAngleVertical) * camera.aspect);
    const distance = rayonSphere / Math.sin(Math.min(demiAngleVertical, demiAngleHorizontal));
    return {
        visee: centre.clone(),
        position: centre.clone().addScaledVector(directionDeVue(), distance),
    };
}

// On garde l'angle choisi en tournant l'île : le zoom avance dans la direction où l'on regarde déjà
function directionDeVue() {
    const direction = camera.position.clone().sub(visee);
    return direction.lengthSq() > 0 ? direction.normalize() : DIRECTION_CAMERA.clone();
}

function appliquerCadre(cadre) {
    animation = null;
    camera.position.copy(cadre.position);
    visee.copy(cadre.visee);
}

function cadrerPlante(code) {
    codeCadre = code;
    animerCamera(cadreDeLaPlante(code));
}

function cadrerMassif() {
    codeCadre = null;
    animerCamera(cadreDuMassif());
}

function animerCamera(cible) {
    animation = {
        depart: { position: camera.position.clone(), visee: visee.clone() },
        cible: cible,
        debut: performance.now(),
        duree: dureeAnimation(),
    };
}

// La même courbe adoucir() que le zoom SVG : les deux vues ont le même rythme
function avancerCamera(maintenant) {
    const { depart, cible, debut, duree } = animation;
    const t = duree === 0 ? 1 : Math.min(1, (maintenant - debut) / duree);
    const e = adoucir(t);
    camera.position.lerpVectors(depart.position, cible.position, e);
    visee.lerpVectors(depart.visee, cible.visee, e);
    if (t === 1) animation = null;
}

// ---------- Toucher une plante ----------

// Un clic qui termine une rotation n'est pas un toucher de plante
function planteSous(evenement) {
    if (departPointeur && Math.hypot(evenement.clientX - departPointeur.x, evenement.clientY - departPointeur.y) > SEUIL_GLISSER) {
        return null;
    }
    return plantePointee(evenement);
}

// Un rayon part de la caméra, à travers le point touché. D'abord sur les plantes elles-mêmes : les zones
// tactiles se chevauchent (celle de l'aloès, large, couvre ses voisines) et la première traversée volait le clic.
// Les zones ne servent qu'en secours, quand le pointeur frôle une plante sans la toucher.
function plantePointee(evenement) {
    if (evenement.target !== canvas) return null; // un clic sur une carte ou un bouton par-dessus l'île
    const rect = canvas.getBoundingClientRect();
    pointeur.set(
        ((evenement.clientX - rect.left) / rect.width) * 2 - 1,
        -((evenement.clientY - rect.top) / rect.height) * 2 + 1,
    );
    rayon.setFromCamera(pointeur, camera);
    const surLaPlante = rayon.intersectObjects([...objetsParCode.values()], false)[0];
    if (surLaPlante) return surLaPlante.object.userData.zone.userData.code;
    const touchee = rayon.intersectObjects(zonesTactiles, false)[0];
    return touchee ? touchee.object.userData.code : null;
}

// Sur ordinateur : une main au-dessus d'une plante, une main qui saisit ailleurs (l'île se fait tourner)
function changerCurseur(evenement) {
    // Au doigt, pointermove arrive aussi pendant qu'on fait tourner l'île : pas de survol au toucher
    if (evenement.pointerType !== 'mouse') return;
    const plante = plantePointee(evenement);
    const cliquable = plante && plante !== codeCadre;
    canvas.style.cursor = cliquable ? 'pointer' : 'grab';
    montrerSurvol(cliquable ? plante : null);
}

// L'étiquette de la plante survolée : son nom et l'état de son sol
function montrerSurvol(code) {
    if (code === codeSurvole) return;
    codeSurvole = code;
    if (code === null) return;
    const { nom, etat } = objetsParCode.get(code).userData;
    const ligneEtat = document.createElement('small');
    ligneEtat.textContent = LIBELLES_ETAT[etat];
    infoSurvol.dataset.etat = etat;
    infoSurvol.replaceChildren(nom, ligneEtat);
}

// À chaque image, l'étiquette suit le sommet de la plante à l'écran (l'île flotte et tourne)
function placerInfoSurvol() {
    // Pas d'étiquette sur la plante cadrée : sa fiche est déjà affichée (juste après un clic, la souris est encore dessus)
    const objet = codeSurvole && codeSurvole !== codeCadre ? objetsParCode.get(codeSurvole) : null;
    infoSurvol.hidden = !objet;
    if (!objet) return;
    // Le haut de la plante, ramené dans le repère de l'écran : x et y vont de -1 à 1
    const sommet = objet.localToWorld(new THREE.Vector3(0, objet.userData.hauteur, 0)).project(camera);
    infoSurvol.style.left = ((sommet.x + 1) / 2 * canvas.clientWidth) + 'px';
    infoSurvol.style.top = ((1 - sommet.y) / 2 * canvas.clientHeight) + 'px';
}

demarrer();
