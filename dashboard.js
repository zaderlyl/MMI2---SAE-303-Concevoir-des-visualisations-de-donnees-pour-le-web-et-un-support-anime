// Le dashboard : lit le tracker, la météo et la semaine, remplit la page, puis recommence chaque minute

const elements = {
    zonesBouton: document.querySelector('#zones-bouton'),
    zone: document.querySelector('#zone'),
    verdict: document.querySelector('#verdict'),
    goutteSol: document.querySelector('#goutte-sol'),
    etatSol: document.querySelector('#etat-sol'),
    zoneCommune: document.querySelector('#zone-commune'),
    temperature: document.querySelector('#temperature'),
    humiditeSemaine: document.querySelector('#humidite-semaine'),
    tendance: document.querySelector('#tendance'),
    legendeSemaine: document.querySelector('#legende-semaine'),
    extremesSemaine: document.querySelector('#extremes-semaine'),
    thermometre: document.querySelector('#thermometre'),
    tempVerdict: document.querySelector('#temp-verdict'),
    heure: document.querySelector('#heure'),
    ageMesure: document.querySelector('#age-mesure'),
    etatDonnees: document.querySelector('#etat-donnees'),
    fraicheur: document.querySelector('#fraicheur'),
    alerte: document.querySelector('#alerte'),
    alerteTexte: document.querySelector('#alerte-texte'),
    nombrePlants: document.querySelector('#nombre-plants'),
    fiches: document.querySelector('#fiches'),
    modeleFiche: document.querySelector('#modele-fiche'),
    zones: document.querySelector('#zones'),
};

// La zone affichée vient de l'adresse : index.html?zone=t04-sud-centre-est. Sans zone, c'est la nôtre (T10).
// Le format est vérifié avant d'entrer dans l'adresse de l'API : pas de "../" ni de "?" glissés dans le chemin.
// ?zone=jardin : tout le jardin d'un coup, les 43 plants sur dix îles (scene3d.js)
const JARDIN = 'jardin';
const TRACKER_JARDIN = { slug: JARDIN, name: 'Jardin · Tout le jardin' };

// La zone affichée change sans recharger la page (changerDeZone) : une variable, pas une constante.
// Nom long exprès : plusieurs fonctions ont une variable locale "zone" (la zone d'humidité idéale).
let zoneAffichee = lireZoneDemandee();

function lireZoneDemandee() {
    const demandee = new URLSearchParams(window.location.search).get('zone');
    if (demandee === JARDIN) return JARDIN;
    return demandee && /^t\d{2}-[a-z-]+$/.test(demandee) ? demandee : MON_TRACKER;
}

// Les plants de tout le jardin : la liste /plants (une requête, gardée pour la session) porte déjà
// le tracker, la sonde et l'espèce de chaque plant. Rangés par zone puis par code, pour les fiches.
async function lireTrackerDuJardin() {
    const plants = await lireApiGardee('/plants');
    const tries = [...plants].sort((a, b) =>
        (a.tracker ? a.tracker.slug : '').localeCompare(b.tracker ? b.tracker.slug : '') || a.code.localeCompare(b.code));
    return { ...TRACKER_JARDIN, plants: tries };
}

let zoneInconnue = false; // l'API a répondu 404 : la zone de l'adresse n'existe pas
let apiSaturee = false; // l'API a répondu 429 : trop de requêtes depuis notre réseau (120 par minute)
let donnees = null; // la dernière lecture réussie : { tracker, plants, meteo, historique }
let derniereMiseAJour = null; // l'heure de cette lecture
let apiEnPanne = false;
let lectureEnCours = false; // vrai pendant qu'on attend l'API
let relireEnSuite = false; // une zone a été choisie pendant une lecture : on relit dès qu'elle finit

async function actualiser() {
    // Si l'API met plus d'une minute à répondre, on n'empile pas une deuxième lecture par-dessus la première
    if (lectureEnCours) {
        relireEnSuite = true;
        return;
    }
    lectureEnCours = true;
    const zoneLue = zoneAffichee; // si on change de zone pendant la lecture, ses réponses ne sont plus affichées
    try {
        await lireSol(zoneLue);
        if (zoneLue !== zoneAffichee) return;
        afficher(); // le sol d'abord : c'est l'information principale
        if (!apiEnPanne) {
            await lireComplements(donnees);
            if (zoneLue === zoneAffichee) afficher();
        }
    } finally {
        lectureEnCours = false;
        if (relireEnSuite) {
            relireEnSuite = false;
            actualiser();
        }
    }
}

