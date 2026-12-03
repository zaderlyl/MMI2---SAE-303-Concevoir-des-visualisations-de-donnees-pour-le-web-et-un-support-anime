// Les graphiques du sol, dessinés en SVG : la goutte d'humidité, les anneaux de l'humidité et de la température.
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

// ---------- Les deux anneaux de la semaine : la mesure du moment, située sur un tour complet ----------
// L'humidité y montre sa zone idéale, la température la plage de la semaine. Le low-poly reste à l'île et aux pictos.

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

// La géométrie d'un anneau : centre, rayon, un point et un morceau d'arc pour une part de 0 à 1.
// Une part se lit comme sur une montre : 0 en haut, puis dans le sens des aiguilles.
// Sous l'anneau, 26 unités sont gardées pour la rangée des 7 jours.
const RANGEE_JOURS = 26;

function geometrieAnneau(hauteur) {
    const rayon = Math.max(30, Math.min(64, (hauteur - RANGEE_JOURS) / 2 - 18));
    const centre = { x: 110, y: (hauteur - RANGEE_JOURS) / 2 + 3 };
    const point = (part, r = rayon) => {
        const angle = (limiter(part, 0, 1) * 360 - 90) * Math.PI / 180;
        return [centre.x + r * Math.cos(angle), centre.y + r * Math.sin(angle)];
    };
    const arc = (debut, fin, r = rayon) => {
        const bout = Math.min(fin, debut + 0.9999); // un tour complet ne se dessine pas en un seul arc
        const [a, b] = [point(debut, r), point(bout, r)];
        return 'M' + a[0] + ' ' + a[1] + ' A' + r + ' ' + r + ' 0 ' + (bout - debut > 0.5 ? 1 : 0) + ' 1 ' + b[0] + ' ' + b[1];
    };
    return { rayon, centre, point, arc };
}

// La rangée des jours sous l'anneau : un point par jour, aujourd'hui plus grand, l'initiale dessous.
// couleurDe(jour) donne la couleur du point (ou null pour un jour sans mesure : le point reste vide).
function rangeeDesJours(jours, hauteur, couleurDe, texteDe) {
    const pas = 24;
    return jours.map((jour, i) => {
        const aujourdhui = i === jours.length - 1;
        const px = 110 + (i - (jours.length - 1) / 2) * pas;
        const couleur = couleurDe(jour);
        const groupe = creerElement('g', { class: 'anneau-jour' + (aujourdhui ? ' aujourdhui' : ''), style: '--i: ' + i });
        groupe.append(
            creerElement('circle', {
                class: couleur ? 'anneau-point' : 'anneau-point anneau-point-vide', cx: px, cy: hauteur - 15,
                r: aujourdhui ? 5.2 : 3.8, fill: couleur || 'none',
            }),
            texteSvg(px, hauteur - 2, 'graphe-legende', initialeDuJour(jour.t)),
        );
        ajouterBulle(groupe, nomDuJour(jour.t) + ' : ' + texteDe(jour));
        return groupe;
    });
}

// ---------- L'humidité : un anneau qui se remplit jusqu'à la mesure du moment, la zone idéale marquée dessus ----------
// Au centre, l'état en toutes lettres ; dessous, les 7 jours, chacun de la couleur de son état.

