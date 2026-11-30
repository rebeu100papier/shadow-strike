# Mettre SHADOW STRIKE en ligne (lien pour l'iPad)

Le jeu = un petit serveur Node sans aucune dépendance. Il sert le jeu ET le multijoueur (WebSocket, avec repli HTTP si le réseau le bloque). Il faut donc un hébergeur qui fait tourner Node (pas un hébergeur de pages statiques comme GitHub Pages).

## Option 1 : Render (gratuit, la plus simple)
1. Crée un compte sur github.com et un dépôt (repository) **privé ou public**, puis envoie-y tout le contenu du dossier `shadow-strike` (bouton « Add file → Upload files », glisse les fichiers, « Commit »).
2. Crée un compte sur render.com → **New → Web Service** → choisis ton dépôt.
3. Réglages : Runtime **Node**, Build Command : `echo ok`, Start Command : `node server.js`, Plan **Free**. (Ou laisse Render lire `render.yaml`.)
4. Clique **Create**. Après 1–2 minutes, Render te donne un lien du type `https://shadow-strike-xxxx.onrender.com`.
5. Ouvre ce lien sur le PC **et** sur l'iPad : même jeu, même serveur, cross-play. Pour jouer à plusieurs : crée un salon, partage le lien d'invitation.

Notes :
- Le plan gratuit s'endort après ~15 min sans visiteur : le premier chargement peut prendre 30–60 s. Les salons en cours sont perdus au redémarrage.
- Les profils (progression) sont enregistrés dans `data/`, qui **s'efface** sur le plan gratuit à chaque redémarrage. Pour la garder, ajoute un disque persistant (payant) ou garde le jeu en local.
- Le serveur télécharge Three.js au premier démarrage (il lui faut internet, ce qu'a Render). Sinon repli automatique sur le CDN.

## Option 2 : Railway / Fly.io / un VPS
Même principe : `node server.js`, le port est lu dans la variable `PORT`. Un `Dockerfile` est fourni.

## Option 3 : depuis ton PC, sans rien héberger
`node server.js`, puis un tunnel : `npx cloudflared tunnel --url http://localhost:3000` (ou ngrok). Tu obtiens un lien https public tant que ton PC reste allumé.

## Important
- Le chef d'équipe (celui qui lance la partie) fait tourner la simulation : le mieux est que ce soit le PC, pas l'iPad.
- Le lien est public : toute personne qui l'a peut jouer. Ne partage pas les codes de salon privés.
