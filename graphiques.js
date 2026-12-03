// Les graphiques du sol, dessinés en SVG : la goutte d'humidité, la courbe de la semaine et le thermomètre.
// creerElement vient de ile.js : il crée un élément SVG avec ses attributs.

function limiter(valeur, min, max) {
    return Math.min(max, Math.max(min, valeur));
}

// "L", "M", "M"… : l'initiale du jour d'un point de l'historique (les jours de l'API sont en UTC)
function initialeDuJour(dateIso) {
    return new Date(dateIso).toLocaleDateString('fr-FR', { weekday: 'narrow', timeZone: 'UTC' });
}

function nomDuJour(dateIso) {
    return new Date(dateIso).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' });
}

function enFrancais(nombre, decimales = 1) {
    return nombre.toLocaleString('fr-FR', { maximumFractionDigits: decimales });
}

function texteSvg(x, y, classe, contenu) {
    const texte = creerElement('text', { x, y, class: classe, 'text-anchor': 'middle' });
    texte.textContent = contenu;
    return texte;
}

// Une info-bulle au survol : <title> est lue par le navigateur
function ajouterBulle(element, contenu) {
    const bulle = creerElement('title');
    bulle.textContent = contenu;
    element.append(bulle);
}

// ---------- La goutte : elle se remplit avec l'humidité du sol, de 0 à HUMIDITE_MAX ----------

// Le contour de la goutte, en facettes, dans un viewBox de 150 × 150
const CONTOUR_GOUTTE = [[62, 3], [84, 36], [102, 64], [112, 92], [108, 117], [92, 137],
    [62, 147], [32, 137], [16, 117], [12, 92], [22, 64], [40, 36]];
const GOUTTE = { centre: 62, haut: 3, bas: 147 };

// La hauteur d'un niveau d'humidité dans la goutte
function hauteurDansLaGoutte(humidite) {
    return GOUTTE.bas - limiter(humidite / HUMIDITE_MAX, 0, 1) * (GOUTTE.bas - GOUTTE.haut);
}

function construireGoutte(svg) {
    const decoupe = creerElement('clipPath', { id: 'decoupe-goutte' });
    decoupe.append(creerPolygone(CONTOUR_GOUTTE, ''));

    // L'eau est dessinée à la hauteur 0, puis descendue au bon niveau : le CSS anime ce déplacement
    const eau = creerElement('g', { class: 'goutte-sol-eau' });
    eau.append(
        creerPolygone([[0, 3], [32, -3], [GOUTTE.centre, 2], [GOUTTE.centre, 160], [0, 160]], 'goutte-sol-clair'),
        creerPolygone([[GOUTTE.centre, 2], [92, -3], [124, 3], [124, 160], [GOUTTE.centre, 160]], 'goutte-sol-ombre'),
        creerPolygone([[GOUTTE.centre, 2], [32, 62], [GOUTTE.centre, 130]], 'goutte-sol-reflet'),
    );
    const interieur = creerElement('g', { 'clip-path': 'url(#decoupe-goutte)' });
    // Le fond vide : une moitié claire, une moitié sombre
    interieur.append(
        creerElement('rect', { class: 'goutte-sol-fond-clair', x: 0, y: 0, width: GOUTTE.centre, height: 150 }),
        creerElement('rect', { class: 'goutte-sol-fond-ombre', x: GOUTTE.centre, y: 0, width: 62, height: 150 }),
        eau,
    );
    svg.replaceChildren(
        decoupe,
        interieur,
        creerPolygone(CONTOUR_GOUTTE, 'goutte-sol-contour'),
        creerElement('g', { class: 'goutte-sol-reperes' }),
        texteSvg(GOUTTE.centre, 104, 'goutte-sol-valeur', '—'),
    );
}

