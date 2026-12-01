# Journal de bord

Une entrée par jour, remplie par le responsable du jour. Ce journal sert à garder la trace des décisions, et à préparer l'oral : chacun y retrouve ce qu'il a fait.

Modèle d'entrée :

```
## Jour, date

Responsable du jour :
Point du matin rempli : oui / non (heure)
Rendu du soir déposé : oui / non (heure)

### Fait
- (qui) quoi

### Décisions
- quoi, et pourquoi

### Bugs ou blocages
- ...

### Pour demain
- ...
```

---

## Lundi 30 novembre

Responsable du jour :
Questionnaire de cadrage rempli : oui / non (heure)
Rendu du soir déposé : oui / non (heure)

### Fait
- Choix du tracker : T10 · Nord-est (slug `t10-nord-est`)
- (Lino) Documentation du projet
- (Lino) Dashboard : maquette, thème, île SVG puis île 3D avec three.js, zoom sur une plante, polices servies par le site
- (Lino) Mode AR : première version à partir du tuto, île sur le tracker, début de la simulation sur ordinateur
- (Lilian) Modèles low-poly de l'île et des plantes, nappe d'eau, états du sol, pictos

### Décisions
- Direction artistique : low-poly
- Deux pages, dashboard et AR : A-Frame et la caméra ne se chargent qu'en AR
- Polices et three.js copiés dans le projet : la page ne dépend pas d'un serveur extérieur (l'appel à Google Fonts échouait parfois)
- Une île SVG reste affichée si la 3D ne démarre pas

### Bugs ou blocages
-

### Pour demain
-

## Mardi 1er décembre

Responsable du jour :
Point du matin rempli : oui / non (heure)
Rendu du soir déposé : oui / non (heure)

### Fait
- (Lino) AR : arbre des mesures au toucher, carte par plante, adaptation au tracker en bois
- (Lino) Modes de démo du dashboard, givre sur l'île quand le sol est froid
- (Lino) Console sans avertissement venant de notre code au chargement
- Maquette v3 du tableau de bord sur Figma (compléter : qui)
- (Lino) Dashboard v3 : humidité et températures sur 7 jours, météo en graphique (UV, pluie, vent)
- (Lino) Version téléphone qui défile, avec toutes les mesures
- (Lino) Panneau de démo pour faire évoluer chaque grandeur
- (Lino) Téléphone : l'île d'abord, les mesures en dessous
- (Lino) Moins d'animations, courbe d'humidité remplacée par un réservoir par jour
- (Lino) Jauge en arc remplacée par une goutte qui se remplit ; le verdict n'apparaît qu'en cas de souci
- (Lino) Humidité sur 7 jours : un relief à facettes sur une échelle resserrée, écrite sous le graphique
- (Lino) Téléphone et tablette : l'île sur tout l'écran, un bouton « Voir les mesures », les tuiles en dessous
- (Lino) Après relecture : cumul de pluie, historique partiel et jours sans mesure corrigés, icône du mode AR
- (Lino) Un plant illisible n'arrête plus le dashboard, abandon d'une lecture après 15 s

### Décisions
- Aucun texte en 3D : en AR, tout est en HTML par-dessus la caméra, plus net et avec les accents
- En AR, on touche n'importe où pour déplier les mesures : viser un petit objet bras tendu est difficile
- Retour du professeur : le dashboard n'était pas assez graphique. Les chiffres deviennent des dessins, et les tuiles « Dernière mesure » et « En ce moment » disparaissent
- La pluie affichée est celle du jour, et la « rafale min » de la maquette devient la rafale en cours (le minimum vaut presque toujours 0)

### Bugs ou blocages
- En AR, les chiffres demandent deux touchers
- Le vrai pack MindAR n'est pas encore branché (`fake-pack` dans le code)

### Pour demain
- Rendu du soir : vidéo de 20 s du test RA au jardin et liste des bugs

## Mercredi 2 décembre

## Jeudi 3 décembre

## Vendredi 4 décembre
