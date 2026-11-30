// Le dashboard : lit le tracker, remplit la planche et les fiches, puis recommence chaque minute

const elements = {
    numero: document.querySelector('#numero'),
    zone: document.querySelector('#zone'),
    ile: document.querySelector('#ile'),
    verdict: document.querySelector('#verdict'),
    humidite: document.querySelector('#humidite'),
    jaugeMassif: document.querySelector('#jauge-massif'),
    zoneCommune: document.querySelector('#zone-commune'),
    temperature: document.querySelector('#temperature'),
    heure: document.querySelector('#heure'),
    alerte: document.querySelector('#alerte'),
    nombrePlants: document.querySelector('#nombre-plants'),
    fiches: document.querySelector('#fiches'),
    modeleFiche: document.querySelector('#modele-fiche'),
    resume: document.querySelector('#resume'),
};

let derniereMiseAJour = null; // heure du dernier affichage réussi

async function afficherTableauDeBord() {
    try {
        const tracker = await lireApi('/ar/trackers/' + MON_TRACKER);
        const plants = await lirePlants(tracker.plants);

        afficherEntete(tracker);
        afficherMassif(plants);
        afficherFiches(plants);
        actualiserZoom(plants);
        derniereMiseAJour = new Date();
    } catch (erreur) {
        afficherPanne();
    }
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
    // La ligne de résumé, seule information affichée sur téléphone en dehors de l'île
    elements.resume.textContent = elements.verdict.textContent + ' · ' + formaterValeur(humidite, 0);

    const zone = calculerZoneCommune(plants);
    remplirJauge(elements.jaugeMassif, humidite ? humidite.v : null, zone);
    elements.zoneCommune.textContent = zone
        ? 'Tous les plants sont bien entre ' + zone.min + ' et ' + zone.max + ' %.'
        : '';

    afficherFraicheur(humidite);
    dessinerIle(elements.ile, plants, {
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
    if (!mesure || !mesure.t) {
        elements.heure.textContent = '—';
        definirAlerte('La sonde n\'a encore rien envoyé.');
        return;
    }
    elements.heure.textContent = formaterHeure(mesure.t);
    definirAlerte(estAncienne(mesure.t)
        ? 'La sonde n\'a rien envoyé depuis ' + formaterHeure(mesure.t) + '. Les valeurs peuvent avoir changé.'
        : null);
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
    elements.resume.textContent = 'Données indisponibles';
    definirAlerte('Impossible de joindre l\'API du jardin. Nouvel essai dans une minute.');
    dessinerIle(elements.ile, [], { humidite: null, temperature: null, etat: 'unknown' });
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

// 0 devient "01" : le même numéro sur la fiche et sur l'île
function numeroPlanche(index) {
    return String(index + 1).padStart(2, '0');
}

afficherTableauDeBord();
setInterval(afficherTableauDeBord, DELAI_RAFRAICHISSEMENT);