function dessinerGoutte(svg, mesure, zone) {
    if (!svg.querySelector('.goutte-sol-eau')) construireGoutte(svg);
    const valeur = mesure ? mesure.v : null;

    const eau = svg.querySelector('.goutte-sol-eau');
    eau.style.visibility = valeur === null ? 'hidden' : '';
    eau.style.transform = 'translateY(' + hauteurDansLaGoutte(valeur || 0) + 'px)';

    // L'échelle à droite, et la zone idéale en pointillés en travers de la goutte
    const reperes = [
        texteSvg(135, 10, 'graphe-legende', HUMIDITE_MAX + ' %'),
        texteSvg(135, GOUTTE.bas + 2, 'graphe-legende', '0 %'),
    ];
    for (const limite of zone ? [zone.min, zone.max] : []) {
        const y = hauteurDansLaGoutte(limite);
        reperes.push(
            creerElement('line', { class: 'zone-limite', x1: 4, x2: 120, y1: y, y2: y }),
            texteSvg(135, y + 3, 'graphe-legende goutte-sol-limite', limite + ' %'),
        );
    }
    svg.querySelector('.goutte-sol-reperes').replaceChildren(...reperes);

    const texte = formaterValeur(mesure, 1);
    svg.querySelector('.goutte-sol-valeur').textContent = texte;
    svg.setAttribute('aria-label', 'Humidité du sol : ' + (valeur === null ? 'pas de mesure' : texte));
}

// ---------- Les deux graphiques de la colonne de gauche ----------
// L'humidité : une courbe lissée sur 7 jours, la zone idéale en bande derrière, la mesure du moment en repère.
// La température : un thermomètre pour le moment, et la plage de chaque jour sur la même échelle (0 à 32 °C).
// Le viewBox fait 220 de large ; sa hauteur épouse la place de la tuile.

const MARGE_HAUT = 14; // au-dessus du tracé : la place des chiffres posés sur les barres
const RANGEE_JOURS = 20; // sous la courbe d'humidité : l'initiale de chaque jour

// Le texte d'un SVG s'écrit centré (texteSvg) ; celui-ci s'arrête à x, pour les graduations à gauche d'un tracé
function texteSvgADroite(x, y, classe, contenu) {
    const texte = texteSvg(x, y, classe, contenu);
    texte.setAttribute('text-anchor', 'end');
    return texte;
}

// La hauteur du viewBox (large de 220) qui épouse la place laissée au graphique, pour la remplir sans déformer
function hauteurDuGraphe(svg, minimum) {
    const hauteur = svg.clientWidth ? Math.max(minimum, Math.round(220 * svg.clientHeight / svg.clientWidth)) : minimum;
    svg.setAttribute('viewBox', '0 0 220 ' + hauteur);
    return hauteur;
}

const DUREE_ENTREE = 1800; // en ms, un peu plus que l'animation d'entrée la plus longue (style.css)

// Faut-il redessiner ? Mêmes données et même taille : on garde le dessin, et son animation d'entrée continue
// au lieu de repartir de zéro (la page redessine à chaque lecture de l'API). Seul un changement des valeurs
// rejoue l'entrée : ni un redimensionnement, ni une donnée annexe (autres) comme la mesure du moment.
function preparerDessin(svg, valeurs, autres, hauteur) {
    const texteValeurs = JSON.stringify(valeurs);
    const signature = texteValeurs + '|' + JSON.stringify(autres) + '|' + hauteur;
    if (svg.dataset.signature === signature) return false;
    // Nouvelles valeurs : l'entrée joue, et la classe tombe une fois l'animation finie.
    // Un redessin dû à la taille ne la retire pas : la hauteur se cale souvent juste après le premier dessin.
    if (svg.dataset.valeurs !== texteValeurs) {
        svg.classList.add('graphe-entre');
        clearTimeout(svg.finEntree);
        svg.finEntree = setTimeout(() => svg.classList.remove('graphe-entre'), DUREE_ENTREE);
    }
    svg.dataset.signature = signature;
    svg.dataset.valeurs = texteValeurs;
    return true;
}

// Le message d'attente ou de panne, au milieu du graphique
function grapheVide(svg, hauteur, jours) {
    delete svg.dataset.signature; // au retour des données, le dessin sera refait (et son entrée rejouée)
    delete svg.dataset.valeurs;
    svg.replaceChildren(texteSvg(110, hauteur / 2, 'graphe-legende graphe-message',
        jours === undefined ? 'Lecture de l\'historique…' : 'Historique indisponible'));
}

// ---------- L'humidité de la semaine : une courbe lissée, un point par jour de la couleur de son état ----------
// La zone idéale est une bande derrière la courbe, ses bornes écrites à gauche. Seul le dernier jour porte son
// chiffre (les autres sont dans l'info-bulle). Un repère à droite marque la mesure du moment.

const LIBELLE_ETAT = { ok: 'dans la zone', dry: 'trop sec', wet: 'trop humide', unknown: 'état inconnu' };

