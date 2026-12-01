// Le dashboard : lit le tracker, remplit la planche et les fiches, puis recommence chaque minute

const elements = {
    numero: document.querySelector('#numero'),
    zone: document.querySelector('#zone'),
    verdict: document.querySelector('#verdict'),
    humidite: document.querySelector('#humidite'),
    jaugeMassif: document.querySelector('#jauge-massif'),
    zoneCommune: document.querySelector('#zone-commune'),
    temperature: document.querySelector('#temperature'),
    heure: document.querySelector('#heure'),
    ageMesure: document.querySelector('#age-mesure'),
    alerte: document.querySelector('#alerte'),
    nombrePlants: document.querySelector('#nombre-plants'),
    fiches: document.querySelector('#fiches'),
    modeleFiche: document.querySelector('#modele-fiche'),
    enCeMoment: document.querySelector('#en-ce-moment'),
    graduations: document.querySelector('.graduations'),
    aiguilleHeures: document.querySelector('#aiguille-heures'),
    aiguilleMinutes: document.querySelector('#aiguille-minutes'),
};

// Ce que dit chaque plant dans « En ce moment… », selon l'état de son sol
const PHRASES_ETAT = {
    ok: 'va bien',
    dry: 'a soif',
    wet: 'a les pieds dans l\'eau',
    unknown: 'attend une mesure',
};

// ---------- Démo : forcer une situation pour la montrer ----------
// index.html?demo=froid, ?demo=sec, ?demo=froid,humide… Les vraies mesures sont lues, puis modifiées
// avant l'affichage : tout le reste du code les traite comme de vraies données.
//   froid    : sol à 2 °C, l'herbe de l'île se couvre de givre
//   sec      : tous les plants ont soif (4 %)          humide  : tous ont trop d'eau (28 %)
//   melange  : le 1er plant a soif, le 2e a trop d'eau, les autres vont bien
//   inconnu  : la sonde n'a rien envoyé                 ancienne : dernière mesure il y a 2 h
//   panne    : l'API ne répond pas
const DEMO = (new URLSearchParams(location.search).get('demo') || '').split(',').filter(Boolean);

function appliquerDemo(plants) {
    if (DEMO.length === 0) return plants;
    return plants.map((original, rang) => {
        const plant = structuredClone(original); // on ne touche pas aux données lues
        const regler = (capteur, valeur) => {
            const mesure = trouverMesure(plant, capteur);
            if (mesure) mesure.v = valeur;
        };
        const etat = (nouveau) => { plant.soil_status = { ...plant.soil_status, state: nouveau }; };

        if (DEMO.includes('froid')) regler('soil_temperature', 2);
        if (DEMO.includes('sec') || (DEMO.includes('melange') && rang === 0)) {
            etat('dry');
            regler('soil_moisture', 4);
        }
        if (DEMO.includes('humide') || (DEMO.includes('melange') && rang === 1)) {
            etat('wet');
            regler('soil_moisture', 28);
        }
        if (DEMO.includes('ancienne')) {
            const ilYADeuxHeures = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
            for (const mesure of plant.latest || []) mesure.t = ilYADeuxHeures;
        }
        if (DEMO.includes('inconnu')) {
            plant.latest = [];
            etat('unknown');
        }
        return plant;
    });
}

let derniereMiseAJour = null; // heure du dernier affichage réussi
let lectureEnCours = false; // vrai pendant qu'on attend l'API

async function afficherTableauDeBord() {
    // Si l'API met plus d'une minute à répondre, on n'empile pas une deuxième lecture par-dessus la première
    if (lectureEnCours) return;
    lectureEnCours = true;

    // Le try ne protège que la lecture de l'API : c'est la seule panne qu'on sait expliquer à l'écran
    let tracker;
    let plants;
    try {
        if (DEMO.includes('panne')) throw new Error('démo : API injoignable');
        tracker = await lireApi('/ar/trackers/' + MON_TRACKER);
        plants = appliquerDemo(await lirePlants(tracker.plants));
    } catch (erreur) {
        afficherPanne();
        return;
    } finally {
        lectureEnCours = false; // finally passe aussi après le return : la lecture suivante pourra partir
    }

    // Les données sont là. Une erreur à partir d'ici serait un bug d'affichage, pas une panne d'API :
    // on la laisse apparaître dans la console au lieu de la déguiser en « API injoignable ».
    afficherEntete(tracker);
    afficherMassif(plants);
    afficherFiches(plants);
    afficherEnCeMoment(plants);
    actualiserZoom(plants);
    derniereMiseAJour = new Date();
}

