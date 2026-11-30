# Sujet et barème

## Le sujet en une phrase

Trois sondes mesurent le sol du jardin de l'IUT. On affiche ces mesures devant nos plantes, en réalité augmentée, pour quelqu'un qui passe devant le massif avec son téléphone.

## Ce qu'on livre

1. **Un tracker** : un dessin noir et blanc de nos plantes, gravé sur une pièce de bois et posé au jardin.
2. **Une app web** : un dashboard avec les mesures de nos plantes, et un mode AR qui les affiche sur le tracker.

Les sondes et l'API existent déjà. Notre travail : le dashboard et le mode AR.

## Barème (note de groupe sur 20)

À cocher au fur et à mesure. Un point coché doit être vérifiable sur la version en ligne.

### Créa · Emmanuel Therond · 10 pts

**Le tracker · 4 pts**
- [ ] (1,5) Qualité graphique : composition, style, cohérence du trait
- [ ] (1) On identifie les plantes au premier coup d'œil
- [ ] (1) Il est reconnu sur le tracker en bois au jardin
- [ ] (0,5) Contraintes respectées : SVG monochrome 10 × 10 cm, vrai vectoriel, plein cadre, traits épais, 2 mots maximum

**Le dashboard · 3 pts**
- [ ] (1,5) Data design : les chiffres deviennent un état (statut, jauge, couleur, arrondis), l'info principale se voit d'abord, lisible en quelques secondes
- [ ] (1,5) DA : identité assumée (typo, couleurs, pictos), lisible sur téléphone comme sur ordinateur

**Le mode AR · 3 pts**
- [ ] (1,5) Lisibilité : se lit dehors, téléphone tendu, affichage bien placé sur le tracker et sobre
- [ ] (1,5) DA cohérente avec le dashboard

### Dev · Damien Marill · 10 pts

**Des données exactes et à jour · 3 pts**
- [ ] (1) Le dashboard part du slug `t10-nord-est` et affiche tous nos plants. Rien en dur, tout vient de l'API
- [ ] (1) Valeurs justes : bonne unité, heure de Paris (l'API donne l'UTC), un tiret quand la sonde n'a rien envoyé. Un « null % » à l'écran coûte le point
- [ ] (0,5) Rafraîchissement automatique chaque minute, sans recharger la page
- [ ] (0,5) Si l'API ou une sonde lâche, l'app le dit (pas de page blanche)

**La RA sur le vrai tracker · 3 pts**
- [ ] (1) Le mode AR tourne avec le MindAR et le pack de l'API, en HTTPS sur web-mmi, depuis le téléphone d'un membre du groupe
- [ ] (1) En AR, les mêmes mesures que sur le dashboard, mises à jour elles aussi
- [ ] (0,5) Un bouton pour passer en AR, un autre pour revenir. La caméra se coupe quand on sort
- [ ] (0,5) Caméra refusée ou tracker pas encore trouvé : l'app explique quoi faire

**Un code propre et en ligne · 2 pts**
- [ ] (0,5) Le lien rendu jeudi marche, et le dépôt GitHub contient le même code que la version en ligne
- [ ] (1) Code lisible sans nous : JavaScript sans framework, rangé dans ses propres fichiers, fonctions bien nommées, une seule fonction pour toutes les plantes, aucune erreur dans la console
- [ ] (0,5) À l'oral, chacun montre un bout de code qu'il a écrit et l'explique

**La régularité des rendus · 2 pts**
- [ ] (1) Les quatre rendus du soir déposés complets avant 18h30 (0,25 pt par soir)
- [ ] (0,5) Les trois points du matin remplis avant 10h
- [ ] (0,5) L'app avance d'un soir à l'autre sur le lien web-mmi

## Contraintes techniques imposées

- A-Frame **1.5.0** et le MindAR **1.2.5 du jardin**, servi par l'API. Ne pas changer ces versions, ne pas prendre le MindAR de jsDelivr.
- Caméra uniquement en HTTPS : seul le lien web-mmi est évalué.
- Interroger l'API au maximum une fois par minute (les sondes n'envoient pas plus souvent).