// Le tracé lisse d'une suite de points [x, y] : une courbe de Bézier par tronçon. Les tangentes sont calculées
// pour que la courbe ne dépasse jamais ses points (méthode de Fritsch-Carlson) : elle ne monte pas plus haut
// qu'une mesure, ce qui fausserait la lecture.
function courbeLisse(points) {
    const arrondi = (n) => Math.round(n * 10) / 10;
    const n = points.length;
    const ecarts = [];
    const pentes = [];
    for (let i = 0; i < n - 1; i++) {
        ecarts.push(points[i + 1][0] - points[i][0]);
        pentes.push((points[i + 1][1] - points[i][1]) / ecarts[i]);
    }
    const tangentes = [pentes[0]];
    for (let i = 1; i < n - 1; i++) {
        tangentes.push(pentes[i - 1] * pentes[i] <= 0 ? 0 : (pentes[i - 1] + pentes[i]) / 2);
    }
    tangentes.push(pentes[n - 2]);
    for (let i = 0; i < n - 1; i++) {
        if (pentes[i] === 0) {
            tangentes[i] = tangentes[i + 1] = 0;
            continue;
        }
        const [a, b] = [tangentes[i] / pentes[i], tangentes[i + 1] / pentes[i]];
        const longueur = Math.hypot(a, b);
        if (longueur > 3) {
            tangentes[i] = 3 * a * pentes[i] / longueur;
            tangentes[i + 1] = 3 * b * pentes[i] / longueur;
        }
    }
    let trace = 'M' + arrondi(points[0][0]) + ' ' + arrondi(points[0][1]);
    for (let i = 0; i < n - 1; i++) {
        const tiers = ecarts[i] / 3;
        trace += ' C' + arrondi(points[i][0] + tiers) + ' ' + arrondi(points[i][1] + tangentes[i] * tiers)
            + ' ' + arrondi(points[i + 1][0] - tiers) + ' ' + arrondi(points[i + 1][1] - tangentes[i + 1] * tiers)
            + ' ' + arrondi(points[i + 1][0]) + ' ' + arrondi(points[i + 1][1]);
    }
    return trace;
}

