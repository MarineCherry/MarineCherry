/*
 * Origine de propriété : lecture d'un titre de propriété (texte fictif) et rapprochement sans doublon.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../assets/js/apps/origine/titre.js');
const E = require('../assets/js/apps/origine/engine.js');

const TITRE = `Volume : 2019P N° 1234
Publié par Tele@ctes et enregistré le 20/03/2019
Au service de la publicité foncière de AVIGNON

L'AN DEUX MILLE DIX-NEUF,
LE DOUZE MARS

Maître Paul LAMBERT, Notaire Associé de la Société « Office Notarial », titulaire d'un Office Notarial à la Résidence d'AVIGNON (84000),

VENDEUR
Monsieur Jean Pierre MARTIN, retraité, et Madame Claire DUBOIS, son épouse, demeurant ensemble à AVIGNON.
Monsieur est né à NIMES (30000) le 3 février 1950,
Madame est née à ARLES (13200) le 5 juillet 1952.

ACQUEREUR
Madame Sophie Anne BERNARD, née à LYON (69000) le 21 juin 1980.

QUOTITES ACQUISES

ORIGINE DE PROPRIETE

Le bien objet des présentes appartient aux vendeurs par suite de l'acquisition qu'ils en ont faite de Monsieur Louis ROUX, né à ORANGE (84100) le 2 avril 1930.

Suivant acte reçu par Maître Anne LEGRAND, notaire à CARPENTRAS (84200), le 6 mai 1998.

Cette acquisition a eu lieu moyennant le prix de trois cent mille francs (300.000,00 FRS), prix payé comptant.

Une copie authentique de cet acte a été publiée au service de la publicité foncière d'ORANGE le 15 mai 1998 volume 1998P, numéro 1821.

ORIGINE DE PROPRIETE ANTERIEURE

1°) Du chef de Monsieur ROUX

Ledit immeuble appartenait à Monsieur Louis ROUX pour l'avoir recueilli dans la succession de Madame Marie BLANC, en son vivant sans profession, née à ORANGE le 27 Mai 1907 et décédée à ORANGE, le 20 Mars 1979, laissant pour lui succéder son fils unique.
Une attestation immobilière a été dressée par Maître Anne LEGRAND, notaire à CARPENTRAS, le 23 Avril 1980 et a été publiée au bureau des hypothèques d'ORANGE le 14 Mai 1980, volume 3698, numéro 5.

NEGOCIATION

Les parties reconnaissent que le prix a été négocié.`;

test('titre : l\'acte lui-même et son origine de propriété', () => {
  const r = T.lireTitre(TITRE);
  assert.strictEqual(r.titre.date, '2019-03-12');
  assert.deepStrictEqual(r.titre.notaire, { nom: 'Paul LAMBERT', ville: 'AVIGNON' });
  assert.deepStrictEqual(r.titre.publication, { service: 'AVIGNON', date: '2019-03-20', volume: '2019P', numero: '1234' });
  assert.deepStrictEqual(r.titre.cedants.map((p) => [p.prenoms, p.nom, p.naissanceDate]), [['Jean Pierre', 'MARTIN', '1950-02-03'], ['Claire', 'DUBOIS', '1952-07-05']]);
  assert.deepStrictEqual(r.titre.acquereurs.map((p) => p.nom), ['BERNARD']);
  assert.strictEqual(r.origines.length, 2);
  const [v, s] = r.origines;
  assert.deepStrictEqual([v.type, v.date, v.notaire.nom, v.notaire.ville, v.prix], ['vente', '1998-05-06', 'Anne LEGRAND', 'CARPENTRAS', { montant: 300000, devise: 'FRF' }]);
  assert.deepStrictEqual(v.publication, { service: 'ORANGE', date: '1998-05-15', volume: '1998P', numero: '1821' });
  assert.deepStrictEqual(v.acquereurs.map((p) => p.nom), ['MARTIN', 'DUBOIS']);
  assert.deepStrictEqual(v.cedants.map((p) => p.nom), ['ROUX']);
  assert.deepStrictEqual([s.type, s.date, s.publication.volume, s.publication.numero], ['succession', '1980-04-23', '3698', '5']);
  assert.deepStrictEqual(s.acquereurs.map((p) => p.nom), ['ROUX']);
  assert.deepStrictEqual(s.cedants.map((p) => [p.nom, p.decesDate]), [['BLANC', '1979-03-20']]);
});

test('titre : rapprochement avec une origine déjà lue sur l\'état (même publication), sans doublon', () => {
  const fab = { personne: E.nouvellePersonne, acte: E.nouvelActe };
  // L'état a déjà donné la vente de 1998 (publication 1998 P 1821) avec les noms seuls.
  const martin = fab.personne({ nom: 'MARTIN', naissanceDate: '1950-02-03', importe: true });
  const roux = fab.personne({ nom: 'ROUX', importe: true });
  const dejaLu = fab.acte('vente', { date: '1998-05-06', publication: { service: 'ORANGE', date: '1998-05-15', volume: '1998P', numero: '1821' }, acquereurs: [martin.id], cedants: [roux.id] });
  const r = T.integrer({ personnes: [martin, roux], actes: [dejaLu] }, T.lireTitre(TITRE), fab, { avecTitre: true });
  assert.deepStrictEqual([r.rapport.completees, r.rapport.ajoutees], [1, 2]);
  assert.deepStrictEqual(r.actes.map((a) => a.date), ['2019-03-12', '1998-05-06', '1980-04-23']);
  assert.strictEqual(r.actes[1], dejaLu);
  assert.deepStrictEqual([dejaLu.notaire.nom, dejaLu.prix, dejaLu.prixDevise], ['Anne LEGRAND', 300000, 'FRF']);
  // Les personnes de l'état sont complétées, pas recréées.
  assert.strictEqual(martin.prenoms, 'Jean Pierre');
  assert.strictEqual(r.personnes.filter((p) => p.nom === 'MARTIN').length, 1);
  assert.strictEqual(r.personnes.filter((p) => p.nom === 'ROUX').length, 1);
});

test('titre : dates et nombres en lettres', () => {
  assert.strictEqual(T.dateEnLettres('L\'AN DEUX MILLE DIX-HUIT, LE SIX JUILLET'), '2018-07-06');
  assert.strictEqual(T.dateEnLettres('L\'AN MIL NEUF CENT QUATRE-VINGT-DIX-HUIT LE PREMIER JUIN'), '1998-06-01');
  assert.strictEqual(T.dateIso('1 er Juin 1983'), '1983-06-01');
});
