// Les graphiques du sol, dessinés en SVG : la goutte d'humidité, le relief de la semaine et la température en radar.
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

// ---------- L'humidité sur 7 jours : un relief à facettes, sur une échelle resserrée ----------

const RELIEF = { gauche: 13, droite: 207, haut: 22 };

// La hauteur du viewBox (large de 220) qui épouse la place laissée au graphique, pour la remplir sans déformer
function hauteurDuGraphe(svg, minimum) {
    const hauteur = svg.clientWidth ? Math.max(minimum, Math.round(220 * svg.clientHeight / svg.clientWidth)) : minimum;
    svg.setAttribute('viewBox', '0 0 220 ' + hauteur);
    return hauteur;
}

// L'échelle suit les mesures de la semaine, au demi-point près : de petites variations se voient.
// Elle est écrite sous le graphique, pour ne pas faire passer 0,7 point pour une chute.
function echelleResserree(valeurs) {
    return {
        min: Math.max(0, Math.floor((Math.min(...valeurs) - 0.4) * 2) / 2),
        max: Math.ceil((Math.max(...valeurs) + 0.4) * 2) / 2,
    };
}

// Dessine le relief et renvoie la légende qui donne son échelle
function dessinerRelief(svg, jours, zone) {
    const releves = (jours || []).filter((jour) => jour.v !== null);
    const hauteur = hauteurDuGraphe(svg, 120);
    const base = hauteur - 18; // sous le relief, la ligne des jours
    if (releves.length === 0) {
        svg.replaceChildren(texteSvg(110, hauteur / 2, 'graphe-legende',
            jours === undefined ? 'Lecture de l\'historique…' : 'Historique indisponible'));
        return '';
    }
    const echelle = echelleResserree(releves.map((jour) => jour.v));
    const x = (i) => RELIEF.gauche + i * (RELIEF.droite - RELIEF.gauche) / (jours.length - 1);
    const plancher = base - 12; // la valeur la plus basse garde un peu d'épaisseur sous elle
    const y = (v) => plancher - (v - echelle.min) / (echelle.max - echelle.min) * (plancher - RELIEF.haut);
    const teinte = (v) => 'relief relief-' + etatSelonZone(v, zone);

    // Entre deux jours mesurés, quatre facettes autour d'un point central. Un jour sans mesure laisse un vide.
    const dessin = [];
    for (let i = 0; i < jours.length - 1; i++) {
        const [veille, jour] = [jours[i], jours[i + 1]];
        if (veille.v === null || jour.v === null) continue;
        const [a, b] = [[x(i), y(veille.v)], [x(i + 1), y(jour.v)]];
        const [piedA, piedB] = [[a[0], base], [b[0], base]];
        // Le point central penche d'un côté puis de l'autre : les facettes ne se répètent pas
        const cretes = (a[1] + b[1]) / 2;
        const centre = [a[0] + (b[0] - a[0]) * (i % 2 ? 0.3 : 0.7), cretes + (base - cretes) * (i % 2 ? 0.6 : 0.42)];
        const segment = creerElement('g', { class: teinte(jour.v) });
        segment.append(
            creerPolygone([a, b, centre], 'relief-1'),
            creerPolygone([a, centre, piedA], 'relief-3'),
            creerPolygone([b, piedB, centre], 'relief-2'),
            creerPolygone([centre, piedB, piedA], 'relief-4'),
            creerElement('line', { class: 'relief-crete', x1: a[0], y1: a[1], x2: b[0], y2: b[1] }),
        );
        dessin.push(segment);
    }

    // Les limites de la zone idéale, seulement quand elles tombent dans l'échelle affichée
    for (const limite of zone ? [zone.min, zone.max] : []) {
        if (limite <= echelle.min || limite >= echelle.max) continue;
        dessin.push(
            creerElement('line', { class: 'zone-limite', x1: 4, x2: 216, y1: y(limite), y2: y(limite) }),
            texteSvg(204, y(limite) - 3, 'graphe-legende', limite + ' %'),
        );
    }

    jours.forEach((jour, i) => {
        const connu = jour.v !== null;
        const classes = (connu ? teinte(jour.v) : 'relief') + ' relief-jour'
            + (i === jours.length - 1 ? ' aujourdhui' : '');
        const groupe = creerElement('g', { class: classes });
        if (connu) {
            const sommet = y(jour.v);
            groupe.append(
                creerPolygone([[x(i), sommet - 4], [x(i) + 3.5, sommet], [x(i), sommet + 4], [x(i) - 3.5, sommet]],
                    'relief-point'),
                texteSvg(x(i), sommet - 8, 'graphe-chiffre', enFrancais(jour.v)),
            );
        } else {
            groupe.append(texteSvg(x(i), (RELIEF.haut + base) / 2, 'graphe-chiffre', '—'));
        }
        groupe.append(texteSvg(x(i), hauteur - 4, 'graphe-legende', initialeDuJour(jour.t)));
        ajouterBulle(groupe, nomDuJour(jour.t) + ' : ' + (connu ? enFrancais(jour.v) + ' %' : 'pas de mesure'));
        dessin.push(groupe);
    });
    svg.replaceChildren(...dessin);
    return 'Échelle zoomée : ' + enFrancais(echelle.min) + ' à ' + enFrancais(echelle.max) + ' %';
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

// ---------- La température en radar : un secteur par jour, une aire pour le maximum, une pour le minimum ----------
// Toucher (ou survoler, ou atteindre au clavier) un jour le sélectionne : surChoix(jour) met le texte à jour.
// Par défaut le jour choisi est aujourd'hui, le dernier de la liste.

const RADAR = { centre: 110, rayon: 86 };

function dessinerRadar(svg, jours, actuelle, surChoix) {
    const estComplet = (jour) => jour.min !== null && jour.max !== null;
    const complets = (jours || []).filter(estComplet);
    svg.setAttribute('viewBox', '0 0 220 220');
    if (complets.length === 0) {
        svg.replaceChildren(texteSvg(110, 110, 'graphe-legende',
            jours === undefined ? 'Lecture de l\'historique…' : 'Historique indisponible'));
        surChoix(null);
        return '';
    }
    // Échelle resserrée, au degré près : le centre vaut le plancher, le bord le plafond.
    // La mesure du moment en fait partie : elle ne sort jamais du dessin.
    const valeurs = actuelle === null || actuelle === undefined ? [] : [actuelle];
    const plancher = Math.floor(Math.min(...complets.map((jour) => jour.min), ...valeurs) - 1);
    const plafond = Math.ceil(Math.max(...complets.map((jour) => jour.max), ...valeurs) + 1);
    const { centre, rayon } = RADAR;
    const nombre = jours.length;
    const point = (i, valeur) => {
        const angle = -Math.PI / 2 + 2 * Math.PI * i / nombre;
        const r = rayon * limiter((valeur - plancher) / (plafond - plancher), 0, 1);
        return [centre + r * Math.cos(angle), centre + r * Math.sin(angle)];
    };
    const enfants = [];

    // La toile : trois anneaux discrets (l'échelle est écrite sous le dessin)
    [1 / 3, 2 / 3, 1].forEach((part) => {
        enfants.push(creerPolygone(jours.map((_, i) => point(i, plafond * part + plancher * (1 - part))), 'radar-anneau'));
    });

    // Une aire par série : le minimum se pose sur le maximum
    const serie = (cle, classe) => {
        const sommets = jours.map((jour, i) => (estComplet(jour) ? point(i, jour[cle]) : [centre, centre]));
        enfants.push(creerPolygone(sommets, 'radar-aire ' + classe));
        return sommets;
    };
    const sommetsMax = serie('max', 'radar-max');
    const sommetsMin = serie('min', 'radar-min');

    // Maintenant : un repère sur l'axe d'aujourd'hui, à la température du moment
    if (valeurs.length > 0) {
        const [x, y] = point(nombre - 1, actuelle);
        const repere = creerElement('g', { class: 'radar-actuel' });
        repere.append(
            creerElement('circle', { class: 'radar-actuel-halo', cx: x, cy: y, r: 9 }),
            creerElement('circle', { class: 'radar-actuel-point', cx: x, cy: y, r: 4.5 }),
        );
        ajouterBulle(repere, 'Maintenant : ' + enFrancais(actuelle) + ' °C');
        enfants.push(repere);
    }

    // Un groupe par jour : le secteur (large zone à toucher), l'axe, le nom, les deux points
    const groupes = [];
    const choisir = (i) => {
        groupes.forEach((groupe, k) => groupe.classList.toggle('choisi', k === i));
        surChoix(jours[i], i === nombre - 1);
    };
    jours.forEach((jour, i) => {
        const aujourdhui = i === nombre - 1;
        const description = nomDuJour(jour.t) + (estComplet(jour)
            ? ' : de ' + enFrancais(jour.min) + ' à ' + enFrancais(jour.max) + ' °C' : ' : pas de mesure');
        const groupe = creerElement('g', {
            class: 'radar-jour' + (aujourdhui ? ' aujourdhui' : ''),
            tabindex: 0, role: 'button', 'aria-label': description,
        });
        const [ex, ey] = point(i, plafond);
        const [lx, ly] = point(i, plafond + (plafond - plancher) * 0.14);
        const nom = new Date(jour.t).toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
        groupe.append(
            creerPolygone([[centre, centre], point(i - 0.5, plafond), point(i, plafond), point(i + 0.5, plafond)], 'radar-secteur'),
            creerElement('line', { class: 'radar-axe', x1: centre, y1: centre, x2: ex, y2: ey }),
            creerElement('rect', { class: 'radar-pastille', x: lx - 16, y: ly - 8, width: 32, height: 16, rx: 4 }),
            texteSvg(lx, ly + 3.5, 'radar-nom', aujourdhui ? 'auj.' : nom),
        );
        if (estComplet(jour)) {
            groupe.append(
                creerElement('circle', { class: 'radar-point radar-max-point', cx: sommetsMax[i][0], cy: sommetsMax[i][1], r: 3.2 }),
                creerElement('circle', { class: 'radar-point radar-min-point', cx: sommetsMin[i][0], cy: sommetsMin[i][1], r: 3.2 }),
            );
        }
        groupe.addEventListener('pointerenter', () => choisir(i));
        groupe.addEventListener('focus', () => choisir(i));
        groupe.addEventListener('click', () => choisir(i));
        groupes.push(groupe);
        enfants.push(groupe);
    });
    svg.replaceChildren(...enfants);
    choisir(nombre - 1);
    return 'Échelle zoomée : ' + plancher + ' à ' + plafond + ' °C';
}

// ---------- La température du moment, située dans la semaine : une jauge et une phrase ----------

// La référence : les jours d'avant aujourd'hui. null tant qu'on n'a pas de quoi comparer.
function situerTemperature(jours, actuelle) {
    const avant = (jours || []).slice(0, -1).filter((jour) => jour.min !== null && jour.max !== null);
    if (avant.length === 0 || actuelle === null || actuelle === undefined) return null;
    const min = Math.min(...avant.map((jour) => jour.min));
    const max = Math.max(...avant.map((jour) => jour.max));
    const marge = Math.max((max - min) * 0.15, 0.5);
    const debut = min - marge;
    const position = limiter((actuelle - debut) / (max + marge - debut), 0, 1);
    const verdict = actuelle > max ? 'Plus chaud que cette semaine'
        : actuelle < min ? 'Plus frais que cette semaine' : 'Dans la norme de la semaine';
    return { min, max, position, verdict, classe: actuelle > max ? 'chaud' : actuelle < min ? 'frais' : 'normal' };
}