function dessinerSemaineHumidite(svg, jours, zone, actuelle) {
    const hauteur = hauteurDuGraphe(svg, 150);
    const releves = (jours || []).filter((jour) => jour.v !== null);
    if (releves.length === 0) {
        grapheVide(svg, hauteur, jours);
        return '';
    }
    const maintenant = actuelle !== null && actuelle !== undefined;
    const avecZone = zone && zone.min !== null && zone.max !== null;
    if (!preparerDessin(svg, jours.map((jour) => jour.v), [maintenant ? actuelle : null, avecZone ? [zone.min, zone.max] : null], hauteur)) {
        return svg.legende;
    }

    // L'échelle va de 0 jusqu'à un plafond qui dépasse la zone et les mesures, arrondi à 5 %
    const plafond = Math.min(100, Math.ceil(Math.max(10, maintenant ? actuelle * 1.15 : 0,
        ...releves.map((jour) => jour.v * 1.15), avecZone ? zone.max * 1.25 : 0) / 5) * 5);
    const [gauche, droite] = [34, 214];
    const bas = hauteur - RANGEE_JOURS;
    const y = (valeur) => bas - limiter(valeur / plafond, 0, 1) * (bas - MARGE_HAUT);
    const pas = (droite - gauche) / jours.length;
    const x = (i) => gauche + pas * (i + 0.5);

    // Le fondu sous la courbe : la couleur du texte, qui s'éteint vers le bas
    const fondu = creerElement('linearGradient', { id: 'fondu-humidite', x1: 0, y1: 0, x2: 0, y2: 1 });
    fondu.append(
        creerElement('stop', { offset: 0, 'stop-color': 'var(--texte)', 'stop-opacity': 0.26 }),
        creerElement('stop', { offset: 1, 'stop-color': 'var(--texte)', 'stop-opacity': 0 }),
    );
    const defs = creerElement('defs');
    defs.append(fondu);
    const dessin = [defs];

    // La zone idéale : une bande claire, ses deux bornes écrites à gauche
    if (avecZone) {
        const [hautZone, basZone] = [y(zone.max), y(zone.min)];
        const bande = creerElement('rect', { class: 'semaine-zone', x: gauche, y: hautZone, width: droite - gauche, height: basZone - hautZone });
        ajouterBulle(bande, 'Zone idéale : ' + zone.min + ' à ' + zone.max + ' %');
        dessin.push(bande,
            texteSvgADroite(gauche - 6, hautZone + 4, 'graphe-legende semaine-zone-texte', zone.max + ''),
            texteSvgADroite(gauche - 6, basZone + 4, 'graphe-legende semaine-zone-texte', zone.min + ''));
    }
    dessin.push(creerElement('line', { class: 'graphe-axe', x1: gauche, x2: droite, y1: bas, y2: bas }));

    // Les jours mesurés qui se suivent forment un tronçon : un jour sans mesure coupe la courbe
    const troncons = [];
    let courant = null;
    jours.forEach((jour, i) => {
        if (jour.v === null) {
            courant = null;
            return;
        }
        if (!courant) {
            courant = [];
            troncons.push(courant);
        }
        courant.push([x(i), y(jour.v)]);
    });
    for (const points of troncons.filter((troncon) => troncon.length > 1)) {
        const trace = courbeLisse(points);
        const [debut, fin] = [points[0][0], points[points.length - 1][0]];
        dessin.push(
            creerElement('path', { class: 'courbe-aire', d: trace + ' L' + fin + ' ' + bas + ' L' + debut + ' ' + bas + ' Z', fill: 'url(#fondu-humidite)' }),
            creerElement('path', { class: 'courbe-ligne', d: trace, pathLength: 1 }),
        );
    }

    // Un jour : son point (pointillé s'il n'y a pas de mesure) et son initiale. Aujourd'hui porte son chiffre.
    jours.forEach((jour, i) => {
        const aujourdhui = i === jours.length - 1;
        const groupe = creerElement('g', { class: 'courbe-jour' + (aujourdhui ? ' aujourdhui' : ''), style: '--i: ' + i });
        if (jour.v === null) {
            groupe.append(creerElement('circle', { class: 'courbe-point-vide', cx: x(i), cy: bas - 4, r: 3 }));
            ajouterBulle(groupe, nomDuJour(jour.t) + ' : pas de mesure');
        } else {
            const etat = etatSelonZone(jour.v, zone);
            groupe.append(
                creerElement('circle', { class: 'courbe-touche', cx: x(i), cy: y(jour.v), r: 12 }), // une zone de toucher plus large que le point
                creerElement('circle', { class: 'courbe-point', cx: x(i), cy: y(jour.v), r: aujourdhui ? 5.5 : 4, fill: 'var(--' + etat + ')' }),
            );
            if (aujourdhui) groupe.append(texteSvgADroite(x(i) + 6, y(jour.v) - 10, 'graphe-chiffre', Math.round(jour.v) + ' %'));
            ajouterBulle(groupe, nomDuJour(jour.t) + ' : ' + enFrancais(jour.v) + ' %' + (avecZone ? ' (' + LIBELLE_ETAT[etat] + ')' : ''));
        }
        groupe.append(texteSvg(x(i), hauteur - 4, 'graphe-legende', initialeDuJour(jour.t)));
        dessin.push(groupe);
    });

    // Maintenant : une flèche à droite de la courbe, à la hauteur de la mesure du moment
    if (maintenant) {
        const repere = creerPolygone([[droite - 4.5, y(actuelle)], [droite + 0.5, y(actuelle) - 4], [droite + 0.5, y(actuelle) + 4]], 'repere-maintenant');
        ajouterBulle(repere, 'Maintenant : ' + enFrancais(actuelle) + ' %');
        dessin.push(repere);
    }

    svg.replaceChildren(...dessin);
    svg.legende = avecZone ? 'Zone idéale : ' + zone.min + ' à ' + zone.max + ' %' : '';
    return svg.legende;
}

// "↓ 0,8 pt en 7 jours" : la différence entre le premier et le dernier jour mesurés
function decrireTendance(jours) {
    const releves = (jours || []).filter((jour) => jour.v !== null);
    if (releves.length < 2) return '';
    const [premier, dernier] = [releves[0], releves[releves.length - 1]];
    // La durée vient des dates : des jours sans mesure ne raccourcissent pas la période
    const duree = Math.round((Date.parse(dernier.t) - Date.parse(premier.t)) / (24 * 60 * 60 * 1000)) + 1;
    const ecart = dernier.v - premier.v;
    if (Math.abs(ecart) < 0.05) return 'stable sur ' + duree + ' jours';
    return (ecart > 0 ? '↑ ' : '↓ ') + enFrancais(Math.abs(ecart)) + ' pt en ' + duree + ' jours';
}

