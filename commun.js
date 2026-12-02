// Code partagé par le dashboard et le mode AR

// Réglages du groupe : ce sont les seules lignes à adapter
const API = 'https://web-mmi2.iutbeziers.fr/~damien.marill/jardin-api';
const MON_TRACKER = 't10-nord-est';
const STATION_METEO = 'station-meteo-jardin1'; // la station météo du jardin, commune à tous les trackers
const PACK = 'jardin'; // le pack commun des trackers T01 à T10 (un seul .mind pour tout le jardin)
// DÉVELOPPEMENT : avec le pack de test 'fake-pack', qui ne contient pas notre tracker, mettre ici
// 'fake-1' : ce marqueur joue alors son rôle (même île, mêmes mesures). null avec le vrai pack.
const TRACKER_SIMULE = null;

// Échelle des jauges d'humidité : les zones des espèces montent jusqu'à 25 %
const HUMIDITE_MAX = 30;
const DELAI_RAFRAICHISSEMENT = 60 * 1000; // les sondes n'envoient pas plus souvent
const AGE_MAX_MESURE = 60 * 60 * 1000; // au-delà d'une heure, la mesure est jugée ancienne
const DELAI_MAX_API = 15 * 1000; // sans réponse après 15 s, on abandonne et on le dit

const ETATS_CONNUS = ['ok', 'dry', 'wet', 'unknown'];

async function lireApi(chemin) {
    // AbortSignal.timeout manque aux vieux téléphones : on lit alors sans limite plutôt que de planter
    const signal = AbortSignal.timeout ? AbortSignal.timeout(DELAI_MAX_API) : undefined;
    const reponse = await fetch(API + chemin, { signal });
    if (!reponse.ok) {
        const erreur = new Error(chemin + ' a répondu ' + reponse.status);
        erreur.statut = reponse.status; // 404 : ce qu'on demande n'existe pas, ce n'est pas une panne
        throw erreur;
    }
    const json = await reponse.json();
    return json.data;
}

// La fiche complète de chaque plant (dernières mesures, état du sol), en parallèle.
// allSettled attend toutes les réponses : un plant en erreur n'emporte pas les autres.
// Si aucun ne répond, c'est une panne : on lève l'erreur pour que la page appelante l'affiche.
async function lirePlants(plants) {
    const lectures = await Promise.allSettled(plants.map((plant) => lireApi('/plants/' + plant.code)));
    if (plants.length > 0 && lectures.every((lecture) => lecture.status === 'rejected')) {
        throw lectures[0].reason;
    }
    return lectures.map((lecture, i) => {
        if (lecture.status === 'fulfilled') return lecture.value;
        console.warn('Plant ' + plants[i].code + ' illisible :', lecture.reason.message);
        return plantInjoignable(plants[i]);
    });
}

// Les plants d'une zone avec peu de requêtes. L'API limite à 120 requêtes par minute et par adresse IP,
// un quota partagé par toute la classe : une requête par plant (lirePlants) le dépasse vite, et les plants
// refusés (erreur 429) passaient en gris. Ici : une requête par sonde (ses dernières mesures valent pour tous
// ses plants) et la zone idéale de chaque espèce, lue une fois par session car elle ne change pas.
// L'état est calculé comme le fait l'API, par etatSelonZone.
async function lirePlantsParSonde(plants) {
    const sondes = [...new Set(plants.filter((plant) => plant.device).map((plant) => plant.device.device_id))];
    const especes = [...new Set(plants.map((plant) => plant.species.slug))];
    const [lecturesSondes, lecturesZones] = await Promise.all([
        Promise.allSettled(sondes.map((sonde) => lireApi('/devices/' + encodeURIComponent(sonde)))),
        Promise.allSettled(especes.map(lireZoneEspece)),
    ]);

    const mesuresParSonde = new Map();
    lecturesSondes.forEach((lecture, i) => {
        if (lecture.status === 'fulfilled') mesuresParSonde.set(sondes[i], lecture.value.latest || []);
        else console.warn('Sonde ' + sondes[i] + ' illisible :', lecture.reason.message);
    });
    // Aucune sonde lisible : c'est une panne, la page appelante l'affiche
    if (sondes.length > 0 && mesuresParSonde.size === 0) throw lecturesSondes[0].reason;

    const zoneParEspece = new Map();
    lecturesZones.forEach((lecture, i) => {
        if (lecture.status === 'fulfilled') zoneParEspece.set(especes[i], lecture.value);
        else console.warn('Zone idéale de ' + especes[i] + ' illisible :', lecture.reason.message);
    });

    return plants.map((plant) => {
        const mesures = plant.device ? mesuresParSonde.get(plant.device.device_id) : undefined;
        if (!mesures) return plantInjoignable(plant);
        // Fiche de l'espèce illisible (429, réseau) : sans zone, on ne peut pas juger le sol. On le dit
        // (inconnu, « Lecture impossible ») au lieu d'afficher « Sol correct » : etatSelonZone renverrait ok.
        // On garde ses mesures : la sonde, elle, a répondu. Nouvel essai au prochain rafraîchissement.
        if (!zoneParEspece.has(plant.species.slug)) return { ...plantInjoignable(plant), latest: mesures };
        // null ici est une vraie réponse : l'API ne donne pas de zone pour cette espèce
        const zone = zoneParEspece.get(plant.species.slug);
        const humidite = mesures.find((mesure) => mesure.sensor === 'soil_moisture');
        return {
            ...plant,
            latest: mesures,
            soil_status: {
                state: humidite ? etatSelonZone(humidite.v, zone) : 'unknown',
                min: zone ? zone.min : null,
                max: zone ? zone.max : null,
            },
        };
    });
}

