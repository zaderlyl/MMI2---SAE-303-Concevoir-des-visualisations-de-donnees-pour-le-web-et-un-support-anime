// Les trois dessins de la météo : le soleil (indice UV), la pluie et la boussole du vent.
// Chaque dessin est construit une seule fois, puis seuls ses attributs changent : le CSS peut animer le passage
// d'une valeur à l'autre. L'apparence de chaque niveau (data-niveau) est dans style.css.

// Les paliers : le premier dont la limite dépasse la valeur donne le niveau.
// UV : échelle de l'Organisation mondiale de la santé
const PALIERS_UV = [
    { limite: 0.5, niveau: 'nul', texte: 'Nul' },
    { limite: 3, niveau: 'faible', texte: 'Faible' },
    { limite: 6, niveau: 'modere', texte: 'Modéré' },
    { limite: 8, niveau: 'eleve', texte: 'Élevé' },
    { limite: 11, niveau: 'tres-eleve', texte: 'Très élevé' },
    { limite: Infinity, niveau: 'extreme', texte: 'Extrême' },
];
// Pluie en mm/h
const PALIERS_PLUIE = [
    { limite: 0.1, niveau: '0', texte: 'Pas de pluie' },
    { limite: 2.5, niveau: '1', texte: 'Faible' },
    { limite: 7.6, niveau: '2', texte: 'Modérée' },
    { limite: Infinity, niveau: '3', texte: 'Forte' },
];
// Vent en km/h, d'après l'échelle de Beaufort
const PALIERS_VENT = [
    { limite: 1, niveau: '0', texte: 'Calme' },
    { limite: 12, niveau: '1', texte: 'Brise légère' },
    { limite: 29, niveau: '2', texte: 'Vent modéré' },
    { limite: 50, niveau: '3', texte: 'Vent frais' },
    { limite: 75, niveau: '4', texte: 'Grand vent' },
    { limite: Infinity, niveau: '5', texte: 'Tempête' },
];

function trouverPalier(paliers, valeur) {
    if (valeur === null || valeur === undefined) return { niveau: 'inconnu', texte: 'Pas de mesure' };
    return paliers.find((palier) => valeur < palier.limite);
}

// "12 km/h" ou un tiret
function formaterMeteo(valeur, unite, decimales = 1) {
    if (valeur === null || valeur === undefined) return '—';
    return enFrancais(valeur, decimales) + (unite ? ' ' + unite : '');
}

function ecrire(selecteur, texte) {
    document.querySelector(selecteur).textContent = texte;
}

// Un point à une distance du centre, dans une direction (0° en haut, sens des aiguilles)
function polaire(degres, rayon) {
    const radians = degres * Math.PI / 180;
    return [Math.sin(radians) * rayon, -Math.cos(radians) * rayon];
}

// ---------- Le soleil : plus l'UV monte, plus il a de rayons, grands, chauds et rapides ----------

const NOMBRE_RAYONS = 12;
const UV_MAXIMUM = 11;

function construireSoleil(svg) {
    const halo = creerElement('circle', { class: 'soleil-halo', r: 44 });
    const rayons = creerElement('g', { class: 'soleil-rayons' });
    const disque = creerElement('g', { class: 'soleil-disque' });
    for (let i = 0; i < NOMBRE_RAYONS; i++) {
        const angle = i * 360 / NOMBRE_RAYONS;
        // Le groupe porte l'orientation, le rayon sa longueur (style.css)
        const bras = creerElement('g', { transform: 'rotate(' + angle + ')' });
        bras.append(creerPolygone([[-6, -29], [0, -50], [6, -29]], 'soleil-rayon'));
        rayons.append(bras);
        disque.append(creerPolygone([[0, 0], polaire(angle, 25), polaire(angle + 30, 25)], 'facette-' + (i % 3)));
    }
    const lune = creerElement('g', { class: 'lune' });
    lune.append(
        creerElement('path', { class: 'lune-corps', d: 'M 6 -30 L -14 -26 L -28 -10 L -29 9 L -17 25 L 2 31 L 20 24 L 29 12 L 12 14 L -4 5 L -9 -10 L -5 -22 Z' }),
        creerPolygone([[22, -24], [24, -19], [29, -17], [24, -15], [22, -10], [20, -15], [15, -17], [20, -19]], 'etoile'),
        creerPolygone([[36, -2], [37, 1], [40, 2], [37, 3], [36, 6], [35, 3], [32, 2], [35, 1]], 'etoile etoile-2'),
    );
    svg.append(halo, rayons, disque, lune);
}

