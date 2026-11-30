// L'interaction de zoom : toucher une plante sur l'île plonge vers elle et affiche ses informations autour.
// Le zoom anime le viewBox du SVG : l'île étant vectorielle, elle reste nette à tous les niveaux.

const zoom = {
    scene: document.querySelector('#scene'),
    ile: document.querySelector('#ile'),
    vue: document.querySelector('#vue-plante'),
    indice: document.querySelector('#indice'),
    fiches: document.querySelector('#fiches'),
    retour: document.querySelector('#retour-massif'),
    precedente: document.querySelector('#plante-precedente'),
    suivante: document.querySelector('#plante-suivante'),
};

const CADRE_MASSIF = { x: 0, y: 0, largeur: 600, hauteur: 520 };
const LARGEUR_ZOOM = 170; // largeur du cadre zoomé, en unités du viewBox (le massif en fait 600)
const DUREE_ZOOM = 800; // en millisecondes
const SEUIL_BALAYAGE = 50; // en pixels, pour distinguer un balayage d'un simple toucher
const CLE_INDICE = 'herbier-indice-vu';

let plantsAffiches = []; // les plants du dernier affichage, dans l'ordre des numéros
let codeFocus = null; // le plant zoomé, ou null quand on voit tout le massif
let animationEnCours = null;

// ---------- Appelé par dashboard.js à chaque rafraîchissement ----------

function actualiserZoom(plants) {
    plantsAffiches = plants;
    if (!codeFocus) return;

    const plant = plants.find((p) => p.code === codeFocus);
    if (!plant) {
        revenirAuMassif();
        return;
    }
    // L'île vient d'être redessinée : on remet les classes de focus et on met à jour les valeurs
    marquerFocus();
    remplirVuePlante(plant);
}

// ---------- Zoomer et dézoomer ----------

// historique : 'ajouter' (nouvelle entrée), 'remplacer' (passer d'une plante à une autre) ou null
function zoomerSur(code, historique) {
    const plant = plantsAffiches.find((p) => p.code === code);
    if (!plant) return;

    if (historique === 'ajouter') history.pushState({ plant: code }, '');
    if (historique === 'remplacer') history.replaceState({ plant: code }, '');

    codeFocus = code;
    marquerFocus();
    remplirVuePlante(plant);
    animerCadre(cadreDeLaPlante(code));
    cacherIndice();
}

function revenirAuMassif() {
    codeFocus = null;
    marquerFocus();
    animerCadre(CADRE_MASSIF);
}

// Le bouton retour de l'app passe par l'historique, pour rester d'accord avec celui du téléphone
function demanderRetour() {
    if (history.state && history.state.plant) history.back();
    else revenirAuMassif();
}

function afficherPlanteVoisine(sens) {
    const index = plantsAffiches.findIndex((p) => p.code === codeFocus);
    if (index === -1) return;
    const voisine = plantsAffiches[(index + sens + plantsAffiches.length) % plantsAffiches.length];
    zoomerSur(voisine.code, 'remplacer');
}

// Le cadre centré sur une plante, avec les mêmes proportions que le massif entier
function cadreDeLaPlante(code) {
    const groupe = zoom.ile.querySelector('.plant[data-code="' + CSS.escape(code) + '"]');
    const x = Number(groupe.dataset.x);
    const y = Number(groupe.dataset.y);
    const hauteur = LARGEUR_ZOOM * CADRE_MASSIF.hauteur / CADRE_MASSIF.largeur;
    // La plante pousse vers le haut depuis sa base : on vise un peu au-dessus de son pied
    return { x: x - LARGEUR_ZOOM / 2, y: y - 35 - hauteur / 2, largeur: LARGEUR_ZOOM, hauteur: hauteur };
}

// Fait glisser le viewBox de son cadre actuel vers le cadre cible
function animerCadre(cible) {
    cancelAnimationFrame(animationEnCours);
    const vb = zoom.ile.viewBox.baseVal;
    const depart = { x: vb.x, y: vb.y, largeur: vb.width, hauteur: vb.height };
    const duree = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : DUREE_ZOOM;
    const debut = performance.now();

    function etape(maintenant) {
        const t = duree === 0 ? 1 : Math.min(1, (maintenant - debut) / duree);
        const e = adoucir(t);
        const cadre = ['x', 'y', 'largeur', 'hauteur'].map((cle) => depart[cle] + (cible[cle] - depart[cle]) * e);
        zoom.ile.setAttribute('viewBox', cadre.map((n) => n.toFixed(2)).join(' '));
        if (t < 1) animationEnCours = requestAnimationFrame(etape);
    }
    animationEnCours = requestAnimationFrame(etape);
}