async function lireSol(zoneLue) {
    // Le try ne protège que la lecture de l'API : c'est la seule panne qu'on sait expliquer à l'écran.
    // Une erreur d'affichage reste visible dans la console au lieu d'être déguisée en « API injoignable ».
    try {
        // La liste des plants de la zone ne change pas pendant la visite : lue une fois, gardée pour la session
        const tracker = zoneLue === JARDIN ? await lireTrackerDuJardin() : await lireApiGardee('/ar/trackers/' + zoneLue);
        const plants = await lirePlantsParSonde(tracker.plants);
        if (zoneLue !== zoneAffichee) return; // réponse d'une zone qu'on a quittée entre-temps
        donnees = { ...donnees, tracker, plants };
        derniereMiseAJour = new Date();
        apiEnPanne = false;
    } catch (erreur) {
        console.warn('API injoignable :', erreur.message);
        apiEnPanne = true;
        zoneInconnue = erreur.statut === 404;
        apiSaturee = erreur.statut === 429;
    }
}

// La météo et l'historique complètent le sol : leur panne ne le cache pas.
// cible : l'objet de données de la zone lue. Changer de zone en crée un neuf : ces réponses vont dans
// l'ancien objet, qui n'est plus affiché, au lieu de se mélanger à la nouvelle zone.
async function lireComplements(cible) {
    const avecSonde = cible.tracker.plants.find((plant) => plant.device);
    const [meteo, historique] = await Promise.allSettled([
        lireMeteo(),
        avecSonde ? lireHistorique(avecSonde.device.device_id) : Promise.reject(new Error('aucune sonde')),
    ]);
    for (const lecture of [meteo, historique]) {
        if (lecture.status === 'rejected') console.warn('Complément illisible :', lecture.reason.message);
    }
    cible.meteo = meteo.status === 'fulfilled' ? meteo.value : null;
    // Historique illisible : on garde celui d'avant s'il y en a un, et on le signale (afficherFraicheur)
    if (historique.status === 'fulfilled') cible.historique = historique.value;
    else cible.historique = cible.historique ? { ...cible.historique, incomplet: true } : null;
}

// ---------- Changer de zone sans recharger la page ----------

// Les liens T01…T10 restent de vrais liens (ils marchent sans ce script, ou ouverts dans un nouvel onglet).
// Un clic simple est intercepté : l'adresse change sans rechargement, seule la nouvelle zone est lue,
// et le bouton retour du navigateur revient à la zone d'avant (popstate).
function changerDeZone(nouvelle, ajouterHistorique) {
    if (nouvelle === zoneAffichee) return;
    if (ajouterHistorique) history.pushState({ zone: nouvelle }, '', '?zone=' + encodeURIComponent(nouvelle));
    if (codeFocus) revenirAuMassif(); // zoom.js : une plante zoomée de l'ancienne zone n'a plus de sens
    zoneAffichee = nouvelle;
    // La météo est la même pour tout le jardin : on la garde jusqu'à la prochaine lecture. Le reste repart de zéro.
    donnees = donnees ? { meteo: donnees.meteo } : null;
    apiEnPanne = false;
    zoneInconnue = false;
    apiSaturee = false;
    marquerZoneCourante();
    commencerTransition();
    actualiser();
}

elements.zones.addEventListener('click', (evenement) => {
    const lien = evenement.target.closest('a[href]');
    // Ctrl, Maj, clic molette… : le navigateur ouvre un nouvel onglet, on le laisse faire
    if (!lien || evenement.button !== 0 || evenement.ctrlKey || evenement.metaKey || evenement.shiftKey) return;
    const demandee = new URL(lien.href).searchParams.get('zone');
    if (!demandee) return;
    evenement.preventDefault();
    ouvrirMenuZones(false);
    changerDeZone(demandee, true);
});

