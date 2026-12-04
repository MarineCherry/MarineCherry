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
  const r = E.lire('2ÈME PARTIE :\nSOMMES DONT LE SYNDICAT POURRAIT ÊTRE DÉBITEUR\nA1- avances constituant la réserve ---- 10,58\nTOTAL (A+B+C) ---- 10,53', { ocr: true });
  assert.deepStrictEqual([r.p2.a1, r.p2.totalCalcule], [10.53, 10.53]);
  assert.ok(r.avertissements.some((a) => /corrigée à 10,53/.test(a)));
});

test('pré-état daté (PDF texte) : mots recollés, montants décalés rattachés, 4ème partie, accents', () => {
  const it = (str, x, y, w) => ({ str, x, y, w: w === undefined ? str.length * 5 : w });
  const items = [
    it('PRE', 200, 800, 15), it('-', 216, 800, 3), it('ETAT DATE', 220, 800, 45),
    it('1', 60, 760, 5), it('PARTIE', 70, 760), it(':', 110, 760),
    it('SOMMES DUES PAR LE C', 100, 745, 100), it('OPROPRIETAIRE CEDANT', 200, 745, 100),
    it('POUR LES LOTS OBJETS DE LA FUTURE MUTATION', 100, 733, 200),
    it('- Dans le budget prévisionnel ( D. art. 5. 1° a ) .....', 100, 700), it('7791,51', 530, 702, 33),
    it('6 - des honoraires du syndic afférents à ses prestations pour', 70, 660), it('250,00', 530, 653, 27),
    it('l’établissement du présent document', 70, 646),
    it('TOTAL ( A + B )', 70, 600), it('8041,51', 530, 601.5, 33),
    it('2', 60, 560, 5), it('PARTIE :', 70, 560),
    it('SOMMES DONT LE SYNDICAT POURRAIT ETRE DEBITEUR A L’EGARD DU', 100, 545, 300),
    it('COPROPRIETAIRE CEDANT POUR LES LOTS OBJETS DE LA FUTURE MUTATION', 100, 533, 320),
    it('A1 - avances constituant la réserve (D. art. 35.1°)……', 80, 500), it('233,51', 530, 500, 30),
    it('TOTAL ( A + B + C )', 80, 470), it('233,51', 530, 470, 30),
    it('4', 60, 300, 5), it('PARTIE :', 70, 300), it('INFORMATIONS DIVERSES', 100, 285),
    it('- Etat global des impayés de charges au sein de la copropriété', 70, 260), it('Montant', 300, 240), it('360157,08', 530, 228, 50),
  ];
  const t = E.texteDesItems(items);
  assert.match(t, /SOMMES DUES PAR LE COPROPRIETAIRE CEDANT/);
  const r = E.lire(t);
  assert.strictEqual(r.type, 'pre');
  assert.deepStrictEqual([r.p1.budget, r.p1.honoraires, r.p1.totalCalcule, r.p2.a1, r.alur.impayesSyndicat], [7791.51, 250, 8041.51, 233.51, 360157.08]);
  const txt = E.texte(E.blocs(r));
  assert.match(txt, /2ème Partie : Sommes dont le syndicat pourrait être débiteur à l'égard du copropriétaire cédant pour les lots objets de la future mutation :/);
  assert.doesNotMatch(txt, /fonds travaux/); // rubrique absente du formulaire : omise
});

test('état daté : échéances lues ligne par ligne ou colonne par colonne, quel que soit leur nombre', () => {
  const debut = '3ÈME PARTIE :\nSOMMES INCOMBANT AU NOUVEAU COPROPRIÉTAIRE\n- avances constituant la réserve ---- 0,00\n2 - des provisions non encore exigibles\n- dans le budget prévisionnel (D. art. 5. 3° b)\n';
  const lignes = E.lire(debut + 'Date d\'exigibilité 01/01/2027 Montant 40,88\nDate d\'exigibilité 01/04/2027 Montant 40,88\nDate d\'exigibilité 01/07/2027 Montant 40,88\nDate d\'exigibilité 01/10/2027 Montant 40,88');
  assert.deepStrictEqual(lignes.p3.budget.map((e) => e.date), ['01/01/2027', '01/04/2027', '01/07/2027', '01/10/2027']);
  // Colonne des dates puis colonne des montants (lecture d'un scan).
  const colonnes = E.lire(debut + 'Date d\'exigibilité\nDate d\'exigibilité\nDate d\'exigibilité\n01/01/2027\n01/04/2027\n01/07/2027\nMontant 40,88\nMontant 40,88\nMontant 41,00\n- dans les dépenses hors budget prévisionnel\nDate d\'exigibilité 01/01/2027 Montant 6,53');
  assert.deepStrictEqual(colonnes.p3.budget.map((e) => [e.date, e.montant]), [['01/01/2027', 40.88], ['01/04/2027', 40.88], ['01/07/2027', 41]]);
  assert.deepStrictEqual(colonnes.p3.horsBudget.map((e) => e.montant), [6.53]);
  assert.strictEqual(colonnes.p3.r1, 0); // la reconstitution n'est pas prise pour une échéance
  // Libellé d'appel de fonds conservé (présentation Citya).
  const citya = E.lire(debut + '01/07/2024 APPEL DE FONDS - 3° TRIM. 2024 580,09\n01/10/2024 APPEL DE FONDS - 4° TRIM. 2024 580,09');
  assert.deepStrictEqual(citya.p3.budget.map((e) => [e.libelle, e.montant]), [['APPEL DE FONDS - 3° TRIM. 2024', 580.09], ['APPEL DE FONDS - 4° TRIM. 2024', 580.09]]);
});

test('état daté : date d\'échéance illisible gardée « à vérifier », séparateurs mal lus tolérés', () => {
  const debut = '3ÈME PARTIE :\nSOMMES INCOMBANT AU NOUVEAU COPROPRIÉTAIRE\n2 - des provisions non encore exigibles\n- dans le budget prévisionnel (D. art. 5. 3° b)\n';
  const r = E.lire(debut + 'Date d\'exigibilité 0101/2O27 Montant 40,88\nDate d\'exigibilité 01.04 /2027 Montant 40,88\nDate d\'exigibilité 01/07/2027 Montant 40,88');
  assert.deepStrictEqual(r.p3.budget.map((e) => [e.date, e.montant]), [['', 40.88], ['01/04/2027', 40.88], ['01/07/2027', 40.88]]);
  assert.match(E.texte(E.blocs(r)), /Date d'exigibilité : à vérifier\tMontant : 40,88/);
  assert.ok(r.avertissements.some((a) => /pas pu être lu/.test(a)));
});

test('état daté : le texte du syndic est relaté tel quel (intitulés, rubriques, « B/ au syndicat, au titre des honoraires de mutation »)', () => {
  const T = [
    '1ÈRE PARTIE :', 'SOMMES DUES PAR LE COPROPRIÉTAIRE CÉDANT POUR LES LOTS OBJETS DE LA MUTATION',
    'A/ AU SYNDICAT, AU TITRE :', '1 - des provisions exigibles',
    '- Dans le budget prévisionnel (D. art. 5. 1° a) ................ 9 163,49',
    '5 - des autres sommes devenues exigibles du fait de la vente',
    '- prêt (quote-part du vendeur devenue exigible).................',
    '- autres ( facture(s) privative(s) )',
    'B/ AU SYNDICAT, AU TITRE DES HONORAIRES DE 380,00', 'MUTATION :',
    'TOTAL ( A/ + B/ ) 9543,49',
  ].join('\n');
  const t = E.texte(E.transcrire(E.lire(T)));
  assert.match(t, /^« 1ère Partie : Sommes dues par le copropriétaire cédant pour les lots objets de la mutation :/);
  assert.match(t, /\nA\/ Au syndicat, au titre :\n/);
  assert.match(t, /\n5 - des autres sommes devenues exigibles du fait de la vente\t\n- prêt \(quote-part du vendeur devenue exigible\)\t\n- autres \(facture\(s\) privative\(s\)\)\t/);
  assert.match(t, /\nB\/ Au syndicat, au titre des honoraires de mutation\t380,00/);
  assert.doesNotMatch(t, /À des tiers/);
});

test('état daté : en-têtes répétés retirés, totaux propres à chaque partie, solution cochée', () => {
  const entete = ['IMMEUBLE SIS A : NOM ET ADRESSE DU N° DES LOTS MUTATION', 'RÉSIDENCE LES PINS', 'Date de la demande : 04/12/2026 Délivré par le Syndic :'];
  const page = (n, l) => ['03/12/2026 Page ' + n].concat(entete, l);
  const T = [].concat(
    page(1, ['1ÈRE PARTIE :', 'SOMMES DUES PAR LE COPROPRIÉTAIRE CÉDANT', 'A/ AU SYNDICAT, AU TITRE :', '- Dans le budget prévisionnel (D. art. 5. 1° a) ...... 100,00', 'B/ AU SYNDICAT, AU TITRE DES HONORAIRES DE 380,00', 'MUTATION :', 'TOTAL ( A/ + B/ ) 480,00']),
    page(2, ['2ÈME PARTIE :', 'SOMMES DONT LE SYNDICAT POURRAIT ÊTRE DÉBITEUR', 'A1 - avances constituant la réserve ...... 50,00', 'TOTAL ( A/ + B/ ) 50,00']),
    page(3, ['Les avances sont, conformément à l’article 45-1 du Décret du 17 mars 1967 modifié,', 'remboursables.', 'Solution 1 ', 'L’acquéreur rembourse directement le vendeur des', 'avances soit globalement la somme de ...... 50,00', 'Solution 2 ❑', 'L’acquéreur verse entre les mains du syndic le', 'montant desdites avances représentant globalement la somme de ......'])).join('\n');
  const r = E.lire(T);
  assert.deepStrictEqual([r.p1.honoraires, r.p1.totalCalcule, r.p2.totalCalcule, r.modalites.solution, r.modalites.cases['1']], [380, 480, 50, 1, 'cochee']);
  const t = E.texte(E.transcrire(r));
  assert.doesNotMatch(t, /RÉSIDENCE LES PINS|Date de la demande|Page \d/);
  assert.match(t, /B\/ Au syndicat, au titre des honoraires de mutation\t380,00\nTOTAL \(A\/ \+ B\/\)\t480,00/);
  assert.match(t, /A1 - avances constituant la réserve\t50,00\nTOTAL \(A\/ \+ B\/\)\t50,00/);
  assert.match(t, /L’acquéreur rembourse directement le vendeur des avances soit globalement la somme de\t50,00 »$/);
  assert.doesNotMatch(t, /verse entre les mains/);
});
