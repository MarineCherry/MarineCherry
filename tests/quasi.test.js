/*
 * Quasi-usufruit : lecture d'un relevé de compte (mise en page Fiducial, données fictives),
 * classement des opérations, assiette et créances de restitution.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Q = require('../assets/js/apps/quasi/engine.js');
const defaults = require('../assets/js/core/defaults.js');

const P = { bareme669: defaults.commun.bareme669 };
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 0.006, `${label} : obtenu ${a}, attendu ${b}`);
const fr = (x) => x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, ' ');

// Page de relevé fictive : mêmes colonnes que les relevés de l'étude (débit et crédit alignés à droite).
function page(intitule, lignes, totaux) {
  const items = [];
  const at = (str, x, y) => items.push({ str, x, y, w: str.length * 5 });
  const droite = (str, bord, y) => items.push({ str, x: bord - str.length * 5, y, w: str.length * 5 });
  at('Du', 21, 591); at('01/01/2026', 40, 591); at('au', 90, 591); at('31/12/2026', 107, 591);
  at('Compte :', 21, 562); at('01234567', 58, 562); at('0001', 103, 562); at(intitule, 126, 562); at('1/1', 550, 562);
  at('Date', 37.5, 545); at('Libellé', 211.5, 545); at('Débit', 421.5, 545); at('Crédit', 509.3, 545);
  let y = 518;
  lignes.forEach((l) => {
    at(l.date, 27, y);
    at(l.lib, 78, y);
    if (l.debit) droite(fr(l.debit), 474, y);
    if (l.credit) droite(fr(l.credit), 565, y);
    y -= 12;
    (l.suite ? [l.suite] : []).forEach((t) => { at(t, 78, y); y -= 12; });
    (l.details || []).forEach(([lib, m]) => { at('- ' + lib, 81, y); droite(fr(m), 378, y); y -= 10.5; });
  });
  if (totaux) { at('Solde du Compte en EURO', 140, y - 10); droite(fr(totaux[0]), 474, y - 10); droite(fr(totaux[1]), 565, y - 10); }
  at('Membre d une Association Agréée, le règlement par chèque est accepté.', 21, 26);
  return { items };
}

// Vente d'un bien appartenant pour 95/100 à une succession (usufruit du conjoint) et 5/100 au conjoint.
const VENTE = [
  { date: '09/04/2026', lib: 'De ACHETEUR à CTS MARTIN prix de vente payable', suite: 'comptant de ce jour', credit: 200000 },
  { date: '09/04/2026', lib: 'HONORAIRES PROCURATION M. MARTIN 09/04/2026 C2600001', debit: 89.87, details: [['Honoraires', 50], ['Débours Non Soumis à T.V.A.', 29.87], ['T.V.A.', 10]] },
  { date: '09/04/2026', lib: 'De CTS MARTIN à SSION M. MARTIN PAUL PROVISION SUR', suite: 'FRAIS', debit: 2000 },
  { date: '10/04/2026', lib: 'A AGENCE DU CENTRE FACT 2026-001 CTS MARTIN', debit: 10000 },
  { date: '10/04/2026', lib: 'A BANQUE EXEMPLE RA MARTIN PRET 000001', debit: 100000 },
  { date: '13/04/2026', lib: 'MAINLEVEE BANQUE/MARTIN 13/04/2026 100 C2600002', debit: 300, details: [['Emoluments Fixes', 150], ['Formalités', 100], ['T.V.A.', 50]] },
  { date: '14/04/2026', lib: 'Dépôt Mainlevée simplifiée totale (Art. 2436 alinéa 3 CC) 100/', debit: 50 },
  { date: '01/10/2026', lib: 'PVI 2048-IMM-SD : M MARTIN Luc Pierre - 1 rue des Lilas', debit: 1000 },
  { date: '02/10/2026', lib: 'A MME MARTIN QUOTE-PART PRIX DE VENTE', debit: 20000 },
  { date: '02/10/2026', lib: 'CONVENTION QUASI-USUFRUIT MME MARTIN 02/10/2026 500', suite: 'C2600003', debit: 1300, details: [['Honoraires', 1000], ['T.V.A.', 200], ['Droits sur états', 100]] },
];

test('Lecture du relevé : opérations, libellés sur deux lignes, détail, débit et crédit, contrôle des totaux', () => {
  const debit = VENTE.reduce((t, l) => t + (l.debit || 0), 0), credit = VENTE.reduce((t, l) => t + (l.credit || 0), 0);
  const r = Q.lireReleve([page('VENTE CTS MARTIN / ACHETEUR', VENTE, [debit, credit])]);
  assert.strictEqual(r.compte, '01234567 0001');
  assert.strictEqual(r.intitule, 'VENTE CTS MARTIN / ACHETEUR');
  assert.strictEqual(r.periode, '01/01/2026 au 31/12/2026');
  assert.strictEqual(r.operations.length, VENTE.length);
  assert.deepStrictEqual(r.avertissements, []);
  const o = r.operations;
  assert.strictEqual(o[0].credit, 200000);
  assert.strictEqual(o[0].libelle, 'De ACHETEUR à CTS MARTIN prix de vente payable comptant de ce jour');
  assert.strictEqual(o[1].debit, 89.87);
  assert.deepStrictEqual(o[1].details.map((d) => d.montant), [50, 29.87, 10]);
  assert.strictEqual(o[9].libelle, 'CONVENTION QUASI-USUFRUIT MME MARTIN 02/10/2026 500 C2600003');
  assert.strictEqual(o[0].date, '2026-04-09');
  // Totaux faux : avertissement.
  assert.strictEqual(Q.lireReleve([page('X', VENTE, [debit + 1, credit])]).avertissements.length, 1);
});

test('Classement des opérations : base, éléments retranchés, versements sans effet', () => {
  const ops = Q.lireReleve([page('VENTE', VENTE)]).operations.map((o) => Q.classer(o, 'vente'));
  assert.deepStrictEqual(ops.map((c) => c.action), ['base', 'retranche', 'retranche', 'retranche', 'retranche', 'retranche', 'retranche', 'retranche', 'ignore', 'retranche']);
  assert.deepStrictEqual(ops.map((c) => c.libelle).slice(1, 8), ['honoraires procuration', 'provision frais règlement succession', 'paiement honoraires agence',
    'remboursement solde prêt', 'frais mainlevée', 'dépôt mainlevée', 'plus-value']);
  assert.strictEqual(ops[4].repartition, 'prorata');
  assert.strictEqual(ops[7].personneTexte, 'M MARTIN Luc Pierre');
  assert.ok(ops[8].verifier);
  // Succession : fonds reçus en base ; actes, débours ; provision pour une donation sans effet.
  const succ = [
    { libelle: 'reçu de BANQUE EXEMPLE POUR COMPTE SSION', credit: 30000 },
    { libelle: 'NOTORIETE SSION M. DURAND 28/04/2026 276 C2600504', debit: 200 },
    { libelle: 'OPTION DU CONJOINT SSION M. DURAND', debit: 365 },
    { libelle: 'Attestation de propriété SSION M. DURAND', debit: 3000 },
    { libelle: 'Dépôt Attestation de propriété - ACTE ELECTRONIQUE 1/26', debit: 60 },
    { libelle: 'Déclaration de succession M. DURAND', debit: 2800 },
    { libelle: 'CSI/2026-Réquisition Succession DURAND', debit: 12 },
    { libelle: 'A MME DURAND PARTIE SUCCESSION', debit: 10000 },
    { libelle: 'De SSION DURAND à DURAND ANNE PROVISION SUR FRAIS DONATION', debit: 5000 },
  ].map((o) => Q.classer(o, 'succession'));
  assert.deepStrictEqual(succ.map((c) => c.action), ['base', 'retranche', 'retranche', 'retranche', 'retranche', 'retranche', 'retranche', 'ignore', 'ignore']);
  assert.deepStrictEqual(succ.slice(1, 7).map((c) => c.libelle), ['frais de notoriété', 'frais d\'option du conjoint', 'frais d\'attestation immobilière',
    'frais d\'attestation immobilière', 'frais de déclaration de succession', 'frais d\'attestation immobilière']);
});

test('Succession : moitié des comptes de communauté, frais regroupés, créance de restitution de chaque enfant', () => {
  const d = {
    cas: 'succession', dateActe: '2026-06-19', usufruitier: { nom: 'Madame Anne DURAND', naissance: '1938-09-24' },
    nus: [{ id: 'a', nom: 'Madame Claire DURAND', part: '' }, { id: 'b', nom: 'Monsieur Marc DURAND', part: '' }],
    base: [{ id: 'x', libelle: 'Comptes BANQUE EXEMPLE', montant: 80000, part: '1/2' }],
    operations: [
      { action: 'retranche', libelle: 'frais de notoriété', montant: 200 },
      { action: 'retranche', libelle: 'frais d\'attestation immobilière', montant: 3000 },
      { action: 'retranche', libelle: 'frais d\'attestation immobilière', montant: 60 },
      { action: 'retranche', libelle: 'frais de convention de quasi-usufruit', montant: 1300 },
      { action: 'ignore', libelle: '', montant: 10000 },
    ],
  };
  const r = Q.calculer(d, P);
  near(r.brut, 40000, 'moitié revenant à la succession');
  assert.deepStrictEqual(r.frais.map((x) => [x.libelle, x.montant]), [['frais de notoriété', 200], ['frais d\'attestation immobilière', 3060], ['frais de convention de quasi-usufruit', 1300]]);
  near(r.totalFrais, 4560, 'total frais');
  near(r.net, 35440, 'solde');
  near(r.assietteQU, 35440, 'assiette');
  assert.deepStrictEqual(r.nus.map((x) => x.creance), [17720, 17720]);
  assert.strictEqual(r.age, 87);
  const t = Q.texte(Q.blocs(d, r));
  assert.ok(t.includes('1/2 revenant à la succession :\t40 000,00 €'));
  assert.ok(t.includes('Total frais :\t4 560,00 €'));
  assert.ok(t.includes('Solde :\t35 440,00 €'));
  assert.ok(t.includes('ACTIF DE COMMUNAUTE\t\nComptes BANQUE EXEMPLE\t80 000,00 €\nTotal\t80 000,00 €'));
  // Dette de restitution : montant global.
  assert.ok(t.includes('soit la somme globale de 35 440,00 €.'));
  assert.ok(!t.includes('Madame Claire DURAND :'));
});

test('Vente : quote-part démembrée, prêt au prorata, plus-value propre, répartition selon le barème', () => {
  const d = {
    cas: 'vente', dateActe: '2026-10-02', usufruitier: { nom: 'Madame Anne MARTIN', age: 78 },
    nus: [{ id: 'a', nom: 'Monsieur Luc MARTIN', part: '1/2', mode: 'qu' }, { id: 'b', nom: 'Madame Julie MARTIN', part: '1/2', mode: 'bareme' }],
    base: [{ id: 'x', libelle: 'Prix de vente', montant: 200000, part: '95/100' }],
    operations: [
      { action: 'retranche', libelle: 'paiement honoraires agence', montant: 10000, repartition: 'totalite' },
      { action: 'retranche', libelle: 'remboursement solde prêt', montant: 100000, repartition: 'prorata' },
      { action: 'retranche', libelle: 'plus-value', montant: 1000, personne: 'a' },
    ],
  };
  const r = Q.calculer(d, P);
  near(r.brut, 190000, 'quote-part démembrée');
  near(r.totalFrais, 10000 + 95000, 'agence en totalité, prêt au prorata (95 %)');
  near(r.net, 85000, 'solde');
  // Luc : 42 500 − sa plus-value 1 000 ; Julie : répartition à 30 % / 70 % (78 ans).
  assert.deepStrictEqual(r.nus.map((x) => [x.quote, x.assiette, x.creance]), [[42500, 41500, 41500], [42500, 42500, 0]]);
  near(r.nus[1].usufruitier, 12750, 'part de l\'usufruitier');
  near(r.nus[1].nuePropriete, 29750, 'part de la nue-propriétaire');
  near(r.assietteQU, 41500, 'assiette du quasi-usufruit');
  const t = Q.texte(Q.blocs(d, r, (x) => 'MONTANT (' + Q.euros(x) + ')'));
  assert.ok(t.includes('Quote-part sur laquelle s\'exerce le démembrement de propriété (95/100) :\t190 000,00 €'));
  assert.ok(t.includes('plus-value due par Monsieur Luc MARTIN\t1 000,00 €'));
  assert.ok(t.includes('arrêtée à la somme de : MONTANT (41 500,00 €) ;'));
  assert.ok(t.includes('usufruit 30 %, nue-propriété 70 %'));
  assert.ok(t.includes('12 750,00 € à l\'usufruitier (Madame Anne MARTIN) et 29 750,00 € au nu-propriétaire.'));
});

test('Fractions et montants', () => {
  assert.strictEqual(Q.fraction('95/100'), 0.95);
  assert.strictEqual(Q.fraction('50 %'), 0.5);
  assert.strictEqual(Q.fraction('3/8'), 0.375);
  assert.strictEqual(Q.fraction(''), null);
  assert.strictEqual(Q.montant('132 842,60'), 132842.6);
  assert.strictEqual(Q.ageAu('1938-09-24', '2026-06-19'), 87);
});

test('Arrondi : les créances de restitution font exactement le solde', () => {
  const r = Q.calculer({ cas: 'succession', nus: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], base: [{ montant: 100000.01 }], operations: [] }, P);
  near(r.nus.reduce((t, x) => t + x.creance, 0), 100000.01, 'total des créances');
  near(r.assietteQU, 100000.01, 'assiette');
});

test('Succession : actif par origine (communauté, propre, indivis) dans le tableau de l\'acte', () => {
  const d = {
    cas: 'succession', nus: [{ id: 'a', nom: 'Madame Claire DURAND' }],
    base: [
      { libelle: 'BANQUE EXEMPLE : comptes et livrets', montant: 100000, part: '1/2', groupe: 'commun' },
      { libelle: 'Livret A au nom du défunt (bien propre)', montant: 20000, part: '', groupe: 'propre' },
      { libelle: 'Compte joint avec un tiers', montant: 9000, part: '1/3', groupe: 'indivis' },
    ],
    operations: [{ action: 'retranche', libelle: 'frais de notoriété', montant: 500 }],
  };
  const r = Q.calculer(d, P);
  near(r.brut, 50000 + 20000 + 3000, 'revenant à la succession');
  near(r.assietteQU, 72500, 'assiette');
  const t = Q.texte(Q.blocs(d, r));
  assert.ok(t.includes('ACTIF DE COMMUNAUTE\t\nBANQUE EXEMPLE : comptes et livrets\t100 000,00 €\nTotal\t100 000,00 €\n1/2 revenant à la succession :\t50 000,00 €'));
  assert.ok(t.includes('BIENS PROPRES DU DEFUNT\t\nLivret A au nom du défunt (bien propre)\t20 000,00 €'));
  assert.ok(t.includes('Quote-part revenant à la succession :\t3 000,00 €'));
  assert.ok(t.includes('Total revenant à la succession :\t73 000,00 €'));
  assert.ok(t.includes('Solde :\t72 500,00 €'));
});

test('Succession : comptes de la déclaration regroupés par banque, option 1/4 PP 3/4 US, détail des comptes au décès', () => {
  const c = (o) => Object.assign({ etablissement: 'BANQUE EXEMPLE', agence: 'ORANGE (84100)', titulaire: 'defunt' }, o);
  const d = {
    cas: 'succession', partUsufruit: '3/4', nus: [{ id: 'a' }, { id: 'b' }],
    base: [
      { montant: 10000, part: '1/2', groupe: 'commun', compte: c({ type: 'compte', numero: '111' }) },
      { montant: 20000, part: '1/2', groupe: 'commun', compte: c({ type: 'Livret A', numero: '222' }) },
      { montant: 6000, part: '1/2', groupe: 'commun', compte: c({ etablissement: 'AUTRE BANQUE', agence: '', titulaire: 'joint', type: 'compte', numero: '333' }) },
    ],
    operations: [{ action: 'retranche', libelle: 'frais de notoriété', montant: 500 }],
  };
  const r = Q.calculer(d, P);
  near(r.brutSuccession, 18000, 'moitié revenant à la succession');
  near(r.brut, 13500, 'droits du conjoint en usufruit (3/4)');
  near(r.assietteQU, 13000, 'assiette');
  const t = Q.texte(Q.blocs(d, r, (x) => 'L(' + Q.euros(x) + ')'));
  assert.ok(t.includes('Comptes BANQUE EXEMPLE\t30 000,00 €\nCompte AUTRE BANQUE\t6 000,00 €\nTotal\t36 000,00 €\n1/2 revenant à la succession :\t18 000,00 €\nDroits du conjoint en usufruit (3/4) :\t13 500,00 €'));
  assert.ok(t.includes('Auprès de BANQUE EXEMPLE, agence de ORANGE (84100),'));
  assert.ok(t.includes('- Au nom du DEFUNT, le compte numéro 111, d\'un solde créditeur, au jour du décès, de L(10 000,00 €),\n\nCi, 10 000,00 €'));
  assert.ok(t.includes('- Au nom du DEFUNT, le Livret A numéro 222, d\'un montant en capital et intérêts'));
  assert.ok(t.includes('Soit un montant total auprès de BANQUE EXEMPLE, de L(30 000,00 €).'));
  assert.ok(t.includes('- En compte-joint, le compte numéro 333'));
  assert.ok(t.includes('Les nus-propriétaires déclarent renoncer'));
  assert.ok(t.includes('soit la somme globale de L(13 000,00 €).'));
});

test('Déclaration de succession (2705-SD) : régime, option, conjoint, héritiers, comptes de l\'actif de communauté', () => {
  const lignes = [
    'Succession de : ☐ Mme ☒ M.',
    'Nom de naissance du défunt : DURAND Prénom(s) : Paul Henri',
    'Date de naissance : 1 janvier 1940 Commune de naissance : AVIGNON',
    'Régime matrimonial adopté par les époux : la communauté légale meubles et acquêts',
    'En cas d\'absence de contrat de mariage, cochez la case ☒',
    'Son conjoint survivant',
    'Madame Anne Marie MARTIN, retraitée, demeurant à ORANGE (84100), 1, rue des Lilas,',
    'Née à AVIGNON (84000), le 2 mars 1942.',
    'Ses héritiers',
    '1) Madame Claire DURAND, retraitée, demeurant à LYON (69000),',
    '2) Monsieur Marc Louis DURAND, demeurant à PARIS (75000),',
    'Qualités héréditaires',
    'Proportions héréditaires',
    '- Madame Claire DURAND, pour LA MOITIÉ (1/2).',
    '- Monsieur Marc DURAND, pour LA MOITIÉ (1/2).',
    'EXPOSE',
    'Déclaration d\'option du conjoint survivant',
    'Madame Anne MARTIN a déclaré opter pour le quart en pleine propriété et les trois quarts en usufruit.',
    'Absence de partage préalable',
    'ACTIF DE COMMUNAUTE',
    '1) A BANQUE EXEMPLE, agence de ORANGE,',
    '(84100),',
    '- Au nom du DEFUNT, le compte numéro',
    '0001, d\'un solde créditeur , au jour du décès, de MILLE EUROS (1 000,00 €),',
    'Ci, ...................... 1 000,00 €',
    'AFFIRMATION DE SINCÉRITÉ (article 802 du Code général des impôts).',
    '« J\'affirme sincère et véritable la présente déclaration contenue en 9 pages.',
    'Page 7/9',
    '- En compte - joint, le Livret A numéro 0002, d\'un montant en',
    'capital et intérêts, au jour du décès, de DEUX MILLE EUROS (2 000,00 €),',
    'Ci, ...................... 2 000,00 €',
    'Soit un montant total auprès de BANQUE EXEMPLE, de TROIS MILLE EUROS (3 000,00 €).',
    '2) La TOUTE PROPRIETE du bien ci-après désigné : une maison, estimée (200 000,00 €).',
    'PASSIF DE COMMUNAUTE',
  ];
  const r = Q.lireDDS(lignes);
  assert.strictEqual(r.defunt, 'M. Paul DURAND');
  assert.strictEqual(r.regime, 'communaute');
  assert.strictEqual(r.option, 'quart');
  assert.deepStrictEqual(r.conjoint, { nom: 'Madame Anne Marie MARTIN', naissance: '1942-03-02' });
  assert.deepStrictEqual(r.heritiers, [{ nom: 'Madame Claire DURAND', part: '1/2' }, { nom: 'Monsieur Marc Louis DURAND', part: '1/2' }]);
  assert.deepStrictEqual(r.comptes.map((c) => [c.etablissement, c.agence, c.titulaire, c.type, c.numero, c.montant, c.section]), [
    ['BANQUE EXEMPLE', 'ORANGE (84100)', 'defunt', 'compte', '0001', 1000, 'communaute'],
    ['BANQUE EXEMPLE', 'ORANGE (84100)', 'joint', 'Livret A', '0002', 2000, 'communaute'],
  ]);
  assert.deepStrictEqual(r.avertissements, []);
});

test('Déclaration sans communauté : comptes en indivision (quote-part), cumul 1/4 PP et usufruit des 3/4, texte de l\'acte', () => {
  const lignes = [
    'Régime matrimonial adopté par les époux : la séparation de biens',
    'En cas d\'absence de contrat de mariage, cochez la case ☒',
    'Ses héritiers',
    '1) Madame Anne Françoise DURAND, demeurant à LYON,',
    '2) Monsieur François DURAND, demeurant à PARIS,',
    'Qualités héréditaires',
    'Proportions héréditaires',
    '- Madame Anne DURAND , pour LA MOITIÉ ( 1 / 2 )',
    '- Monsieur François DURAND , pour LA MOITIÉ ( 1 / 2 )',
    'EXPOSE',
    'LIQUIDATION DE LA SUCCESSION',
    'ACTIF DE SUCCESSION',
    '1) A la BANQUE EXEMPLE, agence de ORANGE,',
    '(84100), :',
    '- En indivision, le compte numéro 0001,',
    'd\'un solde créditeur au jour du décès de MILLE EUROS (1 000,00 €), dont La moitié (1/2)',
    'appartenant à la succession, soit la somme de CINQ CENTS EUROS (500,00),',
    'Ci, .......... 500,00 €',
    '- Au nom du DEFUNT, le Livret A numéro 0002, d\'un montant en capital et intérêts au',
    'jour du décès de DEUX MILLE EUROS (2 000,00 €),',
    'Ci, .......... 2 000,00 €',
    '2) Au AUTRE BANQUE, agence de AVIGNON, (84000) :',
    '- Au nom du DEFUNT, le compte sur livret numéro 0003, d\'un solde créditeur au jour du décès de CENT EUROS (100,00 €),',
    'Ci, .......... 100,00 €',
    'PASSIF DE SUCCESSION',
    '2 - REVENANT A : Madame Anne DURAND :',
    'UN DEMI ( 1 / 2 ) des TROIS QUARTS (3/4) des',
    'biens de succession restant à partager après déduction',
  ];
  const r = Q.lireDDS(lignes);
  assert.strictEqual(r.regime, 'separation');
  assert.strictEqual(r.option, 'quart');
  assert.deepStrictEqual(r.heritiers.map((x) => x.part), ['1/2', '1/2']);
  assert.deepStrictEqual(r.comptes.map((c) => [c.etablissement, c.agence, c.titulaire, c.indivision, c.part, c.type, c.montant]), [
    ['BANQUE EXEMPLE', 'ORANGE (84100)', 'joint', true, '1/2', 'compte', 1000],
    ['BANQUE EXEMPLE', 'ORANGE (84100)', 'defunt', false, '', 'Livret A', 2000],
    ['AUTRE BANQUE', 'AVIGNON (84000)', 'defunt', false, '', 'compte sur livret', 100],
  ]);
  const d = {
    cas: 'succession', partUsufruit: '3/4', nus: [{ id: 'a' }, { id: 'b' }],
    base: r.comptes.map((c) => ({ montant: c.montant, part: c.part, groupe: c.part ? 'indivis' : 'propre', compte: Object.assign({}, c, { titulaire: c.indivision ? 'indivision' : c.titulaire }) })),
    operations: [],
  };
  const calc = Q.calculer(d, P);
  near(calc.brutSuccession, 2600, 'revenant à la succession');
  near(calc.brut, 1950, 'usufruit des 3/4');
  const t = Q.texte(Q.blocs(d, calc, (x) => 'L(' + Q.euros(x) + ')'));
  assert.ok(t.includes('ACTIF DE SUCCESSION\t\nComptes BANQUE EXEMPLE\t2 500,00 €\nCompte AUTRE BANQUE\t100,00 €\nTotal\t2 600,00 €\nDroits du conjoint en usufruit (3/4) :\t1 950,00 €'));
  assert.ok(t.includes('- En indivision, le compte numéro 0001, d\'un solde créditeur, au jour du décès, de L(1 000,00 €), dont la moitié (1/2) appartenant à la succession, soit la somme de L(500,00 €),\n\nCi, 500,00 €'));
  assert.ok(t.includes('Soit un montant total auprès de BANQUE EXEMPLE, de L(2 500,00 €).'));
});

test('Imputation (art. 758-6) : complément en pleine propriété quand l\'usufruit vaut moins que le quart légal', () => {
  near(Q.complementConjoint(0.2), 0.0625, 'usufruit 20 % : complément 6,25 %');
  near(Q.complementConjoint(0.1), 1 / 6, 'usufruit 10 % : complément 1/6');
  near(Q.complementConjoint(0.3), 0, 'usufruit 30 % : pas de complément');
  const r = Q.lireDDS([
    'Décédé(e) à : AVIGNON Code postal : 84000', 'Le : 16 décembre 2021',
    'Par suite, la valeur de l\'usufruit étant inférieure au quart légal du conjoint survivant, la libéralité s\'impute sur les',
    'droits légaux du conjoint et il lui sera assuré un complément à hauteur de ses droits légaux.',
  ]);
  assert.strictEqual(r.option, 'complement');
  assert.strictEqual(r.deces, '2021-12-16');
  const c = Q.calculer({ cas: 'succession', partUsufruit: '93,75 %', nus: [{ id: 'a' }], base: [{ montant: 100000, part: '' }], operations: [] }, P);
  near(c.brut, 93750, 'quasi-usufruit sur 93,75 %');
});

test('Succession : autre actif (parts de SCPI) avec les comptes, droits de succession retranchés', () => {
  const d = {
    cas: 'succession', nus: [{ id: 'a' }],
    base: [
      { montant: 10000, part: '', groupe: 'propre', compte: { etablissement: 'BANQUE EXEMPLE', titulaire: 'defunt', type: 'compte', numero: '1' } },
      { libelle: '100 parts de la SCPI EXEMPLE', montant: 8000, part: '', groupe: 'propre', actif: true },
    ],
    operations: [{ action: 'retranche', libelle: 'droits de succession', montant: 1500 }],
  };
  const r = Q.calculer(d, P);
  near(r.net, 16500, 'solde');
  const t = Q.texte(Q.blocs(d, r, (x) => 'L(' + Q.euros(x) + ')'));
  assert.ok(t.includes('100 parts de la SCPI EXEMPLE\t8 000,00 €'));
  assert.ok(t.includes('droits de succession\t1 500,00 €'));
  assert.ok(t.includes('Et que les autres actifs financiers se composaient au décès des éléments suivants :\n\n- 100 parts de la SCPI EXEMPLE, d\'une valeur au jour du décès de L(8 000,00 €),\n\nCi, 8 000,00 €'));
  assert.strictEqual(Q.classer({ libelle: 'A SIE AVIGNON DROITS SSION M. DURAND', debit: 1500 }, 'succession').nature, 'droits');
});

test('Déclaration : compte titres et PEA (« d\'un compte titre numéro … »), contrôle du total par banque', () => {
  const T = 'ACTIF DE COMMUNAUTE 2) A LA BANQUE POSTALE Successions, agence de LA SOURCE, (45900), 1, rue Branly : '
    + '- En compte-joint, le compte numéro 0405974R029, d\'un solde créditeur, au jour du décès, de DIX MILLE EUROS (10 000,00 €), Ci, ....... 10 000,00 € '
    + '- en compte joint, d\'un compte titre numéro 3H29005974001, d\'un montant total, au jour du décès, de NEUF MILLE EUROS (9 000,00 €), Ci, ....... 9 000,00 € '
    + '- Au nom du défunt, d\'un plan épargne en actions numéro 3H290405974051, d\'un montant total, au jour du décès, de MILLE EUROS (1 000,00 €), Ci, ....... 1 000,00 € '
    + 'Soit un montant total auprès de LA BANQUE POSTALE Successions, de VINGT ET UN MILLE EUROS (21 000,00 €). Soit un actif brut de communauté';
  const r = Q.lireDDS(T);
  assert.deepStrictEqual(r.comptes.map((c) => [c.type, c.titulaire, c.montant, c.formule]), [
    ['compte', 'joint', 10000, 'solde'], ['compte titre', 'joint', 9000, 'total'], ['plan épargne en actions', 'defunt', 1000, 'total']]);
  // 20 000 lus pour 21 000 annoncés : alerte.
  assert.ok(r.avertissements.some((a) => /un compte n'a pas été lu/.test(a)));
  assert.deepStrictEqual(r.comptes.filter((c) => c.titres).map((c) => c.numero), ['3H29005974001', '3H290405974051']);
});