// Lit une donnée qui ne change pas pendant une visite (la liste des zones, les plants d'une zone, la fiche
// d'une espèce) et la garde pour la session : changer de zone recharge la page, et ces données resservent.
// garder : ne stocke que ce qui sert. Stockage bloqué (navigation privée) : on relit, sans planter.
async function lireApiGardee(chemin, garder = (donnee) => donnee) {
    const cle = 'api:' + chemin;
    try {
        const gardee = sessionStorage.getItem(cle);
        if (gardee !== null) return JSON.parse(gardee);
    } catch (erreur) {
        // stockage illisible : on passe à la lecture
    }
    const donnee = garder(await lireApi(chemin));
    try {
        sessionStorage.setItem(cle, JSON.stringify(donnee));
    } catch (erreur) {
        // stockage plein ou refusé : on relira la prochaine fois
    }
    return donnee;
}

// La zone d'humidité idéale d'une espèce : { min, max }, ou null si l'API n'en donne pas
function lireZoneEspece(slug) {
    return lireApiGardee('/species/' + encodeURIComponent(slug), (espece) => {
        const zone = espece.care && espece.care.soil_moisture_pct;
        return zone && zone.min !== null && zone.min !== undefined ? { min: zone.min, max: zone.max } : null;
    });
}

// Un plant illisible reste affiché, sans mesure. Son nom et son espèce viennent de la liste du tracker.
function plantInjoignable(plant) {
    return {
        ...plant,
        latest: [],
        soil_status: { state: 'unknown', min: null, max: null },
        injoignable: true,
    };
}

