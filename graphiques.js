// Les graphiques du sol, dessinés en SVG : la goutte d'humidité, les réservoirs de la semaine et la température par jour.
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

// ---------- L'humidité sur 7 jours : un réservoir par jour, rempli jusqu'au niveau moyen ----------

const RESERVOIRS = { largeur: 196, haut: 18 }; // à droite des réservoirs, la place des valeurs de la zone

// La hauteur du viewBox (large de 220) qui épouse la place laissée au graphique, pour la remplir sans déformer
function hauteurDuGraphe(svg, minimum) {
    const hauteur = svg.clientWidth ? Math.max(minimum, Math.round(220 * svg.clientHeight / svg.clientWidth)) : minimum;
    svg.setAttribute('viewBox', '0 0 220 ' + hauteur);
    return hauteur;
}

function dessinerReservoirs(svg, jours, zone) {
    const releves = (jours || []).filter((jour) => jour.v !== null);
    const hauteur = hauteurDuGraphe(svg, 120);
    const base = hauteur - 18; // sous les réservoirs, la ligne des jours
    if (releves.length === 0) {
        svg.replaceChildren(texteSvg(110, hauteur / 2, 'graphe-legende',
            jours === undefined ? 'Lecture de l\'historique…' : 'Historique indisponible'));
        return;
    }
    const plafond = Math.max(HUMIDITE_MAX, ...releves.map((jour) => jour.v));
    const y = (v) => base - limiter(v / plafond, 0, 1) * (base - RESERVOIRS.haut);
    const colonne = RESERVOIRS.largeur / jours.length;

    const reservoirs = jours.map((jour, i) => {
        const centre = colonne * (i + 0.5);
        const [gauche, droite] = [centre - 10, centre + 10];
        const connu = jour.v !== null; // un jour sans mesure garde son réservoir, vide
        const classes = 'reservoir reservoir-' + (connu ? etatSelonZone(jour.v, zone) : 'unknown')
            + (i === jours.length - 1 ? ' aujourdhui' : '');
        const groupe = creerElement('g', { class: classes });
        groupe.append(creerElement('rect', {
            class: 'reservoir-fond', x: gauche, y: RESERVOIRS.haut, width: 20, height: base - RESERVOIRS.haut, rx: 3,
        }));
        if (connu) {
            // La surface de l'eau est cassée en deux facettes, une claire et une sombre
            const niveau = y(jour.v);
            groupe.append(
                creerPolygone([[gauche, niveau], [centre, niveau - 4], [centre, base], [gauche, base]], 'reservoir-clair'),
                creerPolygone([[centre, niveau - 4], [droite, niveau], [droite, base], [centre, base]], 'reservoir-ombre'),
            );
        }
        groupe.append(
            texteSvg(centre, 11, 'graphe-chiffre', connu ? enFrancais(jour.v) : '—'),
            texteSvg(centre, hauteur - 4, 'graphe-legende', initialeDuJour(jour.t)),
        );
        ajouterBulle(groupe, nomDuJour(jour.t) + ' : ' + (connu ? enFrancais(jour.v) + ' %' : 'pas de mesure'));
        return groupe;
    });

    // Les limites de la zone idéale, en pointillés par-dessus l'eau
    const limites = !zone ? [] : [zone.min, zone.max].flatMap((limite) => [
        creerElement('line', { class: 'zone-limite', x1: 0, x2: RESERVOIRS.largeur + 2, y1: y(limite), y2: y(limite) }),
        texteSvg(209, y(limite) + 3, 'graphe-legende', limite + ' %'),
    ]);
    svg.replaceChildren(...reservoirs, ...limites);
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

// ---------- La température par jour : une barre du minimum au maximum, un point à la moyenne ----------

const BARRES = { haut: 20, largeur: 220 };

function classeTemperature(degres) {
    if (degres < 5) return 'gel';
    if (degres < 12) return 'frais';
    if (degres < 20) return 'doux';
    if (degres < 28) return 'chaud';
    return 'brulant';
}

function dessinerBarres(svg, jours) {
    const estComplet = (jour) => jour.min !== null && jour.moy !== null && jour.max !== null;
    const complets = (jours || []).filter(estComplet);
    const hauteur = hauteurDuGraphe(svg, 134);
    const base = hauteur - 30;
    if (complets.length === 0) {
        svg.replaceChildren(texteSvg(110, hauteur / 2, 'graphe-legende',
            jours === undefined ? 'Lecture de l\'historique…' : 'Historique indisponible'));
        return;
    }
    const plancher = Math.min(...complets.map((jour) => jour.min)) - 1;
    const plafond = Math.max(...complets.map((jour) => jour.max)) + 1;
    const y = (v) => base - (v - plancher) / (plafond - plancher) * (base - BARRES.haut);
    const colonne = BARRES.largeur / jours.length;

    svg.replaceChildren(...jours.map((jour, i) => {
        const x = colonne * (i + 0.5);
        const groupe = creerElement('g', { class: 'barre' });
        groupe.append(
            creerElement('line', { class: 'barre-guide', x1: x, x2: x, y1: 8, y2: hauteur - 22 }),
            texteSvg(x, hauteur - 5, 'graphe-legende', initialeDuJour(jour.t)),
        );
        if (!estComplet(jour)) { // un jour sans mesure garde sa colonne, avec un tiret
            groupe.append(texteSvg(x, (BARRES.haut + base) / 2, 'graphe-chiffre', '—'));
            ajouterBulle(groupe, nomDuJour(jour.t) + ' : pas de mesure');
            return groupe;
        }
        const [haut, bas] = [y(jour.max), y(jour.min)];
        groupe.classList.add('barre-' + classeTemperature(jour.moy));
        // Un cristal : pointu en haut et en bas, une face claire et une face sombre
        groupe.append(
            creerPolygone([[x, haut - 5], [x - 6, haut + 1], [x - 6, bas - 1], [x, bas + 5]], 'barre-clair'),
            creerPolygone([[x, haut - 5], [x + 6, haut + 1], [x + 6, bas - 1], [x, bas + 5]], 'barre-ombre'),
            creerElement('circle', { class: 'barre-moyenne', cx: x, cy: y(jour.moy), r: 3 }),
            texteSvg(x, haut - 9, 'graphe-chiffre', Math.round(jour.max) + '°'),
            texteSvg(x, bas + 15, 'graphe-chiffre graphe-chiffre-doux', Math.round(jour.min) + '°'),
        );
        ajouterBulle(groupe, nomDuJour(jour.t) + ' : de ' + enFrancais(jour.min) + ' à ' + enFrancais(jour.max)
            + ' °C, moyenne ' + enFrancais(jour.moy) + ' °C');
        return groupe;
    }));
}
