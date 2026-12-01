# Illustrations low-poly

Déposez ici tous vos dessins low-poly (l'île, les plantes, les exports), en vrac : ils seront triés et branchés dans le code ensuite.

Trois choses aident beaucoup :

- **En SVG de préférence**, exporté depuis Figma ou Illustrator. Des PNG ou les fichiers sources conviennent aussi.
- **Des facettes en couleurs unies**, sans dégradé, flou ni image collée : le code doit pouvoir les recolorer selon l'état du sol.
- **Un nom de fichier qui dit ce que c'est** : `ile.svg`, `aloes.svg`, `ciste-grand.svg`…

## Version utilisée par le site

`ile-web.glb` est une copie allégée de `7-ile-complete-water.glb` (745 Ko vers 443 Ko, avec les décors givre, fissures et gouttes) : on lui a retiré les normales des sommets.

Pourquoi c'est possible : l'île est en facettes plates, et les normales d'une facette plate se recalculent à partir de ses trois sommets. `scene3d.js` le fait au chargement (`calculerNormalesPlates`), une seule fois. Le contour des plantes calcule ses propres normales.

Pour une nouvelle version de l'île :

1. retirer l'attribut `NORMAL` de chaque primitive dans le JSON du GLB (petit script Node) ;
2. `npx @gltf-transform/cli prune fichier-sans-normales.glb ile-web.glb --vertex-layout separate` pour supprimer les données devenues inutiles.

Pistes écartées : compresser les normales en entiers 16 bits (`quantize`) gagne moins (569 Ko) et fait signaler des données « entrelacées » par three.js dans la console ; compresser les positions déplacerait l'échelle de chaque objet dans le modèle, et il faudrait adapter le code qui pose les plantes et règle la nappe.
