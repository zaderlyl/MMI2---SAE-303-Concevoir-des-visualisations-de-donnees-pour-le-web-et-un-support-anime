// L'île low-poly du dashboard, dessinée en SVG.
// Ce n'est pas de la vraie 3D : des facettes plates, éclairées par trois tons par surface.
// Les couleurs sont dans style.css et dépendent de l'état (data-etat), pas de ce fichier.

const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------- Géométrie du socle (repère du viewBox 600 × 520) ----------

const CENTRE = [300, 200];
// Le contour du dessus de l'île, dans le sens des aiguilles d'une montre
const BORD = [[300, 95], [440, 115], [530, 185], [500, 255], [330, 300], [150, 280], [70, 210], [130, 135]];
// Un anneau intérieur légèrement décalé, pour multiplier les facettes
const ANNEAU = [[295, 150], [370, 158], [410, 190], [395, 225], [320, 245], [225, 238], [190, 205], [220, 168]];
// Le bas de la couche de terre, sous les bords visibles (indices 2 à 6 de BORD)
const TERRE = { 2: [528, 230], 3: [498, 300], 4: [330, 345], 5: [152, 325], 6: [72, 255] };
// Le cône rocheux sous l'île
const ROCHE = { droite: [470, 370], milieu: [330, 410], gauche: [170, 380], pointe: [310, 505] };

// Les emplacements des plants sur le dessus, du fond vers l'avant
const EMPLACEMENTS = [[240, 150], [370, 150], [455, 200], [150, 205], [300, 210], [220, 262], [395, 258]];
const ECHELLE_PLANTS = 1.6; // les silhouettes sont dessinées petites, on les agrandit ici

// Niveau de la nappe : 0 % au fond du cône, HUMIDITE_MAX juste sous l'herbe
const NAPPE_VIDE = 505;
const NAPPE_PLEINE = 265;

function creerElement(nom, attributs) {
    const element = document.createElementNS(SVG_NS, nom);
    for (const [cle, valeur] of Object.entries(attributs || {})) element.setAttribute(cle, valeur);
    return element;
}

function creerPolygone(points, classe) {
    return creerElement('polygon', {
        points: points.map((point) => point.map((n) => Math.round(n * 10) / 10).join(',')).join(' '),
        class: classe,
    });
}

// ---------- Le socle : construit une seule fois ----------

function construireSocle(svg) {
    const defs = creerElement('defs');
    const decoupe = creerElement('clipPath', { id: 'decoupe-sous-sol' });
    decoupe.append(creerPolygone([BORD[2], BORD[3], BORD[4], BORD[5], BORD[6],
        TERRE[6], ROCHE.gauche, ROCHE.pointe, ROCHE.droite, TERRE[2]], ''));
    defs.append(decoupe);

    const ile = creerElement('g', { class: 'ile' });
    ile.append(
        creerElement('ellipse', { class: 'ombre-portee', cx: 310, cy: 500, rx: 150, ry: 14 }),
        construireRoche(),
        construireTerre(),
        construireNappe(),
        construireDessus('herbe'),
        construireDessus('givre'),
        creerElement('g', { class: 'calque-plants' }),
    );
    svg.replaceChildren(defs, ile);
}

function construireRoche() {
    const { droite, milieu, gauche, pointe } = ROCHE;
    const groupe = creerElement('g', { class: 'calque-roche' });
    groupe.append(
        creerPolygone([TERRE[2], TERRE[3], droite], 'roche-3'),
        creerPolygone([TERRE[3], milieu, droite], 'roche-2'),
        creerPolygone([TERRE[3], TERRE[4], milieu], 'roche-3'),
        creerPolygone([TERRE[4], gauche, milieu], 'roche-1'),
        creerPolygone([TERRE[4], TERRE[5], gauche], 'roche-2'),
        creerPolygone([TERRE[5], TERRE[6], gauche], 'roche-1'),
        creerPolygone([TERRE[2], droite, pointe], 'roche-3'),
        creerPolygone([droite, milieu, pointe], 'roche-2'),
        creerPolygone([milieu, gauche, pointe], 'roche-1'),
        creerPolygone([TERRE[6], gauche, pointe], 'roche-1'),
    );
    return groupe;
}

