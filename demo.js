// La démo : forcer des valeurs pour voir comment le tableau de bord réagit.
// index.html?demo ouvre le panneau ; ?demo=orage ou ?demo=sec,froid part d'une situation.
// Les vraies mesures sont lues, puis remplacées avant l'affichage : le reste du code les traite comme vraies.

const MODE_DEMO = new URLSearchParams(location.search).has('demo');

// Un curseur par grandeur
const REGLAGES = [
    { cle: 'humidite', nom: 'Humidité du sol', min: 0, max: 30, pas: 0.5, unite: '%' },
    { cle: 'temperature', nom: 'Température du sol', min: -5, max: 35, pas: 0.5, unite: '°C' },
    { cle: 'uv', nom: 'Indice UV', min: 0, max: 12, pas: 0.5, unite: '' },
    { cle: 'pluie', nom: 'Pluie', min: 0, max: 30, pas: 0.5, unite: 'mm/h' },
    { cle: 'cumul', nom: 'Pluie du jour', min: 0, max: 40, pas: 1, unite: 'mm' },
    { cle: 'vent', nom: 'Vent', min: 0, max: 100, pas: 1, unite: 'km/h' },
    { cle: 'direction', nom: 'Provenance', min: 0, max: 359, pas: 1, unite: '°' },
];

// Des journées types, dans l'ordre où « Toute la séquence » les enchaîne
const SCENARIOS = {
    nuit: { nom: 'Nuit', valeurs: { nuit: true, humidite: 14, temperature: 7, uv: 0, pluie: 0, cumul: 0, vent: 4, direction: 300 } },
    beau: { nom: 'Beau temps', valeurs: { nuit: false, humidite: 13, temperature: 18, uv: 4, pluie: 0, cumul: 0, vent: 10, direction: 150 } },
    canicule: { nom: 'Canicule', valeurs: { nuit: false, humidite: 2, temperature: 31, uv: 10, pluie: 0, cumul: 0, vent: 6, direction: 180 } },
    averse: { nom: 'Averse', valeurs: { nuit: false, humidite: 17, temperature: 15, uv: 2, pluie: 5, cumul: 8, vent: 26, direction: 250 } },
    orage: { nom: 'Orage', valeurs: { nuit: false, humidite: 28, temperature: 12, uv: 0.5, pluie: 24, cumul: 34, vent: 82, direction: 220 } },
    gel: { nom: 'Gel', valeurs: { nuit: false, humidite: 12, temperature: 1, uv: 1.5, pluie: 0, cumul: 0, vent: 18, direction: 355 } },
};

// Les raccourcis d'adresse qui ne changent qu'une grandeur
const RACCOURCIS = { sec: { humidite: 2 }, humide: { humidite: 28 }, froid: { temperature: 2 } };

// Les situations qui ne se règlent pas au curseur
const SITUATIONS = { melange: 'Sols mélangés', inconnu: 'Sonde muette', ancienne: 'Mesure ancienne', panne: 'API en panne' };

const demo = { valeurs: {}, situations: new Set() };

for (const nom of (new URLSearchParams(location.search).get('demo') || '').split(',')) {
    if (SCENARIOS[nom]) Object.assign(demo.valeurs, SCENARIOS[nom].valeurs);
    if (RACCOURCIS[nom]) Object.assign(demo.valeurs, RACCOURCIS[nom]);
    if (SITUATIONS[nom]) demo.situations.add(nom);
}

// La nuit forcée par la démo, pour les lucioles (scene3d.js) : true, false, ou undefined quand les valeurs
// sont réelles : les lucioles suivent alors l'heure de Paris. Le scénario « Nuit » la force aussi.
function nuitForceeParLaDemo() {
    return MODE_DEMO ? demo.valeurs.nuit : undefined;
}

// ---------- Appliquer la démo aux données lues ----------

function forcer(valeur, reelle) {
    return valeur === undefined ? reelle : valeur;
}

