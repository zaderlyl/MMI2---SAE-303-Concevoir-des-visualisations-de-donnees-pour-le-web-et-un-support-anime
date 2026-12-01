// Les graphiques du sol, dessinés en SVG : la jauge en arc, les réservoirs d'humidité et la température par jour.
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

// ---------- La jauge en arc : une facette par pour cent, de 0 à HUMIDITE_MAX ----------

const ARC = { x: 100, y: 100, exterieur: 94, interieur: 68, ecart: 0.9 };

// Un point sur l'arc : angle en degrés, 180 à gauche, 0 à droite
function pointSurArc(angle, rayon) {
    const radians = angle * Math.PI / 180;
    return [ARC.x + Math.cos(radians) * rayon, ARC.y - Math.sin(radians) * rayon];
}

function construireJaugeArc(svg) {
    const pas = 180 / HUMIDITE_MAX;
    for (let i = 0; i < HUMIDITE_MAX; i++) {
        const debut = 180 - i * pas - ARC.ecart / 2;
        const fin = 180 - (i + 1) * pas + ARC.ecart / 2;
        const milieu = (debut + fin) / 2;
        // Le bord extérieur est cassé au milieu : le relief low-poly
        svg.append(creerPolygone([
            pointSurArc(debut, ARC.exterieur - 2), pointSurArc(milieu, ARC.exterieur + 2),
            pointSurArc(fin, ARC.exterieur - 2), pointSurArc(fin, ARC.interieur), pointSurArc(debut, ARC.interieur),
        ], 'cran'));
    }
    const aiguille = creerElement('g', { class: 'jauge-aiguille' });
    aiguille.append(creerPolygone([[2, 100], [34, 96.5], [34, 103.5]], ''));
    svg.append(
        aiguille,
        texteSvg(ARC.x, 94, 'jauge-valeur', '—'),
        texteSvg(18, 113, 'graphe-legende', '0 %'),
        texteSvg(182, 113, 'graphe-legende', HUMIDITE_MAX + ' %'),
    );
}

function dessinerJaugeArc(svg, mesure, zone) {
    if (!svg.querySelector('.cran')) construireJaugeArc(svg);
    const valeur = mesure ? mesure.v : null;

    svg.querySelectorAll('.cran').forEach((cran, i) => {
        const centre = i + 0.5;
        cran.classList.toggle('dans-zone', Boolean(zone) && centre >= zone.min && centre <= zone.max);
        cran.classList.toggle('rempli', valeur !== null && centre <= valeur);
    });
    const aiguille = svg.querySelector('.jauge-aiguille');
    aiguille.style.visibility = valeur === null ? 'hidden' : '';
    if (valeur !== null) {
        aiguille.style.transform = 'rotate(' + limiter(valeur / HUMIDITE_MAX, 0, 1) * 180 + 'deg)';
    }
    svg.querySelector('.jauge-valeur').textContent = formaterValeur(mesure, 1);
}

// ---------- L'humidité sur 7 jours : un réservoir par jour, rempli jusqu'au niveau moyen ----------

const RESERVOIRS = { largeur: 196, haut: 18 }; // à droite des réservoirs, la place des valeurs de la zone

// La hauteur du viewBox (large de 220) qui épouse la place laissée au graphique, pour la remplir sans déformer
function hauteurDuGraphe(svg, minimum) {
    const hauteur = svg.clientWidth ? Math.max(minimum, Math.round(220 * svg.clientHeight / svg.clientWidth)) : minimum;
    svg.setAttribute('viewBox', '0 0 220 ' + hauteur);
    return hauteur;
}

