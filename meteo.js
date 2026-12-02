// Les données autour du sol : la station météo du jardin et l'historique sur 7 jours.
// Ce fichier lit et met en forme ; le dessin est dans graphiques.js et widgets-meteo.js.

const DELAI_HISTORIQUE = 10 * 60 * 1000; // l'historique bouge lentement : une lecture toutes les 10 minutes
const LUMIERE_DE_NUIT = 10; // en lux : en dessous, il fait nuit
const KMH_PAR_MS = 3.6; // la station donne le vent en m/s

// La dernière mesure de la station
async function lireMeteo() {
    const station = await lireApi('/devices/' + STATION_METEO);
    const valeur = (capteur) => {
        const mesure = trouverMesure(station, capteur);
        return mesure ? mesure.v : null;
    };
    const enKmh = (vitesse) => (vitesse === null ? null : vitesse * KMH_PAR_MS);
    const reference = trouverMesure(station, 'air_temperature') || (station.latest || [])[0];
    const lumiere = valeur('light_intensity');

    return {
        date: reference ? reference.t : null,
        uv: valeur('UV_index'),
        nuit: lumiere !== null && lumiere < LUMIERE_DE_NUIT,
        pluie: valeur('rainfall'),
        compteurPluie: valeur('rain_accumulation'), // compte depuis la pose de la station, pas depuis ce matin
        vent: enKmh(valeur('wind_speed')),
        rafale: enKmh(valeur('peak_wind_gust')),
        direction: valeur('wind_direction'),
    };
}

// Une série de points { t, v } d'une grandeur, regroupée par intervalle (moyenne, minimum ou maximum)
async function lireSerie(appareil, grandeur, depuis, intervalle, agregat) {
    const serie = await lireApi('/devices/' + appareil + '/measurements?metric=' + grandeur
        + '&from=' + depuis + '&interval=' + intervalle + '&agg=' + agregat);
    if (!Array.isArray(serie.points)) throw new Error(grandeur + ' : réponse sans points');
    return serie.points;
}

// Minuit à l'heure de Paris, écrit en UTC comme l'attend l'API
function debutDuJourAParis() {
    const maintenant = new Date();
    const [heures, minutes, secondes] = maintenant
        .toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hourCycle: 'h23' })
        .split(':')
        .map(Number);
    const ecoule = ((heures * 60 + minutes) * 60 + secondes) * 1000 + maintenant.getMilliseconds();
    return new Date(maintenant.getTime() - ecoule).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const UN_JOUR = 24 * 60 * 60 * 1000;

// Les 7 derniers jours (en UTC, comme les points de l'API) : un jour sans mesure garde sa place
function septDerniersJours() {
    const aujourdhui = Date.parse(new Date().toISOString().slice(0, 10));
    return Array.from({ length: 7 }, (_, i) => new Date(aujourdhui - (6 - i) * UN_JOUR).toISOString().slice(0, 10)
        + 'T00:00:00Z');
}

// La valeur d'une série pour un jour donné, ou null si la série manque ou n'a rien ce jour-là
function valeurDuJour(serie, jour) {
    const point = serie && serie.find((candidat) => candidat.t.slice(0, 10) === jour.slice(0, 10));
    return point ? point.v : null;
}

const dernieresSeries = {}; // la dernière lecture réussie de chaque série
let historiqueLu = null; // { date, jour, donnees } : la dernière lecture complète
let sondeLue = null; // la sonde de ces lectures : en changer vide le cache et les séries du sol

