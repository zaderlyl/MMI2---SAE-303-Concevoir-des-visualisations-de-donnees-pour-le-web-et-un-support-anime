# Polices

Servies par le site lui-même plutôt que par Google Fonts : la page ne dépend plus d'un serveur extérieur (l'appel à Google Fonts échouait parfois avec `ERR_CONNECTION_RESET`, une erreur visible dans la console).

| Fichier | Police | Graisses |
|---------|--------|----------|
| `Satoshi-Black.woff2` | Satoshi (Fontshare) | police du site (`--serif`) |
| `Alpino-Light.woff2`, `Alpino-Regular.woff2` | Alpino (Fontshare) | italique des noms latins |
| `dm-mono-400.woff2` | DM Mono | 400 |
| `dm-mono-500.woff2` | DM Mono | 500 |
| `lora.woff2`, `lora-italique.woff2` | Lora | non utilisées pour l'instant (ancienne police des titres) |

Seul le sous-ensemble « latin » est gardé pour DM Mono : il couvre le français, accents compris.

Sources : DM Mono et Lora viennent de Google Fonts (licence SIL Open Font License 1.1, qui autorise leur redistribution avec un site web : https://openfontlicense.org). Satoshi et Alpino viennent de Fontshare.