// Les info-bulles des tuiles : un « ? » ouvre l'explication de la mesure, et un lien pour aller plus loin
const INFOS = {
    'humidite-semaine': {
        titre: 'Humidité · 7 jours',
        texte: 'L\'humidité moyenne du sol sur les 7 derniers jours et sa tendance, avec la zone idéale des plantes de la zone.',
    },
    temperature: {
        titre: 'Température du sol',
        texte: 'La température du sol mesurée par la sonde. Le thermomètre montre la mesure du moment, et chaque barre la plage d\'un jour (du plus froid au plus chaud) sur la même échelle de 0 à 32 °C. La phrase au-dessus la compare à la semaine, aujourd\'hui exclu.',
    },
    humidite: {
        titre: 'Humidité du sol',
        texte: 'La part d\'eau contenue dans le sol, en pourcentage. La zone idéale est la plage où toutes les plantes de la zone se portent bien : le plus haut des minimums et le plus bas des maximums.',
        lien: 'https://fr.wikipedia.org/wiki/Point_de_fl%C3%A9trissement_permanent',
    },
    uv: {
        titre: 'Indice UV',
        texte: 'L\'intensité du rayonnement ultraviolet du soleil, de 0 (nul) à 11 et plus (extrême).',
        lien: 'https://fr.wikipedia.org/wiki/Indice_UV',
    },
    meteo: {
        titre: 'Météo',
        texte: 'Le temps du moment, lu sur la station météo du jardin de l\'IUT. Le lien ouvre les prévisions du jour pour Béziers.',
        lien: 'https://meteofrance.com/previsions-meteo-france/beziers/34500',
    },
    vent: {
        titre: 'Vent',
        texte: 'La vitesse et la direction du vent à la station météo, avec la rafale la plus forte et le maximum du jour. Les mots (calme, brise légère…) suivent l\'échelle de Beaufort.',
        lien: 'https://fr.wikipedia.org/wiki/%C3%89chelle_de_Beaufort',
    },
};

const infoBulle = document.querySelector('#info-bulle');
for (const bouton of document.querySelectorAll('.info[data-info]')) {
    bouton.addEventListener('click', () => {
        const info = INFOS[bouton.dataset.info];
        if (!info) return;
        if (infoBulle.matches(':popover-open') && infoBulle.dataset.pour === bouton.dataset.info) {
            infoBulle.hidePopover(); // un second clic sur le même « ? » la referme
            return;
        }
        infoBulle.dataset.pour = bouton.dataset.info;
        document.querySelector('#info-titre').textContent = info.titre;
        document.querySelector('#info-texte').textContent = info.texte;
        const lien = document.querySelector('#info-lien');
        lien.hidden = !info.lien;
        if (info.lien) lien.href = info.lien;
        infoBulle.showPopover();
        // Posée sous le « ? », sans dépasser de l'écran
        const place = bouton.getBoundingClientRect();
        const largeur = infoBulle.offsetWidth;
        const gauche = Math.min(Math.max(8, place.right - largeur), window.innerWidth - largeur - 8);
        infoBulle.style.left = gauche + 'px';
        infoBulle.style.top = place.bottom + 8 + 'px';
    });
}

// La fenêtre « À propos » : un <dialog> natif, qui se ferme avec Échap, le bouton × ou un clic sur le fond
const fenetreAPropos = document.querySelector('#a-propos');
document.querySelector('#ouvrir-apropos').addEventListener('click', () => fenetreAPropos.showModal());
fenetreAPropos.addEventListener('click', (evenement) => {
    if (evenement.target === fenetreAPropos) fenetreAPropos.close();
});

// « Voir en AR » sur ordinateur : l'AR a besoin de la caméra d'un téléphone, alors on montre un QR code
// vers la page AR au lieu de l'ouvrir ici. Sur téléphone, le lien reste un lien normal.
const fenetreAR = document.querySelector('#fenetre-ar');
const surOrdinateur = window.matchMedia('(min-width: 1100px)'); // le même seuil que style.css

