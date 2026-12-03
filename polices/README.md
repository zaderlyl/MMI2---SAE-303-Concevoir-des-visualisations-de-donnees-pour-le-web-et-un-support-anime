# Polices

Servies par le site lui-même plutôt que par Google Fonts : la page ne dépend plus d'un serveur extérieur (l'appel à Google Fonts échouait parfois avec `ERR_CONNECTION_RESET`, une erreur visible dans la console).

| Fichier | Police | Rôle dans le site | Origine |
|---------|--------|-------------------|---------|
| `Satoshi-Black.woff2` | Satoshi, Black | les titres et les grands chiffres (`--serif`), préchargée dans `index.html` | Fontshare |
| `Alpino-Light.woff2` | Alpino, Light | l'italique de Satoshi : les noms latins des plantes | Fontshare |
| `Alpino-Regular.woff2` | Alpino, Regular | déclarée dans `style.css`, pas encore utilisée | Fontshare |
| `dm-mono-400.woff2` | DM Mono | les légendes et les étiquettes (`--mono`) | Google Fonts |
| `dm-mono-500.woff2` | DM Mono, Medium | les légendes en gras | Google Fonts |

Les déclarations `@font-face` sont en haut de `style.css`. Une police préchargée dans `index.html` doit y rester déclarée : sinon le navigateur la télécharge pour rien et le signale dans la console.

Licences : DM Mono est sous licence SIL Open Font License 1.1 (https://openfontlicense.org), qui autorise sa redistribution avec un site web. Satoshi et Alpino viennent de Fontshare (https://www.fontshare.com), sous la licence de Fontshare.