function modifierPlant(original, rang) {
    const plant = structuredClone(original); // on ne touche pas aux données lues
    const regler = (capteur, valeur) => {
        const mesure = trouverMesure(plant, capteur);
        if (mesure && valeur !== undefined) mesure.v = valeur;
    };
    let humidite = demo.valeurs.humidite;
    let etat = humidite === undefined ? null : etatSelonZone(humidite, plant.soil_status);
    if (demo.situations.has('melange') && rang < 2) {
        humidite = rang === 0 ? 2 : 28;
        etat = rang === 0 ? 'dry' : 'wet';
    }
    regler('soil_moisture', humidite);
    regler('soil_temperature', demo.valeurs.temperature);
    if (etat) plant.soil_status = { ...plant.soil_status, state: etat };

    if (demo.situations.has('ancienne')) {
        const ilYADeuxHeures = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
        for (const mesure of plant.latest || []) mesure.t = ilYADeuxHeures;
    }
    if (demo.situations.has('inconnu')) {
        plant.latest = [];
        plant.soil_status = { ...plant.soil_status, state: 'unknown' };
    }
    return plant;
}

// La semaine se courbe vers la valeur forcée : plus le jour est récent, plus il s'en approche
function courber(points, cles, cible, reference) {
    if (!points || cible === undefined || points.length === 0) return points;
    const dernier = points[points.length - 1][reference];
    if (dernier === null) return points;
    return points.map((point, i) => {
        const poids = points.length === 1 ? 1 : (i / (points.length - 1)) ** 2;
        const copie = { ...point };
        for (const cle of cles) {
            if (point[cle] !== null) copie[cle] = point[cle] + (cible - dernier) * poids;
        }
        return copie;
    });
}

function modifierMeteo(meteo) {
    const forcees = demo.valeurs;
    if (!REGLAGES.some((reglage) => reglage.cle in forcees)) return meteo;
    const reelle = meteo || { date: null, uv: null, nuit: false, pluie: null, cumul: null,
        vent: null, rafale: null, rafaleMax: null, direction: null };
    const ventForce = forcees.vent !== undefined;
    return {
        ...reelle,
        nuit: forcer(forcees.nuit, forcees.uv === undefined && reelle.nuit),
        uv: forcer(forcees.uv, reelle.uv),
        pluie: forcer(forcees.pluie, reelle.pluie),
        cumul: forcer(forcees.cumul, reelle.cumul),
        vent: forcer(forcees.vent, reelle.vent),
        rafale: ventForce ? forcees.vent * 1.35 : reelle.rafale,
        rafaleMax: ventForce ? forcees.vent * 1.6 : reelle.rafaleMax,
        direction: forcer(forcees.direction, reelle.direction),
    };
}

function appliquerDemo(vue) {
    if (!MODE_DEMO) return vue;
    const semaine = vue.semaine && {
        humidite: courber(vue.semaine.humidite, ['v'], demo.valeurs.humidite, 'v'),
        temperature: courber(vue.semaine.temperature, ['min', 'moy', 'max'], demo.valeurs.temperature, 'moy'),
    };
    return { ...vue, plants: vue.plants.map(modifierPlant), meteo: modifierMeteo(vue.meteo), semaine };
}

// ---------- Le panneau ----------

const DUREE_BALAYAGE = 8000; // un curseur parcourt toute son échelle en 8 s
const DUREE_PAR_SCENARIO = 3000; // temps pour passer d'une journée type à la suivante
const PAS_ANIMATION = 100; // en ms

let minuterie = null;

function arreterLecture() {
    clearInterval(minuterie);
    minuterie = null;
}

// Appelle etape(t) avec t de 0 à 1 pendant la durée demandée
function jouer(duree, etape) {
    arreterLecture();
    const debut = Date.now();
    minuterie = setInterval(() => {
        const t = Math.min(1, (Date.now() - debut) / duree);
        etape(t);
        if (t === 1) arreterLecture();
    }, PAS_ANIMATION);
}