document.querySelector('.bouton-ar').addEventListener('click', (evenement) => {
    // Ctrl, Maj, clic molette : le navigateur ouvre un nouvel onglet, on le laisse faire.
    // Sans la bibliothèque (fichier manquant), on garde aussi le lien normal.
    if (!surOrdinateur.matches || typeof qrcode !== 'function') return;
    if (evenement.button !== 0 || evenement.ctrlKey || evenement.metaKey || evenement.shiftKey) return;
    evenement.preventDefault();

    // L'adresse de ar.html sur le site où l'on est : sur web-mmi, le téléphone pourra l'ouvrir
    const adresse = new URL('ar.html', location.href).href;
    const qr = qrcode(0, 'M'); // 0 : la taille du code s'adapte à l'adresse ; M : il reste lisible un peu abîmé
    qr.addData(adresse);
    qr.make();
    // Le SVG ne contient que les carrés du code (et un titre échappé par la bibliothèque) : innerHTML est sans risque
    document.querySelector('#qr-ar').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true, title: 'QR code vers la page AR' });

    const lien = document.querySelector('#lien-ar');
    lien.href = adresse;
    lien.textContent = adresse;
    const enLocal = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    document.querySelector('#qr-local').hidden = !enLocal;
    fenetreAR.showModal();
});
fenetreAR.addEventListener('click', (evenement) => {
    if (evenement.target === fenetreAR) fenetreAR.close();
});

// Le menu des zones : le bouton l'ouvre, un clic ailleurs, Échap ou le choix d'une zone le referment
// À la fermeture, le menu se replie (style.css) avant d'être caché : hidden n'est remis qu'à la fin de l'animation
const mouvementReduit = window.matchMedia('(prefers-reduced-motion: reduce)');

function ouvrirMenuZones(ouvert) {
    const menu = elements.zones;
    elements.zonesBouton.setAttribute('aria-expanded', String(ouvert));
    if (ouvert) {
        menu.classList.remove('se-ferme'); // rouvert pendant qu'il se repliait : il se redéroule
        menu.hidden = false;
        return;
    }
    if (menu.hidden || menu.classList.contains('se-ferme')) return; // déjà fermé, ou en train de se fermer
    // Sans animation (réglage du système), animationend n'arriverait jamais : on cache tout de suite
    if (mouvementReduit.matches) {
        menu.hidden = true;
        return;
    }
    menu.classList.add('se-ferme');
}

elements.zones.addEventListener('animationend', (evenement) => {
    // On ignore une fin d'animation venue d'un enfant, ou arrivée après une réouverture
    if (evenement.target !== elements.zones || !elements.zones.classList.contains('se-ferme')) return;
    elements.zones.classList.remove('se-ferme');
    elements.zones.hidden = true;
});

// Le bouton se fie à aria-expanded : pendant le repli, le menu est encore visible mais déjà « fermé »
elements.zonesBouton.addEventListener('click', () => {
    ouvrirMenuZones(elements.zonesBouton.getAttribute('aria-expanded') !== 'true');
});
document.addEventListener('click', (evenement) => {
    if (!evenement.target.closest('.menu-zones')) ouvrirMenuZones(false);
});
document.addEventListener('keydown', (evenement) => {
    if (evenement.key !== 'Escape' || elements.zones.hidden) return;
    ouvrirMenuZones(false);
    elements.zonesBouton.focus();
});

// Les flèches de part et d'autre de l'île : la zone d'avant ou d'après, dans l'ordre de la rangée
// (Jardin, T01 … T10), en boucle. Elles passent par changerDeZone, comme un clic sur la rangée.
function allerAZoneVoisine(sens) {
    const zones = [...elements.zones.querySelectorAll('a')].map((lien) => new URL(lien.href).searchParams.get('zone'));
    if (zones.length === 0) return; // la liste des zones n'est pas encore lue
    const index = zones.indexOf(zoneAffichee);
    changerDeZone(zones[(index + sens + zones.length) % zones.length], true);
}

document.querySelector('#zone-precedente').addEventListener('click', () => allerAZoneVoisine(-1));
document.querySelector('#zone-suivante').addEventListener('click', () => allerAZoneVoisine(1));

// Précédent / suivant du navigateur. zoom.js écoute aussi popstate pour ses plantes : une entrée de plante
// garde la même adresse, donc la même zone, et changerDeZone ne fait alors rien.
window.addEventListener('popstate', () => changerDeZone(lireZoneDemandee(), false));

// La zone affichée porte aria-current, et la rangée défile pour la garder en vue sur téléphone
function marquerZoneCourante() {
    for (const lien of elements.zones.querySelectorAll('a')) {
        const actif = new URL(lien.href).searchParams.get('zone') === zoneAffichee;
        if (actif) lien.setAttribute('aria-current', 'page');
        else lien.removeAttribute('aria-current');
    }
    // Le bouton porte le nom de la zone affichée : « Jardin », « T04 »…
    const courant = elements.zones.querySelector('[aria-current]');
    if (courant) {
        elements.zonesBouton.querySelector('.zone-court').textContent = courant.dataset.court;
        elements.zonesBouton.querySelector('.zone-long').textContent = courant.dataset.long;
    }
}