// La tranche de terre : une facette par bord visible, plus sombre à droite (côté ombre)
function construireTerre() {
    const groupe = creerElement('g', { class: 'calque-terre' });
    const tons = { 2: 'terre-4', 3: 'terre-3', 4: 'terre-2', 5: 'terre-1' };
    for (let i = 2; i <= 5; i++) {
        groupe.append(creerPolygone([BORD[i], BORD[i + 1], TERRE[i + 1], TERRE[i]], tons[i]));
    }
    return groupe;
}

// La nappe d'eau : des éclats de cristal, découpés à la forme du sous-sol, qu'on fait monter ou descendre
function construireNappe() {
    const decoupe = creerElement('g', { 'clip-path': 'url(#decoupe-sous-sol)' });
    const nappe = creerElement('g', { class: 'nappe' });
    const pas = 45;
    for (let x = 40, i = 0; x < 580; x += pas, i++) {
        const haut = [x, i % 2 ? -14 : 0];
        const hautSuivant = [x + pas, i % 2 ? 0 : -14];
        const bas = [x + pas / 2, 50];
        const basSuivant = [x + pas * 1.5, 50];
        nappe.append(
            creerPolygone([haut, hautSuivant, bas], i % 2 ? 'eau-1' : 'eau-2'),
            creerPolygone([bas, hautSuivant, basSuivant], 'eau-3'),
        );
    }
    nappe.append(creerPolygone([[0, 50], [600, 50], [600, 400], [0, 400]], 'eau-fond'));
    decoupe.append(nappe);
    return decoupe;
}

// Le dessus de l'île en 24 facettes. Le givre reprend les mêmes facettes, par-dessus l'herbe.
function construireDessus(nom) {
    const groupe = creerElement('g', { class: 'calque-' + nom });
    const n = BORD.length;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        groupe.append(
            creerPolygone([CENTRE, ANNEAU[i], ANNEAU[j]], nom + '-' + ((i % 3) + 1)),
            creerPolygone([ANNEAU[i], BORD[i], BORD[j]], nom + '-' + (((i + 1) % 3) + 1)),
            creerPolygone([ANNEAU[i], BORD[j], ANNEAU[j]], nom + '-' + (((i + 2) % 3) + 1)),
        );
    }
    return groupe;
}

// ---------- Les plants ----------

// Une feuille low-poly : deux triangles (côté éclairé, côté ombre) qui partagent la nervure
function feuille(angle, longueur, largeur, base) {
    const a = angle * Math.PI / 180;
    const [bx, by] = base || [0, 0];
    const pointe = [bx + Math.sin(a) * longueur, by - Math.cos(a) * longueur];
    const mx = bx + Math.sin(a) * longueur * 0.4;
    const my = by - Math.cos(a) * longueur * 0.4;
    const gauche = [mx - Math.cos(a) * largeur, my - Math.sin(a) * largeur];
    const droite = [mx + Math.cos(a) * largeur, my + Math.sin(a) * largeur];
    return [
        creerPolygone([[bx, by], gauche, pointe], 'clair'),
        creerPolygone([[bx, by], pointe, droite], 'ombre'),
    ];
}

// Un éventail de feuilles, plus longues au centre qu'aux bords
function eventail(nombre, ouverture, longueur, largeur) {
    const feuilles = [];
    for (let i = 0; i < nombre; i++) {
        const angle = nombre === 1 ? 0 : -ouverture + (2 * ouverture * i) / (nombre - 1);
        const taille = longueur * (0.65 + 0.35 * Math.cos(angle * Math.PI / 180));
        feuilles.push(...feuille(angle, taille, largeur));
    }
    return feuilles;
}

// Une fleur de ciste : cinq pétales en triangles autour d'un cœur jaune
function fleur(x, y, rayon) {
    const formes = [];
    for (let i = 0; i < 5; i++) {
        const a1 = (i / 5) * Math.PI * 2;
        const a2 = ((i + 1) / 5) * Math.PI * 2;
        formes.push(creerPolygone([[x, y],
            [x + Math.cos(a1) * rayon, y + Math.sin(a1) * rayon * 0.8],
            [x + Math.cos(a2) * rayon, y + Math.sin(a2) * rayon * 0.8]], i % 2 ? 'fleur-1' : 'fleur-2'));
    }
    formes.push(creerPolygone([[x - 3, y], [x, y - 3], [x + 3, y], [x, y + 3]], 'coeur'));
    return formes;
}

// L'inflorescence de l'euphorbe : un petit losange facetté jaune-vert au bout d'une tige
function tete(x, y) {
    return [
        creerPolygone([[x, y - 12], [x - 7, y], [x, y + 4]], 'tete-1'),
        creerPolygone([[x, y - 12], [x, y + 4], [x + 7, y]], 'tete-2'),
    ];
}