function dessinerSoleil(meteo) {
    const svg = document.querySelector('#soleil');
    if (!svg.firstElementChild) construireSoleil(svg);

    const uv = meteo ? meteo.uv : null;
    const nuit = Boolean(meteo && meteo.nuit);
    const palier = trouverPalier(PALIERS_UV, uv);
    const tuile = svg.closest('.tuile');
    tuile.dataset.niveau = nuit ? 'nuit' : palier.niveau;

    const force = uv === null ? 0 : limiter(uv / UV_MAXIMUM, 0, 1);
    tuile.style.setProperty('--force', force);
    const allumes = uv === null || uv < 0.5 ? 0 : Math.ceil(force * NOMBRE_RAYONS);
    svg.querySelectorAll('.soleil-rayon').forEach((rayon, i) => rayon.classList.toggle('allume', i < allumes));

    ecrire('#uv-valeur', formaterMeteo(uv, ''));
    ecrire('#uv-niveau', nuit ? 'Nuit' : palier.texte);
}

// ---------- La météo : le ciel du moment (soleil, lune ou nuage de pluie) et l'éprouvette du cumul du jour ----------
// La station n'a pas de capteur de nuages : on ne sait pas dire « nuageux ». Le ciel se déduit donc de la pluie
// (elle passe avant tout) puis de la lumière (la nuit, mesurée par meteo.js) : pluie, nuit ou beau temps.

const NOMBRE_GOUTTES = 7;
const ECHELLE_CUMUL = 20; // en mm : le haut de l'éprouvette, agrandi s'il pleut davantage

function construirePluie(svg) {
    const nuage = creerElement('g', { class: 'nuage' });
    nuage.append(
        creerPolygone([[14, 30], [24, 18], [38, 22], [34, 34], [20, 36]], 'nuage-1'),
        creerPolygone([[24, 18], [42, 6], [60, 10], [58, 24], [38, 22]], 'nuage-2'),
        creerPolygone([[60, 10], [74, 20], [58, 24]], 'nuage-1'),
        creerPolygone([[58, 24], [74, 20], [88, 28], [80, 36], [56, 34]], 'nuage-3'),
        creerPolygone([[38, 22], [58, 24], [56, 34], [34, 34]], 'nuage-2'),
    );
    const gouttes = creerElement('g', { class: 'pluie-gouttes' });
    for (let i = 0; i < NOMBRE_GOUTTES; i++) {
        // Réparties sur la largeur du nuage, et décalées dans le temps pour ne pas tomber ensemble
        const x = 18 + ((i * 29) % 66);
        const place = creerElement('g', { transform: 'translate(' + x + ' 40)' });
        const goutte = creerPolygone([[0, -5], [-3, 1], [0, 4], [3, 1]], 'goutte-tombante');
        goutte.style.setProperty('--decalage', ((i * 7) % NOMBRE_GOUTTES) / NOMBRE_GOUTTES);
        place.append(goutte);
        gouttes.append(place);
    }
    // Le soleil et la lune de beau temps, au centre, à la place du nuage
    const soleil = creerElement('g', { class: 'ciel-soleil', transform: 'translate(50 42) scale(1.35)' }); // au milieu du cadre (100 × 84)
    for (let i = 0; i < 8; i++) {
        const angle = i * 45;
        soleil.append(creerPolygone([polaire(angle - 9, 19), polaire(angle, 27), polaire(angle + 9, 19)], 'ciel-rayon'));
    }
    for (let i = 0; i < 6; i++) {
        soleil.append(creerPolygone([[0, 0], polaire(i * 60, 16), polaire(i * 60 + 60, 16)], 'facette-' + (i % 3)));
    }
    const lune = creerElement('g', { class: 'ciel-lune', transform: 'translate(48 42) scale(1.05)' });
    lune.append(
        creerElement('path', { class: 'lune-corps', d: 'M 6 -30 L -14 -26 L -28 -10 L -29 9 L -17 25 L 2 31 L 20 24 L 29 12 L 12 14 L -4 5 L -9 -10 L -5 -22 Z' }),
        creerPolygone([[22, -24], [24, -19], [29, -17], [24, -15], [22, -10], [20, -15], [15, -17], [20, -19]], 'etoile'),
    );
    svg.append(soleil, lune, gouttes, nuage);
}

// Le ciel à afficher : la pluie d'abord, puis le jour ou la nuit
function cielDuMoment(meteo, palier) {
    if (!meteo || palier.niveau === 'inconnu') return { ciel: 'inconnu', texte: palier.texte };
    if (palier.niveau !== '0') return { ciel: 'pluie', texte: 'Pluie ' + palier.texte.toLowerCase() };
    if (meteo.nuit) return { ciel: 'nuit', texte: 'Nuit sans pluie' };
    return { ciel: 'beau', texte: 'Beau temps' };
}

