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

let historiqueLu = null; // { date, donnees } : la dernière lecture réussie

async function lireHistorique(sonde) {
    if (historiqueLu && Date.now() - historiqueLu.date < DELAI_HISTORIQUE) return historiqueLu.donnees;

    const minuit = debutDuJourAParis();
    const [humidite, minimums, moyennes, maximums, pluie, rafales] = await Promise.all([
        lireSerie(sonde, 'soil_moisture', '-7d', '1d', 'mean'),
        lireSerie(sonde, 'soil_temperature', '-7d', '1d', 'min'),
        lireSerie(sonde, 'soil_temperature', '-7d', '1d', 'mean'),
        lireSerie(sonde, 'soil_temperature', '-7d', '1d', 'max'),
        lireSerie(STATION_METEO, 'rain_accumulation', minuit, '15m', 'min'),
        lireSerie(STATION_METEO, 'peak_wind_gust', minuit, '1h', 'max'),
    ]);

    // Les trois séries de température sont réunies jour par jour
    const valeurDuJour = (serie, jour) => {
        const point = serie.find((candidat) => candidat.t === jour);
        return point ? point.v : null;
    };
    const temperature = moyennes.map((point) => ({
        t: point.t,
        min: valeurDuJour(minimums, point.t),
        moy: point.v,
        max: valeurDuJour(maximums, point.t),
    }));

    // "-7d" rend 8 points (le premier jour est incomplet) : on garde les 7 derniers
    const donnees = { humidite: humidite.slice(-7), temperature: temperature.slice(-7), pluie, rafales };
    historiqueLu = { date: Date.now(), donnees };
    return donnees;
}

// La pluie tombée depuis minuit : la somme des hausses du compteur (une remise à zéro ne compte pas)
function pluieDuJour(historique, meteo) {
    if (!historique || !meteo || meteo.compteurPluie === null) return null;
    const releves = [...historique.pluie.map((point) => point.v), meteo.compteurPluie].filter((v) => v !== null);
    let total = 0;
    for (let i = 1; i < releves.length; i++) total += Math.max(0, releves[i] - releves[i - 1]);
    return total;
}

function rafaleMaxDuJour(historique, meteo) {
    if (!historique) return null;
    const vitesses = historique.rafales.filter((point) => point.v !== null).map((point) => point.v * KMH_PAR_MS);
    if (meteo && meteo.rafale !== null) vitesses.push(meteo.rafale);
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
    };
}
