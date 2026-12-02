// L'interaction de zoom : toucher une plante sur l'île plonge vers elle et affiche ses informations autour.
// Le cadrage lui-même est confié à la vue de l'île active (vueIle, voir ile.js) : SVG ou 3D,
// ce fichier ne s'occupe que du HTML autour (vue plante, historique, gestes).

const zoom = {
    scene: document.querySelector('#scene'),
    vue: document.querySelector('#vue-plante'),
    indice: document.querySelector('#indice'),
    fiches: document.querySelector('#fiches'),
    retour: document.querySelector('#retour-massif'),
    precedente: document.querySelector('#plante-precedente'),
    suivante: document.querySelector('#plante-suivante'),
};

const SEUIL_BALAYAGE = 50; // en pixels, pour distinguer un balayage d'un simple toucher
const SEUIL_TOUCHER = 6; // en pixels : au-delà, le pointeur a glissé (rotation 3D), ce n'est plus un toucher
const CLE_INDICE = 'herbier-indice-vu';

let plantsAffiches = []; // les plants du dernier affichage, dans l'ordre des numéros
let codeFocus = null; // le plant zoomé, ou null quand on voit tout le massif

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
    vueIle.cadrerPlante(code);
    cacherIndice();
}

function revenirAuMassif() {
    codeFocus = null;
    marquerFocus();
    vueIle.cadrerMassif();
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

// ---------- Ce qui s'affiche ----------

function marquerFocus() {
    zoom.scene.classList.toggle('en-focus', codeFocus !== null);
    zoom.vue.hidden = codeFocus === null;
    for (const element of document.querySelectorAll('[data-code]')) {
        element.classList.toggle('est-focus', element.dataset.code === codeFocus);
    }
}

function remplirVuePlante(plant) {
    remplirCartePlante(zoom.vue, plant, plantsAffiches.indexOf(plant) + 1);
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

let departToucher = null; // gardé jusqu'au "click", contrairement à departBalayage remis à zéro au pointerup

zoom.scene.addEventListener('pointerdown', (evenement) => {
    departBalayage = { x: evenement.clientX, y: evenement.clientY };
    departToucher = departBalayage;
});

// Un toucher dans le vide de la scène : ni sur l'île dessinée (le canvas 3D ou le SVG), ni sur une carte ou un bouton
function estToucherDansLeVide(evenement) {
    if (!departToucher) return false;
    const deplacement = Math.hypot(evenement.clientX - departToucher.x, evenement.clientY - departToucher.y);
    if (deplacement > SEUIL_TOUCHER) return false;
    return evenement.target === zoom.scene || evenement.target.matches('canvas, #ile');
}

zoom.scene.addEventListener('pointerup', (evenement) => {
    // En 3D, glisser fait tourner l'île : on change alors de plante avec les flèches
    if (!departBalayage || !codeFocus || vueIle.tourneAuDoigt) return;
    const dx = evenement.clientX - departBalayage.x;
    const dy = evenement.clientY - departBalayage.y;
    departBalayage = null;
    if (Math.abs(dx) > SEUIL_BALAYAGE && Math.abs(dx) > Math.abs(dy)) {
        vientDeBalayer = true;
        afficherPlanteVoisine(dx < 0 ? 1 : -1);
    }
});

// Quelle plante a été touchée ? La vue active répond (SVG : l'élément cliqué, 3D : un rayon)
zoom.scene.addEventListener('click', (evenement) => {
    if (vientDeBalayer) {
        vientDeBalayer = false;
        return;
    }
    const code = vueIle.planteSous(evenement);
    if (code && code !== codeFocus) {
        zoomerSur(code, codeFocus ? 'remplacer' : 'ajouter');
    } else if (!code && codeFocus && estToucherDansLeVide(evenement)) {
        // Toucher à côté de la plante ramène à l'île entière, comme le bouton retour
        demanderRetour();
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
