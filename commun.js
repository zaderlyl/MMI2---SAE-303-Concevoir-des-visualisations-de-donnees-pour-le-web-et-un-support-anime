// Code partagé par le dashboard et le mode AR

// Réglages du groupe : ce sont les seules lignes à adapter
const API = 'https://web-mmi2.iutbeziers.fr/~damien.marill/jardin-api';
const MON_TRACKER = 't10-nord-est';
const PACK = 'fake-pack'; // à remplacer par le vrai pack quand il sera annoncé
// DÉVELOPPEMENT : le pack de test ne contient pas notre tracker. Ce marqueur du pack joue son rôle
// (même île, mêmes mesures) pour tester l'AR en visant son image sur un écran.
// À mettre à null quand le vrai pack sera annoncé.
const TRACKER_SIMULE = 'fake-1';

// Échelle des jauges d'humidité : les zones des espèces montent jusqu'à 25 %
const HUMIDITE_MAX = 30;
const DELAI_RAFRAICHISSEMENT = 60 * 1000; // les sondes n'envoient pas plus souvent
const AGE_MAX_MESURE = 60 * 60 * 1000; // au-delà d'une heure, la mesure est jugée ancienne

const ETATS_CONNUS = ['ok', 'dry', 'wet', 'unknown'];

async function lireApi(chemin) {
    const reponse = await fetch(API + chemin);
    if (!reponse.ok) throw new Error(chemin + ' a répondu ' + reponse.status);
    const json = await reponse.json();
    return json.data;
}

// La fiche complète de chaque plant (dernières mesures, état du sol), en parallèle
function lirePlants(plants) {
    return Promise.all(plants.map((plant) => lireApi('/plants/' + plant.code)));
}

// La dernière mesure d'un capteur donné, ou null si le plant n'en a pas
function trouverMesure(plant, capteur) {
    // Un plant sans aucune mesure peut arriver sans "latest" : on le traite comme une liste vide
    return (plant.latest || []).find((mesure) => mesure.sensor === capteur) || null;
}

// "15 %", "11,1 °C", ou un tiret quand la sonde n'a rien envoyé
function formaterValeur(mesure, decimales) {
    if (!mesure || mesure.v === null) return '—';
    const nombre = mesure.v.toLocaleString('fr-FR', { maximumFractionDigits: decimales });
    return mesure.unit ? nombre + ' ' + mesure.unit : nombre;
}