// "T10 · Nord-est" devient un surtitre "T10" et un grand titre "Nord-est"
function afficherEntete(tracker) {
    const morceaux = tracker.name.split('·').map((morceau) => morceau.trim());
    elements.numero.textContent = morceaux.length > 1 ? morceaux[0] : tracker.slug;
    elements.zone.textContent = morceaux[morceaux.length - 1];
    document.title = 'Herbier connecté · ' + tracker.name;
}

function afficherMassif(plants) {
    const etat = etatDuMassif(plants);
    document.body.dataset.etat = etat;
    elements.verdict.textContent = composerVerdict(plants);

    // Tous nos plants partagent la même sonde : le premier suffit pour les mesures du sol
    const reference = plants[0];
    const humidite = reference ? trouverMesure(reference, 'soil_moisture') : null;
    const temperature = reference ? trouverMesure(reference, 'soil_temperature') : null;

    elements.humidite.textContent = formaterValeur(humidite, 0);
    elements.temperature.textContent = formaterValeur(temperature, 1);

    const zone = calculerZoneCommune(plants);
    remplirJauge(elements.jaugeMassif, humidite ? humidite.v : null, zone);
    elements.zoneCommune.textContent = zone
        ? 'Tous les plants sont bien entre ' + zone.min + ' et ' + zone.max + ' %.'
        : '';

    afficherFraicheur(humidite);
    dessinerVueIle(plants, {
        humidite: humidite ? humidite.v : null,
        temperature: temperature ? temperature.v : null,
        etat: etat,
    });
}

// La plage où toutes les espèces sont bien : le plus haut des minimums, le plus bas des maximums
function calculerZoneCommune(plants) {
    const zones = plants.map((plant) => plant.soil_status).filter((zone) => zone && zone.min !== null);
    if (zones.length === 0) return null;
    return {
        min: Math.max(...zones.map((zone) => zone.min)),
        max: Math.min(...zones.map((zone) => zone.max)),
    };
}

function afficherFraicheur(mesure) {
    reglerHorloge(mesure && mesure.t ? mesure.t : null);
    if (!mesure || !mesure.t) {
        elements.heure.textContent = '—';
        elements.ageMesure.textContent = 'dernière mesure';
        definirAlerte('La sonde n\'a encore rien envoyé.');
        return;
    }
    elements.heure.textContent = formaterHeure(mesure.t);
    elements.ageMesure.textContent = 'dernière mesure, ' + formaterAge(mesure.t);
    definirAlerte(estAncienne(mesure.t)
        ? 'La sonde n\'a rien envoyé depuis ' + formaterHeure(mesure.t) + '. Les valeurs peuvent avoir changé.'
        : null);
}

// "à l'instant", "il y a 4 min", "il y a 1 h 05" : recalculé à chaque rafraîchissement, donc chaque minute
function formaterAge(dateIso) {
    const minutes = Math.floor((Date.now() - new Date(dateIso).getTime()) / 60000);
    if (Number.isNaN(minutes)) return 'heure inconnue'; // date illisible renvoyée par l'API
    if (minutes < 1) return 'à l\'instant';
    if (minutes < 60) return 'il y a ' + minutes + ' min';
    return 'il y a ' + Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0');
}

// L'API ne répond pas : on le dit, et on garde les dernières valeurs si on en a
function afficherPanne() {
    if (derniereMiseAJour) {
        definirAlerte('Connexion à l\'API perdue. Valeurs de ' + formaterHeure(derniereMiseAJour.toISOString())
            + ', nouvel essai dans une minute.');
        return;
    }
    document.body.dataset.etat = 'unknown';
    elements.zone.textContent = 'Hors ligne';
    elements.verdict.textContent = 'Données indisponibles';
    reglerHorloge(null); // pas d'heure à montrer : les aiguilles disparaissent
    definirAlerte('Impossible de joindre l\'API du jardin. Nouvel essai dans une minute.');
    dessinerVueIle([], { humidite: null, temperature: null, etat: 'unknown' });
}

// ---------- L'horloge : l'heure de Paris de la dernière mesure ----------

// Les douze graduations du cadran, dessinées une seule fois
function construireCadran() {
    for (let i = 0; i < 12; i++) {
        const graduation = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        const grande = i % 3 === 0; // 12, 3, 6 et 9 plus marquées
        graduation.setAttribute('x1', 50);
        graduation.setAttribute('y1', 7);
        graduation.setAttribute('x2', 50);
        graduation.setAttribute('y2', grande ? 15 : 12);
        graduation.setAttribute('stroke-width', grande ? 2.5 : 1.2);
        graduation.setAttribute('transform', 'rotate(' + i * 30 + ' 50 50)');
        elements.graduations.append(graduation);
    }
}

