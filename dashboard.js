// Le dashboard : lit le tracker, la météo et la semaine, remplit la page, puis recommence chaque minute

const elements = {
    numero: document.querySelector('#numero'),
    zone: document.querySelector('#zone'),
    verdict: document.querySelector('#verdict'),
    goutteSol: document.querySelector('#goutte-sol'),
    etatSol: document.querySelector('#etat-sol'),
    zoneCommune: document.querySelector('#zone-commune'),
    temperature: document.querySelector('#temperature'),
    humiditeSemaine: document.querySelector('#humidite-semaine'),
    tendance: document.querySelector('#tendance'),
    relief: document.querySelector('#relief'),
    legendeSemaine: document.querySelector('#legende-semaine'),
    barres: document.querySelector('#barres'),
    heure: document.querySelector('#heure'),
    ageMesure: document.querySelector('#age-mesure'),
    alerte: document.querySelector('#alerte'),
    nombrePlants: document.querySelector('#nombre-plants'),
    fiches: document.querySelector('#fiches'),
    modeleFiche: document.querySelector('#modele-fiche'),
};

let donnees = null; // la dernière lecture réussie : { tracker, plants, meteo, historique }
let derniereMiseAJour = null; // l'heure de cette lecture
let apiEnPanne = false;
let lectureEnCours = false; // vrai pendant qu'on attend l'API

async function actualiser() {
    // Si l'API met plus d'une minute à répondre, on n'empile pas une deuxième lecture par-dessus la première
    if (lectureEnCours) return;
    lectureEnCours = true;
    try {
        await lireSol();
        afficher(); // le sol d'abord : c'est l'information principale
        if (!apiEnPanne) {
            await lireComplements();
            afficher();
        }
    } finally {
        lectureEnCours = false;
    }
}

async function lireSol() {
    // Le try ne protège que la lecture de l'API : c'est la seule panne qu'on sait expliquer à l'écran.
    // Une erreur d'affichage reste visible dans la console au lieu d'être déguisée en « API injoignable ».
    try {
        const tracker = await lireApi('/ar/trackers/' + MON_TRACKER);
        const plants = await lirePlants(tracker.plants);
        donnees = { ...donnees, tracker, plants };
        derniereMiseAJour = new Date();
        apiEnPanne = false;
    } catch (erreur) {
        console.warn('API injoignable :', erreur.message);
        apiEnPanne = true;
    }
}

// La météo et l'historique complètent le sol : leur panne ne le cache pas
async function lireComplements() {
    const avecSonde = donnees.tracker.plants.find((plant) => plant.device);
    const [meteo, historique] = await Promise.allSettled([
        lireMeteo(),
        avecSonde ? lireHistorique(avecSonde.device.device_id) : Promise.reject(new Error('aucune sonde')),
    ]);
    for (const lecture of [meteo, historique]) {
        if (lecture.status === 'rejected') console.warn('Complément illisible :', lecture.reason.message);
    }
    donnees.meteo = meteo.status === 'fulfilled' ? meteo.value : null;
    // Historique illisible : on garde celui d'avant s'il y en a un, et on le signale (afficherFraicheur)
    if (historique.status === 'fulfilled') donnees.historique = historique.value;
    else donnees.historique = donnees.historique ? { ...donnees.historique, incomplet: true } : null;
}

// Redessine toute la page à partir de la dernière lecture (et de la démo, si elle est ouverte)
function afficher() {
    if (demo.situations.has('panne')) {
        afficherPanne(false);
        return;
    }
    if (!donnees) {
        if (apiEnPanne) afficherPanne(false);
        return;
    }
    const vue = appliquerDemo(construireVue(donnees));
    afficherEntete(donnees.tracker);
    afficherMassif(vue);
    afficherSemaine(vue.semaine, calculerZoneCommune(vue.plants));
    afficherMeteo(vue.meteo);
    afficherFiches(vue.plants);
    actualiserZoom(vue.plants);
    if (apiEnPanne) afficherPanne(true);
}

// "T10 · Nord-est" devient un surtitre "T10" et un grand titre "Nord-est"
function afficherEntete(tracker) {
    const morceaux = tracker.name.split('·').map((morceau) => morceau.trim());
    elements.numero.textContent = morceaux.length > 1 ? morceaux[0] : tracker.slug;
    elements.zone.textContent = morceaux[morceaux.length - 1];
    document.title = 'Herbier connecté · ' + tracker.name;
}

