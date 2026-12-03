/*
 * États datés : lecture d'un état daté au modèle CSN (texte fictif, tel que lu ligne à ligne) et mise en forme.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const E = require('../assets/js/apps/etatdate/engine.js');

const ETAT = `DATE ENVISAGEE POUR LA MUTATION : 15/03/2027
A) ÉTAT DATÉ (Article 5 du Décret du 17 mars 1967 modifié).
1ÈRE PARTIE :
SOMMES DUES PAR LE VENDEUR POUR LES LOTS OBJETS DE LA
MUTATION
A/ AU SYNDICAT, AU TITRE :
1 - des provisions exigibles
- Dans le budget prévisionnel (D. art. 5. 1° a) --------------- 125,40
- Dans les dépenses non comprises dans le budget
prévisionnel (D. art. 5. 1° b) ------------------ 30,00
2 - des charges impayées sur les exercices antérieurs (D. art 5. 1° c) 0,00
4.1. avance constituant la réserve (D. art. 35. 1°) ---------- 12,00
5 - des cotisations annuelles au fonds de travaux
(L. art 14-2 II) ------------------ 8,50
7 - des honoraires du syndic afférents aux prestations demandées par le 1 380,00
notaire pour l'établissement du présent document
B/ À DES TIERS, AU TITRE :
SOUS-TOTAL ---------------- 0,00
TOTAL (A/ + B/) ---------------- 1 555,00
2ÈME PARTIE :
SOMMES DONT LE SYNDICAT POURRAIT ÊTRE DÉBITEUR À L'ÉGARD DU
VENDEUR POUR LES LOTS OBJETS DE LA MUTATION
A1- avances constituant la réserve (D. art. 35. 1°) ------- 40,00
TOTAL (A+B+C) ---------------- 40,00
AVANCES - MODALITÉS DE REMBOURSEMENT
L'acquéreur rembourse directement le vendeur des avances portées à la
première partie (sous 4-1, 4-2 et 4-3) et à la seconde partie (sous A-1, A-2,
A-3) soit globalement la somme de ---------------- 52,00
3ÈME PARTIE :
SOMMES INCOMBANT À L'ACQUÉREUR POUR LES LOTS OBJETS DE
LA MUTATION
- avances constituant la réserve (D. art. 35. 1°) ---------- 0,00
- dans le budget prévisionnel (D. art. 5. 3° b)
Date d'exigibilité 01/04/2027 Montant 125,40
Date d'exigibilité 01/07/2027 Montant 125,40
- dans les dépenses hors budget prévisionnel (D. art. 5. 3° c)
Date d'exigibilité 01/04/2027 Montant 30,00
ANNEXE À LA 3ÈME PARTIE :
Exercice (N-1) 480,00 501,20 90,00 88,10
- II -
RENSEIGNEMENTS COMPLEMENTAIRES
1ÈRE PARTIE : ne doit pas être lue
- Dans le budget prévisionnel 999,99`;

test('état daté : rubriques, totaux recalculés, échéances, arrêt à la fin de la partie financière', () => {
  const r = E.lire(ETAT);
  assert.strictEqual(r.type, 'etat');
  assert.strictEqual(r.dateMutation, '15/03/2027');
  assert.deepStrictEqual([r.p1.budget, r.p1.horsBudget, r.p1.impayes, r.p1.av1, r.p1.fonds, r.p1.honoraires], [125.4, 30, 0, 12, 8.5, 1380]);
  // Total du syndic faux (1 555,00) : la somme des lignes (1 555,90) est retenue et l'écart signalé.
  assert.strictEqual(r.p1.totalCalcule, 1555.9);
  assert.ok(r.avertissements.some((a) => /1ère partie/.test(a)));
  assert.deepStrictEqual([r.p2.a1, r.p2.totalCalcule], [40, 40]);
  assert.deepStrictEqual([r.modalites.solution, r.modalites.montant], [1, 52]);
  assert.deepStrictEqual(r.p3.budget.map((e) => [e.date, e.montant]), [['01/04/2027', 125.4], ['01/07/2027', 125.4]]);
  assert.deepStrictEqual(r.p3.horsBudget.map((e) => e.montant), [30]);
  assert.deepStrictEqual(r.annexe, [{ exercice: 'N-1', valeurs: [480, 501.2, 90, 88.1] }]);
  // Intitulés du syndic repris (« vendeur », « acquéreur »).
  const t = E.texte(E.blocs(r));
  assert.match(t, /1ère Partie : Sommes dues par le vendeur pour les lots objets de la mutation :/);
  assert.match(t, /3ème Partie : Sommes incombant à l'acquéreur/);
  assert.match(t, /TOTAL \(A\+B\)\t1 555,90/);
  assert.match(t, /Date d'exigibilité : 01\/07\/2027\tMontant : 125,40/);
  assert.doesNotMatch(t, /999,99/);
});

test('état daté : montants et format', () => {
  assert.strictEqual(E.montantDeLigne('prévisionnel (D. art. 5. 1° b) ---- 0.00]'), 0);
  assert.strictEqual(E.montantDeLigne('(L. art 14-2 II) ------ 1 106,97'), 1106.97);
  assert.strictEqual(E.montantDeLigne('4.3. avances (D. art. 45-1'), null);
  assert.strictEqual(E.euros(19177.2), '19 177,20');
});

test('état daté : une ligne mal lue est corrigée d\'après le total du syndic quand elle est seule', () => {
  const r = E.lire('2ÈME PARTIE :\nSOMMES DONT LE SYNDICAT POURRAIT ÊTRE DÉBITEUR\nA1- avances constituant la réserve ---- 10,58\nTOTAL (A+B+C) ---- 10,53');
  assert.deepStrictEqual([r.p2.a1, r.p2.totalCalcule], [10.53, 10.53]);
  assert.ok(r.avertissements.some((a) => /corrigée à 10,53/.test(a)));
});