async function lireHistorique(sonde) {
    const minuit = debutDuJourAParis();
    // Une autre sonde (on a changé de zone sans recharger la page) : rien de l'ancienne ne doit resservir,
    // ni le cache, ni ses séries du sol gardées en secours
    if (sondeLue !== sonde) {
        historiqueLu = null;
        for (const serie of ['humidite', 'minimums', 'moyennes', 'maximums']) delete dernieresSeries[serie];
        sondeLue = sonde;
    }
    // Au changement de jour, on relit sans attendre : le cumul et les rafales repartent de zéro
    if (historiqueLu && historiqueLu.jour === minuit && Date.now() - historiqueLu.date < DELAI_HISTORIQUE) {
        return historiqueLu.donnees;
    }

    const demandes = {
        humidite: [sonde, 'soil_moisture', '-7d', '1d', 'mean'],
        minimums: [sonde, 'soil_temperature', '-7d', '1d', 'min'],
        moyennes: [sonde, 'soil_temperature', '-7d', '1d', 'mean'],
        maximums: [sonde, 'soil_temperature', '-7d', '1d', 'max'],
        pluie: [STATION_METEO, 'rain_accumulation', minuit, '15m', 'min'],
        rafales: [STATION_METEO, 'peak_wind_gust', minuit, '1h', 'max'],
    };
    // allSettled : une série en échec n'emporte pas les autres, elle garde sa dernière lecture
    const series = Object.keys(demandes);
    const lectures = await Promise.allSettled(series.map((nom) => lireSerie(...demandes[nom])));
    let echecs = 0;
    lectures.forEach((lecture, i) => {
        if (lecture.status === 'fulfilled') {
            dernieresSeries[series[i]] = lecture.value;
            return;
        }
        echecs++;
        console.warn('Série ' + series[i] + ' illisible :', lecture.reason.message);
    });
    if (echecs === series.length) throw new Error('historique illisible');

    const { humidite, minimums, moyennes, maximums, pluie, rafales } = dernieresSeries;
    const jours = septDerniersJours();
    const donnees = {
        humidite: humidite ? jours.map((t) => ({ t, v: valeurDuJour(humidite, t) })) : null,
        // Les trois séries de température sont réunies jour par jour
        temperature: moyennes ? jours.map((t) => ({
            t,
            min: valeurDuJour(minimums, t),
            moy: valeurDuJour(moyennes, t),
            max: valeurDuJour(maximums, t),
        })) : null,
        pluie: pluie || [],
        rafales: rafales || [],
        incomplet: echecs > 0,
    };
    // Une lecture incomplète n'est pas mise en cache : on réessaie dans une minute
    if (echecs === 0) historiqueLu = { date: Date.now(), jour: minuit, donnees };
    return donnees;
}

function estDuJour(dateIso) {
    return Boolean(dateIso) && Date.parse(dateIso) >= Date.parse(debutDuJourAParis());
}

// La pluie tombée depuis minuit : la somme des hausses du compteur (une remise à zéro ne compte pas).
// null quand on n'a pas deux relevés du jour : afficher « 0 mm » annoncerait un temps sec sans le savoir.
function pluieDuJour(historique, meteo) {
    if (!historique) return null;
    const releves = historique.pluie.filter((point) => estDuJour(point.t) && point.v !== null).map((point) => point.v);
    if (releves.length === 0) return null;
    if (meteo && meteo.compteurPluie !== null && estDuJour(meteo.date)) releves.push(meteo.compteurPluie);
    if (releves.length < 2) return null;
    let total = 0;
    for (let i = 1; i < releves.length; i++) total += Math.max(0, releves[i] - releves[i - 1]);
    return total;
}

// La plus forte rafale d'aujourd'hui : une station muette depuis la veille ne compte pas
function rafaleMaxDuJour(historique, meteo) {
    if (!historique) return null;
    const vitesses = historique.rafales
        .filter((point) => estDuJour(point.t) && point.v !== null)
        .map((point) => point.v * KMH_PAR_MS);
    if (meteo && meteo.rafale !== null && estDuJour(meteo.date)) vitesses.push(meteo.rafale);
    return vitesses.length ? Math.max(...vitesses) : null;
}

// Rassemble ce que la page affiche. undefined : pas encore lu ; null : la lecture a échoué
function construireVue(donnees) {
    const { plants, meteo, historique } = donnees;
    return {
        plants,
        meteo: meteo && {
            ...meteo,
            cumul: pluieDuJour(historique, meteo),
            rafaleMax: rafaleMaxDuJour(historique, meteo),
        },
        semaine: historique && { humidite: historique.humidite, temperature: historique.temperature },
        historiqueIncomplet: historique === null || Boolean(historique && historique.incomplet),
    };
}