function dessinerAnneauHumidite(svg, jours, zone, actuelle) {
    const hauteur = hauteurDuGraphe(svg, 150);
    const releves = (jours || []).filter((jour) => jour.v !== null);
    // La valeur de l'anneau : la mesure du moment, ou à défaut la moyenne du dernier jour mesuré
    const valeur = actuelle !== null && actuelle !== undefined ? actuelle
        : releves.length ? releves[releves.length - 1].v : null;
    if (valeur === null) {
        grapheVide(svg, hauteur, jours);
        return '';
    }
    const avecZone = zone && zone.min !== null && zone.max !== null;
    if (!preparerDessin(svg, (jours || []).map((jour) => jour.v), [valeur, avecZone ? [zone.min, zone.max] : null], hauteur)) {
        return svg.legendeAnneau;
    }

    // Le tour complet vaut un plafond qui dépasse la zone et les mesures, arrondi à 5 %
    const plafond = Math.ceil(Math.max(10, valeur * 1.3, ...releves.map((jour) => jour.v * 1.15),
        avecZone ? zone.max * 1.25 : 0) / 5) * 5;
    const part = (v) => v / plafond;
    const { rayon, centre, point, arc } = geometrieAnneau(hauteur);
    const etat = etatSelonZone(valeur, zone);
    const dessin = [creerElement('circle', { class: 'anneau-piste', cx: centre.x, cy: centre.y, r: rayon })];

    // La zone idéale : une bande claire posée sur la piste, ses bornes écrites juste à l'extérieur
    if (avecZone) {
        dessin.push(creerElement('path', { class: 'anneau-zone', d: arc(part(zone.min), part(zone.max)) }));
        for (const limite of [zone.min, zone.max]) {
            const [lx, ly] = point(part(limite), rayon + 14);
            dessin.push(texteSvg(lx, ly + 3, 'graphe-legende anneau-zone-texte', limite + ''));
        }
    }
    // La valeur : l'arc de la couleur de l'état, un bout rond qui porte la lumière
    const [vx, vy] = point(part(valeur));
    const remplissage = creerElement('g', { class: 'anneau-valeur courbe-' + etat });
    remplissage.append(
        creerElement('path', { class: 'anneau-arc', d: arc(0, part(valeur)), pathLength: 1 }),
        creerElement('circle', { class: 'anneau-bout', cx: vx, cy: vy, r: 4.5 }),
    );
    dessin.push(remplissage);

    // Au centre : l'état en toutes lettres, puis les bornes de la zone
    const libelle = { ok: avecZone ? 'dans la zone' : 'sol correct', dry: 'trop sec', wet: 'trop humide' }[etat];
    dessin.push(
        texteSvg(centre.x, centre.y + 1, 'anneau-etat courbe-' + etat, libelle),
        texteSvg(centre.x, centre.y + 14, 'graphe-legende', avecZone ? 'idéal ' + zone.min + ' à ' + zone.max + ' %' : ''),
    );

    if (jours && jours.length) {
        dessin.push(...rangeeDesJours(jours, hauteur,
            (jour) => (jour.v === null ? null : 'var(--' + etatSelonZone(jour.v, zone) + ')'),
            (jour) => (jour.v === null ? 'pas de mesure' : enFrancais(jour.v) + ' %')));
    }
    svg.replaceChildren(...dessin);
    svg.legendeAnneau = releves.length > 1
        ? '7 derniers jours : ' + enFrancais(Math.min(...releves.map((j) => j.v))) + ' à '
            + enFrancais(Math.max(...releves.map((j) => j.v))) + ' %'
        : '';
    return svg.legendeAnneau;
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

// ---------- La température : un anneau gradué de 0 à 32 °C, la plage de la semaine allumée, un point pour maintenant ----------
// L'échelle est fixe (la même pour toutes les zones) : on voit tout de suite que ce sol est frais, pas seulement
// où il se situe dans sa propre semaine. Les couleurs sont celles de la vraie échelle de température.

const TEMPERATURE_MAX = 32; // le tour complet, en °C ; les repères de couleur vont de 0 à 32

// Un morceau de l'anneau découpé en petits arcs, chacun de la couleur de ses degrés (un dégradé SVG ne suit pas un cercle)
function arcsDegrades(arc, debut, fin, classe) {
    const nombre = Math.max(2, Math.ceil((fin - debut) * 72));
    const morceaux = [];
    for (let k = 0; k < nombre; k++) {
        const [a, b] = [debut + (fin - debut) * k / nombre, debut + (fin - debut) * (k + 1) / nombre];
        morceaux.push(creerElement('path', {
            class: classe, d: arc(a, Math.min(fin, b + 0.003)), stroke: couleurTemperature(TEMPERATURE_MAX * (a + b) / 2),
        }));
    }
    return morceaux;
}

function dessinerAnneauTemperature(svg, jours, actuelle) {
    const hauteur = hauteurDuGraphe(svg, 150);
    const estComplet = (jour) => jour.min !== null && jour.max !== null;
    const complets = (jours || []).filter(estComplet);
    if (complets.length === 0) {
        grapheVide(svg, hauteur, jours);
        return;
    }
    const maintenant = actuelle !== null && actuelle !== undefined;
    if (!preparerDessin(svg, complets.map((jour) => [jour.min, jour.max]), maintenant ? actuelle : null, hauteur)) return;

    const part = (v) => limiter(v / TEMPERATURE_MAX, 0, 1);
    const [froid, chaud] = [Math.min(...complets.map((j) => j.min)), Math.max(...complets.map((j) => j.max))];
    const { rayon, centre, point, arc } = geometrieAnneau(hauteur);

    // Le fond : tout l'anneau, éteint ; puis la plage de la semaine, allumée
    const dessin = [
        creerElement('g', { class: 'anneau-fond-temperature' }),
        creerElement('g', { class: 'anneau-plage-semaine' }),
    ];
    dessin[0].append(...arcsDegrades(arc, 0, 1, 'anneau-morceau'));
    dessin[1].append(...arcsDegrades(arc, part(froid), Math.max(part(chaud), part(froid) + 0.015), 'anneau-morceau anneau-morceau-rond'));
    ajouterBulle(dessin[1], 'Cette semaine : de ' + enFrancais(froid) + ' à ' + enFrancais(chaud) + ' °C');

    // La plage d'aujourd'hui : un trait fin à l'intérieur de l'anneau
    const aujourdhui = jours[jours.length - 1];
    if (estComplet(aujourdhui)) {
        const plage = creerElement('path', {
            class: 'anneau-plage-jour',
            d: arc(part(aujourdhui.min), Math.max(part(aujourdhui.max), part(aujourdhui.min) + 0.012), rayon - 13),
        });
        ajouterBulle(plage, 'Aujourd\'hui : de ' + enFrancais(aujourdhui.min) + ' à ' + enFrancais(aujourdhui.max) + ' °C');
        dessin.push(plage);
    }

    // Maintenant : un point clair sur l'anneau, à la température du moment
    if (maintenant) {
        const [mx, my] = point(part(actuelle));
        const repere = creerElement('g', { class: 'anneau-maintenant' });
        repere.append(
            creerElement('circle', { class: 'anneau-halo', cx: mx, cy: my, r: 10 }),
            creerElement('circle', { class: 'anneau-maintenant-point', cx: mx, cy: my, r: 5.5 }),
        );
        ajouterBulle(repere, 'Maintenant : ' + enFrancais(actuelle) + ' °C');
        dessin.push(repere);
    }

    // Au centre : la plage de la semaine
    dessin.push(
        texteSvg(centre.x, centre.y + 1, 'anneau-etat anneau-centre', enFrancais(froid) + '° – ' + enFrancais(chaud) + '°'),
        texteSvg(centre.x, centre.y + 14, 'graphe-legende', 'sur 7 jours'),
    );

    dessin.push(...rangeeDesJours(jours, hauteur,
        (jour) => (estComplet(jour) ? couleurTemperature((jour.moy !== null && jour.moy !== undefined ? jour.moy : (jour.min + jour.max) / 2)) : null),
        (jour) => (estComplet(jour) ? 'de ' + enFrancais(jour.min) + ' à ' + enFrancais(jour.max) + ' °C' : 'pas de mesure')));
    svg.replaceChildren(...dessin);
}

// ---------- La température du moment, située dans la semaine : une courte phrase au-dessus de l'anneau ----------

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