function installerPanneauDemo(redessiner) {
    if (!MODE_DEMO) return;
    const panneau = document.createElement('aside');
    panneau.className = 'demo';
    panneau.setAttribute('aria-label', 'Démo');

    const bouton = (texte, action, classe = '') => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = classe;
        element.textContent = texte;
        element.addEventListener('click', action);
        return element;
    };
    const rangee = (classe, ...enfants) => {
        const element = document.createElement('div');
        element.className = classe;
        element.append(...enfants);
        return element;
    };

    // Les lucioles : heure réelle, puis nuit forcée, puis jour forcé. Ne change que les lucioles, pas les mesures.
    const ETATS_LUCIOLES = [undefined, true, false];
    const boutonLucioles = bouton('', () => {
        arreterLecture();
        const suivant = ETATS_LUCIOLES[(ETATS_LUCIOLES.indexOf(demo.valeurs.nuit) + 1) % ETATS_LUCIOLES.length];
        if (suivant === undefined) delete demo.valeurs.nuit;
        else demo.valeurs.nuit = suivant;
        rafraichir();
    });

    // Met les curseurs et leurs valeurs d'accord avec l'état de la démo, puis redessine la page
    const curseurs = new Map();
    const rafraichir = () => {
        const nuit = demo.valeurs.nuit;
        boutonLucioles.textContent = 'Lucioles : ' + (nuit === undefined ? 'heure réelle' : nuit ? 'nuit' : 'jour');
        for (const reglage of REGLAGES) {
            const { curseur, sortie } = curseurs.get(reglage.cle);
            const valeur = demo.valeurs[reglage.cle];
            if (valeur !== undefined) curseur.value = valeur;
            sortie.textContent = valeur === undefined ? 'réel' : formaterMeteo(valeur, reglage.unite);
        }
        redessiner();
    };

    const arrondir = (valeur, pas) => Math.round(valeur / pas) * pas;

    const lignes = REGLAGES.map((reglage) => {
        const curseur = document.createElement('input');
        Object.assign(curseur, { type: 'range', min: reglage.min, max: reglage.max, step: reglage.pas });
        curseur.setAttribute('aria-label', reglage.nom);
        const sortie = document.createElement('output');
        const regler = (valeur) => {
            demo.valeurs[reglage.cle] = valeur;
            if (reglage.cle === 'uv') demo.valeurs.nuit = false;
            rafraichir();
        };
        curseur.addEventListener('input', () => { arreterLecture(); regler(Number(curseur.value)); });
        curseurs.set(reglage.cle, { curseur, sortie });

        const lecture = bouton('▶', () => jouer(DUREE_BALAYAGE, (t) => {
            regler(arrondir(reglage.min + t * (reglage.max - reglage.min), reglage.pas));
        }), 'demo-lecture');
        lecture.setAttribute('aria-label', 'Faire évoluer : ' + reglage.nom);

        const nom = document.createElement('span');
        nom.textContent = reglage.nom;
        return rangee('demo-ligne', lecture, nom, curseur, sortie);
    });

    const choisirScenario = (valeurs) => {
        arreterLecture();
        demo.situations.clear();
        demo.valeurs = { ...valeurs };
        rafraichir();
    };

    // Glisse d'une journée type à la suivante, pour voir tout évoluer en même temps
    const jouerSequence = () => {
        const etapes = Object.values(SCENARIOS).map((scenario) => scenario.valeurs);
        demo.situations.clear();
        jouer(DUREE_PAR_SCENARIO * (etapes.length - 1), (t) => {
            const position = t * (etapes.length - 1);
            const i = Math.min(Math.floor(position), etapes.length - 2);
            const [depart, arrivee, part] = [etapes[i], etapes[i + 1], position - i];
            demo.valeurs = { nuit: part < 0.5 ? depart.nuit : arrivee.nuit };
            for (const { cle, pas } of REGLAGES) {
                demo.valeurs[cle] = arrondir(depart[cle] + (arrivee[cle] - depart[cle]) * part, pas);
            }
            rafraichir();
        });
    };

    const situations = Object.entries(SITUATIONS).map(([cle, nom]) => bouton(nom, () => {
        arreterLecture();
        const active = demo.situations.has(cle);
        demo.situations.clear();
        demo.valeurs = {};
        if (!active) demo.situations.add(cle);
        rafraichir();
    }));

    const corps = rangee('demo-corps',
        rangee('demo-boutons',
            bouton('▶ Toute la séquence', jouerSequence, 'demo-principal'),
            ...Object.values(SCENARIOS).map((scenario) => bouton(scenario.nom, () => choisirScenario(scenario.valeurs))),
            ...situations,
            boutonLucioles,
            bouton('Valeurs réelles', () => choisirScenario({})),
        ),
        rangee('demo-curseurs', ...lignes),
    );

    const titre = document.createElement('p');
    titre.textContent = 'Démo : valeurs forcées';
    const replier = bouton('Réduire', () => {
        corps.hidden = !corps.hidden;
        replier.textContent = corps.hidden ? 'Ouvrir' : 'Réduire';
    });
    panneau.append(rangee('demo-entete', titre, replier), corps);
    document.body.append(panneau);
    if (window.matchMedia('(max-width: 1099px)').matches) replier.click(); // sur téléphone, replié au départ
    rafraichir();
}
