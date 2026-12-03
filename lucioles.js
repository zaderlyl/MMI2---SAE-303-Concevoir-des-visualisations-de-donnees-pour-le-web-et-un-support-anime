// Les lucioles de nuit : de petites étincelles low-poly qui volent au-dessus de chaque île, de 19 h à 5 h.
// C'est un module ES comme scene3d.js, qui s'en sert : il crée un essaim par île (creerEssaim) et les anime
// à chaque image (animerEssaims). Le jour, ou si l'on ne voit pas l'île, les essaims sont cachés et ne coûtent rien.
// Pour les essais et pour l'oral : ?nuit dans l'adresse force la nuit, et le panneau ?demo a un bouton « Lucioles ».

import * as THREE from 'three';

const HEURE_DEBUT = 19; // la nuit commence à 19 h…
const HEURE_FIN = 5; // … et finit à 5 h, à l'heure de Paris (celle du jardin, comme l'API)
const VERIFICATION_HEURE = 30000; // en ms : l'heure se relit de temps en temps, pas à chaque image
const FORCER_NUIT = new URLSearchParams(window.location.search).has('nuit');
const FORMAT_HEURE = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Paris' });

// Tailles, en largeurs d'île : une luciole est un petit cristal dans une lueur douce
const TAILLE_CORPS = 0.022; // son rayon
const TAILLE_HALO = 0.2; // le diamètre de sa lueur
const PERIODE_VOL = [7000, 15000]; // en ms : un aller-retour sur un axe, tiré au hasard pour chaque luciole
const PERIODE_CLIGNOTEMENT = [2500, 6000]; // en ms : de quoi s'allumer puis s'éteindre
const INTENSITE_MIN = 0.1; // une luciole « éteinte » luit encore un peu
const INTENSITE_FIXE = 0.7; // sans mouvement (réduire les animations) : allumée, ni clignotement ni vol

const GEOMETRIE_CORPS = new THREE.OctahedronGeometry(1, 0); // huit facettes, pour rester dans le style de l'île
const essaims = [];
let textureHalo = null;
let derniereVerification = -Infinity;
let nuit = false;

// Entre 19 h et 5 h, heure de Paris
export function estLaNuit(date = new Date()) {
    if (FORCER_NUIT) return true;
    // formatToParts : format() écrit « 19 h » en français, ce qui n'est pas un nombre
    const heure = Number(FORMAT_HEURE.formatToParts(date).find((morceau) => morceau.type === 'hour').value);
    return heure >= HEURE_DEBUT || heure < HEURE_FIN;
}

const entre = ([min, max]) => min + Math.random() * (max - min);

// La lueur : un rond blanc qui s'éteint vers le bord, teinté par la couleur du sprite. Une seule texture pour toutes.
function creerTextureHalo() {
    if (textureHalo) return textureHalo;
    const toile = document.createElement('canvas');
    toile.width = toile.height = 64;
    const contexte = toile.getContext('2d');
    const degrade = contexte.createRadialGradient(32, 32, 0, 32, 32, 32);
    degrade.addColorStop(0, 'rgba(255, 255, 255, 1)');
    degrade.addColorStop(0.25, 'rgba(255, 255, 255, 0.45)');
    degrade.addColorStop(1, 'rgba(255, 255, 255, 0)');
    contexte.fillStyle = degrade;
    contexte.fillRect(0, 0, 64, 64);
    textureHalo = new THREE.CanvasTexture(toile);
    return textureHalo;
}

