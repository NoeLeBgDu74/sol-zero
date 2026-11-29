# SOL ZÉRO — document de conception

En ligne : https://noelebgdu74.github.io/sol-zero/ (dépôt NoeLeBgDu74/sol-zero, un push sur `main` = publication).

## Pitch
FPS en ligne à 2. L'arène flotte au-dessus du vide et il n'y a pas de sol : chacun commence sur **un seul bloc**.
**Tirer construit** (la balle se fige en bloc de ta couleur), **tirer sur un bloc ennemi l'efface**,
**toucher l'adversaire le pousse**. Le but : le faire tomber dans le vide.

## Modes
- **Duel** : fais tomber l'adversaire. Premier à 3, 5 ou 7 manches.
- **Roi du sommet** : une couronne flotte au centre à 6 m de haut ; la tenir seul 15 s gagne la manche (tomber fait toujours perdre).
- **Entraînement** contre l'IA (facile / normale / difficile) — elle construit, monte en pilier, se rattrape, pose des murs, efface les blocs gênants, ramasse les orbes.
- **En ligne** : code de 4 lettres ou lien d'invitation (PeerJS, l'hôte fait autorité). Messages rapides 7 8 9 0, revanche.

## Règles
- Départ : 2 blocs de départ à 29 m (portée 26 m → il faut construire). Le bloc de départ ne s'efface pas (sauf érosion).
- Bouclier de 8 s au début de chaque manche (aucune poussée).
- Énergie 20, recharge 4/s (×3 avec une orbe de surcharge, apparition toutes les 14 s au centre).
- Érosion après 35 / 60 / 100 s : le vide ronge l'arène depuis les bords.

## Armes (1 à 6, molette)
| Arme | Coût | Effet |
|---|---|---|
| Bâtisseur | 1 | construit · efface un bloc ennemi · pousse |
| Pousseur | 4 | souffle 9 m ; vers le sol = super saut |
| Bombe | 6 | cloche (trajectoire affichée), efface les blocs ennemis autour, projette |
| Rail | 5 | rayon 45 m, efface 3 blocs alignés, traverse les joueurs, lunette (C) |
| Grappin | 3 | s'accroche à un bloc à 30 m et te pose dessus |
| Aimant | 5 | attire l'adversaire vers toi (au-dessus du vide) |
Clic droit : mur 3×2 (plaque 3×3 vers le bas), 5 énergie. Touche E : bloc normal / **rebond** (trampoline) / **blindé** (2 tirs).

## Présentation
Soldat réaliste animé (GLB three.js, bras en cinématique inverse), armes PBR détaillées + mains gantées, 4 ambiances
(crépuscule, aube, nuit néon, orage avec pluie et éclairs), musique procédurale, pas, vent, flèche d'impact, pseudo,
silhouette à travers les murs, radar, bilan de fin de match, cause de défaite, tutoriel de première partie.
Profil local : niveaux/XP, 6 motifs de blocs (visibles en ligne), 11 succès. Manette, tactile, PWA installable, qualité réglable.

## Confort et extras
Accroupi (Maj / B / bouton tactile) pour ne pas tomber du bord · bac à sable (énergie infinie, mannequin) · annonceur vocal ·
aide en jeu (H) · statistiques en direct (Tab) · caméra cinématique sur le vainqueur quand on tombe · boutons Revanche / Menu ·
style de blocs Néon ou Réaliste (béton peint) · inversion de la visée · couleur du viseur · qualité moyenne par défaut sur mobile.

## Code
`js/world.js` grille voxel + DDA + rendu instancié · `player.js` physique · `game.js` règles, tirs, réseau, HUD ·
`bot.js` IA · `models.js` soldat et armes · `net.js` PeerJS · `audio.js` sons · `main.js` menus/entrées.

## Prochaines idées
2v2 / 4 joueurs, arènes à obstacles, relecture des manches, classement en ligne, plus de blocs spéciaux (glace, explosif, échelle),
saisons de motifs, mode « tour » (construire le plus haut).
