# Architecture de l'app

On part de la structure du [tuto MindAR](https://cours.marill.dev/tuto-mindar-jardin). HTML, CSS et JavaScript sans framework, rien à installer.

## Les fichiers

| Fichier        | Rôle |
|----------------|------|
| `index.html`   | Dashboard, page d'accueil. Léger, s'affiche tout de suite |
| `ar.html`      | Mode AR. Charge A-Frame et la caméra seulement quand on le demande |
| `style.css`    | Styles des deux pages |
| `commun.js`    | Code partagé : réglages, lecture de l'API, création des cartes de plants |
| `dashboard.js` | Remplit le dashboard et le rafraîchit chaque minute |
| `ar.js`        | Charge le pack, crée une ancre par tracker, affiche les mesures du tracker visé |

Pourquoi deux pages plutôt qu'une : le dashboard reste rapide, A-Frame et la caméra ne se chargent qu'en AR, et le bouton retour du téléphone fait ce qu'on attend.

## Réglages du groupe (`commun.js`)

```js
const API = 'https://web-mmi2.iutbeziers.fr/~damien.marill/jardin-api';
const MON_TRACKER = 't10-nord-est';
const PACK = 'fake-pack'; // à remplacer par le nom du vrai pack quand il sera donné
```

## Routes de l'API utilisées

| Route | Ce qu'elle renvoie | Utilisée par |
|-------|--------------------|--------------|
| `GET /ar/trackers/:slug` | Nom du tracker, version active, liste des plants | dashboard |
| `GET /plants/:code` | Fiche d'un plant : dernières mesures (`latest`), état du sol (`soil_status`) | dashboard, AR |
| `GET /ar/packs/:slug` | Fichier `.mind` et liste des trackers dans l'ordre des `target_index` | AR |
| `GET /devices/:device/measurements` | Historique d'une mesure (pour un graphique sur la journée) | optionnel |

Toutes les réponses sont enveloppées dans `{ "data": ... }`.

### Données utiles d'un plant

- `latest[]` : `sensor`, `label`, `unit`, `v` (peut valoir `null`), `t` (date ISO en **UTC**)
- `soil_status` : `state` (`ok`, `dry`, `wet`, `unknown`), `label`, `min`, `max` (la zone correcte de l'espèce)

Nos 6 plants partagent la sonde `capteur-jardin-sol3` : ils ont tous les mêmes mesures. Seules les zones correctes (`min`, `max`) peuvent varier selon l'espèce. Le design doit en tenir compte.

## Règles de code (issues du barème)

- Rien en dur : la liste des plants vient de l'API, à partir du slug
- Une seule fonction pour afficher toutes les plantes, pas un bloc copié par plante
- Valeur `null` : afficher un tiret, jamais « null % »
- Heures : convertir l'UTC en heure de Paris (`toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })`)
- Rafraîchissement chaque minute (`setInterval`), dashboard et AR
- Erreur API ou sonde muette : un message à l'écran, pas de page blanche
- AR : message si la caméra est refusée ou si le tracker n'est pas encore trouvé
- Sortie de l'AR : la caméra doit se couper
- Fonctions nommées d'après ce qu'elles font, aucune erreur dans la console

## Pièges connus (d'après le tuto)

- `#ar` doit avoir `isolation: isolate`, sinon la vidéo passe derrière la page (écran noir)
- La police 3D d'A-Frame ne connaît que l'ASCII : passer les textes 3D par `sansAccents()`
- Après un `await`, vérifier que le tracker visé est toujours le même avant d'afficher
- Ne pas recopier la liste des trackers dans le code : la lire dans le pack

## Mise en ligne

- URL web-mmi : *à compléter*
- Le code du dépôt GitHub doit être identique à la version en ligne
