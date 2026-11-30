# Direction artistique : low-poly

## L'intention

*À rédiger ensemble : pourquoi le low-poly, ce qu'on veut faire ressentir à quelqu'un qui passe devant le massif.*

## Le low-poly selon le support

Le même style ne s'applique pas de la même façon partout, à cause des contraintes de chaque support.

| Support   | Contrainte principale                                  | Application du low-poly |
|-----------|--------------------------------------------------------|-------------------------|
| Tracker   | Noir et blanc pur, gravé au laser, reconnu par MindAR  | Facettes irrégulières en aplats noirs et blancs, traits épais. Pas de nuances de gris |
| Dashboard | Lisible en quelques secondes, téléphone et ordinateur  | Pictos et illustrations à facettes, couleurs d'état |
| Mode AR   | Lisible dehors, téléphone tendu, sobre                 | Éléments 3D simples posés sur le tracker (formes de base d'A-Frame) |

### Points de vigilance pour le tracker

- Le low-poly classique repose sur des facettes en nuances de gris : c'est interdit ici.
- Des contours de triangles fins ne tiendront pas à la gravure (la pièce est gravée, peinte puis poncée).
- Des triangles réguliers qui se répètent forment un motif répété : MindAR confond les zones. Les facettes doivent rester irrégulières.
- À l'inverse, des facettes nettes donnent beaucoup de coins, donc beaucoup de points d'accroche. Tester tôt dans le compilateur MindAR.

## Palette

*À compléter. Prévoir au moins :*

| Rôle               | Couleur | Usage |
|--------------------|---------|-------|
| Fond               |         |       |
| Texte              |         |       |
| Sol correct (`ok`) |         |       |
| Sol sec (`dry`)    |         |       |
| Sol humide (`wet`) |         |       |
| Inconnu (`unknown`)|         |       |

Vérifier le contraste en extérieur : en plein soleil, les couleurs pâles disparaissent.

## Typographie

*À compléter : police des titres, police des chiffres (une police aux chiffres bien lisibles), tailles minimales sur téléphone.*

Attention : la police 3D d'A-Frame ne connaît que l'ASCII. Les textes posés en 3D perdent leurs accents (voir `sansAccents()` dans le tuto). Le panneau HTML du mode AR garde les accents.

## Pictos

*À compléter : un picto par espèce (Aloès, Ciste, Echeveria, Euphorbe, Joubarbe), un picto par mesure (humidité, température).*

## Références et inspirations

*Ajouter les images dans `assets/moodboard/` et les lister ici.*

- [Chowa](https://chowa.marill.dev/) : expérience RA donnée en inspiration par les enseignants
