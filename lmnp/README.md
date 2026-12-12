# Compta LMNP

Outil personnel de comptabilité pour une location meublée non professionnelle (LMNP) au régime réel, indépendant de l'Atelier notarial.

- **Ajouter** : photo d'un ticket, facture PDF, relevé ou export CSV Airbnb. Claude lit le document et propose les écritures (recette, charge, immobilisation), à vérifier puis enregistrer. Saisie manuelle possible.
- **Journal** : écritures de l'exercice, recherche, modification, export CSV.
- **Bilan** : compte de résultat (2033-B), immobilisations et amortissements par composants (2033-C), amortissements réputés différés et déficits reportables (2033-D, art. 39 C CGI), bilan simplifié (2033-A), rappel des déclarations.
- **Mon bien** : prix, part du terrain, frais d'acquisition (amortis ou déduits), meubles, composants, reports antérieurs, capital restant dû.

- **Contrôles** : dépenses non déductibles (taxe d'habitation, amendes, impôt sur le revenu, capital d'emprunt, dépôt de garantie, fonds de travaux…), points à vérifier (achats de plus de 500 € HT à immobiliser, travaux d'amélioration, dépenses personnelles), doublons (même fichier, ou même montant à trois jours d'écart).
- **Espaces séparés** : chaque personne connectée a son propre espace privé (`data/users/<id>`).

Fonctionne comme artifact Claude (stockage privé synchronisé, lecture des justificatifs par Claude). Ouvert hors de Claude, il garde les données dans le navigateur et la lecture automatique est indisponible.

Calcul indicatif : à faire relire par un expert-comptable avant la déclaration.
