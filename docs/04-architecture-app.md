# Architecture de l'app

On est partis de la structure du [tuto MindAR](https://cours.marill.dev/tuto-mindar-jardin). HTML, CSS et JavaScript sans framework, rien à installer.

## Les fichiers

| Fichier        | Rôle |
|----------------|------|
| `index.html`   | Dashboard, page d'accueil |
| `ar.html`      | Mode AR. Charge A-Frame et MindAR, seulement sur cette page |
| `style.css`    | Styles des deux pages, couleurs et polices en variables |
| `commun.js`    | Code partagé : réglages, lecture de l'API, formats, états du sol, cartes de plante, réactions du modèle 3D |
| `dashboard.js` | Lit les données, remplit le dashboard et le rafraîchit chaque minute |
| `meteo.js`     | Lit la station météo et l'historique sur 7 jours |
| `graphiques.js` | Goutte d'humidité, relief de la semaine et température par jour (SVG) |
| `widgets-meteo.js` | Soleil (UV), pluie et boussole du vent (SVG) |
| `demo.js`      | Panneau de démo : forcer et faire évoluer les valeurs |
| `ile.js`       | L'île dessinée en SVG : la vue de secours, affichée tant que la 3D n'est pas là |
| `zoom.js`      | Toucher une plante : vue rapprochée, gestes, bouton retour |
| `scene3d.js`   | L'île 3D du dashboard (three.js), remplace l'île SVG si WebGL et le modèle sont disponibles |
| `lucioles.js`  | Les lucioles de nuit (19 h à 5 h, heure de Paris) qui volent au-dessus de chaque île, module utilisé par `scene3d.js`. `?nuit` dans l'adresse force la nuit |
| `ar.js`        | Charge le pack, crée une ancre par tracker, pose l'île, gère les touchers |
| `ar-arbre.js`  | L'arbre des mesures en AR : des bulles HTML reliées aux plantes |

Dossiers : `assets/low-poly/` (modèles et pictos), `polices/` et `vendor/` (polices et three.js servis par le site, voir leur README).

Les scripts classiques partagent le même espace global : l'ordre des balises `<script>` compte. `commun.js` passe toujours en premier. `scene3d.js` est un module, il s'exécute après les autres.

Pourquoi deux pages plutôt qu'une : le dashboard reste rapide, A-Frame et la caméra ne se chargent qu'en AR, et le bouton retour du téléphone fait ce qu'on attend.

## Le trajet d'une mesure

1. `dashboard.js` demande à l'API la liste des plants du tracker (`MON_TRACKER`).
2. `lirePlants` (`commun.js`) lit la fiche de chaque plant, en parallèle.
3. L'état de chaque sol (`ok`, `dry`, `wet`, `unknown`) donne le verdict (affiché seulement en cas de souci), les couleurs et la goutte.
4. La vue active de l'île (SVG ou 3D) reçoit les mêmes données et les dessine.
5. La météo et l'historique sont lus ensuite : leur panne ne cache pas le sol.
6. Une minute plus tard, on recommence. L'historique, qui bouge lentement, n'est relu que toutes les 10 minutes.

En AR, `ar.js` lit les plants du tracker visé avec la même fonction, au plus une fois par minute.

## Ce que l'île montre

| Donnée | Ce qu'on voit |
|--------|---------------|
| Sol sec (`dry`) | La plante penche et vire à l'ambre |
| Sol trop humide (`wet`) | La plante perd des gouttes et vire au bleu |
| Pas de mesure (`unknown`) | La plante est grisée |
| Humidité du sol | La nappe d'eau monte dans le cône de l'île (échelle de 0 à 30 %) |
| Température du sol sous 5 °C | L'île se couvre de givre |

## Les écrans

| Largeur | Mise en page |
|---------|--------------|
| 1100 px et plus | Trois colonnes, l'île au centre, sans défilement si l'écran fait au moins 620 px de haut |
| De 600 à 1099 px | L'île sur tout l'écran, puis les tuiles sur deux colonnes |
| Moins de 600 px | L'île sur tout l'écran, puis les tuiles les unes sous les autres |

## Réglages du groupe (`commun.js`)

```js
const API = 'https://web-mmi2.iutbeziers.fr/~damien.marill/jardin-api';
const MON_TRACKER = 't10-nord-est';
const STATION_METEO = 'station-meteo-jardin1';
const PACK = 'fake-pack';      // à remplacer par le nom du vrai pack
const TRACKER_SIMULE = 'fake-1'; // à mettre à null avec le vrai pack
```

Autres constantes au même endroit : échelle des jauges (30 %), rafraîchissement (60 s), âge à partir duquel une mesure est dite ancienne (1 h), délai maximal d'une réponse de l'API (15 s).

## Routes de l'API utilisées

| Route | Ce qu'elle renvoie | Utilisée par |
|-------|--------------------|--------------|
| `GET /ar/trackers/:slug` | Nom du tracker, version active, liste des plants | dashboard, AR (tant que le pack est factice) |
| `GET /plants/:code` | Fiche d'un plant : dernières mesures (`latest`), état du sol (`soil_status`) | dashboard, AR |
| `GET /ar/packs/:slug` | Fichier `.mind` et liste des trackers dans l'ordre des `target_index` | AR |
| `GET /devices/:device` | Dernières mesures d'un appareil | dashboard (station météo) |
| `GET /devices/:device/measurements` | Série d'une grandeur (`metric`, `from`, `interval`, `agg`) | dashboard (7 jours du sol, pluie et rafales du jour) |

Toutes les réponses sont enveloppées dans `{ "data": ... }`.

### Données utiles d'un plant

- `latest[]` : `sensor`, `label`, `unit`, `v` (peut valoir `null`), `t` (date ISO en **UTC**)
- `soil_status` : `state` (`ok`, `dry`, `wet`, `unknown`), `label`, `min`, `max` (la zone correcte de l'espèce)

Nos 6 plants partagent la sonde `capteur-jardin-sol3` : ils ont tous les mêmes mesures. Seules les zones correctes (`min`, `max`) peuvent varier selon l'espèce.

### Deux pièges de la météo

- `rain_accumulation` est un compteur qui ne repart pas à zéro chaque jour. La pluie du jour est la somme de ses hausses depuis minuit (`pluieDuJour`).
- Le vent arrive en m/s : on le convertit en km/h.

## Quand quelque chose lâche

| Situation | Ce que fait l'app |
|-----------|-------------------|
| Un plant est illisible | Les autres s'affichent, lui reste présent sans mesure, une alerte le nomme |
| L'API ne répond pas au premier chargement | « Données indisponibles » et un message, pas de page blanche |
| L'API lâche ensuite | Les dernières valeurs restent, avec leur heure |
| Pas de réponse après 15 s | La lecture est abandonnée, nouvel essai à la minute suivante |
| La sonde n'a rien envoyé | Un tiret à la place de la valeur |
| Mesure de plus d'une heure | Alerte sur le dashboard (pas encore en AR) |
| Station météo ou historique illisible | Le sol reste affiché, une alerte le dit. Les séries déjà lues sont gardées |
| Un jour sans mesure dans la semaine | Sa colonne reste, avec un tiret |
| Pas deux relevés de pluie aujourd'hui | Un tiret, pas « 0 mm » |
| Caméra refusée | Message qui demande de l'autoriser, en HTTPS |

## Modes de développement

`index.html?demo` ouvre un panneau : un curseur par grandeur (avec un bouton de lecture qui le fait parcourir toute son échelle), des journées types et le bouton « Toute la séquence » qui glisse de l'une à l'autre.

| Adresse | Point de départ |
|---------|-----------------|
| `?demo=nuit`, `beau`, `canicule`, `averse`, `orage`, `gel` | Une journée type |
| `?demo=sec`, `humide`, `froid` | Une seule grandeur forcée |
| `?demo=melange` | Un plant sec, un trop humide, les autres corrects |
| `?demo=inconnu` | La sonde n'a rien envoyé |
| `?demo=ancienne` | Dernière mesure il y a 2 h |
| `?demo=panne` | L'API ne répond pas |
| `ar.html?simulation` | AR sans caméra, tracker fixe, pour régler l'affichage sur ordinateur |

Les valeurs se combinent : `?demo=orage,froid`. Les vraies mesures sont lues, puis modifiées avant l'affichage.

`TRACKER_SIMULE`, `remplacerParNotreTracker` et `?simulation` sont à retirer une fois le vrai pack branché.

## Règles de code (issues du barème)

- Rien en dur : la liste des plants vient de l'API, à partir du slug
- Une seule fonction pour afficher toutes les plantes, pas un bloc copié par plante
- Valeur `null` : afficher un tiret, jamais « null % »
- Heures : convertir l'UTC en heure de Paris (`toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' })`)
- Rafraîchissement chaque minute (`setInterval`), dashboard et AR
- Erreur API ou sonde muette : un message à l'écran, pas de page blanche
- AR : message si la caméra est refusée ou si le tracker n'est pas encore trouvé
- Sortie de l'AR : la caméra doit se couper
- Fonctions nommées d'après ce qu'elles font, aucune erreur dans la console

## Pièges connus

- `#ar` doit avoir `isolation: isolate`, sinon la vidéo passe derrière la page (écran noir)
- La police 3D d'A-Frame ne connaît que l'ASCII : on n'écrit aucun texte en 3D, tout le texte est en HTML
- Après un `await`, vérifier que le tracker visé est toujours le même avant d'afficher
- Ne pas recopier la liste des trackers dans le code : la lire dans le pack
- Le modèle `.glb` n'a pas de normales : sans `calculerNormalesPlates`, l'île est noire

## À reprendre si on a le temps

`ar.js` et `scene3d.js` préparent le modèle chacun de leur côté (`equiperPlante`, `copieDe`, `hauteurDuSol`). Ce code pourrait être mis en commun.

## Mise en ligne

- URL web-mmi : *à compléter*
- Le code du dépôt GitHub doit être identique à la version en ligne