// Tous nos plants partagent la même sonde : le premier plant lu suffit pour les mesures du sol
function plantDeReference(plants) {
    return plants.find((plant) => !plant.injoignable) || null;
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

// L'état d'une humidité d'après la zone correcte, comme le calcule l'API. Zone inconnue : on ne signale rien.
function etatSelonZone(humidite, zone) {
    if (!zone || zone.min === null) return 'ok';
    if (humidite < zone.min) return 'dry';
    return humidite > zone.max ? 'wet' : 'ok';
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
    // On ne dit pas que tout le massif va bien si l'un des plants n'a pas de mesure
    if (nomsParEtat.unknown.length) {
        phrases.push(decrireGroupe(nomsParEtat.unknown, 'attend une mesure', 'attendent une mesure'));
    }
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
    // Les espèces des autres zones : pas encore de modèle 3D ni de silhouette, mais leur nom sert
    // aux variantes de Lilian (assets/low-poly/modeles.json). Les deux Sauges sont deux espèces différentes.
    { motif: /lomelosia|scabiosa/i, classe: 'scabieuse' },
    { motif: /salvia microphylla/i, classe: 'sauge-microphylla' },
    { motif: /salvia officinalis/i, classe: 'sauge-officinale' },
    { motif: /mentha/i, classe: 'menthe' },
    { motif: /phlomis/i, classe: 'phlomis' },
    { motif: /iris/i, classe: 'iris' },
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
    // Un objet sans index a déjà ses propres sommets : l'appeler quand même remplit la console d'avertissements
    if (objet.geometry.index) objet.geometry = objet.geometry.toNonIndexed();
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

// Les données sur l'île : une plante sèche penche, une plante trop humide perd des gouttes,
// chacune prend la teinte de son état, et la nappe d'eau monte avec l'humidité du sol.
// Même règle ici qu'au-dessus : aucun "new THREE…", on clone des objets du bon three.js.
const INCLINAISON_SECHE = 0.3; // en radians, environ 17° : la plante assoiffée penche
const DUREE_CHUTE_GOUTTE = 1400; // en ms

// La nappe d'eau monte dans le cône de l'île avec l'humidité. Paliers fournis par Lilian avec le modèle :
// Y = hauteur de la nappe, E = échelle horizontale à cette hauteur, pour que l'eau épouse le cône.
const NAPPE_Y = [-0.95, -0.9, -0.85, -0.8, -0.75, -0.7, -0.65, -0.6, -0.55, -0.5, -0.45, -0.4, -0.35, -0.3];
const NAPPE_ECHELLE = [0.801, 0.859, 0.91, 0.932, 0.97, 0.984, 1.004, 1.063, 1.129, 1.202, 1.271, 1.291, 1.303, 1.303];

// Recolore les sommets à partir de leurs couleurs d'origine (objet.userData.couleursOrigine).
// couleur : une THREE.Color de travail, créée par l'appelant avec son three.js.
function recolorer(objet, couleur, transformer) {
    const couleurs = objet.geometry.getAttribute('color');
    const origine = objet.userData.couleursOrigine;
    for (let i = 0; i < couleurs.count; i++) {
        couleur.setRGB(origine[i * 3], origine[i * 3 + 1], origine[i * 3 + 2]);
        transformer(couleur, i);
        couleurs.setXYZ(i, couleur.r, couleur.g, couleur.b);
    }
    couleurs.needsUpdate = true;
}

// La plante en difficulté prend la couleur de son état : ambre si elle a soif, bleu si elle a trop d'eau.
// palette : { sec, humide }, des THREE.Color lues dans style.css (--dry, --wet) par la page qui appelle
function colorerPlante(objet, etat, palette) {
    recolorer(objet, palette.sec.clone(), (couleur) => {
        if (etat === 'dry') couleur.lerp(palette.sec, 0.45);
        if (etat === 'wet') couleur.lerp(palette.humide, 0.3);
        if (etat === 'unknown') griser(couleur, 0.85);
    });
}

function griser(couleur, force) {
    const gris = couleur.r * 0.3 + couleur.g * 0.59 + couleur.b * 0.11;
    couleur.lerp(couleur.clone().setRGB(gris, gris, gris), force);
}

// Les gouttes d'une plante trop humide tombent en boucle, chacune décalée dans le temps
function faireTomberGouttes(objet, maintenant) {
    const hauteur = objet.userData.hauteur;
    objet.userData.gouttes.children.forEach((goutte, i) => {
        const avancement = (maintenant / DUREE_CHUTE_GOUTTE + i / 3) % 1;
        goutte.position.y = hauteur * (1.25 - avancement);
    });
}

// Les décors d'état ajoutés par Lilian au modèle : ni le sol, ni des plantes.
// Seul le givre est branché pour l'instant ; fissures et gouttes restent cachés.
const DECORS_ETAT = ['fissures', 'gouttes', 'givre'];
const SEUIL_GIVRE = 5; // °C du sol : en dessous, l'île se couvre de givre

// À appeler avant equiperPlante : elle ajoute aux plantes un enfant "gouttes",
// que getObjectByName pourrait trouver avant celui du modèle.
function retirerDecors(racine) {
    const decors = {};
    for (const nom of DECORS_ETAT) {
        const objet = racine.getObjectByName(nom);
        if (!objet) continue; // un ancien modèle sans décors marche toujours
        objet.visible = false;
        decors[nom] = objet;
    }
    return decors;
}

function reglerGivre(givre, temperature) {
    if (givre) givre.visible = temperature !== null && temperature < SEUIL_GIVRE;
}

// La nappe (fonction de Lilian, adaptée). Deux changements par rapport à sa version :
// - on divise par HUMIDITE_MAX (30 %) et pas par 100 : le sol tourne autour de 15 %,
//   avec /100 la nappe resterait toujours au fond ;
// - sonde muette (null) : on cache la nappe au lieu de la poser à 0 %, qui ferait croire à un sol sec.
function reglerNappe(nappe, humidite) {
    if (!nappe) return;
    nappe.visible = humidite !== null;
    if (humidite === null) return;

    const remplissage = Math.min(1, Math.max(0, humidite / HUMIDITE_MAX));
    // Entre deux paliers du tableau, on interpole l'échelle en ligne droite
    const position = remplissage * (NAPPE_Y.length - 1);
    const i = Math.min(Math.floor(position), NAPPE_Y.length - 2);
    const t = position - i;
    const echelle = NAPPE_ECHELLE[i] + (NAPPE_ECHELLE[i + 1] - NAPPE_ECHELLE[i]) * t;
    nappe.position.y = NAPPE_Y[0] + (NAPPE_Y[NAPPE_Y.length - 1] - NAPPE_Y[0]) * remplissage;
    nappe.scale.set(echelle, 1, echelle);
}