// Les couleurs de la vraie échelle de température
// Les repères du dégradé, en °C : glacé, frais, doux, chaud, brûlant
const COULEURS_TEMPERATURE = [[0, [213, 236, 248]], [8, [130, 185, 222]], [16, [179, 217, 140]],
    [24, [230, 167, 91]], [32, [226, 96, 63]]];

// La couleur d'une température, entre les deux repères qui l'encadrent
function couleurTemperature(degres) {
    const reperes = COULEURS_TEMPERATURE;
    if (degres <= reperes[0][0]) return 'rgb(' + reperes[0][1] + ')';
    const suivant = reperes.findIndex(([seuil]) => seuil >= degres);
    if (suivant === -1) return 'rgb(' + reperes[reperes.length - 1][1] + ')';
    const [[t0, c0], [t1, c1]] = [reperes[suivant - 1], reperes[suivant]];
    const part = (degres - t0) / (t1 - t0);
    return 'rgb(' + c0.map((canal, k) => Math.round(canal + (c1[k] - canal) * part)) + ')';
}

// ---------- La température : un thermomètre pour maintenant, la plage de chaque jour à côté ----------
// L'échelle est fixe, de 0 à 32 °C (la même pour toutes les zones) : on voit tout de suite que ce sol est frais, pas
// seulement où il se situe dans sa propre semaine. Le thermomètre prend la couleur de la température du moment ;
// chaque jour est une barre du plus froid au plus chaud, colorée par la même échelle.

const TEMPERATURE_MAX = 32; // le haut de l'échelle, en °C ; les repères de couleur vont de 0 à 32
const GRADUATIONS = [0, 8, 16, 24, 32];

