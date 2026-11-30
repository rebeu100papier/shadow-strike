# SHADOW STRIKE

Jeu tactique 3D coopératif (low-poly, non graphique) dans le navigateur : 3 missions (maison, banque, entrepôt),
5 armes, suspects armés, otages à escorter, jusqu'à 5 joueurs en ligne.

## Lancer (PC Windows)
1. Installer Node.js (https://nodejs.org), version 18 ou plus.
2. Ouvrir le dossier, taper `node server.js` dans un terminal ouvert dans ce dossier.
3. Ouvrir http://localhost:3000 dans Edge/Chrome. (Ne pas ouvrir index.html directement.)
Aucun `npm install` n'est nécessaire. Le serveur télécharge Three.js dans `vendor/` au premier démarrage (Internet requis cette fois-là).

## Jouer en ligne avec des amis / un iPad d'école
Le serveur doit être joignable depuis Internet, car un iPad d'école n'est généralement pas sur votre Wi-Fi :
- **Hébergeur gratuit** (Render, Railway, Fly.io...) : nouveau « Web Service » Node, commande de démarrage `node server.js`. Le port vient de la variable `PORT` (déjà géré).
- **Ou depuis votre PC** : un tunnel, par ex. Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:3000`) donne une adresse https publique.
Sur l'iPad, ouvrir cette adresse dans Safari, puis Multijoueur.
- Le jeu essaie d'abord le WebSocket, puis bascule seul sur un mode HTTP (compatibilité) si le réseau le bloque. Le statut s'affiche dans l'écran Multijoueur.
- Un filtre d'école peut quand même bloquer le nom de domaine de l'hébergeur : seul un test sur place le dira.
- Mettez le **PC comme chef d'équipe** (celui qui crée le salon) : le chef fait tourner la simulation (ennemis, otages), il doit donc avoir une connexion stable et rester au premier plan. Si le chef quitte, la mission est annulée.

## Multijoueur
Salons publics/privés, code à 5 caractères et lien d'invitation (`/?room=CODE`), statut prêt, chef d'équipe (choisit mission/difficulté, exclut, lance),
chat (Entrée sur PC, bouton 💬 sur iPad), radio (T), réanimation des coéquipiers à terre, reconnexion automatique (45 s).
Pas de chat vocal. Le serveur relaie et valide (cadence de tir, portée, plafonds d'XP) ; la simulation est chez le chef.
La progression (XP, niveau, apparence) est enregistrée dans `data/profiles.json` ; le code de récupération est dans Profil.

## Tactique et déplacements
- **Tactique** (choisie avant la mission ; en équipe, chacun vote, égalité = vote du chef) :
  **Discret** = armes silencieuses, pas feutrés, dégâts x2,5 sur un suspect non alerté, bonus si aucune alerte ;
  **De force** = coups de pied qui sonnent les suspects proches, +40 % de munitions, bonus de temps, mais très bruyant.
- **Coup de pied (F / bouton 🦶)** : enfonce une porte (elle ne se referme plus), fait du bruit.
- **Escalade, rappel, tyroliennes** (touche E près des cordes orange) : monter sur le toit (banque, entrepôt) ou à l'étage (maison), descendre en rappel dans le bâtiment, ou filer en tyrolienne jusqu'à la zone sûre.
- **Armes** : tir à la tête x2, dispersion qui augmente en rafale, recul qui se résorbe, rechargement tactique (plus rapide, 1 balle en chambre), fusil de précision à lunette (touche 4).

## Commandes
PC : ZQSD/WASD, souris, clic gauche tirer, clic droit viser, R recharger, 1-5 ou molette armes, F coup de pied, E interagir, T radio, Entrée chat, Maj courir, C s'accroupir, Espace sauter (rebindable dans Paramètres).
iPad : joystick, zone de caméra, boutons (déplaçables dans Paramètres). Sensibilité souris et tactile réglables séparément.

## Limites connues
- Cartes hôtel et centre commercial, lampe torche : non faites.
- Testé : logique de jeu en simulation, serveur et client réseau (WebSocket et repli HTTP), parcours salon/lancement/chat dans un vrai navigateur avec un rendu 3D simulé.
  **Non testé** : rendu 3D réel, performances et tactile sur un vrai iPad, réseau d'école.
- Socket.IO n'est pas utilisé : un serveur WebSocket/HTTP maison sans dépendance l'a remplacé (même rôle).

## Mise en ligne
Voir MISE_EN_LIGNE.md.

## Nouveautés v0.5

- **Briefing du commandant** : avant chaque mission, dialogue avec le Commandant Vasseur (texte tapé, SUIVANT / PASSER). Le texte s'adapte à la mission, à la tactique, à la difficulté et aux noms de l'équipe.
- **Missions plus longues** : 20 / 15 / 12 min selon la difficulté, plus de suspects, un **chef de bande** (plus résistant) à neutraliser **puis menotter** pour réussir. Quand il tombe, des **renforts** arrivent par l'entrée. Le commandant te parle à la radio pendant la mission.
- **Armurerie** : accessoires par arme (viseur, bouche, poignée, chargeur, peinture), aperçu 3D, stats modifiées. Sauvegardés sur l'appareil seulement.
- **Maps interactives** : documents, trousses, munitions, disjoncteur (coupe le courant 50 s), leurre sonore.
- Non fait : lampe torche. Non testé : rendu WebGL réel, iPad réel, réseau d'école.
- **Cartes** : maison, banque, entrepôt, **hôtel** (palace, jour) et **centre commercial** (soirée). Chaque carte a chef, renforts, documents, disjoncteur, toit.
- **Armes** : modèles refaits (plus de détails, métal brillant).