// Un essaim de `nombre` lucioles au-dessus d'une île. `boite` est la boîte de l'île dans le repère du groupe
// qui recevra l'essaim : il suit donc l'île quand elle flotte. Chaque luciole décrit sa propre trajectoire :
// un point autour duquel elle dérive en 3D, à son rythme, et un clignotement à elle.
export function creerEssaim(boite, nombre, couleur) {
    const centre = boite.getCenter(new THREE.Vector3());
    const demi = boite.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const taille = Math.max(demi.x, demi.z) * 2; // la largeur de l'île
    const essaim = new THREE.Group();
    essaim.name = 'lucioles';
    const matiereCorps = new THREE.MeshBasicMaterial({ color: couleur });
    const lucioles = [];
    for (let i = 0; i < nombre; i++) {
        // Une dérive de 15 à 40 % de l'île, et un point de départ choisi pour qu'elle ne sorte pas de ses bords
        const amplitude = new THREE.Vector3(entre([0.15, 0.4]) * demi.x, taille * entre([0.03, 0.08]), entre([0.15, 0.4]) * demi.z);
        const corps = new THREE.Mesh(GEOMETRIE_CORPS, matiereCorps);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
            map: creerTextureHalo(), color: couleur, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }));
        lucioles.push({
            corps,
            halo,
            amplitude,
            centre: new THREE.Vector3(
                centre.x + (Math.random() * 2 - 1) * (demi.x * 0.85 - amplitude.x),
                boite.max.y + taille * entre([0.05, 0.3]), // au-dessus de l'herbe, à hauteur des plantes
                centre.z + (Math.random() * 2 - 1) * (demi.z * 0.85 - amplitude.z),
            ),
            vitesse: [0, 1, 2].map(() => 2 * Math.PI / entre(PERIODE_VOL)),
            phase: [0, 1, 2].map(() => Math.random() * 2 * Math.PI),
            vitesseClignotement: 2 * Math.PI / entre(PERIODE_CLIGNOTEMENT),
            phaseClignotement: Math.random() * 2 * Math.PI,
        });
        essaim.add(corps, halo);
    }
    essaim.userData = { lucioles, taille };
    essaim.visible = false; // l'heure décide, dès la première image
    essaims.push(essaim);
    return essaim;
}

// Un objet n'est vu que si lui et tous ses parents le sont : l'île du modèle est cachée dans la vue Jardin, par exemple
function visibleDansLaScene(objet) {
    for (let courant = objet; courant; courant = courant.parent) {
        if (!courant.visible) return false;
    }
    return true;
}

// Une luciole à l'instant t : sa place, puis sa lueur. Sans mouvement, elle reste allumée là où elle est.
function placer(luciole, taille, maintenant, mouvement) {
    const { corps, halo, centre, amplitude, vitesse, phase } = luciole;
    const t = mouvement ? maintenant : 0;
    corps.position.set(
        centre.x + amplitude.x * Math.sin(vitesse[0] * t + phase[0]),
        centre.y + amplitude.y * Math.sin(vitesse[1] * t + phase[1]),
        centre.z + amplitude.z * Math.sin(vitesse[2] * t + phase[2]),
    );
    corps.rotation.y = t * 0.002;
    halo.position.copy(corps.position);
    // Le clignotement : la crête d'une sinusoïde, élevée à une puissance, laisse de longs moments presque éteints
    const clignote = Math.pow(Math.max(0, Math.sin(luciole.vitesseClignotement * t + luciole.phaseClignotement)), 2.5);
    const intensite = mouvement ? INTENSITE_MIN + (1 - INTENSITE_MIN) * clignote : INTENSITE_FIXE;
    halo.material.opacity = intensite * 0.9;
    halo.scale.setScalar(taille * TAILLE_HALO * (0.55 + 0.45 * intensite));
    corps.scale.setScalar(taille * TAILLE_CORPS * (0.7 + 0.3 * intensite));
}

// À appeler à chaque image : montre les essaims la nuit, les cache le jour, et fait voler ceux qu'on voit.
// nuitForcee (true ou false) prend la place de l'heure, pour la démo ; undefined : on suit l'heure de Paris.
export function animerEssaims(maintenant, mouvement, nuitForcee) {
    if (nuitForcee !== undefined) {
        nuit = nuitForcee;
        derniereVerification = -Infinity; // l'heure sera relue dès que la démo lâche la main
    } else if (maintenant - derniereVerification > VERIFICATION_HEURE) {
        derniereVerification = maintenant;
        nuit = estLaNuit();
    }
    for (const essaim of essaims) {
        essaim.visible = nuit;
        if (!nuit || !visibleDansLaScene(essaim)) continue;
        for (const luciole of essaim.userData.lucioles) placer(luciole, essaim.userData.taille, maintenant, mouvement);
    }
}
