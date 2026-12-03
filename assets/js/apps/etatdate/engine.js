/*
 * Moteur — État daté / pré-état daté.
 *
 * Lit le texte du document du syndic (texte du PDF ou reconnaissance de caractères, une ligne par ligne du document)
 * selon les rubriques du formulaire réglementaire (art. 5 du décret du 17 mars 1967, modèle CSN / FNAIM / SNPI / UNIS),
 * quel que soit le syndic, puis le met en forme selon la trame de l'étude : titres, tableaux à deux colonnes
 * (libellé / montant), échéances « Date d'exigibilité / Montant ».
 * Les totaux sont recalculés ; un écart avec le total du syndic est signalé et le calcul retenu.
 * Fonctions pures : testables sous Node.
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else {
    root.Atelier = root.Atelier || {};
    root.Atelier.engines = root.Atelier.engines || {};
    root.Atelier.engines.etatDate = mod;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const net = (t) => String(t || '').replace(/[\s  ]+/g, ' ').trim();
  const sa = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const RE_MONTANT = /(?<![\d,.])(-?\d{1,3}(?:[   .]\d{3})*[,.]\d{2}|-?\d+[,.]\d{2})(?!\d)/g;
  const nombre = (s) => { const v = parseFloat(String(s).replace(/[   ]/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.')); return isFinite(v) ? v : null; };
  const arrondi = (x) => Math.round(x * 100) / 100;
  // Format de l'acte : 1 106,97 (deux décimales, espace des milliers).
  function euros(x) {
    if (x === null || x === undefined || !isFinite(x)) return '';
    const s = Math.abs(x).toFixed(2).split('.');
    return (x < 0 ? '-' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ',' + s[1];
  }
  // Montant en fin de ligne (après les pointillés), ou dans la ligne s'il n'y a qu'un nombre isolé.
  function montantDeLigne(l) {
    const sansDates = l.replace(/\d{2}\/\d{2}\/\d{2,4}/g, ' ');
    const m = [...sansDates.matchAll(RE_MONTANT)];
    if (!m.length) return null;
    const last = m[m.length - 1];
    // Les références « 45-1 », « 14-2 », « 5. 1° » ne sont pas des montants (pas de deux décimales) : déjà écartées.
    return nombre(last[1]);
  }

  /*
   * Texte d'une page de PDF « texte » : éléments regroupés en lignes ; morceaux d'un même mot recollés
   * (« LE C » + « OPROPRIETAIRE ») ; un montant seul sur sa ligne (case décalée) est rattaché à la ligne
   * de texte la plus proche en hauteur. items : [{ str, x, y, w }].
   */
  function texteDesItems(items) {
    const lignes = [];
    (items || []).filter((i) => String(i.str).trim()).sort((a, b) => b.y - a.y || a.x - b.x).forEach((i) => {
      let l = lignes.find((x) => Math.abs(x.y - i.y) < 3);
      if (!l) { l = { y: i.y, items: [] }; lignes.push(l); }
      l.items.push(i);
    });
    lignes.forEach((l) => {
      l.items.sort((a, b) => a.x - b.x);
      let t = '';
      l.items.forEach((i, k) => {
        const prec = l.items[k - 1];
        const colle = prec && typeof prec.w === 'number' && i.x - (prec.x + prec.w) < 1.2 && /[A-Za-zÀ-ÿ]$/.test(prec.str) && /^[A-Za-zÀ-ÿ]/.test(i.str);
        t += (k && !colle ? ' ' : '') + i.str;
      });
      l.texte = net(t);
      l.seulMontant = /^-?\d[\d \u00a0.]*[,.]\d{2}(?:\s+-?\d[\d \u00a0.]*[,.]\d{2})*$/.test(l.texte);
    });
    lignes.filter((l) => l.seulMontant).forEach((m) => {
      let best = null, d = 15;
      lignes.forEach((l) => {
        if (l === m || l.seulMontant || l.fusion) return;
        const dy = Math.abs(l.y - m.y);
        if (dy < d && montantDeLigne(l.texte) === null) { d = dy; best = l; }
      });
      if (best) { best.texte += ' ' + m.texte; m.fusion = true; }
    });
    return lignes.filter((l) => !l.fusion).sort((a, b) => b.y - a.y).map((l) => l.texte).join('\n');
  }

  /* ---------- Rubriques du formulaire ---------- */
  const RUBRIQUES = {
    p1: [
      ['budget', /dans le budget previsionnel/],
      ['horsBudget', /depenses non comprises|hors budget/],
      ['impayes', /charges impayees/],
      ['vente', /article 33|mentionnees a l.article/],
      ['av1', /avances? constituant la reserve/],
      ['av2', /avances?,? cotisations et provisions|avances nommees provisions/],
      ['av3', /avances? representant un emprunt|avances? \(?d\.? ?art\.? ?45/],
      ['fonds', /fonds (?:de )?travaux/],
      ['pret', /pret \(quote|quote-part du vendeur devenue/],
      ['condamnations', /condamnation/],
      ['honoraires', /honoraires du syndic/],
      ['tiers', /emprunts? par certains coproprietaires/],
      ['sousTotal', /^sous[- ]?total/],
      ['total', /^total\s*\(?\s*a/],
    ],
    p2: [
      ['a1', /avances? constituant la reserve/],
      ['a2', /avances?,? cotisations et provisions|avances nommees provisions/],
      ['a3', /avances?\s*\(?d\.? ?art\.? ?45|emprunt du syndicat/],
      ['b', /provisions encaissees|decheance du terme/],
      ['c', /solde crediteur/],
      ['total', /^total\s*\(?\s*a/],
    ],
    modalites: [
      ['solution1', /rembourse directement le vendeur/],
      ['solution2', /verse entre les mains du syndic/],
    ],
    p3: [
      ['r1', /avances? constituant la reserve/],
      ['r2', /avances?,? cotisations et provisions|avances nommees provisions/],
      ['r3', /avances?\s*\(?d\.? ?art\.? ?45|emprunt du syndicat/],
      ['total', /^total\b/],
    ],
    alur: [
      ['impayesSyndicat', /impayes de charges/],
      ['dettesFournisseurs', /dettes? du syndicat|fournisseurs/],
      ['fondsPart', /part (?:du|dudit) fonds|fonds rattache/],
      ['fondsCotisation', /derniere cotisation/],
    ],
  };
  // Changement de partie.
  function partieDe(l) {
    const s = sa(l);
    // Titre de partie : ligne courte « 1ère PARTIE : », « 2EME PARTIE », « Deuxième partie : … » (pas une phrase qui la cite).
    if (s.length < 140 && !/\(sous|portees? a la/.test(s) && /^\s*\d\s*\S{0,4}\s*partie\b|^(?:premiere|deuxieme|troisieme)\s+partie\b/.test(s)) {
      const n = /^\s*(\d)/.exec(s);
      if (n) return n[1] === '4' ? 'alur' : 'p' + n[1];
      return /^premiere/.test(s) ? 'p1' : /^deuxieme/.test(s) ? 'p2' : 'p3';
    }
    if (/modalites de remboursement/.test(s)) return 'modalites';
    if (/^\s*4\s*\S{0,4}\s*partie\b|informations diverses/.test(s) && s.length < 80) return 'alur';
    if (/annexe a la|quote.?part pour les lots|quote.?part de charges/.test(s)) return 'annexe';
    if (/etat global des impayes|impayes de charges au sein|existence d.un fonds de travaux/.test(s)) return 'alur';
    return null;
  }
  // Fin de la partie financière : renseignements complémentaires, certificat de l'article 20, procédures.
  const RE_FIN = /renseignements complementaires|situation financiere du cedant\s*:?\s*certificat|vie de la copropriete|^b\/\s*procedures en cours/;

  function lire(texte) {
    const lignes = String(texte || '').replace(/\r/g, '').split('\n').map(net).filter(Boolean);
    const T = sa(lignes.join('\n'));
    const res = {
      type: /pre\s*-?\s*etat\s*date|informations financieres|l\s*\.?\s*721\s*-\s*2/.test(T) && !/\b(?:a\))?\s*etat date \(article 5/.test(T) ? 'pre' : 'etat',
      titres: {}, p1: {}, p2: {}, modalites: {}, p3: { budget: [], horsBudget: [], fondsTravaux: [] }, annexe: [], alur: {},
      provisionsSpeciales: /avances nommees provisions/.test(T), dateMutation: '', lots: '', syndic: '', immeuble: '', avertissements: [],
    };
    const ent = lignes.slice(0, 40).join(' ');
    res.dateMutation = (/date envisag[ée]e pour la mutation\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i.exec(ent) || [])[1] || '';
    res.lots = net((/N° des lots\s*:?\s*([\d ,/-]+)/i.exec(ent) || [])[1]);
    let partie = null, enAttente = null, attenteAge = 0, sousEch = 'budget', echActif = false;
    const ech = {};
    const poser = (p, cle, v) => { if (res[p][cle] === undefined || res[p][cle] === null) res[p][cle] = v; };
    for (let i = 0; i < lignes.length; i++) {
      const l = lignes[i], s = sa(l);
      if (RE_FIN.test(s) && partie) break;
      const np = partieDe(l);
      if (np) {
        partie = np; enAttente = null;
        // Intitulé de la partie, tel que le syndic l'a écrit (ligne suivante en capitales, sur une ou deux lignes).
        if (/^p[123]$/.test(np)) {
          let tit = l.replace(/^.*?partie\s*:?\s*/i, '');
          let k = i + 1;
          while (!/sommes/i.test(tit) && k < lignes.length && k < i + 3) tit = lignes[k++];
          // Suite de l'intitulé en capitales (une ou deux lignes).
          for (let n = 0; n < 2 && /sommes/i.test(tit) && k < lignes.length && /^[A-ZÀ-Ý'’ ,-]+$/.test(lignes[k]) && lignes[k].length < 110 && !/^(?:A\/|AU |B\/)/.test(lignes[k]); n++) tit += ' ' + lignes[k++];
          if (/sommes/i.test(tit)) res.titres[np] = net(tit);
        }
        if (np !== 'annexe' && np !== 'alur') continue;
      }
      if (!partie) continue;
      // Échéances : dates et montants relevés dans l'ordre, puis associés (une ligne « Date … Montant … » par échéance,
      // ou colonne des dates lue d'un bloc puis colonne des montants), quel que soit leur nombre.
      if (partie === 'p3') {
        if (/non encore exigibles/.test(s)) echActif = true;
        if (/dans le budget previsionnel/.test(s)) { sousEch = 'budget'; echActif = true; }
        else if (/hors budget/.test(s)) { sousEch = 'horsBudget'; echActif = true; }
        else if (/fonds (?:de )?travaux/.test(s) && !/date d.exig/.test(s) && echActif) sousEch = 'fondsTravaux';
        if (echActif) {
          const q = ech[sousEch] = ech[sousEch] || { dates: [], montants: [] };
          // Dates tolérantes aux séparateurs mal lus (« 01/0172027 » reste illisible, « 01.04 /2027 » est lue).
          const RE_D = /(?<!\d)(\d{2})\s*[\/.\-|]\s*(\d{2})\s*[\/.\-|]\s*((?:19|20)\d{2})(?!\d)/g;
          const dates = [...l.matchAll(RE_D)].map((d) => [d[0], d[1] + '/' + d[2] + '/' + d[3]]);
          const reste = l.replace(RE_D, ' ');
          const montants = [...reste.matchAll(RE_MONTANT)].map((x) => nombre(x[1]));
          // Une ligne « Date d'exigibilité … Montant … » dont la date ou le montant est illisible est gardée, à vérifier.
          const nDates = (s.match(/exigibilit/g) || []).length, nMontants = (s.match(/montant/g) || []).length;
          // (seulement sur une ligne complète « Date … Montant … » : en lecture par colonnes, les intitulés sont seuls).
          if (nDates && nMontants) {
            for (let k = dates.length; k < nDates; k++) dates.push([null, '']);
            for (let k = montants.length; k < nMontants; k++) montants.push(null);
          }
          // Libellé de l'échéance (« APPEL DE FONDS - 3° TRIM. 2024 ») quand la ligne en porte un.
          const lib = dates.length === 1 ? net(reste.replace(RE_MONTANT, ' ').replace(/date d.exigibilit[ée]|montant\s*:?|[|_<>—]+/gi, ' ')).replace(/^[-–:\s]+|[-–:\s]+$/g, '') : '';
          dates.forEach((d) => q.dates.push({ date: d[1], libelle: lib }));
          q.montants.push(...montants);
          if (dates.length || montants.length) continue;
        }
      }
      if (partie === 'annexe') {
        const q = /exercice\s*\(?\s*n\s*-\s*(\d)\s*\)?/i.exec(l);
        if (q) {
          const v = [...l.slice(q.index + q[0].length).matchAll(RE_MONTANT)].map((x) => nombre(x[1]));
          if (v.length >= 2) res.annexe.push({ exercice: 'N-' + q[1], valeurs: v });
          continue;
        }
      }
      const regles = RUBRIQUES[partie === 'annexe' ? 'alur' : partie] || [];
      const montant = montantDeLigne(l);
      const r = regles.find(([cle, re]) => re.test(s) && (res[partie === 'annexe' ? 'alur' : partie][cle] === undefined));
      const cible = partie === 'annexe' ? 'alur' : partie;
      if (r) {
        if (montant !== null) { poser(cible, r[0], montant); enAttente = null; } else { enAttente = [cible, r[0]]; attenteAge = 0; res[cible][r[0]] = res[cible][r[0]] === undefined ? null : res[cible][r[0]]; }
        continue;
      }
      if (enAttente) {
        attenteAge++;
        if (montant !== null) { res[enAttente[0]][enAttente[1]] = montant; enAttente = null; } else if (attenteAge > 5) enAttente = null;
      }
    }
    // Association date ↔ montant, dans l'ordre de lecture.
    Object.keys(ech).forEach((k) => {
      const q = ech[k];
      q.dates.forEach((d, i) => { if (i < q.montants.length && (q.montants[i] !== null || d.date)) res.p3[k].push({ date: d.date, montant: q.montants[i], libelle: d.libelle }); });
      if (res.p3[k].some((e) => !e.date || e.montant === null)) res.avertissements.push('Échéances (' + ({ budget: 'budget prévisionnel', horsBudget: 'hors budget', fondsTravaux: 'fonds de travaux' })[k] + ') : une date ou un montant n\'a pas pu être lu ; complétez-le dans l\'aperçu.');
      if (q.dates.length !== q.montants.length && (q.dates.length || q.montants.length)) res.avertissements.push('Échéances (' + ({ budget: 'budget prévisionnel', horsBudget: 'hors budget', fondsTravaux: 'fonds de travaux' })[k] + ') : ' + q.dates.length + ' date(s) pour ' + q.montants.length + ' montant(s) ; vérifiez.');
    });
    controler(res);
    return res;
  }

  /* ---------- Contrôle des totaux ---------- */
  const v = (x) => (typeof x === 'number' ? x : 0);
  function controler(res) {
    const p1 = res.p1, p2 = res.p2;
    p1.avances = ['av1', 'av2', 'av3'].some((k) => typeof p1[k] === 'number') ? arrondi(v(p1.av1) + v(p1.av2) + v(p1.av3)) : null;
    p1.autres = ['pret', 'condamnations'].some((k) => typeof p1[k] === 'number') ? arrondi(v(p1.pret) + v(p1.condamnations)) : null;
    const A = arrondi(['budget', 'horsBudget', 'impayes', 'vente', 'avances', 'fonds', 'autres', 'honoraires'].reduce((t, k) => t + v(p1[k]), 0));
    const B = arrondi(v(p1.tiers));
    p1.totalCalcule = arrondi(A + B);
    const m = res.modalites;
    // Écart entre une ligne et le total : si une seule ligne est remplie, c'est elle qui a été mal lue (lecture d'un scan) ;
    // sinon le total recalculé est retenu.
    function arbitrer(nom, p, cles, recalc) {
      if (typeof p.total !== 'number' || Math.abs(p.total - p.totalCalcule) <= 0.009) return;
      const pleines = cles.filter((k) => v(p[k]) !== 0);
      if (pleines.length === 1) {
        const k = pleines[0], lu = p[k];
        p[k] = arrondi(p.total - (p.totalCalcule - lu));
        recalc();
        res.avertissements.push(nom + ' : une ligne lue ' + euros(lu) + ' a été corrigée à ' + euros(p[k]) + ' d\'après le total du syndic (' + euros(p.total) + ') ; vérifiez sur le document.');
      } else res.avertissements.push(nom + ' : le total du syndic (' + euros(p.total) + ') ne correspond pas à la somme des lignes (' + euros(p.totalCalcule) + ') ; le calcul est retenu, vérifiez les lignes.');
    }
    const cles1 = ['budget', 'horsBudget', 'impayes', 'vente', 'av1', 'av2', 'av3', 'fonds', 'pret', 'condamnations', 'honoraires', 'tiers'];
    arbitrer('1ère partie', p1, cles1, () => {
      p1.avances = ['av1', 'av2', 'av3'].some((k) => typeof p1[k] === 'number') ? arrondi(v(p1.av1) + v(p1.av2) + v(p1.av3)) : null;
      p1.autres = ['pret', 'condamnations'].some((k) => typeof p1[k] === 'number') ? arrondi(v(p1.pret) + v(p1.condamnations)) : null;
      p1.totalCalcule = arrondi(cles1.reduce((t, k) => t + v(p1[k]), 0));
    });
    p2.totalCalcule = arrondi(['a1', 'a2', 'a3', 'b', 'c'].reduce((t, k) => t + v(p2[k]), 0));
    arbitrer('2ème partie', p2, ['a1', 'a2', 'a3', 'b', 'c'], () => { p2.totalCalcule = arrondi(['a1', 'a2', 'a3', 'b', 'c'].reduce((t, k) => t + v(p2[k]), 0)); });
    m.solution = typeof m.solution2 === 'number' && v(m.solution2) > 0 && !(v(m.solution1) > 0) ? 2 : 1;
    const avances = arrondi(v(p1.avances) + v(p2.a1) + v(p2.a2) + v(p2.a3));
    if (v(m.solution1) > 0 && v(m.solution2) > 0) res.avertissements.push('Les deux solutions de remboursement des avances portent un montant : vérifiez celle que le syndic a cochée (solution 1 retenue par défaut).');
    const declare = m.solution === 2 ? m.solution2 : m.solution1;
    if (typeof declare === 'number' && Math.abs(declare - avances) > 0.009 && avances > 0) res.avertissements.push('Modalités de remboursement : ' + euros(declare) + ' indiqués par le syndic, ' + euros(avances) + ' d\'avances en 1ère et 2ème parties.');
    m.montant = typeof declare === 'number' ? declare : avances;
    if (!Object.values(res.p1).some((x) => typeof x === 'number')) res.avertissements.push('1ère partie non lue : vérifiez que le document est bien un état daté.');
  }

  /* ---------- Mise en forme selon la trame ---------- */
  // Accents perdus dans les intitulés écrits en capitales sans accents.
  const ACCENTS = { etre: 'être', debiteur: 'débiteur', egard: 'égard', coproprietaire: 'copropriétaire', coproprietaires: 'copropriétaires', cedant: 'cédant', acquereur: 'acquéreur', proprietaire: 'propriétaire', dues: 'dues', dûes: 'dues', dües: 'dues', previsionnel: 'prévisionnel', interesse: 'intéressé' };
  const casPhrase = (t) => {
    let s = net(t).toLowerCase().replace(/’/g, '\'').replace(/\s*:\s*$/, '');
    s = s.replace(/[a-zàâäéèêëîïôöùûüç]+/g, (w) => ACCENTS[w] || w).replace(/\ba (l'|la |le |les )/g, 'à $1');
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const TITRES = {
    p1: 'Sommes dues par le copropriétaire cédant pour les lots objets de la mutation',
    p2: 'Sommes dont le syndicat pourrait être débiteur à l\'égard du copropriétaire cédant pour les lots objets de la mutation',
    p3: 'Sommes incombant au nouveau copropriétaire pour les lots objets de la mutation',
  };
  const RANG = { p1: ['1', 'ère'], p2: ['2', 'ème'], p3: ['3', 'ème'] };
  // Intitulé : celui du syndic (vendeur / copropriétaire cédant, future mutation…), sinon celui de la trame.
  function titrePartie(res, p) {
    const t = res.titres[p];
    const propre = t && /sommes/i.test(t) && !/[|_<>]{2}|\b[a-z]{1,2}\d/.test(t) ? casPhrase(t) : TITRES[p];
    return { rang: RANG[p], texte: propre.replace(/\bd[ûü]es\b/i, 'dues') };
  }
  // Ligne d'une rubrique que le formulaire du syndic ne comporte pas (jamais rencontrée) : omise.
  const absente = (obj, cles) => cles.every((k) => obj[k] === undefined);
  const ligne = (libelle, montant, opts) => Object.assign({ libelle, montant: montant === null || montant === undefined ? '' : euros(montant) }, opts || {});
  function blocs(res) {
    const B = [];
    // Formule du syndic pour les avances de l'article 35, 4° et 5°.
    const av2 = res.provisionsSpeciales ? 'Avances nommées provisions (provisions spéciales)' : 'Avances, cotisations et provisions';
    const p1 = res.p1, p2 = res.p2, p3 = res.p3;
    if (res.type === 'pre' && res.annexe.length) {
      B.push({ type: 'sousTitre', texte: 'Quote-part de charges pour les lots objet de la mutation' });
      B.push({ type: 'grille', entete: [['', 'Au titre du BUDGET PRÉVISIONNEL', 'Au titre des DÉPENSES HORS BUDGET'], ['', 'Quote-part appelée', 'Quote-part réelle', 'Quote-part appelée', 'Quote-part réelle']],
        lignes: res.annexe.map((a) => ['Exercice (' + a.exercice + ')'].concat(a.valeurs.slice(0, 4).map(euros))) });
      B.push({ type: 'vide' });
    }
    B.push({ type: 'partie', ...titrePartie(res, 'p1'), ouvre: true });
    B.push({ type: 'sousTitre', texte: 'A/ Au syndicat, au titre :' });
    const L1 = [
      ligne('Des provisions exigibles :', null),
      ligne('- Dans le budget prévisionnel :', p1.budget),
      ligne('- Dans les dépenses non comprises dans le budget prévisionnel :', p1.horsBudget),
      ligne('Des charges impayées sur les exercices antérieurs :', p1.impayes),
      ligne('Des sommes devenues exigibles du fait de la vente :', p1.vente),
      ligne('Des avances exigibles :', p1.avances),
      ligne('Des cotisations au fonds travaux :', p1.fonds),
      ligne('Des autres sommes exigibles du fait de la vente :', p1.autres),
      ligne('Des honoraires du syndic afférents aux prestations demandées par le notaire pour l\'établissement du présent document :', p1.honoraires),
    ];
    const cles1 = [null, ['budget'], ['horsBudget'], ['impayes'], ['vente'], ['av1', 'av2', 'av3'], ['fonds'], ['pret', 'condamnations'], ['honoraires']];
    const lu1 = Object.keys(p1).some((k) => p1[k] !== undefined && !/total|avances|autres/i.test(k));
    B.push({ type: 'tableau', lignes: L1.filter((l, i) => !lu1 || !cles1[i] || !absente(p1, cles1[i])) });
    B.push({ type: 'sousTitre', texte: 'B/ À des tiers, au titre :' });
    B.push({ type: 'tableau', lignes: [
      ligne('D\'emprunts par certains copropriétaires dont la gestion est assurée par le syndic', p1.tiers),
      ligne('TOTAL (A+B)', p1.totalCalcule, { gras: true }),
    ] });
    B.push({ type: 'partie', ...titrePartie(res, 'p2') });
    B.push({ type: 'sousTitre', texte: 'A/ Des avances perçues :' });
    B.push({ type: 'tableau', lignes: [
      ligne('Avances constituant la réserve', p2.a1),
      ligne(av2, p2.a2),
      ligne('Avances (emprunt du syndicat auprès des copropriétaires ou de certains d\'entre eux)', p2.a3),
    ] });
    B.push({ type: 'sousTitre', texte: 'B/ Des provisions sur budget prévisionnel :' });
    B.push({ type: 'tableau', lignes: [ligne('Provisions encaissées sur budget prévisionnel pour les périodes postérieures à la période en cours et rendues exigibles en raison de la déchéance du terme prévue par l\'article 19-2 de la loi du 10 juillet 1965, à l\'égard du copropriétaire cédant', p2.b)] });
    B.push({ type: 'sousTitre', texte: 'C/ Du solde créditeur sur l\'exercice antérieur :' });
    B.push({ type: 'tableau', lignes: [
      ligne('Solde créditeur de l\'exercice antérieur approuvé par l\'assemblée générale non imputé sur le compte du vendeur', p2.c),
      ligne('TOTAL (A+B+C)', p2.totalCalcule, { gras: true }),
    ] });
    B.push({ type: 'sousTitre', texte: 'Avances – Modalités de remboursement :' });
    B.push({ type: 'p', texte: 'Les avances sont, conformément à l\'article 45-1 du décret du 17 mars 1967 modifié, remboursables. En conséquence, le syndic devra préciser les modalités à retenir par les parties aux termes de l\'acte. La solution retenue par le syndic est la suivante :' });
    B.push({ type: 'tableau', lignes: [ligne(res.modalites.solution === 2
      ? 'L\'acquéreur verse entre les mains du syndic le montant desdites avances représentant globalement la somme de'
      : 'L\'acquéreur rembourse directement le vendeur des avances portées à la première partie et à la seconde partie soit globalement la somme de', res.modalites.montant)] });
    B.push({ type: 'partie', ...titrePartie(res, 'p3') });
    B.push({ type: 'sousTitre', texte: 'Au syndicat, au titre :' });
    B.push({ type: 'sousTitre2', texte: '1 – De la reconstitution des avances' });
    B.push({ type: 'tableau', lignes: [
      ligne('Avances constituant la réserve', p3.r1),
      ligne(av2, p3.r2),
      ligne('Avances (emprunt du syndicat auprès des copropriétaires ou de certains d\'entre eux)', p3.r3),
    ] });
    B.push({ type: 'sousTitre2', texte: '2 – Des provisions non encore exigibles' });
    const ech = (titre, l) => [ligne(titre, null, { sousTitre: true })].concat(l.length ? l.map((e) => ({ libelle: 'Date d\'exigibilité : ' + (e.date || 'à vérifier') + (/[A-Za-zÀ-ÿ]{3,}/.test(e.libelle || '') && !/^montant$/i.test(e.libelle) ? ' (' + e.libelle.replace(/[|_<>—]+/g, ' ').replace(/\s+/g, ' ').trim() + ')' : ''), montant: 'Montant : ' + (e.montant === null ? 'à vérifier' : euros(e.montant)) })) : [{ libelle: 'Aucune échéance', montant: '' }]);
    B.push({ type: 'tableau', lignes: ech('Dans le budget prévisionnel', p3.budget).concat(ech('Dans les dépenses hors budget prévisionnel', p3.horsBudget), p3.fondsTravaux.length ? ech('Des cotisations au fonds de travaux', p3.fondsTravaux) : []) });
    const a = res.alur;
    if (res.type === 'pre' && Object.values(a).some((x) => typeof x === 'number')) {
      B.push({ type: 'sousTitre', texte: 'État global des impayés' });
      B.push({ type: 'tableau', lignes: [
        ligne('Impayés de charges au sein du syndicat', a.impayesSyndicat),
        ligne('Dettes du syndicat vis-à-vis des fournisseurs', a.dettesFournisseurs),
      ] });
      B.push({ type: 'sousTitre', texte: 'Existence d\'un fonds de travaux' });
      B.push({ type: 'tableau', lignes: [
        ligne('Montant de la part dudit fonds rattaché au lot principal cédé', a.fondsPart),
        ligne('Montant de la dernière cotisation versée par le propriétaire cédant au titre de son lot', a.fondsCotisation),
      ] });
    }
    return B;
  }
  // Texte brut (copie sans mise en forme) : colonnes séparées par une tabulation.
  const texte = (bs) => '« ' + bs.map((b) => {
    if (b.type === 'partie') return b.rang[0] + b.rang[1] + ' Partie : ' + b.texte + ' :';
    if (b.type === 'tableau') return b.lignes.map((l) => l.libelle + '\t' + l.montant).join('\n');
    if (b.type === 'grille') return b.entete.concat(b.lignes).map((l) => l.join('\t')).join('\n');
    return b.texte || '';
  }).join('\n') + ' »';

  return { texteDesItems, lire, blocs, texte, euros, nombre, montantDeLigne, partieDe };
});