// Accélère au départ et ralentit à l'arrivée (courbe "ease-in-out" cubique)
function adoucir(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// ---------- Ce qui s'affiche ----------

function marquerFocus() {
    zoom.scene.classList.toggle('en-focus', codeFocus !== null);
    zoom.vue.hidden = codeFocus === null;
    for (const element of document.querySelectorAll('[data-code]')) {
        element.classList.toggle('est-focus', element.dataset.code === codeFocus);
    }
}

function remplirVuePlante(plant) {
    const etat = etatDuPlant(plant);
    const zone = plant.soil_status;
    const humidite = trouverMesure(plant, 'soil_moisture');
    const temperature = trouverMesure(plant, 'soil_temperature');
    const index = plantsAffiches.indexOf(plant);
    const remplir = (selecteur, texte) => { zoom.vue.querySelector(selecteur).textContent = texte; };

    zoom.vue.dataset.etat = etat;
    remplir('.vp-numero', String(index + 1).padStart(2, '0'));
    remplir('.vp-espece', plant.species.common_name);
    remplir('.vp-nom', plant.name);
    remplir('.vp-latin', plant.species.scientific_name);
    remplir('.vp-badge', LIBELLES_ETAT[etat]);
    remplir('.vp-valeur', formaterValeur(humidite, 0));
    remplir('.vp-zone', zone && zone.min !== null
        ? 'Zone idéale de l\'espèce : ' + zone.min + ' à ' + zone.max + ' %'
        : 'Zone idéale inconnue');
    remplir('.vp-temperature', formaterValeur(temperature, 1));
    remplir('.vp-heure', humidite && humidite.t ? formaterHeure(humidite.t) : '—');
    remplirJauge(zoom.vue.querySelector('.jauge'), humidite ? humidite.v : null, zone);
}

// ---------- L'indice du premier lancement ----------

function lireIndiceVu() {
    try { return localStorage.getItem(CLE_INDICE) === 'oui'; } catch (erreur) { return false; }
}

function cacherIndice() {
    zoom.indice.hidden = true;
    zoom.scene.classList.remove('avec-indice');
    try { localStorage.setItem(CLE_INDICE, 'oui'); } catch (erreur) { /* stockage indisponible : sans gravité */ }
}

if (!lireIndiceVu()) {
    zoom.indice.hidden = false;
    zoom.scene.classList.add('avec-indice');
}

// ---------- Les gestes ----------

let departBalayage = null;
let vientDeBalayer = false; // un balayage se termine par un "click" qu'il faut ignorer

zoom.scene.addEventListener('pointerdown', (evenement) => {
    departBalayage = { x: evenement.clientX, y: evenement.clientY };
});

zoom.scene.addEventListener('pointerup', (evenement) => {
    if (!departBalayage || !codeFocus) return;
    const dx = evenement.clientX - departBalayage.x;
    const dy = evenement.clientY - departBalayage.y;
    departBalayage = null;
    if (Math.abs(dx) > SEUIL_BALAYAGE && Math.abs(dx) > Math.abs(dy)) {
        vientDeBalayer = true;
        afficherPlanteVoisine(dx < 0 ? 1 : -1);
    }
});

zoom.ile.addEventListener('click', (evenement) => {
    if (vientDeBalayer) {
        vientDeBalayer = false;
        return;
    }
    const plante = evenement.target.closest('.plant');
    if (plante && plante.dataset.code !== codeFocus) {
        zoomerSur(plante.dataset.code, codeFocus ? 'remplacer' : 'ajouter');
    }
});

// Sur ordinateur, les fiches mènent aussi au zoom
function ouvrirDepuisFiche(evenement) {
    const fiche = evenement.target.closest('.fiche');
    if (!fiche) return;
    zoomerSur(fiche.dataset.code, codeFocus ? 'remplacer' : 'ajouter');
    zoom.scene.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

zoom.fiches.addEventListener('click', ouvrirDepuisFiche);
zoom.fiches.addEventListener('keydown', (evenement) => {
    if (evenement.key === 'Enter' || evenement.key === ' ') {
        evenement.preventDefault();
        ouvrirDepuisFiche(evenement);
    }
});

zoom.retour.addEventListener('click', demanderRetour);
zoom.precedente.addEventListener('click', () => afficherPlanteVoisine(-1));
zoom.suivante.addEventListener('click', () => afficherPlanteVoisine(1));

document.addEventListener('keydown', (evenement) => {
    if (!codeFocus) return;
    if (evenement.key === 'Escape') demanderRetour();
    if (evenement.key === 'ArrowLeft') afficherPlanteVoisine(-1);
    if (evenement.key === 'ArrowRight') afficherPlanteVoisine(1);
});

// Le bouton retour du téléphone (ou du navigateur)
window.addEventListener('popstate', (evenement) => {
    const code = evenement.state && evenement.state.plant;
    if (code) zoomerSur(code, null);
    else revenirAuMassif();
});