// Pendant la lecture de la nouvelle zone, l'île plonge (scene3d.js) et les valeurs s'effacent en fondu
// (style.css). Tout revient au premier dessin de la nouvelle zone (finirTransition, dans afficher).
// Seule l'opacité change dans la page : aucun bloc ne bouge ni ne change de taille.
function commencerTransition() {
    document.body.classList.add('change-de-zone');
    if (vueIle.partir) vueIle.partir(); // l'île SVG de secours n'a pas cette animation
}

function finirTransition() {
    document.body.classList.remove('change-de-zone');
}

// Redessine toute la page à partir de la dernière lecture (et de la démo, si elle est ouverte)
function afficher() {
    if (demo.situations.has('panne')) {
        afficherPanne(false);
        return;
    }
    // Pas encore de plants pour cette zone (premier chargement, ou zone tout juste choisie)
    if (!donnees || !donnees.tracker) {
        if (apiEnPanne) {
            afficherPanne(false);
            finirTransition();
        }
        return;
    }
    finirTransition();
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
    elements.zone.textContent = morceaux[morceaux.length - 1];
    document.title = 'PolyGarden · ' + tracker.name;
}

// Le sol maintenant : le verdict, la goutte, la température et l'île
function afficherMassif(vue) {
    const { plants } = vue;
    const etat = etatDuMassif(plants);
    document.body.dataset.etat = etat;
    elements.verdict.textContent = composerVerdict(plants);
    elements.verdict.hidden = false; // la phrase reste visible : elle remplit le milieu du header

    const reference = plantDeReference(plants);
    const humidite = reference ? trouverMesure(reference, 'soil_moisture') : null;
    const temperature = reference ? trouverMesure(reference, 'soil_temperature') : null;
    const zone = calculerZoneCommune(plants);

    dessinerGoutte(elements.goutteSol, humidite, zone);
    elements.etatSol.textContent = LIBELLES_ETAT[etat];
    elements.zoneCommune.textContent = zone ? 'Zone idéale ' + zone.min + ' à ' + zone.max + '\u00a0%' : '';
    elements.humiditeSemaine.textContent = formaterValeur(humidite, 1);
    elements.temperature.textContent = formaterValeur(temperature, 1);
    etatSemaine.temperatureActuelle = temperature ? temperature.v : null;
    majGraphiques();

    afficherFraicheur(humidite, plants.filter((plant) => plant.injoignable), vue);
    dessinerVueIle(plants, {
        humidite: humidite ? humidite.v : null,
        temperature: temperature ? temperature.v : null,
        etat: etat,
        jardin: zoneAffichee === JARDIN, // dix îles au lieu d'une (scene3d.js)
    });
}

// Le thermomètre a besoin de deux lectures : la semaine (l'historique) et la mesure du moment (le massif).
// Elles arrivent séparément : chacune met à jour sa part de l'état, puis le graphique se redessine.
// La semaine vaut undefined tant qu'on lit, null si la lecture a échoué : le graphique dit lequel.
const etatSemaine = { temperature: undefined, zone: null, temperatureActuelle: null };

function majGraphiques() {
    const etat = etatSemaine;
    const situation = situerTemperature(etat.temperature, etat.temperatureActuelle);
    elements.tempVerdict.dataset.situation = situation ? situation.classe : '';
    elements.tempVerdict.textContent = situation ? situation.verdict : '';
    const zone = etat.zone;
    elements.legendeSemaine.textContent = zone && zone.min !== null && zone.max !== null ? 'Zone idéale : ' + zone.min + ' à ' + zone.max + ' %' : '';
    dessinerThermometre(elements.thermometre, etat.temperature, etat.temperatureActuelle);
}

function afficherSemaine(semaine, zone) {
    etatSemaine.temperature = semaine && semaine.temperature;
    etatSemaine.zone = zone;
    majGraphiques();
    elements.tendance.textContent = decrireTendance(semaine && semaine.humidite);
    afficherExtremes(semaine && semaine.humidite);
}

