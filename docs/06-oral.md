# L'oral

Vendredi 4 décembre, entre 14h et 16h45. Créneau à réserver sur Moodle (ouvert à partir du lundi 30 novembre, 11h).

- Créneau réservé : *à compléter*
- Jury : Emmanuel Therond (créa) et Damien Marill (dev), ensemble

## Déroulé (15 min)

| Durée  | Contenu | Qui |
|--------|---------|-----|
| 10 min | Présentation et démo : le tracker et l'app, sur téléphone, au jardin | |
| 5 min  | Questions du jury | tous |

Chaque membre doit pouvoir répondre sur le tracker comme sur le code.

## Le bout de code de chacun

Chacun montre un morceau de code qu'il a écrit et l'explique (0,5 pt).

| Membre          | Fichier et fonction | Ce que ça fait, pourquoi on l'a écrit ainsi |
|-----------------|---------------------|---------------------------------------------|
| Lino VOLLE      |                     |                                             |
| Joquim DA COSTA |                     |                                             |
| Lilian CORNET   |                     |                                             |

## Questions probables à préparer

Des repères à reformuler avec nos mots.

**Pourquoi le low-poly, et comment l'avez-vous adapté au tracker monochrome ?**
*À préparer ensemble. Les contraintes du tracker sont dans [la direction artistique](02-direction-artistique.md).*

**Comment l'app gère une sonde qui n'envoie rien, ou une API qui ne répond pas ?**
Une valeur absente devient un tiret (`formaterValeur`). Une mesure de plus d'une heure déclenche une alerte sur le dashboard. Les plants sont lus avec `Promise.allSettled` : un plant en erreur n'arrête pas les autres. Si tout échoue, on garde les dernières valeurs et on le dit. Une lecture sans réponse est abandonnée après 15 s.

**Comment l'heure UTC de l'API devient l'heure de Paris ?**
`new Date` lit la date UTC, puis `toLocaleTimeString` avec `timeZone: 'Europe/Paris'` l'affiche à l'heure de Paris, été comme hiver (`formaterHeure`).

**Comment les dessins de la météo changent-ils ?**
Le JavaScript traduit la valeur en niveau (`trouverPalier`) et l'écrit dans `data-niveau`. Le CSS choisit alors la couleur et l'animation. Le SVG n'est construit qu'une fois.

**D'où vient la pluie du jour ?**
La station donne un compteur. On additionne ses hausses depuis minuit, heure de Paris (`pluieDuJour`).

**Pourquoi deux pages (dashboard et AR) plutôt qu'une ?**
Le dashboard reste léger, A-Frame et la caméra ne se chargent qu'en AR, et le bouton retour du téléphone fonctionne naturellement.

**Comment l'app sait quel tracker est visé, et pourquoi elle ne confond pas les trackers ?**
Le pack donne la liste des trackers avec leur `target_index`. On crée une ancre par tracker, et MindAR prévient quand l'une est trouvée ou perdue. Après avoir attendu l'API, on vérifie que le tracker visé est toujours le même avant d'afficher.

## Montrer une situation pendant la démo

Le sol réel sera probablement « correct » et la météo calme. L'adresse `index.html?demo` ouvre un panneau : « Toute la séquence » fait évoluer tous les dessins. Dire au jury que ce sont des valeurs forcées. Liste complète dans [l'architecture](04-architecture-app.md).

## Avant de partir au jardin

- [ ] Le lien web-mmi s'ouvre sur le téléphone de démo
- [ ] La caméra est autorisée pour le site
- [ ] Batterie chargée, luminosité au maximum
- [ ] Plan B s'il pleut : le tracker papier en salle
