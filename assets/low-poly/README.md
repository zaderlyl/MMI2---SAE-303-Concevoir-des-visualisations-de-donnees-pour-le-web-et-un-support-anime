# Illustrations low-poly

Déposez ici tous vos dessins low-poly (l'île, les plantes, les exports), en vrac : ils seront triés et branchés dans le code ensuite.

Trois choses aident beaucoup :

- **En SVG de préférence**, exporté depuis Figma ou Illustrator. Des PNG ou les fichiers sources conviennent aussi.
- **Des facettes en couleurs unies**, sans dégradé, flou ni image collée : le code doit pouvoir les recolorer selon l'état du sol.
- **Un nom de fichier qui dit ce que c'est** : `ile.svg`, `aloes.svg`, `ciste-grand.svg`…

## Ajouter une plante ou une variante

Chaque variante est un fichier à part (`scabieuse-1.glb`, `ciste-3.glb`…), déposé dans ce dossier, avec une seule plante dedans : facettes plates, couleurs unies, pied au sol, même échelle que l'île. Le contour, les gouttes et la zone de clic sont ajoutés par le code.

Pour que le site la prenne, ajoutez le nom du fichier dans `modeles.json`, à la ligne de son espèce :

```json
"scabieuse": ["scabieuse-1.glb", "scabieuse-2.glb"],
```

C'est la seule chose à modifier. Le site ne charge que les variantes des espèces de la zone affichée. Chaque plant tire une variante d'après son code (toujours la même pour le même plant). Une espèce sans variante garde la forme générique. Pour les espèces déjà dans l'île (`aloes`, `ciste`…), le modèle de l'île compte comme première variante.

Pourquoi une liste plutôt que de deviner les fichiers présents : un site statique ne peut pas lister un dossier, et essayer `scabieuse-1`, `-2`, `-3`… à l'aveugle remplirait la console d'erreurs 404.

## Version utilisée par le site

`ile-web.glb` est une copie allégée de `7-ile-complete-water.glb` (745 Ko vers 443 Ko, avec les décors givre, fissures et gouttes) : on lui a retiré les normales des sommets.

Pourquoi c'est possible : l'île est en facettes plates, et les normales d'une facette plate se recalculent à partir de ses trois sommets. `scene3d.js` le fait au chargement (`calculerNormalesPlates`), une seule fois. Le contour des plantes calcule ses propres normales.

Pour une nouvelle version de l'île :

1. retirer l'attribut `NORMAL` de chaque primitive dans le JSON du GLB (petit script Node) ;
2. `npx @gltf-transform/cli prune fichier-sans-normales.glb ile-web.glb --vertex-layout separate` pour supprimer les données devenues inutiles.

Pistes écartées : compresser les normales en entiers 16 bits (`quantize`) gagne moins (569 Ko) et fait signaler des données « entrelacées » par three.js dans la console ; compresser les positions déplacerait l'échelle de chaque objet dans le modèle, et il faudrait adapter le code qui pose les plantes et règle la nappe.
