# Direction artistique : low-poly

## L'intention

*À rédiger ensemble : pourquoi le low-poly, ce qu'on veut faire ressentir à quelqu'un qui passe devant le massif.*

## Le low-poly selon le support

Le même style ne s'applique pas de la même façon partout, à cause des contraintes de chaque support.

| Support   | Contrainte principale                                  | Application du low-poly |
|-----------|--------------------------------------------------------|-------------------------|
| Tracker   | Noir et blanc pur, gravé au laser, reconnu par MindAR  | Facettes irrégulières en aplats noirs et blancs, traits épais. Pas de nuances de gris |
| Dashboard | Lisible en quelques secondes, téléphone et ordinateur  | Île 3D à facettes, pictos, couleurs d'état |
| Mode AR   | Lisible dehors, téléphone tendu, sobre                 | La même île posée sur le tracker, mesures en HTML par-dessus la caméra |

### Points de vigilance pour le tracker

- Le low-poly classique repose sur des facettes en nuances de gris : c'est interdit ici.
- Des contours de triangles fins ne tiendront pas à la gravure (la pièce est gravée, peinte puis poncée).
- Des triangles réguliers qui se répètent forment un motif répété : MindAR confond les zones. Les facettes doivent rester irrégulières.
- À l'inverse, des facettes nettes donnent beaucoup de coins, donc beaucoup de points d'accroche. Tester tôt dans le compilateur MindAR.

## Palette

Thème sombre, vert forêt et brun terre, une couleur par état du sol. Les valeurs sont des variables au début de `style.css`, qui est la seule source : l'île 3D les lit aussi.

| Rôle                 | Variable        | Couleur   | Usage |
|----------------------|-----------------|-----------|-------|
| Fond                 | `--fond`        | `#191919` | Fond de page |
| Tuile                | `--tuile`       | `#212121` | Blocs d'information |
| Fond de l'île        | `--tuile-scene` | `#1e2520` | Derrière l'île, un peu vert |
| Bordure              | `--bordure`     | `#2f2f2f` | Contour des tuiles |
| Texte                | `--texte`       | `#ece8dc` | Texte principal |
| Texte secondaire     | `--texte-doux`  | `#9a968c` | Étiquettes, notes |
| Vert forêt           | `--foret`       | `#2d4a3a` | Bandeaux de titre, bouton AR |
| Brun terre           | `--terre`       | `#5a3a2e` | Bandeaux de titre en alternance |
| Sol correct (`ok`)   | `--ok`          | `#b3d98c` | État |
| Sol sec (`dry`)      | `--dry`         | `#e6a75b` | État, alertes |
| Sol humide (`wet`)   | `--wet`         | `#82b9de` | État |
| Inconnu (`unknown`)  | `--unknown`     | `#8f8b82` | État |
| Encre                | `--encre`       | `#141414` | Contour des plantes en 3D |
| Lumière              | `--lumiere`     | `#f6e4bf` | Lumière chaude sur l'île |
| Luciole              | `--luciole`     | `#e6f58b` | Les lucioles de nuit, de 19 h à 5 h (heure de Paris) |

Les couleurs d'état sont claires pour rester lisibles dehors sur fond sombre. Reste à vérifier au jardin, en plein jour.

L'état ne passe pas que par la couleur : chaque carte l'écrit aussi (« Trop sec », « Trop humide »).

## La météo en graphique

L'humidité du sol est une goutte à facettes qui se remplit, aux couleurs de l'état, avec la zone idéale en pointillés. La semaine est un relief à facettes, sur une échelle resserrée et écrite, pour que de petites variations se voient.

Chaque dessin change de forme et de couleur avec sa valeur. Seuls la pluie et le vent bougent, lentement. Le niveau est toujours écrit en toutes lettres sous le dessin.

| Dessin | Niveaux | Ce qui change |
|--------|---------|---------------|
| Soleil (indice UV, échelle OMS) | nuit, nul, faible, modéré, élevé, très élevé, extrême | rayons allumés et allongés, couleur du jaune au violet ; une lune la nuit |
| Pluie (mm/h) | aucune, faible (< 2,5), modérée (< 7,6), forte | nombre et vitesse des gouttes, fond de plus en plus bleu, éprouvette du cumul du jour |
| Vent (km/h, d'après Beaufort) | calme, brise légère, modéré, frais, grand vent, tempête | flèche vers la provenance, traits un peu plus rapides et couleur |

## Typographie

| Police  | Usage |
|---------|-------|
| Satoshi Black | Titres, textes, grands chiffres, verdict |
| Alpino Light  | L'italique : les noms latins des plantes |
| DM Mono       | Étiquettes et petites mentions |

Toutes sont servies par le site (dossier `polices/`, origines et licences dans son README). Lora, la police de départ, a été remplacée par Satoshi. En AR, aucun texte n'est écrit en 3D : la police 3D d'A-Frame est floue et sans accents.

*Reste à fixer : les tailles minimales sur téléphone.*

## Pictos

Dessinés par Lilian, dans `assets/low-poly/` :

- un par espèce : `picto-aloes.svg`, `picto-ciste.svg`, `picto-echeveria.svg`, `picto-euphorbe.svg`, `picto-joubarbe.svg` (vignettes des fiches)
- un par mesure : `picto-humidite.svg`, `picto-temperature.svg` (titres des tuiles)

## Références et inspirations

*Ajouter les images dans `assets/moodboard/` et les lister ici.*

- [Chowa](https://chowa.marill.dev/) : expérience RA donnée en inspiration par les enseignants