// L'API donne des dates en UTC : on les affiche à l'heure de Paris
function formaterHeure(dateIso) {
    return new Date(dateIso).toLocaleTimeString('fr-FR', {
        timeZone: 'Europe/Paris',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function estAncienne(dateIso) {
    return Date.now() - new Date(dateIso).getTime() > AGE_MAX_MESURE;
}

// ok, dry, wet ou unknown. Toute valeur inattendue est traitée comme inconnue.
function etatDuPlant(plant) {
    const etat = plant.soil_status ? plant.soil_status.state : 'unknown';
    return ETATS_CONNUS.includes(etat) ? etat : 'unknown';
}

// L'état du massif entier : un plant en souffrance suffit à le signaler
function etatDuMassif(plants) {
    const etats = plants.map(etatDuPlant);
    if (etats.includes('dry')) return 'dry';
    if (etats.includes('wet')) return 'wet';
    if (etats.length === 0 || etats.every((etat) => etat === 'unknown')) return 'unknown';
    return 'ok';
}

// Une phrase qui résume le massif : "Tout le massif va bien", "Mistral a soif"…
function composerVerdict(plants) {
    if (plants.length === 0) return 'Aucun plant rattaché à ce tracker';

    const nomsParEtat = { ok: [], dry: [], wet: [], unknown: [] };
    for (const plant of plants) nomsParEtat[etatDuPlant(plant)].push(plant.name);

    if (nomsParEtat.unknown.length === plants.length) return 'La sonde ne répond plus';

    const phrases = [];
    if (nomsParEtat.dry.length) phrases.push(decrireGroupe(nomsParEtat.dry, 'a soif', 'ont soif'));
    if (nomsParEtat.wet.length) phrases.push(decrireGroupe(nomsParEtat.wet, 'a trop d\'eau', 'ont trop d\'eau'));
    if (phrases.length === 0) return 'Tout le massif va bien';
    return phrases.join(' · ');
}

function decrireGroupe(noms, verbeSingulier, verbePluriel) {
    if (noms.length === 1) return noms[0] + ' ' + verbeSingulier;
    if (noms.length === 2) return noms.join(' et ') + ' ' + verbePluriel;
    return noms.length + ' plants ' + verbePluriel;
}

// L'espèce d'un plant, reconnue d'après son nom scientifique. Le nom obtenu ("ciste"…) sert partout :
// la silhouette de l'île SVG (ile.js) et l'objet du modèle 3D (scene3d.js, ar.js)
const ESPECES = [
    { motif: /aloe/i, classe: 'aloes' },
    { motif: /echeveria/i, classe: 'echeveria' },
    { motif: /sempervivum/i, classe: 'joubarbe' },
    { motif: /euphorbia/i, classe: 'euphorbe' },
    { motif: /cistus/i, classe: 'ciste' },
];

function classeEspece(plant) {
    const nom = plant.species.scientific_name || plant.species.slug || '';
    const espece = ESPECES.find((candidate) => candidate.motif.test(nom));
    return espece ? espece.classe : 'generique';
}

const LIBELLES_ETAT = {
    ok: 'Sol correct',
    dry: 'Trop sec',
    wet: 'Trop humide',
    unknown: 'Pas de mesure',
};

// Place la zone correcte et le repère de la valeur sur une jauge de 0 à HUMIDITE_MAX
function remplirJauge(jauge, valeur, zone) {
    const enPourcent = (nombre) => Math.min(100, Math.max(0, nombre / HUMIDITE_MAX * 100));
    const zoneConnue = zone && zone.min !== null && zone.min !== undefined;
    jauge.style.setProperty('--debut', zoneConnue ? enPourcent(zone.min) : 0);
    jauge.style.setProperty('--fin', zoneConnue ? enPourcent(zone.max) : 0);
    jauge.style.setProperty('--valeur', valeur === null ? 0 : enPourcent(valeur));
    jauge.classList.toggle('sans-valeur', valeur === null);
}

// Remplit une carte de plante : la vue plante du dashboard ou une carte du panneau AR.
// carte : l'élément qui contient les .vp-nom, .vp-valeur, .jauge… ; numero : sa place dans le massif (1, 2…)
function remplirCartePlante(carte, plant, numero) {
    const etat = etatDuPlant(plant);
    const zone = plant.soil_status;
    const humidite = trouverMesure(plant, 'soil_moisture');
    const temperature = trouverMesure(plant, 'soil_temperature');
    const remplir = (selecteur, texte) => { carte.querySelector(selecteur).textContent = texte; };

    carte.dataset.etat = etat;
    remplir('.vp-numero', String(numero).padStart(2, '0'));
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
    remplirJauge(carte.querySelector('.jauge'), humidite ? humidite.v : null, zone);
}

// ---------- Animation partagée par le zoom SVG (ile.js) et le zoom 3D (scene3d.js) ----------

const DUREE_ZOOM = 800; // en millisecondes

// 0 si la personne a demandé à réduire les animations dans son système
function dureeAnimation() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : DUREE_ZOOM;
}

// Accélère au départ et ralentit à l'arrivée (courbe "ease-in-out" cubique)
function adoucir(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
// ---------- 3D partagée par l'île du dashboard (scene3d.js) et le mode AR (ar.js) ----------
// Le GLB ne stocke pas de normales, pour être plus léger (voir assets/low-poly/README.md) : on les calcule ici.
// toNonIndexed() donne à chaque triangle ses propres sommets ; computeVertexNormals() leur donne alors
// la normale de leur facette. Résultat : des facettes nettes, le style low-poly.
function calculerNormalesPlates(objet) {
    if (objet.geometry.getAttribute('normal')) return; // un modèle qui a déjà ses normales les garde
    objet.geometry = objet.geometry.toNonIndexed();
    objet.geometry.computeVertexNormals();
}

// Les sommets du modèle sont déjà placés dans le repère de l'île : le pivot de chaque plante est au centre de l'île.
// On déplace la géométrie pour que le pivot soit au pied de la plante : elle pourra pencher ou grandir depuis sa base.
// Pas de "new THREE.Vector3" ici : dans le dashboard, THREE n'existe que dans le module scene3d.js.
// On part d'un vecteur de la boîte (clone) : il vient du bon three.js, celui du dashboard ou celui d'A-Frame.
function poserSurSaBase(objet) {
    objet.geometry.computeBoundingBox();
    const boite = objet.geometry.boundingBox;
    const pied = boite.min.clone(); // y : le bas de la plante
    pied.x = (boite.min.x + boite.max.x) / 2;
    pied.z = (boite.min.z + boite.max.z) / 2;
    objet.geometry.translate(-pied.x, -pied.y, -pied.z);
    objet.position.add(pied);
}

// Le modèle n'a qu'un exemplaire de chaque espèce. Un deuxième plant de la même espèce (nos deux Cistes)
// reçoit une copie, posée à l'un de ces emplacements libres [x, z]. Positions provisoires, à confirmer avec Lilian.
const EMPLACEMENTS_COPIES = [[-0.62, 0.62], [0.74, -0.6], [0.8, 0.62]];
const ECHELLE_COPIE = 0.8;