function dessinerReservoirs(svg, points, zone) {
    const releves = (points || []).filter((point) => point.v !== null);
    const hauteur = hauteurDuGraphe(svg, 120);
    const base = hauteur - 18; // sous les réservoirs, la ligne des jours
    if (releves.length === 0) {
        svg.replaceChildren(texteSvg(110, hauteur / 2, 'graphe-legende',
            points === undefined ? 'Lecture de l\'historique…' : 'Historique indisponible'));
        return;
    }
    const plafond = Math.max(HUMIDITE_MAX, ...releves.map((point) => point.v));
    const y = (v) => base - limiter(v / plafond, 0, 1) * (base - RESERVOIRS.haut);
    const colonne = RESERVOIRS.largeur / releves.length;

    const reservoirs = releves.map((point, i) => {
        const centre = colonne * (i + 0.5);
        const [gauche, droite] = [centre - 10, centre + 10];
        const niveau = y(point.v);
        const classes = 'reservoir reservoir-' + etatSelonZone(point.v, zone)
            + (i === releves.length - 1 ? ' aujourdhui' : '');
        const groupe = creerElement('g', { class: classes });
        groupe.append(
            creerElement('rect', {
                class: 'reservoir-fond', x: gauche, y: RESERVOIRS.haut, width: 20, height: base - RESERVOIRS.haut, rx: 3,
            }),
            // La surface de l'eau est cassée en deux facettes, une claire et une sombre
            creerPolygone([[gauche, niveau], [centre, niveau - 4], [centre, base], [gauche, base]], 'reservoir-clair'),
            creerPolygone([[centre, niveau - 4], [droite, niveau], [droite, base], [centre, base]], 'reservoir-ombre'),
            texteSvg(centre, 11, 'graphe-chiffre', enFrancais(point.v)),
            texteSvg(centre, hauteur - 4, 'graphe-legende', initialeDuJour(point.t)),
        );
        ajouterBulle(groupe, nomDuJour(point.t) + ' : ' + enFrancais(point.v) + ' %');
        return groupe;
    });

    // Les limites de la zone idéale, en pointillés par-dessus l'eau
    const limites = !zone ? [] : [zone.min, zone.max].flatMap((limite) => [
        creerElement('line', { class: 'zone-limite', x1: 0, x2: RESERVOIRS.largeur + 2, y1: y(limite), y2: y(limite) }),
        texteSvg(209, y(limite) + 3, 'graphe-legende', limite + ' %'),
    ]);
    svg.replaceChildren(...reservoirs, ...limites);
}

// "↓ 0,8 pt en 7 jours" : la différence entre le premier et le dernier jour
function decrireTendance(points) {
    const releves = (points || []).filter((point) => point.v !== null);
    if (releves.length < 2) return '';
    const ecart = releves[releves.length - 1].v - releves[0].v;
    if (Math.abs(ecart) < 0.05) return 'stable sur ' + releves.length + ' jours';
    return (ecart > 0 ? '↑ ' : '↓ ') + enFrancais(Math.abs(ecart)) + ' pt en ' + releves.length + ' jours';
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
    const complets = (jours || []).filter((jour) => jour.min !== null && jour.moy !== null && jour.max !== null);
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
    const colonne = BARRES.largeur / complets.length;

    svg.replaceChildren(...complets.map((jour, i) => {
        const x = colonne * (i + 0.5);
        const [haut, bas] = [y(jour.max), y(jour.min)];
        const groupe = creerElement('g', { class: 'barre barre-' + classeTemperature(jour.moy) });
        // Un cristal : pointu en haut et en bas, une face claire et une face sombre
        groupe.append(
            creerElement('line', { class: 'barre-guide', x1: x, x2: x, y1: 8, y2: hauteur - 22 }),
            creerPolygone([[x, haut - 5], [x - 6, haut + 1], [x - 6, bas - 1], [x, bas + 5]], 'barre-clair'),
            creerPolygone([[x, haut - 5], [x + 6, haut + 1], [x + 6, bas - 1], [x, bas + 5]], 'barre-ombre'),
            creerElement('circle', { class: 'barre-moyenne', cx: x, cy: y(jour.moy), r: 3 }),
            texteSvg(x, haut - 9, 'graphe-chiffre', Math.round(jour.max) + '°'),
            texteSvg(x, bas + 15, 'graphe-chiffre graphe-chiffre-doux', Math.round(jour.min) + '°'),
            texteSvg(x, hauteur - 5, 'graphe-legende', initialeDuJour(jour.t)),
        );
        ajouterBulle(groupe, nomDuJour(jour.t) + ' : de ' + enFrancais(jour.min) + ' à ' + enFrancais(jour.max)
            + ' °C, moyenne ' + enFrancais(jour.moy) + ' °C');
        return groupe;
    }));
}
