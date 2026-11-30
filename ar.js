// Mode AR : lit le pack de l'API, crée une ancre par tracker, puis démarre la caméra

const scene = document.querySelector('a-scene');
const statut = document.querySelector('#statut');
const panneau = document.querySelector('#panneau');

// A-Frame initialise la scène après le chargement du script : on attend qu'elle soit prête
const scenePrete = new Promise((resoudre) => {
    if (scene.hasLoaded) resoudre();
    else scene.addEventListener('loaded', resoudre, { once: true });
});

async function demarrerAR() {
    // Le pack : un seul fichier .mind pour tous les trackers du jardin,
    // et la liste de ces trackers dans le même ordre (target_index 0, 1, 2…)
    const pack = await lireApi('/ar/packs/' + PACK);
    await scenePrete;

    for (const cible of pack.targets) {
        scene.append(creerAncre(cible));
    }

    const systeme = scene.systems['mindar-image-system'];
    systeme.imageTargetSrc = pack.mind.file_url;
    systeme.start();
    statut.textContent = 'Visez un tracker du jardin';
}

// Repère d'une ancre : origine au centre du tracker, largeur du tracker = 1, +Z sort du bois
function creerAncre(cible) {
    const notre = cible.tracker.slug === MON_TRACKER || cible.tracker.slug === 'fake-1'; // TEST, à retirer

    const ancre = document.createElement('a-entity');
    ancre.setAttribute('mindar-image-target', 'targetIndex: ' + cible.target_index);

    const bandeau = document.createElement('a-plane');
    bandeau.setAttribute('width', 1);
    bandeau.setAttribute('height', 0.25);
    bandeau.setAttribute('position', '0 0.65 0');
    bandeau.setAttribute('color', notre ? '#2d4a3a' : '#191919');
    bandeau.setAttribute('opacity', 0.85);

    const texte = document.createElement('a-text');
    texte.setAttribute('value', sansAccents(notre ? cible.tracker.name : cible.tracker.group));
    texte.setAttribute('align', 'center');
    texte.setAttribute('width', 0.95);
    texte.setAttribute('wrap-count', 30);
    texte.setAttribute('position', '0 0.65 0.01');
    if (notre) ancre.append(creerIle());
    ancre.append(bandeau, texte);
    return ancre;
}

// La police 3D d'A-Frame ne connaît que l'ASCII : « Crète » s'afficherait « Crte »
function sansAccents(texte) {
    return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[–—]/g, '-');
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

demarrerAR().catch((erreur) => {
    console.error(erreur);
    statut.textContent = 'Impossible de charger le mode AR. Vérifiez la connexion.';
});