# SOL ZÉRO — document de conception

## Pitch
FPS en ligne à 2. L'arène flotte au-dessus du vide et il n'y a pas de sol : chacun commence sur **un seul bloc**.
**Tirer construit** (la balle se fige en bloc de ta couleur), **tirer sur un bloc ennemi l'efface**,
**toucher l'adversaire le repousse**. Le but : le faire tomber dans le vide.

## Règles (V1)
- Départ : 2 blocs de départ à 29 m l'un de l'autre (portée de tir 26 m → il faut construire pour s'approcher).
  Le bloc de départ ne peut pas être effacé par l'ennemi (seulement par l'érosion).
- Clic gauche : 1 bloc (1 munition). Clic droit : mur 3×2 (ou plaque 3×3 si on vise sous ses pieds), 5 munitions.
- Ce que fait la balle dépend de ce qu'elle touche :
  - son propre bloc → nouveau bloc collé dessus ;
  - un bloc ennemi → effacé ;
  - l'adversaire → poussé (pas de points de vie) ;
  - rien → un bloc se fige à la distance de pose (molette, 2 à 10 m).
- Munitions : 20 max, recharge 4/s.
- Érosion : après 60 s, le vide ronge l'arène depuis les bords (rayon 34 m → 2 m en 50 s).
- Tomber = manche perdue. Premier à 5 manches.

## Lisibilité en première personne
Bloc fantôme d'aperçu, cible rouge sur un bloc ennemi, silhouette de l'adversaire visible à travers les blocs,
radar vu de dessus, distance de pose affichée près du viseur.

## Feuille de route
1. **V1** : arène, tirs, poussée, érosion, manches, en ligne (PeerJS, code 4 lettres), IA d'entraînement, sons.
2. **Mois 1** : réglages d'équilibre, effets, menus, sensibilité, rejouer, statistiques de fin de manche.
3. **Mois 2** : blocs spéciaux (rebond, glace, explosif, échelle), objets ramassables au centre, arènes à thème.
4. **Mois 3** : progression (niveaux, tenues, couleurs/skins de blocs), classement, défis.
5. **Ensuite** : 2v2 / 4 joueurs, mode « tour » (construire le plus haut), relecture des manches, mobile/manette.