// formaterHeure donne déjà l'heure de Paris ("12:08") : on la réutilise pour placer les aiguilles
function reglerHorloge(dateIso) {
    const visible = dateIso !== null;
    elements.aiguilleHeures.style.visibility = visible ? '' : 'hidden';
    elements.aiguilleMinutes.style.visibility = visible ? '' : 'hidden';
    if (!visible) return;
    const [heures, minutes] = formaterHeure(dateIso).split(':').map(Number);
    // L'aiguille des heures avance aussi avec les minutes : à 12:30, elle est entre le 12 et le 1
    const angleHeures = (heures % 12) * 30 + minutes * 0.5;
    elements.aiguilleHeures.setAttribute('transform', 'rotate(' + angleHeures + ' 50 50)');
    elements.aiguilleMinutes.setAttribute('transform', 'rotate(' + minutes * 6 + ' 50 50)');
}

// ---------- En ce moment… : une phrase par plant ----------

function afficherEnCeMoment(plants) {
    elements.enCeMoment.replaceChildren(...plants.map((plant) => {
        const etat = etatDuPlant(plant);
        const ligne = document.createElement('li');
        const nom = document.createElement('em');
        nom.textContent = plant.name;
        ligne.dataset.etat = etat;
        ligne.append(nom, ' ' + PHRASES_ETAT[etat]);
        return ligne;
    }));
}

function definirAlerte(message) {
    elements.alerte.textContent = message || '';
    elements.alerte.hidden = !message;
}

function afficherFiches(plants) {
    elements.nombrePlants.textContent = '(' + plants.length + ')';
    elements.fiches.replaceChildren(...plants.map(creerFiche));
}

// Une fiche d'herbier par plant : la même fonction sert pour tous
function creerFiche(plant, index) {
    const fiche = elements.modeleFiche.content.firstElementChild.cloneNode(true);
    const etat = etatDuPlant(plant);
    const zone = plant.soil_status;
    const humidite = trouverMesure(plant, 'soil_moisture');

    fiche.dataset.code = plant.code;
    fiche.dataset.etat = etat;
    fiche.querySelector('.fiche-numero').textContent = numeroPlanche(index);
    dessinerVignette(fiche.querySelector('.fiche-vignette'), plant);
    fiche.querySelector('.fiche-badge').textContent = LIBELLES_ETAT[etat];
    fiche.querySelector('.fiche-nom').textContent = plant.name;
    fiche.querySelector('.fiche-espece').textContent = plant.species.common_name;
    fiche.querySelector('.fiche-latin').textContent = plant.species.scientific_name;
    fiche.querySelector('.fiche-zone').textContent = zone && zone.min !== null
        ? 'Zone idéale ' + zone.min + ' à ' + zone.max + ' %'
        : 'Zone idéale inconnue';

    remplirJauge(fiche.querySelector('.jauge'), humidite ? humidite.v : null, zone);
    return fiche;
}

// Les pictos low-poly de Lilian, un par espèce (assets/low-poly/picto-*.svg)
const PICTOS = ['aloes', 'ciste', 'echeveria', 'euphorbe', 'joubarbe'];

// La vignette de la fiche : le picto de l'espèce, ou à défaut la silhouette de ile.js.
// Tout est mis dans un <g> : style.css le grise ou le jaunit selon l'état, picto comme silhouette.
function dessinerVignette(svg, plant) {
    const groupe = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const classe = classeEspece(plant);
    if (PICTOS.includes(classe)) {
        const picto = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        picto.setAttribute('href', 'assets/low-poly/picto-' + classe + '.svg');
        // Le picto est carré (64 × 64) : on le cale en bas du cadre de la vignette (viewBox -60 -110 120 130)
        picto.setAttribute('x', -60);
        picto.setAttribute('y', -100);
        picto.setAttribute('width', 120);
        picto.setAttribute('height', 120);
        groupe.append(picto);
    } else {
        const silhouette = choisirSilhouette(plant);
        groupe.setAttribute('class', 'plant-' + silhouette.classe);
        groupe.setAttribute('transform', 'scale(1.5)');
        groupe.append(...silhouette.dessiner());
    }
    svg.replaceChildren(groupe);
}

// 0 devient "01" : le même numéro sur la fiche et sur l'île
function numeroPlanche(index) {
    return String(index + 1).padStart(2, '0');
}

construireCadran();
afficherTableauDeBord();
setInterval(afficherTableauDeBord, DELAI_RAFRAICHISSEMENT);
