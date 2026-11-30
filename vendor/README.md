# Bibliothèques externes

Copiées dans le projet plutôt que chargées depuis un CDN : si le CDN ne répond pas (réseau de l'IUT, hors ligne), l'import du module échouerait avec une erreur dans la console, et l'île 3D ne s'afficherait pas.

| Fichier | Origine |
|---------|---------|
| `three/build/three.module.min.js` | three.js 0.158.0 (la version embarquée par A-Frame 1.5.0) |
| `three/examples/jsm/loaders/GLTFLoader.js` | lit le modèle `.glb` de l'île |
| `three/examples/jsm/controls/OrbitControls.js` | fait tourner l'île à la souris ou au doigt |
| `three/examples/jsm/utils/BufferGeometryUtils.js` | `mergeVertices`, pour le contour des plantes (aussi importé par GLTFLoader) |

Source : https://cdn.jsdelivr.net/npm/three@0.158.0/ — licence MIT, voir `three/LICENSE`.

Ne pas modifier ces fichiers : pour changer de version, les retélécharger tous depuis la même version.