// Chaque espèce a sa silhouette, reconnue d'après son nom scientifique
const SILHOUETTES = [
    { motif: /aloe/i, classe: 'aloes', dessiner: () => eventail(9, 75, 50, 7) },
    { motif: /echeveria/i, classe: 'echeveria', dessiner: () => [...eventail(7, 85, 30, 13), ...eventail(5, 45, 22, 10)] },
    { motif: /sempervivum/i, classe: 'joubarbe', dessiner: () => [...eventail(8, 85, 20, 7), ...eventail(5, 45, 14, 6)] },
    {
        motif: /euphorbia/i,
        classe: 'euphorbe',
        dessiner: () => {
            const formes = eventail(7, 60, 28, 5);
            for (const angle of [-18, 0, 18]) {
                const a = angle * Math.PI / 180;
                formes.push(...feuille(angle, 62, 3), ...tete(Math.sin(a) * 62, -Math.cos(a) * 62));
            }
            return formes;
        },
    },
    {
        motif: /cistus/i,
        classe: 'ciste',
        dessiner: () => [...eventail(10, 80, 42, 12), ...fleur(-16, -34, 11), ...fleur(14, -42, 12), ...fleur(2, -22, 9)],
    },
];
const SILHOUETTE_PAR_DEFAUT = { classe: 'generique', dessiner: () => eventail(7, 70, 40, 10) };

function choisirSilhouette(plant) {
    const nom = plant.species.scientific_name || plant.species.slug || '';
    return SILHOUETTES.find((silhouette) => silhouette.motif.test(nom)) || SILHOUETTE_PAR_DEFAUT;
}

// Un plant sur l'île : sa silhouette, ses gouttes (visibles si trop humide) et son numéro de planche
function dessinerPlante(plant, index) {
    const [x, y] = EMPLACEMENTS[index % EMPLACEMENTS.length];
    const silhouette = choisirSilhouette(plant);

    const groupe = creerElement('g', {
        class: 'plant plant-' + silhouette.classe,
        transform: 'translate(' + x + ' ' + y + ') scale(' + ECHELLE_PLANTS + ')',
        'data-code': plant.code,
        'data-etat': etatDuPlant(plant),
        'data-x': x, // zoom.js s'en sert pour cadrer le zoom sur ce plant
        'data-y': y,
    });

    // Une zone tactile invisible, plus large que la plante, pour ne pas la rater au doigt
    const zoneTactile = creerElement('ellipse', { class: 'zone-tactile', cx: 0, cy: -18, rx: 28, ry: 34 });

    const forme = creerElement('g', { class: 'silhouette' });
    forme.append(...silhouette.dessiner());

    const gouttes = creerElement('g', { class: 'gouttes' });
    for (const [gx, gy] of [[-14, 6], [0, 10], [14, 6]]) {
        gouttes.append(creerPolygone([[gx, gy - 5], [gx - 3, gy], [gx, gy + 3], [gx + 3, gy]], 'goutte'));
    }

    const numero = creerElement('g', { class: 'numero', transform: 'translate(0 16)' });
    const texte = creerElement('text', { 'text-anchor': 'middle', y: 4 });
    texte.textContent = String(index + 1).padStart(2, '0');
    numero.append(creerElement('circle', { r: 10 }), texte);

    groupe.append(zoneTactile, gouttes, forme, numero);
    return groupe;
}

// ---------- Point d'entrée ----------

// Met l'île à jour : état du sol, niveau de la nappe, givre, et un plant par emplacement
function dessinerIle(svg, plants, mesures) {
    if (!svg.querySelector('.ile')) construireSocle(svg);

    svg.dataset.etat = mesures.etat;
    svg.dataset.froid = mesures.temperature !== null && mesures.temperature < 5;

    const nappe = svg.querySelector('.nappe');
    if (mesures.humidite === null) {
        nappe.style.transform = 'translateY(' + NAPPE_VIDE + 'px)';
    } else {
        const remplissage = Math.min(1, Math.max(0, mesures.humidite / HUMIDITE_MAX));
        const niveau = NAPPE_VIDE - remplissage * (NAPPE_VIDE - NAPPE_PLEINE);
        nappe.style.transform = 'translateY(' + niveau + 'px)';
    }

    svg.querySelector('.calque-plants').replaceChildren(...plants.map(dessinerPlante));
}
