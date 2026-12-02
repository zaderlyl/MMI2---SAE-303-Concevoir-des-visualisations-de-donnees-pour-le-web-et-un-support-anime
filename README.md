# SAÉ 3.03 · Jardin connecté · Tracker T10 Nord-est

Application web qui affiche en direct les mesures du sol de nos plantes, au jardin de l'IUT de Béziers : un dashboard, et un mode AR qui pose les données sur notre tracker en bois.

Semaine du lundi 30 novembre au vendredi 4 décembre 2026.

## Le groupe

- Lino VOLLE
- Joachim DA COSTA
- Lilian CORNET

## Notre tracker

- Groupe Moodle : **T10 · Nord-est**
- Slug dans l'API : `t10-nord-est`
- Sonde : `capteur-jardin-sol3` (la même pour tous nos plants)

| Code   | Nom     | Espèce             |
|--------|---------|--------------------|
| ALO-01 | Pintade | Aloès aristata     |
| CIS-06 | Mistral | Ciste de Crète     |
| CIS-07 | Zéphyr  | Ciste de Crète     |
| ECH-01 | Gemme   | Echeveria          |
| EUP-05 | Anis    | Euphorbe characias |
| JOU-01 | Jupiter | Joubarbe           |

Direction artistique retenue : **low-poly** (voir [docs/02-direction-artistique.md](docs/02-direction-artistique.md)).

## Calendrier et état des rendus

Tous les rendus se déposent sur Moodle avant 18h30, par le responsable du jour.

| Jour      | Échéance       | Rendu                                                     | Responsable | État     |
|-----------|----------------|-----------------------------------------------------------|-------------|----------|
| Lun 30/11 | avant 11h      | Questionnaire de cadrage                                  |             | à faire  |
| Lun 30/11 | 18h30          | Tracker SVG 10 × 10 cm + capture MindAR + lien web-mmi     |             | à faire  |
| Mar 01/12 | avant 10h      | Point du matin                                            |             | à faire  |
| Mar 01/12 | 18h30          | Maquette (dashboard + AR) + capture du dashboard branché  |             | à faire  |
| Mer 02/12 | avant 10h      | Point du matin                                            |             | à faire  |
| Mer 02/12 | 18h30          | Vidéo de 20 s du test RA au jardin + liste des bugs       |             | à faire  |
| Jeu 03/12 | avant 10h      | Point du matin                                            |             | à faire  |
| Jeu 03/12 | 18h30          | Lien final web-mmi + dépôt GitHub                         |             | à faire  |
| Ven 04/12 | 14h-16h45      | Oral (15 min, créneau à réserver sur Moodle)              | tous        | à faire  |
| Ven 04/12 | avant 18h30    | Rétrospective individuelle                                | chacun      | à faire  |

Chaque membre doit être responsable au moins un jour.

## Documentation

1. [Sujet et barème](docs/01-sujet-et-bareme.md) : ce qu'on doit livrer, et le barème en checklist
2. [Direction artistique](docs/02-direction-artistique.md) : le low-poly, palette, typo, pictos
3. [Tracker](docs/03-tracker.md) : contraintes, versions du dessin, tests MindAR
4. [Architecture de l'app](docs/04-architecture-app.md) : fichiers, routes API, règles de code
5. [Journal](docs/05-journal.md) : une entrée par jour
6. [Oral](docs/06-oral.md) : déroulé et répartition

Les fichiers graphiques (SVG, PNG, captures, maquettes) vont dans [assets/](assets/).

## Liens utiles

- App en ligne (web-mmi) : *à compléter*
- Maquette : *à compléter*
- [Page Moodle de la SAÉ](https://moodle-but.iutbeziers.fr/moodle/course/view.php?id=449&sectionid=13520)
- [Tuto MindAR](https://cours.marill.dev/tuto-mindar-jardin)
- [API du jardin](https://web-mmi2.iutbeziers.fr/~damien.marill/jardin-api/) et [sa documentation](https://web-mmi2.iutbeziers.fr/~damien.marill/jardin-api/docs)
- [Les trackers en plein écran](https://web-mmi2.iutbeziers.fr/~damien.marill/jardin-api/trackers)
- [Compilateur MindAR](https://hiukim.github.io/mind-ar-js-doc/tools/compile)

## Lancer le projet en local

Aucune installation : ouvrir le dossier dans VS Code et lancer Live Server (port 5500). La caméra du mode AR ne s'ouvre qu'en HTTPS : pour tester sur téléphone, passer par web-mmi ou par un tunnel ngrok (`ngrok http 5500`), comme expliqué dans le tuto.

Sans caméra ni téléphone : `ar.html?simulation` affiche le mode AR avec un tracker fixe. `index.html?demo` ouvre un panneau pour forcer et faire évoluer les mesures du dashboard (liste dans [l'architecture](docs/04-architecture-app.md)).