function dessinerPluie(meteo) {
    const svg = document.querySelector('#nuage');
    if (!svg.firstElementChild) construirePluie(svg);

    const intensite = meteo ? meteo.pluie : null;
    const cumul = meteo ? meteo.cumul : null;
    const palier = trouverPalier(PALIERS_PLUIE, intensite);
    const tuile = svg.closest('.tuile');
    tuile.dataset.niveau = palier.niveau;
    const ciel = cielDuMoment(meteo, palier);
    tuile.dataset.ciel = ciel.ciel;

    const visibles = [0, 3, 5, 7][Number(palier.niveau)] || 0;
    svg.querySelectorAll('.goutte-tombante').forEach((goutte, i) => goutte.classList.toggle('visible', i < visibles));
    document.querySelectorAll('.intensite span').forEach((cran, i) => cran.classList.toggle('plein', i < Number(palier.niveau)));

    const echelle = Math.max(ECHELLE_CUMUL, Math.ceil((cumul || 0) / 10) * 10);
    tuile.style.setProperty('--remplissage', cumul === null || cumul === undefined ? 0 : limiter(cumul / echelle, 0, 1));

    ecrire('#pluie-intensite', formaterMeteo(intensite, 'mm/h'));
    ecrire('#pluie-niveau', ciel.texte);
    ecrire('#pluie-cumul', formaterMeteo(cumul, 'mm'));
}

// ---------- Le vent : la flèche montre d'où il vient, les traits filent dans son sens ----------

const PROVENANCES = ['du nord', 'du nord-est', 'de l\'est', 'du sud-est',
    'du sud', 'du sud-ouest', 'de l\'ouest', 'du nord-ouest'];
const ECHELLE_RAFALE = 100; // en km/h : la longueur maximale des barres de rafale

let angleAiguille = 0; // l'angle affiché, qui peut dépasser 360° pour toujours tourner par le plus court chemin

function construireBoussole(svg) {
    const cadran = creerElement('g', { class: 'cadran-vent' });
    for (let i = 0; i < 16; i++) {
        const [debut, fin] = [i * 22.5, (i + 1) * 22.5];
        cadran.append(creerPolygone([[0, 0], polaire(debut, 46), polaire(fin, 46)], 'secteur-' + (i % 2)));
    }
    const decoupe = creerElement('clipPath', { id: 'decoupe-vent' });
    decoupe.append(creerElement('circle', { r: 43 }));

    const traits = creerElement('g', { class: 'vent-sens' });
    // [hauteur du trait, décalage dans le temps] : les premiers de la liste servent aux vents faibles
    [[-13, 0], [13, 0.5], [-1, 0.25], [-25, 0.75]].forEach(([y, decalage]) => {
        const trait = creerElement('line', { class: 'vent-trait', x1: -14, x2: 8, y1: y, y2: y });
        trait.style.setProperty('--decalage', decalage);
        traits.append(trait);
    });
    const zone = creerElement('g', { 'clip-path': 'url(#decoupe-vent)' });
    zone.append(traits);

    const aiguille = creerElement('g', { class: 'vent-aiguille' });
    aiguille.append(
        creerPolygone([[0, -40], [-9, 2], [0, -5]], 'aiguille-clair'),
        creerPolygone([[0, -40], [9, 2], [0, -5]], 'aiguille-ombre'),
        creerPolygone([[0, 24], [-5, 2], [0, -5], [5, 2]], 'aiguille-queue'),
    );

    const lettres = ['N', 'E', 'S', 'O'].map((lettre, i) => {
        const [x, y] = polaire(i * 90, 55);
        return texteSvg(x, y + 3.5, 'graphe-legende', lettre);
    });
    svg.append(decoupe, cadran, zone, aiguille, creerElement('circle', { class: 'vent-axe', r: 4 }), ...lettres);
}

function dessinerVent(meteo) {
    const svg = document.querySelector('#boussole');
    if (!svg.firstElementChild) construireBoussole(svg);

    const vitesse = meteo ? meteo.vent : null;
    const direction = meteo ? meteo.direction : null;
    const palier = trouverPalier(PALIERS_VENT, vitesse);
    const tuile = svg.closest('.tuile');
    tuile.dataset.niveau = palier.niveau;

    if (direction !== null && direction !== undefined) {
        angleAiguille += ((direction - angleAiguille) % 360 + 540) % 360 - 180;
        svg.querySelector('.vent-aiguille').style.transform = 'rotate(' + angleAiguille + 'deg)';
        // Les traits sont dessinés vers la droite (90°) : on les tourne pour qu'ils fuient la provenance
        svg.querySelector('.vent-sens').style.transform = 'rotate(' + (angleAiguille + 90) + 'deg)';
    }
    const connue = direction !== null && direction !== undefined && vitesse !== null && vitesse >= 1;
    const provenance = connue ? 'Vient ' + PROVENANCES[Math.round(direction / 45) % 8] : 'Sans direction';

    ecrire('#vent-vitesse', formaterMeteo(vitesse, 'km/h', 0));
    ecrire('#vent-niveau', palier.texte);
    ecrire('#vent-direction', provenance);
    for (const [cle, valeur] of [['rafale', meteo && meteo.rafale], ['rafale-max', meteo && meteo.rafaleMax]]) {
        ecrire('#vent-' + cle, formaterMeteo(valeur, 'km/h', 0));
        tuile.style.setProperty('--' + cle, limiter((valeur || 0) / ECHELLE_RAFALE, 0, 1));
    }
}

function afficherMeteo(meteo) {
    dessinerSoleil(meteo);
    dessinerPluie(meteo);
    dessinerVent(meteo);
}