function dessinerThermometre(svg, jours, actuelle) {
    const hauteur = hauteurDuGraphe(svg, 150);
    const estComplet = (jour) => jour.min !== null && jour.max !== null;
    const complets = (jours || []).filter(estComplet);
    if (complets.length === 0) {
        grapheVide(svg, hauteur, jours);
        return;
    }
    const maintenant = actuelle !== null && actuelle !== undefined;
    if (!preparerDessin(svg, complets.map((jour) => [jour.min, jour.max]), maintenant ? actuelle : null, hauteur)) return;

    const bas = hauteur - 34; // le 0 °C ; dessous, l'ampoule
    const y = (degres) => bas - limiter(degres / TEMPERATURE_MAX, 0, 1) * (bas - MARGE_HAUT);

    // Le dégradé de l'échelle, posé sur la hauteur du tracé : une barre n'en montre que ses degrés
    const degrade = creerElement('linearGradient', { id: 'degrade-temperature', gradientUnits: 'userSpaceOnUse', x1: 0, y1: bas, x2: 0, y2: MARGE_HAUT });
    for (const [seuil, couleur] of COULEURS_TEMPERATURE) {
        degrade.append(creerElement('stop', { offset: seuil / TEMPERATURE_MAX, 'stop-color': 'rgb(' + couleur + ')' }));
    }

    // Le tube (coins coupés en haut) et l'ampoule (un octogone), à gauche
    const [tubeGauche, tubeDroite, milieu] = [26, 50, 38];
    const contourTube = [[tubeGauche, MARGE_HAUT + 6], [tubeGauche + 6, MARGE_HAUT], [tubeDroite - 6, MARGE_HAUT],
        [tubeDroite, MARGE_HAUT + 6], [tubeDroite, bas + 4], [tubeGauche, bas + 4]];
    const centreAmpoule = [milieu, bas + 12];
    const ampoule = Array.from({ length: 8 }, (_, k) => {
        const angle = (k * 45 + 22.5) * Math.PI / 180;
        return [centreAmpoule[0] + 13 * Math.cos(angle), centreAmpoule[1] + 13 * Math.sin(angle)];
    });
    const decoupe = creerElement('clipPath', { id: 'decoupe-thermometre' });
    decoupe.append(creerPolygone(contourTube, ''));
    const defs = creerElement('defs');
    defs.append(degrade, decoupe);

    const dessin = [defs, creerPolygone(contourTube, 'thermo-vide'), creerPolygone(ampoule, 'thermo-vide')];

    // La graduation : une ligne et sa valeur tous les 8 °C
    for (const degres of GRADUATIONS) {
        dessin.push(
            creerElement('line', { class: 'graphe-axe', x1: 88, x2: 214, y1: y(degres), y2: y(degres) }),
            texteSvgADroite(82, y(degres) + 4, 'graphe-legende', degres + '°'),
        );
    }

    // Le liquide : de la couleur de la température du moment, deux facettes pour le relief, et une flèche au niveau
    if (maintenant) {
        const [couleur, niveau] = [couleurTemperature(actuelle), y(actuelle)];
        const colonne = creerElement('g', { class: 'thermo-colonne' });
        const rectangle = (classe, x, largeur) => creerElement('rect', { class: classe, x, y: niveau, width: largeur, height: bas + 4 - niveau });
        colonne.append(
            creerElement('rect', { x: tubeGauche, y: niveau, width: tubeDroite - tubeGauche, height: bas + 4 - niveau, fill: couleur }),
            rectangle('thermo-facette-claire', tubeGauche, 7),
            rectangle('thermo-facette-sombre', tubeDroite - 7, 7),
        );
        const tube = creerElement('g', { 'clip-path': 'url(#decoupe-thermometre)' });
        tube.append(colonne);
        const bulbe = creerPolygone(ampoule, 'thermo-bulbe');
        bulbe.setAttribute('fill', couleur);
        const repere = creerPolygone([[tubeDroite + 4, niveau], [tubeDroite + 10, niveau - 4], [tubeDroite + 10, niveau + 4]], 'repere-maintenant');
        ajouterBulle(repere, 'Maintenant : ' + enFrancais(actuelle) + ' °C');
        dessin.push(tube, bulbe,
            creerPolygone([centreAmpoule, ampoule[4], ampoule[5]], 'thermo-facette-claire'),
            creerPolygone([centreAmpoule, ampoule[0], ampoule[1]], 'thermo-facette-sombre'),
            repere);
    }

    // Un jour : une barre du plus froid au plus chaud (un point pointillé s'il n'y a pas de mesure), l'initiale dessous.
    // Aujourd'hui porte ses deux valeurs écrites.
    jours.forEach((jour, i) => {
        const aujourdhui = i === jours.length - 1;
        const centre = 96 + i * 18;
        const groupe = creerElement('g', { class: 'thermo-jour' + (aujourdhui ? ' aujourdhui' : ''), style: '--i: ' + i });
        if (estComplet(jour)) {
            const [sommet, pied] = [y(jour.max), y(jour.min)];
            const longueur = Math.max(8, pied - sommet);
            const debut = (sommet + pied) / 2 - longueur / 2;
            groupe.append(creerElement('rect', { class: 'thermo-barre', x: centre - 4.5, y: debut, width: 9, height: longueur, rx: 4.5, fill: 'url(#degrade-temperature)' }));
            if (aujourdhui) {
                groupe.append(texteSvg(centre, debut - 4, 'graphe-chiffre', Math.round(jour.max) + '°'));
                if (debut + longueur + 11 < bas) groupe.append(texteSvg(centre, debut + longueur + 11, 'graphe-chiffre', Math.round(jour.min) + '°'));
            }
            ajouterBulle(groupe, nomDuJour(jour.t) + ' : de ' + enFrancais(jour.min) + ' à ' + enFrancais(jour.max) + ' °C');
        } else {
            groupe.append(creerElement('circle', { class: 'thermo-jour-vide', cx: centre, cy: bas - 4, r: 3 }));
            ajouterBulle(groupe, nomDuJour(jour.t) + ' : pas de mesure');
        }
        groupe.append(texteSvg(centre, bas + 14, 'graphe-legende', initialeDuJour(jour.t)));
        dessin.push(groupe);
    });

    svg.replaceChildren(...dessin);
}

// ---------- La température du moment, située dans la semaine : une courte phrase au-dessus du thermomètre ----------

// La référence : les jours d'avant aujourd'hui. null tant qu'on n'a pas de quoi comparer.
function situerTemperature(jours, actuelle) {
    const avant = (jours || []).slice(0, -1).filter((jour) => jour.min !== null && jour.max !== null);
    if (avant.length === 0 || actuelle === null || actuelle === undefined) return null;
    const min = Math.min(...avant.map((jour) => jour.min));
    const max = Math.max(...avant.map((jour) => jour.max));
    const verdict = actuelle > max ? 'Plus chaud que cette semaine'
        : actuelle < min ? 'Plus frais que cette semaine' : 'Dans la norme de la semaine';
    return { min, max, verdict, classe: actuelle > max ? 'chaud' : actuelle < min ? 'frais' : 'normal' };
}