// Le sol maintenant : le verdict, la goutte, la température et l'île
function afficherMassif(vue) {
    const { plants } = vue;
    const etat = etatDuMassif(plants);
    document.body.dataset.etat = etat;
    elements.verdict.textContent = composerVerdict(plants);
    // Rien à signaler quand tout va bien : la phrase n'apparaît que s'il y a un souci
    elements.verdict.hidden = plants.length > 0 && plants.every((plant) => etatDuPlant(plant) === 'ok');

    const reference = plantDeReference(plants);
    const humidite = reference ? trouverMesure(reference, 'soil_moisture') : null;
    const temperature = reference ? trouverMesure(reference, 'soil_temperature') : null;
    const zone = calculerZoneCommune(plants);

    dessinerGoutte(elements.goutteSol, humidite, zone);
    elements.etatSol.textContent = LIBELLES_ETAT[etat];
    elements.zoneCommune.textContent = zone ? 'Zone idéale ' + zone.min + ' à ' + zone.max + '\u00a0%' : '';
    elements.humiditeSemaine.textContent = formaterValeur(humidite, 1);
    elements.temperature.textContent = formaterValeur(temperature, 1);

    afficherFraicheur(humidite, plants.filter((plant) => plant.injoignable), vue);
    dessinerVueIle(plants, {
        humidite: humidite ? humidite.v : null,
        temperature: temperature ? temperature.v : null,
        etat: etat,
    });
}

function afficherSemaine(semaine, zone) {
    // semaine vaut undefined tant qu'on lit, null si la lecture a échoué : les graphiques disent lequel
    elements.legendeSemaine.textContent = dessinerRelief(elements.relief, semaine && semaine.humidite, zone);
    dessinerBarres(elements.barres, semaine && semaine.temperature);
    elements.tendance.textContent = decrireTendance(semaine && semaine.humidite);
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

// L'heure de la dernière mesure, et l'alerte quand quelque chose manque : la sonde, un plant ou la météo
function afficherFraicheur(mesure, injoignables, { meteo, historiqueIncomplet }) {
    const date = mesure && mesure.t ? mesure.t : null;
    elements.heure.textContent = date ? formaterHeure(date) : '—';
    elements.ageMesure.textContent = date ? '(' + formaterAge(date) + ')' : '';

    const messages = [];
    if (!date) messages.push('La sonde n\'a encore rien envoyé.');
    else if (estAncienne(date)) {
        messages.push('La sonde n\'a rien envoyé depuis ' + formaterHeure(date) + '. Les valeurs peuvent avoir changé.');
    }
    if (injoignables.length) {
        const noms = injoignables.map((plant) => plant.name).join(', ');
        messages.push('Lecture impossible pour ' + noms + '. Nouvel essai dans une minute.');
    }
    if (meteo === null) messages.push('Météo indisponible pour le moment.');
    else if (meteo && meteo.date && estAncienne(meteo.date)) {
        messages.push('La station météo n\'a rien envoyé depuis ' + formaterHeure(meteo.date) + '.');
    }
    if (historiqueIncomplet) messages.push('Historique incomplet pour le moment.');
    definirAlerte(messages.join(' '));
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
function afficherPanne(avecValeurs) {
    if (avecValeurs) {
        definirAlerte('Connexion à l\'API perdue. Valeurs de ' + formaterHeure(derniereMiseAJour.toISOString())
            + ', nouvel essai dans une minute.');
        return;
    }
    document.body.dataset.etat = 'unknown';
    elements.zone.textContent = 'Hors ligne';
    elements.verdict.textContent = 'Données indisponibles';
    elements.verdict.hidden = false;
    elements.heure.textContent = '—';
    elements.ageMesure.textContent = '';
    elements.etatSol.textContent = LIBELLES_ETAT.unknown;
    elements.temperature.textContent = '—';
    elements.humiditeSemaine.textContent = '—';
    definirAlerte('Impossible de joindre l\'API du jardin. Nouvel essai dans une minute.');
    dessinerGoutte(elements.goutteSol, null, null);
    afficherSemaine(null, null);
    afficherMeteo(null);
    elements.fiches.replaceChildren();
    actualiserZoom([]);
    dessinerVueIle([], { humidite: null, temperature: null, etat: 'unknown' });
}

function definirAlerte(message) {
    // On n'écrit que si le texte change : un lecteur d'écran ne le répète pas à chaque redessin
    if (elements.alerte.textContent !== message) elements.alerte.textContent = message;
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

// Les cadres vides s'affichent tout de suite, avant la première réponse de l'API
dessinerGoutte(elements.goutteSol, null, null);
afficherSemaine(undefined, null);
installerPanneauDemo(afficher);
// Les graphiques se recalent sur la nouvelle place. On ne redessine qu'eux : sur téléphone, la barre d'adresse
// qui se replie déclenche aussi "resize", et recréer les fiches ferait perdre le focus.
window.addEventListener('resize', () => {
    if (!donnees || demo.situations.has('panne')) return;
    const vue = appliquerDemo(construireVue(donnees));
    afficherSemaine(vue.semaine, calculerZoneCommune(vue.plants));
});
document.querySelector('#voir-mesures').addEventListener('click', () => {
    document.querySelector('.section-fiches').scrollIntoView({ behavior: dureeAnimation() ? 'smooth' : 'auto' });
});
actualiser();
setInterval(actualiser, DELAI_RAFRAICHISSEMENT);
