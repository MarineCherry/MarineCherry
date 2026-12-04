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
      ['honoraires', /honoraires/],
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
    if (/modalites de remboursement|^les avances sont,? conformement a l.article 45/.test(s)) return 'modalites';
    if (/^\s*4\s*\S{0,4}\s*partie\b|informations diverses/.test(s) && s.length < 80) return 'alur';
    if (/annexe a la|quote.?part pour les lots|quote.?part de charges/.test(s)) return 'annexe';
    if (/etat global des impayes|impayes de charges au sein|existence d.un fonds de travaux/.test(s)) return 'alur';
    return null;
  }
  // Fin de la partie financière : renseignements complémentaires, certificat de l'article 20, procédures.
  const RE_FIN = /renseignements complementaires|situation financiere du cedant\s*:?\s*certificat|vie de la copropriete|^b\/\s*procedures en cours/;

  function lire(texte, opts) {
    let lignes = String(texte || '').replace(/\r/g, '').split('\n').map(net).filter(Boolean);
    // En-têtes et pieds de page répétés sur chaque page (immeuble, cédant, références de la demande) : retirés.
    const compte = new Map();
    lignes.forEach((l) => { const k = sa(l); compte.set(k, (compte.get(k) || 0) + 1); });
    const pages = lignes.filter((l) => /\bpage\s*\d+\b/i.test(l)).length;
    if (pages >= 3) lignes = lignes.filter((l) => compte.get(sa(l)) < 3 || /date d.exig|montant|^total|^sous/i.test(l));
    lignes = lignes.filter((l) => !/^\d{2}\/\d{2}\/\d{4}\s+page\s*\d+$/i.test(l) && !/^\(n\)(?:\s*\(n\))*$/i.test(l) && !/^n = emplacements/i.test(l));
    const T = sa(lignes.join('\n'));
    const res = {
      type: /pre\s*-?\s*etat\s*date|informations financieres|l\s*\.?\s*721\s*-\s*2/.test(T) && !/\b(?:a\))?\s*etat date \(article 5/.test(T) ? 'pre' : 'etat',
      titres: {}, p1: {}, p2: {}, modalites: {}, p3: { budget: [], horsBudget: [], fondsTravaux: [] }, annexe: [], alur: {},
      ocr: !!(opts && opts.ocr), provisionsSpeciales: /avances nommees provisions/.test(T), dateMutation: '', lots: '', syndic: '', immeuble: '', avertissements: [],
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
        if (/^total\b|^[a-c]\s*\//.test(s)) echActif = false;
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
      // Case cochée de la solution de remboursement (« Solution 2 ❑ » : case vide).
      const solu = /^solution\s*(\d)\s*(.*)$/i.exec(l);
      if (solu && partie === 'modalites') { res.modalites.cases = res.modalites.cases || {}; res.modalites.cases[solu[1]] = /[❑☐□]/.test(solu[2]) ? 'vide' : /\S/.test(solu[2].replace(/\(\d\)/g, '')) ? 'cochee' : '?'; }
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
    res.lignes = lignes;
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
      if (pleines.length === 1 && res.ocr) {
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
    const cases = m.cases || {};
    // Une case vide et l'autre non : c'est l'autre qui est cochée (la coche n'est pas toujours lisible dans le PDF).
    if (cases['2'] === 'vide' && cases['1'] && cases['1'] !== 'vide') cases['1'] = 'cochee';
    if (cases['1'] === 'vide' && cases['2'] && cases['2'] !== 'vide') cases['2'] = 'cochee';
    m.solution = cases['2'] === 'cochee' && cases['1'] !== 'cochee' ? 2 : cases['1'] === 'cochee' ? 1 : typeof m.solution2 === 'number' && v(m.solution2) > 0 && !(v(m.solution1) > 0) ? 2 : 1;
    const avances = arrondi(v(p1.avances) + v(p2.a1) + v(p2.a2) + v(p2.a3));
    if (v(m.solution1) > 0 && v(m.solution2) > 0 && !Object.values(cases).includes('cochee')) res.avertissements.push('Les deux solutions de remboursement des avances portent un montant : vérifiez celle que le syndic a cochée (solution 1 retenue par défaut).');
    const declare = m.solution === 2 ? m.solution2 : m.solution1;
    if (typeof declare === 'number' && Math.abs(declare - avances) > 0.009 && avances > 0) res.avertissements.push('Modalités de remboursement : ' + euros(declare) + ' indiqués par le syndic, ' + euros(avances) + ' d\'avances en 1ère et 2ème parties.');
    m.montant = typeof declare === 'number' ? declare : avances;
    if (!Object.values(res.p1).some((x) => typeof x === 'number')) res.avertissements.push('1ère partie non lue : vérifiez que le document est bien un état daté.');
  }

  /* ---------- Mise en forme selon la trame ---------- */
  // Accents perdus dans les intitulés écrits en capitales sans accents.
  const ACCENTS = { etre: 'être', debiteur: 'débiteur', egard: 'égard', coproprietaire: 'copropriétaire', coproprietaires: 'copropriétaires', cedant: 'cédant', acquereur: 'acquéreur', proprietaire: 'propriétaire', dues: 'dues', dûes: 'dues', dües: 'dues', previsionnel: 'prévisionnel', interesse: 'intéressé', modalites: 'modalités', crediteur: 'créditeur', anterieur: 'antérieur', percues: 'perçues', depenses: 'dépenses', reserve: 'réserve', impayes: 'impayés', copropriete: 'copropriété', generale: 'générale', decret: 'décret', exigibilite: 'exigibilité', reglement: 'règlement', perçues: 'perçues' };
  const casPhrase = (t) => {
    let s = net(t).toLowerCase().replace(/’/g, '\'').replace(/\s*:\s*$/, '');
    s = s.replace(/[a-zàâäéèêëîïôöùûüç]+/g, (w) => ACCENTS[w] || w).replace(/\ba (l'|la |le |les |des tiers)/g, 'à $1');
    // Références de textes : « (D. art. 5. 2° a) », « L. art. 18 ».
    s = s.replace(/\b([dl])\.\s?(art)/g, (m, a, b) => a.toUpperCase() + '. ' + b).replace(/\b(\d)\s+partie\b/g, (m, n) => n + (n === '1' ? 'ère' : 'ème') + ' partie');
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

  /*
   * Transcription fidèle : le document du syndic recopié dans son ordre et avec ses intitulés
   * (titres de parties, rubriques numérotées, sous-lignes, phrases), nettoyé des pointillés et des
   * parasites de lecture, présenté selon la trame (titres soulignés, tableaux sans bordure, montants à droite).
   * Les échéances et le tableau des quotes-parts reprennent les valeurs relevées par la lecture structurée.
   */
  const MAJ = (t) => { const l = String(t).replace(/[^A-Za-zÀ-ÿ]/g, ''); return l.length >= 4 && l.replace(/[^A-ZÀ-Ý]/g, '').length / l.length > 0.75; };
  const BRUIT = [
    /^\d{1,2}$/, /^-?\s*[ivx]+\s*[-–]?$/i, /^partie financiere$/, /^[a-b]\)\s*(?:pre\s*-?\s*)?etat date/, /^(?:ere|eme|e)$/,
    /^version \d/, /^\(1\)\s*cocher/, /^page \d/, /^mutation de lots de copropriete/, /^informations$/,
    /^si oui/, /^\(\d\)$/, /^important a completer par le syndic/, /^au titre du\b.*\bau titre des\b/, /^budget previsionnel\b.*\bdepenses hors budget/, /^quote.?part appelee/,
  ];
  // Début d'une nouvelle ligne logique (sinon la ligne lue continue la précédente).
  const RE_DEBUT = /^(?:\d+(?:\.\d+)*\s*[-.)–]|\d+\s*[-–]\s|[-–•]\s|[A-C]\s?\d\s*[-–]\s|[A-C]\s*\/|total\b|sous\s*-?\s*total|date d.exig|solution\s*\d|l.acqu[ée]reur|les avances|dans ce cas|le syndic devra|\(en cas|existence d|montant\b|etat global)/i;
  // Suite d'une rubrique sur la ligne suivante (minuscule, « 5°, 6° … », parenthèse, « A-3) soit … »).
  const RE_SUITE = /^(?:[a-zàâäéèêëîïôöùûüç(]|\d°|[A-C]\s?-\s?\d\))/;
  function nettoyer(t) {
    let l = String(t).replace(/[|❑□■☐✓✔]/g, ' ').replace(/\]\s*$/, '');
    // Pointillés (ou traits) jusqu'au montant ou à la fin de la ligne.
    l = l.replace(/\s*(?:[.…·_]{3,}|[-—–_<>=~]{3,}|[.…]\s?[.…]\s?[.…])[\s\S]*?(?=\s-?\d{1,3}(?:[  .]\d{3})*[,.]\d{2}\s*$|$)/, ' ');
    // Parasites de lecture d'un scan : longues suites de lettres sans espace, « eeeee », « mmeeme ».
    l = l.replace(RE_MONTANT, ' ').trimEnd();
    l = l.replace(/(?:\s|[—–-]+)_?[a-z]{22,}.*$/, ' ').replace(/\s*[—–]{2,}\s*$/, ' ').replace(/\s[_<>-]*[cemnor]{4,}(?:\s+[cemnor]+)*\s*$/, ' ');
    l = l.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
    return net(l.replace(RE_MONTANT, ' ')).replace(/[\s:,-]+$/, (m) => (/:/.test(m) ? ' :' : ''));
  }
  const majApresLettre = (t) => t.replace(/^([A-C]\s*\/\s*)([a-zàâéèêç])/, (m, a, b) => a.replace(/\s+/g, '') + ' ' + b.toUpperCase()).replace(/^([a-c])\s*\//, (m, a) => a.toUpperCase() + '/');
  /*
   * Libellés du formulaire réglementaire (CSN / FNAIM), pour corriger la lecture d'un scan : un libellé lu
   * approximativement (« PrÉVISIONNE] », « @finÉA ») est remplacé par le texte exact du formulaire le plus proche.
   */
  const FORMULAIRE = [
    '1 - des provisions exigibles', '- Dans le budget prévisionnel (D. art. 5. 1° a)', '- Dans les dépenses non comprises dans le budget prévisionnel (D. art. 5. 1° b)',
    '2 - des charges impayées sur les exercices antérieurs (D. art 5. 1° c)', '3 - des sommes devenues exigibles du fait de la vente',
    '- mentionnées à l\'article 33 de la loi (D. art. 5. 1° d)', '4 - des avances exigibles (D. art. 5. 1° e)',
    '4.1. avance constituant la réserve (D. art. 35. 1°)', '4.2. avances, cotisations et provisions (D. art. 35. 4°, 5°, 6° et 7°)',
    '4.3. avances représentant un emprunt (D. art. 45-1 alinéa 4)', '5 - des cotisations annuelles au fonds de travaux (L. art 14-2 II)',
    '6 - des autres sommes exigibles du fait de la vente', '- prêt (quote-part du vendeur devenue exigible)', '- autres causes telles que condamnations',
    '7 - des honoraires du syndic afférents aux prestations demandées par le notaire pour l\'établissement du présent document',
    'd\'emprunts par certains copropriétaires dont la gestion est assurée par le syndic',
    'A/ Au syndicat, au titre', 'B/ À des tiers, au titre', 'Au titre', 'A/ Des avances perçues (D. art. 5. 2° a)',
    'B/ Des provisions sur budget prévisionnel (D. art. 5. 2° b)', 'C/ Du solde créditeur sur l\'exercice antérieur', 'Au syndicat au titre',
    'A1 - avances constituant la réserve (D. art. 35. 1°)', 'A2 - avances, cotisations et provisions (D. art. 35. 4°, 5°, 6° et 7°)', 'A3 - avances (D. art. 45-1 alinéa 4)',
    '- provisions encaissées pour les périodes postérieures à la période en cours et rendues exigibles en raison de la déchéance du terme prévue par l\'article 19-2 de la loi du 10 juillet 1965, à l\'égard du copropriétaire cédant',
    '- Solde créditeur de l\'exercice antérieur approuvé par l\'assemblée générale non imputé sur le compte du vendeur',
    '1 - de la reconstitution des avances (D. art. 5. 3° a)', '- avances constituant la réserve (D. art. 35. 1°)', '- avances, cotisations et provisions (D. art. 35. 4°, 5°, 6° et 7°)',
    '- avances (D. art. 45-1 alinéa 4)', '2 - des provisions non encore exigibles', '- dans le budget prévisionnel (D. art. 5. 3° b)', '- dans les dépenses hors budget prévisionnel (D. art. 5. 3° c)',
    '(En cas de travaux votés, le tableau de la rubrique A6 en deuxième partie devra être impérativement complété)',
    'Les avances sont, conformément à l\'article 45-1 du Décret du 17 mars 1967 modifié, remboursables. En conséquence, le syndic devra préciser les modalités à retenir par les parties au terme de l\'acte. La solution retenue par le syndic est la suivante :',
    'L\'acquéreur rembourse directement le vendeur des avances portées à la première partie (sous 4-1, 4-2 et 4-3) et à la seconde partie (sous A-1, A-2, A-3) soit globalement la somme de',
    'L\'acquéreur verse entre les mains du syndic le montant desdites avances représentant globalement la somme de',
  ];
  const trigrammes = (t) => { const x = ' ' + sa(t).replace(/[^a-z0-9]+/g, ' ').trim() + ' '; const g = new Map(); for (let i = 0; i < x.length - 2; i++) { const k = x.slice(i, i + 3); g.set(k, (g.get(k) || 0) + 1); } return g; };
  const GRAM = FORMULAIRE.map((f) => ({ f, g: trigrammes(f) }));
  function corrigerOcr(lib) {
    const g = trigrammes(lib);
    let best = null, bs = 0;
    GRAM.forEach((x) => {
      let inter = 0, na = 0, nb = 0;
      g.forEach((v, k) => { na += v; inter += Math.min(v, x.g.get(k) || 0); });
      x.g.forEach((v) => { nb += v; });
      const d = (2 * inter) / (na + nb || 1);
      if (d > bs) { bs = d; best = x.f; }
    });
    return bs >= 0.72 ? best : lib;
  }
  function transcrire(res, opts) {
    const ocr = !!(opts && opts.ocr);
    const L = res.lignes || [];
    const debut = L.findIndex((l) => partieDe(l) === 'p1');
    if (debut < 0) return [];
    // Lignes logiques : une rubrique sur plusieurs lignes est réunie ; le montant est celui qui la termine.
    const log = [];
    for (let i = debut; i < L.length; i++) {
      const brut = L[i], s = sa(brut);
      if (RE_FIN.test(s) || (res.type === 'etat' && /^annexe a la/.test(s)) || /^b\s*\/\s*procedures|autres renseignements susceptibles|renseignements sur la copropriete/.test(s)) break;
      if (BRUIT.some((re) => re.test(s))) continue;
      const m = montantDeLigne(brut.replace(/\d{2}\/\d{2}\/\d{4}/g, ' '));
      const precedent = log[log.length - 1];
      // Phrase de remboursement des avances : continue jusqu'à la somme.
      const phraseAvances = precedent && /^l.acqu[ée]reur/i.test(net(precedent.texte)) && precedent.montant === null && !/^(?:dans ce cas|solution|le syndic|l.acqu[ée]reur|\(\d\))/i.test(net(brut));
      // Titre en capitales sur deux lignes (« B/ AU SYNDICAT, AU TITRE DES HONORAIRES DE » + « MUTATION : »).
      const titreSuite = precedent && MAJ(precedent.texte) && MAJ(brut) && !/:\s*$/.test(nettoyer(precedent.texte)) && !partieDe(brut) && !partieDe(precedent.texte) && !RE_DEBUT.test(net(brut)) && net(brut).length < 60 && /^[A-C]\s*\//.test(net(precedent.texte));
      const suite = titreSuite || phraseAvances || (precedent && !MAJ(precedent.texte) && RE_SUITE.test(net(brut)) && !RE_DEBUT.test(net(brut)) && !/:\s*$/.test(precedent.texte));
      const nouvelle = !suite && (!precedent || partieDe(brut) || MAJ(brut) || RE_DEBUT.test(net(brut)) || precedent.montant !== null || MAJ(precedent.texte) || /:\s*$/.test(precedent.texte));
      if (nouvelle) log.push({ texte: brut, montant: m, brut: [brut] });
      else { precedent.texte += ' ' + brut; precedent.brut.push(brut); if (m !== null) precedent.montant = m; }
    }
    const B = [];
    let table = null, partie = null, sousEch = null, echFait = {}, annexeFaite = false;
    const ajouterLigne = (libelle, montant, opts) => {
      if (!table) { table = { type: 'tableau', lignes: [] }; B.push(table); }
      if (ocr && !(opts && opts.montantTexte) && !/^date d.exig/i.test(libelle)) libelle = corrigerOcr(libelle);
      table.lignes.push(Object.assign({ libelle, montant: montant === null || montant === undefined ? '' : euros(montant), partie }, opts || {}));
    };
    const fin = () => { table = null; };
    const echeances = (k) => {
      if (echFait[k]) return;
      echFait[k] = true;
      (res.p3[k] || []).forEach((e) => ajouterLigne('Date d\'exigibilité : ' + (e.date || 'à vérifier') + (/[A-Za-zÀ-ÿ]{3,}/.test(e.libelle || '') ? ' (' + e.libelle.replace(/[|_<>—]+/g, ' ').replace(/\s+/g, ' ').trim() + ')' : ''), null, { montantTexte: 'Montant : ' + (e.montant === null ? 'à vérifier' : euros(e.montant)) }));
    };
    const solution = res.modalites.solution;
    let solutionCourante = 0;
    for (let k = 0; k < log.length; k++) {
      const x = log[k], s = sa(x.texte);
      const np = partieDe(x.texte);
      if (np && /^p[123]$/.test(np)) {
        fin(); partie = np;
        // Intitulé : les lignes en capitales qui suivent.
        let tit = nettoyer(x.texte.replace(/^.*?partie\s*:?\s*/i, ''));
        while (k + 1 < log.length && MAJ(log[k + 1].texte) && !/^(?:a|b|c)\s*\/|^au (?:syndicat|titre)|^a des tiers/i.test(net(log[k + 1].texte)) && log[k + 1].montant === null) tit += ' ' + nettoyer(log[++k].texte);
        B.push({ type: 'partie', rang: RANG[np], texte: casPhrase(tit || TITRES[np]).replace(/\bd[ûü]es\b/i, 'dues') });
        continue;
      }
      if (np === 'modalites') {
        fin(); partie = 'modalites';
        // Titre « AVANCES – MODALITÉS DE REMBOURSEMENT », ou directement la phrase « Les avances sont… » (sans titre chez certains syndics).
        if (MAJ(x.texte)) B.push({ type: 'sousTitre', texte: casPhrase(nettoyer(x.texte)) + ' :' });
        else B.push({ type: 'p', texte: ocr ? corrigerOcr(nettoyer(x.texte)) : nettoyer(x.texte) });
        continue;
      }
      if (np === 'alur' && /partie/.test(s)) {
        fin(); partie = 'alur';
        let tit = nettoyer(x.texte.replace(/^.*?partie\s*:?\s*/i, ''));
        while (k + 1 < log.length && MAJ(log[k + 1].texte) && log[k + 1].montant === null && !tit) tit = nettoyer(log[++k].texte);
        B.push({ type: 'partie', rang: ['4', 'ème'], texte: casPhrase(tit || 'Informations diverses') });
        continue;
      }
      if (np === 'annexe' || partie === 'annexe') {
        partie = 'annexe';
        if (/^annexe/.test(s) || /quote.?part pour les lots|quote.?part de charges/.test(s)) { fin(); B.push({ type: 'sousTitre', texte: casPhrase(nettoyer(x.texte)) + ' :' }); continue; }
        if (/exercice/.test(s)) {
          if (!annexeFaite && res.annexe.length) { fin(); annexeFaite = true; B.push({ type: 'grille', entete: [['', 'Au titre du budget prévisionnel', 'Au titre des dépenses hors budget'], ['', 'Quote-part appelée', 'Quote-part réelle', 'Quote-part appelée', 'Quote-part réelle']], lignes: res.annexe.map((a) => ['Exercice (' + a.exercice + ')'].concat(a.valeurs.slice(0, 4).map(euros))) }); }
          continue;
        }
      }
      // Avances : seule la solution retenue par le syndic est relatée.
      if (partie === 'modalites') {
        const sol = /^solution\s*(\d)/.exec(s);
        if (sol) { solutionCourante = +sol[1]; continue; }
        if (/rembourse directement le vendeur/.test(s)) solutionCourante = 1;
        else if (/verse entre les mains du syndic/.test(s)) solutionCourante = 2;
        if (solutionCourante && solutionCourante !== solution) continue;
        if (/^dans ce cas|^le syndic devra alors/.test(s)) continue;
        if (solutionCourante === solution) { ajouterLigne(nettoyer(x.texte), res.modalites.montant); solutionCourante = -1; continue; }
        if (solutionCourante === -1) continue;
        fin(); B.push({ type: 'p', texte: ocr ? corrigerOcr(nettoyer(x.texte)) : nettoyer(x.texte) });
        continue;
      }
      // Échéances : valeurs relevées (lecture par lignes ou par colonnes).
      if (partie === 'p3') {
        if (/dans le budget previsionnel/.test(s)) { sousEch = 'budget'; ajouterLigne(nettoyer(x.texte), null, { sousTitre: true }); continue; }
        if (/hors budget/.test(s)) { sousEch = 'horsBudget'; ajouterLigne(nettoyer(x.texte), null, { sousTitre: true }); continue; }
        if (/date d.exig|^\d{2}\/\d{2}\/\d{4}|^montant\b/.test(s)) { if (sousEch) echeances(sousEch); continue; }
        if (/^\(en cas de travaux/.test(s)) { ajouterLigne(nettoyer(x.texte), null); continue; }
      }
      if (partie === 'alur' && /^(?:existence d.(?:un|une) (?:impaye|dette)|oui|non)\b/.test(s) && x.montant === null) continue;
      let lib = nettoyer(x.texte);
      if (partie === 'alur') lib = lib.replace(/\s+(?:oui|non)(?:\s+(?:oui|non))?\s*$/i, '');
      if (!lib && x.montant === null) continue;
      // Titre de rubrique (A/, B/, AU SYNDICAT…) : souligné ; avec un montant, ligne du tableau en gras.
      if ((MAJ(x.texte) || /^[a-c]\s*\//.test(s)) && !/^total|^sous\s*-?\s*total/.test(s)) {
        if (x.montant !== null) { ajouterLigne(majApresLettre(casPhrase(lib)), x.montant, { gras: true }); continue; }
        fin(); B.push({ type: 'sousTitre', texte: majApresLettre(casPhrase(ocr ? corrigerOcr(lib) : lib)) + (/:\s*$/.test(lib) ? ' :' : '') });
        continue;
      }
      if (/^sous\s*-?\s*total/.test(s) && x.montant === null) { ajouterLigne('SOUS-TOTAL', null); continue; }
      ajouterLigne(/^total|^sous\s*-?\s*total/.test(s) ? lib.toUpperCase().replace(/^SOUS\s*-\s*TOTAL/, 'SOUS-TOTAL') : lib, x.montant, /^total/.test(s) ? { gras: true } : undefined);
    }
    // Totaux recalculés : le total relaté est celui du calcul quand le syndic s'est trompé.
    B.forEach((b) => (b.lignes || []).forEach((l) => {
      if (/^total\b/i.test(l.libelle) && l.partie === 'p1' && res.p1.totalCalcule !== undefined && res.p1.total !== undefined) l.montant = euros(res.p1.totalCalcule);
      if (/^total\b/i.test(l.libelle) && l.partie === 'p2' && res.p2.totalCalcule !== undefined && res.p2.total !== undefined) l.montant = euros(res.p2.totalCalcule);
      delete l.partie;
    }));
    B.forEach((b) => (b.lignes || []).forEach((l) => { if (l.montantTexte) { l.montant = l.montantTexte; delete l.montantTexte; } }));
    return B.filter((b) => b.type !== 'tableau' || b.lignes.length);
  }

  return { transcrire, texteDesItems, lire, blocs, texte, euros, nombre, montantDeLigne, partieDe };
});