// Le jour le plus sec et le plus humide de la semaine : une ligne chacun, vide s'il y a moins de deux mesures
function afficherExtremes(jours) {
    const releves = (jours || []).filter((jour) => jour.v !== null);
    if (releves.length < 2) {
        elements.extremesSemaine.replaceChildren();
        return;
    }
    const plusSec = releves.reduce((a, b) => (b.v < a.v ? b : a));
    const plusHumide = releves.reduce((a, b) => (b.v > a.v ? b : a));
    // Chaque morceau dans son span : la liste est une grille, et deux textes nus voisins y fusionneraient
    const morceau = (texte, classe) => {
        const span = document.createElement('span');
        if (classe) span.className = classe;
        span.textContent = texte;
        return span;
    };
    const ligne = (titre, jour) => {
        const li = document.createElement('li');
        li.append(morceau(titre), morceau(enFrancais(jour.v) + ' %', 'extreme-valeur'), morceau(nomDuJour(jour.t)));
        return li;
    };
    elements.extremesSemaine.replaceChildren(ligne('Plus sec', plusSec), ligne('Plus humide', plusHumide));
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

// L'état des données, dit en deux mots dans l'en-tête : en direct, ancienne ou hors ligne
function definirEtatDonnees(fraicheur, libelle) {
    elements.etatDonnees.dataset.fraicheur = fraicheur;
    elements.etatDonnees.textContent = libelle;
}

// L'heure de la dernière mesure, et l'alerte quand quelque chose manque : la sonde, un plant ou la météo
function afficherFraicheur(mesure, injoignables, { meteo, historiqueIncomplet }) {
    const date = mesure && mesure.t ? mesure.t : null;
    elements.heure.textContent = date ? formaterHeure(date) : '—';
    elements.ageMesure.textContent = date ? '(' + formaterAge(date) + ')' : '';
    // Le détail n'est plus écrit dans l'en-tête : il apparaît au survol de la pastille
    elements.fraicheur.title = date ? 'Mesuré à ' + formaterHeure(date) + ' (' + formaterAge(date) + ')' : '';
    if (!date) definirEtatDonnees('ancienne', 'Pas de mesure');
    else if (estAncienne(date)) definirEtatDonnees('ancienne', 'Mesure ancienne');
    else definirEtatDonnees('direct', 'En direct');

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
    definirEtatDonnees('hors-ligne', 'Hors ligne');
    if (avecValeurs) {
        definirAlerte((apiSaturee ? 'L\'API du jardin est saturée.' : 'Connexion à l\'API perdue.')
            + ' Valeurs de ' + formaterHeure(derniereMiseAJour.toISOString()) + ', nouvel essai dans une minute.');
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
    etatSemaine.temperatureActuelle = null; // en panne, le thermomètre ne garde pas une mesure périmée
    let message = 'Impossible de joindre l\'API du jardin. Nouvel essai dans une minute.';
    if (zoneInconnue) message = 'La zone « ' + zoneAffichee + ' » n\'existe pas. Choisissez une zone dans la liste en haut de la page.';
    // L'API accepte 120 requêtes par minute pour tout le réseau (toute la salle) : elle se libère seule
    if (apiSaturee) message = 'L\'API du jardin reçoit trop de demandes en ce moment. Nouvel essai dans une minute.';
    definirAlerte(message);
    dessinerGoutte(elements.goutteSol, null, null);
    afficherSemaine(null, null);
    afficherMeteo(null);
    elements.fiches.replaceChildren();
    actualiserZoom([]);
    dessinerVueIle([], { humidite: null, temperature: null, etat: 'unknown' });
}

// « Réessayer » : relit tout de suite au lieu d'attendre la prochaine minute
document.querySelector('#alerte-reessayer').addEventListener('click', actualiser);

function definirAlerte(message) {
    // On n'écrit que si le texte change : un lecteur d'écran ne le répète pas à chaque redessin
    if (elements.alerteTexte.textContent !== message) elements.alerteTexte.textContent = message;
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

// Les liens vers les 10 zones du jardin, lus une fois dans l'API. Ce sont de vrais liens : ils rechargent
// la page sur la zone choisie, et marchent même si le reste du script échoue.
async function afficherZones() {
    try {
        const trackers = await lireApiGardee('/ar/trackers');
        // « Jardin » en premier : la vue d'ensemble, puis les dix zones
        elements.zones.replaceChildren(creerLienZone(TRACKER_JARDIN), ...trackers.map(creerLienZone));
        marquerZoneCourante();
    } catch (erreur) {
        console.warn('Liste des zones illisible :', erreur.message); // la zone affichée reste lisible
    }
}

function creerLienZone(tracker) {
    const lien = document.createElement('a');
    lien.href = '?zone=' + encodeURIComponent(tracker.slug);
    lien.dataset.court = tracker.name.split('·')[0].trim(); // "T04 · Sud centre-est" devient "T04"
    lien.dataset.long = tracker.slug === JARDIN ? '' : '\u00a0· ' + tracker.name.split('·').slice(1).join('·').trim(); // « · Sud centre-est »
    lien.textContent = tracker.slug === JARDIN ? 'Tout le jardin' : tracker.name;
    return lien;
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
// La rangée des fiches défile à l'horizontale, mais une molette de souris ne tourne que verticalement :
// on convertit. Arrivé au bout de la rangée, on rend la main à la page pour qu'elle défile normalement.
// Le défilement est animé : chaque cran déplace une cible, et la rangée la rattrape image par image
// (elle parcourt une fraction de l'écart restant à chaque image : départ vif, arrivée en douceur).
// Quand la molette s'arrête, la cible se cale sur la fiche la plus proche, pour ne jamais finir sur une fiche coupée.
const RATTRAPAGE = 0.18; // la part de l'écart parcourue à chaque image
const PAUSE_MOLETTE = 140; // en ms : sans nouveau cran après ce délai, on cale sur une fiche

let cibleFiches = null; // la position visée, ou null quand rien ne bouge
let imageFiches = null;
let attenteCalage = null;

function largeurFiche(liste) {
    const [premiere, deuxieme] = liste.children;
    return premiere && deuxieme ? deuxieme.offsetLeft - premiere.offsetLeft : 0;
}

function animerFiches() {
    const liste = elements.fiches;
    const ecart = cibleFiches - liste.scrollLeft;
    // Le navigateur arrondit scrollLeft : un pas de moins d'un pixel serait perdu et l'animation ne finirait jamais
    if (Math.abs(ecart) <= 1) {
        liste.scrollLeft = cibleFiches;
        cibleFiches = null;
        imageFiches = null;
        liste.classList.remove('defile'); // l'aimantation CSS reprend la main
        return;
    }
    liste.scrollLeft += Math.sign(ecart) * Math.max(Math.abs(ecart) * RATTRAPAGE, 1);
    imageFiches = requestAnimationFrame(animerFiches);
}

elements.fiches.addEventListener('wheel', (evenement) => {
    if (Math.abs(evenement.deltaX) >= Math.abs(evenement.deltaY)) return; // trackpad : déjà horizontal
    const liste = elements.fiches;
    const maximum = liste.scrollWidth - liste.clientWidth;
    const depart = cibleFiches ?? liste.scrollLeft;
    const auBout = evenement.deltaY > 0 ? depart >= maximum - 1 : depart <= 0;
    if (auBout) return;
    evenement.preventDefault();

    // deltaMode 1 : certaines souris comptent en lignes et non en pixels
    const pixels = evenement.deltaMode === 1 ? evenement.deltaY * 40 : evenement.deltaY;
    const cible = limiter(depart + pixels, 0, maximum);
    if (!dureeAnimation()) { // mouvement réduit demandé : on saute directement
        liste.scrollLeft = cible;
        return;
    }
    cibleFiches = cible;
    // Pendant l'animation, l'aimantation CSS (scroll-snap) ramènerait la rangée en arrière à chaque image
    liste.classList.add('defile');
    if (!imageFiches) imageFiches = requestAnimationFrame(animerFiches);

    clearTimeout(attenteCalage);
    attenteCalage = setTimeout(() => {
        const pas = largeurFiche(liste);
        if (pas && cibleFiches !== null) cibleFiches = limiter(Math.round(cibleFiches / pas) * pas, 0, maximum);
    }, PAUSE_MOLETTE);
}, { passive: false }); // passive: false, sinon preventDefault est ignoré et la page défile en même temps
afficherZones();
actualiser();
setInterval(actualiser, DELAI_RAFRAICHISSEMENT);
