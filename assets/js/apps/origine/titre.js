/*
 * Lecture d'un titre de propriété (texte de l'acte, lu directement ou par reconnaissance de caractères) :
 *  - l'acte lui-même (date, notaire, publication, vendeurs, acquéreurs, prix) ;
 *  - le paragraphe « ORIGINE DE PROPRIÉTÉ » (et « ORIGINE ANTÉRIEURE ») découpé en origines successives.
 * Rapprochement avec les origines déjà présentes (état hypothécaire, saisie) : même publication, ou même date d'acte.
 * Fonctions pures, testables sous Node.
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else {
    root.Atelier = root.Atelier || {};
    root.Atelier.titrePropriete = mod;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const net = (t) => String(t || '').replace(/[\s  ]+/g, ' ').trim();
  const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  const RE_DATE = '(\\d{1,2})\\s*(?:er|°)?\\s+(' + MOIS.join('|') + '|f[ée]vrier|ao[ûu]t|d[ée]cembre)\\s+(\\d{3,4})';

  // « 21 Mars 1961 », « 1 er Juin 1983 », « 15/05/1998 » → « 1961-03-21 ».
  function dateIso(t) {
    const s = sansAccent(net(t)).toLowerCase().replace(/(\d)\s+er\b/, '$1er');
    let m = new RegExp(RE_DATE, 'i').exec(s);
    if (m) {
      const mois = MOIS.indexOf(sansAccent(m[2]).toLowerCase()) + 1;
      let an = m[3];
      if (an.length === 3) an = an.slice(0, 2) === '19' ? an : '1' + an; // « 180 » mal lu → laissé à vérifier
      // Année plausible seulement (une lecture « 1180 » ou « 180 » est laissée à compléter).
      return an.length === 4 && +an >= 1800 && +an <= 2100 && mois ? an + '-' + String(mois).padStart(2, '0') + '-' + m[1].padStart(2, '0') : '';
    }
    m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
    return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
  }

  /* ---------- Nombres et dates en lettres (« L'AN DEUX MILLE DIX-HUIT, LE SIX JUILLET ») ---------- */
  const U = { zero: 0, un: 1, une: 1, premier: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, cents: 100, mille: 1000, mil: 1000 };
  function enChiffres(t) {
    const mots = sansAccent(t).toLowerCase().replace(/-/g, ' ').replace(/\bet\b/g, ' ').split(/\s+/).filter(Boolean);
    let total = 0, cur = 0, ok = false;
    for (const w of mots) {
      if (!(w in U)) return ok ? total + cur : null;
      ok = true;
      const v = U[w];
      if (v === 1000) { total += (cur || 1) * 1000; cur = 0; } else if (v === 100) cur = (cur || 1) * 100;
      else if (v === 20 && cur % 100 === 4) cur += 76; // quatre-vingt
      else cur += v;
    }
    return ok ? total + cur : null;
  }
  function dateEnLettres(t) {
    const s = sansAccent(net(t)).toLowerCase();
    const m = new RegExp("l.an\\s+([a-z -]+?)\\s*,?\\s*le\\s+([a-z -]+?)\\s+(" + MOIS.join('|') + ')').exec(s);
    if (!m) return '';
    const an = enChiffres(m[1]), jour = enChiffres(m[2]);
    return an && jour ? an + '-' + String(MOIS.indexOf(m[3]) + 1).padStart(2, '0') + '-' + String(jour).padStart(2, '0') : '';
  }

  /* ---------- Personnes ---------- */
  // « Monsieur Robert HILD », « Madame Eliane France Marie Thérèse HILD », « Mademoiselle Edith Carmen SALERNO ».
  const RE_PERSONNE = /\b(Monsieur|Madame|Mademoiselle|M\.|Mme)\s+((?:[A-ZÉÈÀÂÎÔÇ][a-zéèëêïîôûüàâç'-]+\s+){0,5})([A-ZÉÈÀÂÎÔÇ][A-ZÉÈÀÂÎÔÇ'\-]+(?:\s+[A-ZÉÈÀÂÎÔÇ][A-ZÉÈÀÂÎÔÇ'\-]+)?)\b/g;
  function personnes(t) {
    const out = [];
    const s = String(t || '');
    let m;
    RE_PERSONNE.lastIndex = 0;
    while ((m = RE_PERSONNE.exec(s))) {
      const nom = m[3].replace(/\s+(ET|EPOUSE|ÉPOUSE|NEE|NÉE)$/i, '');
      if (/^(LE|LA|DE|DES|DU)$/.test(nom)) continue;
      let suite = s.slice(m.index + m[0].length, m.index + m[0].length + 220);
      // Arrêt à la personne suivante (mais pas au conjoint cité : « veuf de Madame … », « épouse de Monsieur … »).
      const reSuiv = /\b(?:Monsieur|Madame|Mademoiselle)\b/g;
      let k;
      while ((k = reSuiv.exec(suite))) {
        if (!/(?:veu(?:f|ve)|[ée]poux|[ée]pouse|mari[ée]e?)\s+(?:de|avec)\s*$/i.test(suite.slice(Math.max(0, k.index - 16), k.index))) { suite = suite.slice(0, k.index); break; }
      }
      const nais = new RegExp('n[ée]e?\\s+[àa]\\s+([^,]{2,60}?)\\s*,?\\s+le\\s+' + RE_DATE, 'i').exec(sansAccent(suite));
      const deces = new RegExp('d[ée]c[ée]d[ée]e?\\s+[àa]\\s+([^,]{2,60}?)\\s*,?\\s+le\\s+' + RE_DATE, 'i').exec(sansAccent(suite));
      out.push({
        civilite: /^(Monsieur|M\.)$/.test(m[1]) ? 'M' : 'Mme',
        prenoms: net(m[2]), nom: nom.trim(),
        naissanceDate: nais ? dateIso(nais[0].slice(nais[0].search(/\d/))) : '',
        naissanceLieu: nais ? net(suite.slice(nais.index).match(/[àa]\s+([^,]+?)\s*,?\s+le\s/i)?.[1] || '') : '',
        decesDate: deces ? dateIso(deces[0].slice(deces[0].search(/\d/))) : '',
        index: m.index,
      });
    }
    // Couple : « Monsieur est né à … le … », « Madame est née à … le … ».
    const reCouple = new RegExp('\\b(Monsieur|Madame)\\s+est\\s+n[ée]e?\\s+[àa]\\s+([^\\n]{2,60}?)\\s*,?\\s+le\\s+' + RE_DATE, 'gi');
    while ((m = reCouple.exec(sansAccent(s)))) {
      const civ = /^Monsieur$/i.test(m[1]) ? 'M' : 'Mme';
      const p = out.find((x) => x.civilite === civ && !x.naissanceDate && x.index < m.index);
      if (p) { p.naissanceDate = dateIso(m[0].slice(m[0].search(new RegExp(RE_DATE, 'i')))); p.naissanceLieu = net(s.slice(m.index).match(/[àa]\s+(.+?)\s*,?\s+le\s/i)?.[1] || ''); }
    }
    // « Monsieur HILD » sans prénom, déjà nommé avec ses prénoms : écarté.
    return out.filter((p) => p.prenoms || !out.some((q) => q !== p && q.prenoms && q.nom === p.nom && q.civilite === p.civilite));
  }
  const clePersonne = (p) => sansAccent(p.nom).toUpperCase().replace(/[^A-Z]/g, '') + '|' + sansAccent((p.prenoms || '').split(/\s+/)[0]).toUpperCase();

  /* ---------- Éléments d'une origine ---------- */
  function notaireEtDate(t) {
    const s = net(t);
    const m = new RegExp('(?:re[çc]u|dress[ée]e?)\\s+par\\s+(?:Ma[îi]tre|Me)\\s+([^,]+?)\\s*,\\s*[Nn]otaire\\s+(?:associ[ée]\\s+)?(?:[àa]|de)\\s+([A-ZÉÈ\'’ -]+?)(?:\\s*\\([^)]*\\))?\\s*,?\\s*(?:en date du|le)\\s+' + RE_DATE, 'i').exec(sansAccent(s));
    if (m) {
      const brut = s.slice(m.index, m.index + m[0].length + 5);
      const nom = /(?:Ma[îi]tre|Me)\s+([^,]+?)\s*,/.exec(brut);
      return { notaire: { nom: net(nom ? nom[1] : m[1]), ville: net(m[2]) }, date: dateIso(m[0].slice(m[0].search(new RegExp(RE_DATE, 'i')))) };
    }
    const m2 = new RegExp('(?:Ma[îi]tre|Me)\\s+([A-ZÉ][^,]{2,50}?)\\s+le\\s+' + RE_DATE, 'i').exec(sansAccent(s));
    if (m2) return { notaire: { nom: net(s.slice(m2.index).match(/(?:Ma[îi]tre|Me)\s+(.+?)\s+le\s/i)?.[1] || ''), ville: '' }, date: dateIso(m2[0].slice(m2[0].search(/\d/))) };
    // Date illisible : le notaire seul (« dressée par Maître Anne Marie TRIAT le … »).
    const m3 = /(?:re[çc]u|dress[ée]e?)\s+par\s+(?:Ma[îi]tre|Me)\s+([A-ZÉ][A-Za-zéèëï' -]{2,50}?)\s*(?:,|\sle\b)/.exec(s);
    return { notaire: { nom: m3 ? net(m3[1]) : '', ville: '' }, date: '' };
  }
  function publication(t) {
    const s = sansAccent(net(t));
    const m = new RegExp("publi[ée]e?\\s+(?:au|a la)\\s+(?:bureau des hypotheques|service de la publicite fonciere|conservation des hypotheques)\\s+(?:de|d')\\s*'?\\s*([A-Z][A-Za-z' -]+?)\\s*,?\\s+le\\s+" + RE_DATE + "\\s*,?\\s*vol(?:ume)?\\.?\\s*([0-9]{4}\\s*[A-Z]?|[0-9]+)\\s*,?\\s*(?:numero|n°|no)\\s*(\\d+)", 'i').exec(s.replace(/(\d)\s+er\b/g, '$1er'));
    if (!m) return { service: '', date: '', volume: '', numero: '' };
    return { service: m[1].trim().toUpperCase(), date: dateIso(m[0].slice(m[0].search(new RegExp(RE_DATE, 'i')))), volume: m[5].replace(/\s+/g, ''), numero: m[6] };
  }
  function prix(t) {
    const s = net(t);
    const m = /prix(?:\s+principal)?\s+de\s+([^()]{0,80}?)\(?\s*([\d][\d .]*(?:,\d{2})?)\s*(F(?:RS|rancs)?|FRANCS|francs|EUR|€|euros?)\b/i.exec(s);
    if (!m) return null;
    const v = parseFloat(m[2].replace(/[ .]/g, '').replace(',', '.'));
    return isFinite(v) ? { montant: v, devise: /^F/i.test(m[3]) ? 'FRF' : 'EUR' } : null;
  }
  function typeOrigine(t) {
    const s = sansAccent(t).toLowerCase();
    if (/donation[- ]partage/.test(s)) return 'donation-partage-conjonctive';
    if (/succession|recueilli|attestation (?:immobiliere|de propriete)|heritier/.test(s)) return 'succession';
    if (/donation/.test(s)) return 'donation';
    if (/\bpartage\b/.test(s)) return 'partage';
    if (/echange/.test(s)) return 'echange';
    if (/adjudication/.test(s)) return 'adjudication';
    if (/apport/.test(s)) return 'apport';
    return 'vente';
  }

  // Une origine : qui a acquis, de qui, comment, quand, publication.
  function lireOrigine(bloc, vendeursDuTitre) {
    const t = net(bloc);
    const type = typeOrigine(t);
    const nd = notaireEtDate(t);
    const pub = publication(t);
    const px = type === 'vente' || type === 'adjudication' ? prix(t) : null;
    const gens = personnes(t);
    const s = sansAccent(t);
    // Acquéreurs : « appartenait à … pour l'avoir », « acquisition que … en avait faite » ; sinon les vendeurs du titre.
    let acquereurs = [], cedants = [], defunt = null;
    const iPour = s.search(/pour l.avoir|par suite de/i);
    const iApp = s.search(/(?:appartenai(?:en)?t|appartien(?:nen)?t|dependait)\s+(?:[àa]|de)\b/i);
    const iAcq = s.search(/acquisition\s+qu[e']/i);
    if (/appartient aux vendeurs|appartient au vendeur/i.test(s)) acquereurs = (vendeursDuTitre || []).slice();
    else if (iApp >= 0) acquereurs = gens.filter((p) => p.index > iApp && (iPour < 0 || p.index < iPour));
    if (!acquereurs.length && iAcq >= 0) { const q = gens.find((p) => p.index > iAcq); if (q) acquereurs = [q]; }
    if (type === 'succession') {
      const iSucc = s.search(/succession\s+de/i);
      defunt = gens.find((p) => p.index > iSucc) || null;
      if (defunt) cedants = [defunt];
      const iHer = s.search(/laissant pour (?:lui|leur|la) succeder|pour seuls? heritiers?/i);
      if (!acquereurs.length && iHer >= 0) acquereurs = gens.filter((p) => p.index > iHer && p !== defunt);
    } else {
      // Cédants : les personnes nommées après la date de l'acte (« le 30 mai 1983, de : Monsieur … »), ou après « acquisition … de ».
      const iDate = s.search(new RegExp('(?:le|du)\\s+' + RE_DATE + '\\s*,?\\s*de\\b', 'i'));
      const iDe = iDate >= 0 ? iDate : s.search(/acquisition qu.ils? en (?:ont|a) faite.*?\bde\b/i);
      const deja = new Set(acquereurs.map(clePersonne));
      cedants = gens.filter((p) => p.index > iDe && iDe >= 0 && !deja.has(clePersonne(p)) && !/epoux de|epouse de|veuf de|veuve de/i.test(s.slice(Math.max(0, p.index - 14), p.index)));
    }
    // Sans doublons (une même personne citée plusieurs fois).
    const uniq = (l) => { const v = new Set(); return l.filter((p) => { const k = clePersonne(p); if (v.has(k)) return false; v.add(k); return true; }); };
    return {
      type, date: nd.date, notaire: nd.notaire, publication: pub, prix: px,
      acquereurs: uniq(acquereurs), cedants: uniq(cedants), defunt,
      texte: t,
    };
  }

  /* ---------- L'acte et son paragraphe d'origine ---------- */
  function sectionOrigine(texte) {
    const T = String(texte || '').replace(/\r/g, '');
    const debut = T.search(/^\s*ORIGINE DE PROPRI[ÉE]T[ÉE]\s*$/mi);
    if (debut < 0) return null;
    const reste = T.slice(debut);
    // Fin : prochain titre en capitales qui n'est pas « ORIGINE … ».
    const fin = reste.slice(25).search(/\n\s*(?!ORIGINE)[A-ZÉÈÀÂÎÔÇ][A-ZÉÈÀÂÎÔÇ ’'\-]{5,}\s*\n/);
    return fin >= 0 ? reste.slice(0, fin + 25) : reste;
  }
  function blocsOrigine(section) {
    const S = section.replace(/^\s*ORIGINE DE PROPRI[ÉE]T[ÉE]\s*/i, '').replace(/^=== .*$/gm, '').replace(/^\s*\d{1,3}\s*$/gm, '');
    const [immediate, anterieure] = S.split(/\n\s*ORIGINE (?:DE PROPRI[ÉE]T[ÉE] )?ANT[ÉE]RIEURE\s*\n/i);
    const blocs = [immediate];
    if (anterieure) {
      const parts = anterieure.split(/\n\s*(?=\d{1,2}\s*[°o]?\s*[\/)]\s)/);
      parts.forEach((p) => { if (net(p).length > 40) blocs.push(p.replace(/^\s*\d{1,2}\s*[°o]?\s*[\/)]\s*/, '').replace(/^Du chef[^\n]*\n/i, '')); });
    }
    return blocs.filter((b) => net(b).length > 40);
  }
  function lireTitre(texte) {
    // Petits défauts de lecture : « Marcel! » → « Marcel ».
    const T = String(texte || '').replace(/([A-Za-zéèëï])[!|](?=[\s,])/g, '$1');
    const res = { titre: null, origines: [], avertissements: [] };
    // L'acte lui-même.
    const debut = T.slice(0, 6000);
    const pubTitre = /Volume\s*:\s*(\d{4}\s*[A-Z])\s*N°\s*(\d+)/i.exec(debut);
    const pubDate = /(?:Publi[ée] par[^\n]*?le|enregistr[ée] le)\s*(\d{2}\/\d{2}\/\d{4})/i.exec(debut);
    const service = /service de la publicit[ée] fonci[èe]re de\s+([A-Z][A-Z' -]+)/i.exec(debut);
    const not = /Ma[îi]tre\s+([^,\n]+?),\s*Notaire[\s\S]{0,250}?(?:R[ée]sidence\s+(?:d['’]\s*|de\s+)|Notaire\s+[àa]\s+)([A-ZÉ][A-ZÉ' -]+)/i.exec(debut);
    const iVend = T.search(/^\s*VENDEURS?\s*$/m), iAcq = T.search(/^\s*ACQU[ÉE]REURS?\s*$/m);
    const vendeurs = iVend >= 0 && iAcq > iVend ? personnes(T.slice(iVend, iAcq)) : [];
    const finAcq = iAcq >= 0 ? T.slice(iAcq).search(/\n\s*(?:QUOTIT|PR[ÉE]SENCE|D[ÉE]CLARATIONS|TERMINOLOGIE|DESIGNATION|D[ÉE]SIGNATION)/i) : -1;
    const acquereurs = iAcq >= 0 ? personnes(T.slice(iAcq, iAcq + (finAcq > 0 ? finAcq : 1500))) : [];
    const pxTitre = /prix de vente[^.]{0,120}?([\d][\d .]*(?:,\d{2})?)\s*(?:EUR|€)/i.exec(T);
    res.titre = {
      type: 'vente', date: dateEnLettres(debut),
      notaire: not ? { nom: net(not[1]), ville: net(not[2]) } : { nom: '', ville: '' },
      publication: { service: service ? net(service[1]).toUpperCase() : '', date: pubDate ? dateIso(pubDate[1]) : '', volume: pubTitre ? pubTitre[1].replace(/\s/g, '') : '', numero: pubTitre ? pubTitre[2] : '' },
      prix: pxTitre ? { montant: parseFloat(pxTitre[1].replace(/[ .]/g, '').replace(',', '.')), devise: 'EUR' } : null,
      acquereurs: dedoublonner(acquereurs), cedants: dedoublonner(vendeurs),
    };
    const section = sectionOrigine(T);
    if (!section) { res.avertissements.push('Paragraphe « ORIGINE DE PROPRIÉTÉ » non trouvé dans le titre.'); return res; }
    res.origines = blocsOrigine(section).map((b) => lireOrigine(b, res.titre.cedants));
    res.origines.forEach((o, i) => {
      if (!o.date) res.avertissements.push('Origine ' + (i + 1) + ' : date de l\'acte non lue.');
      if (o.publication.date && !/^(1[89]|20)\d\d-/.test(o.publication.date)) res.avertissements.push('Origine ' + (i + 1) + ' : date de publication douteuse.');
    });
    return res;
  }
  function dedoublonner(l) { const v = new Set(); return l.filter((p) => { const k = clePersonne(p); if (v.has(k)) return false; v.add(k); return true; }); }

  /* ---------- Rapprochement avec les origines existantes ---------- */
  const cleVolume = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');
  function memeActe(a, b) {
    const pa = a.publication || {}, pb = b.publication || {};
    if (pa.numero && pb.numero && cleVolume(pa.volume) && cleVolume(pb.volume)) return cleVolume(pa.volume) === cleVolume(pb.volume) && String(+pa.numero) === String(+pb.numero);
    if (pa.date && pb.date && pa.date === pb.date && pa.numero && pb.numero) return String(+pa.numero) === String(+pb.numero);
    if (a.date && b.date && a.date === b.date) return true;
    return false;
  }

  /*
   * Intègre le titre lu au dossier { personnes, actes } sans doublon :
   *  - une origine déjà présente (même publication, ou même date d'acte) est complétée, pas recréée ;
   *  - une personne déjà présente (même nom et premier prénom, ou même nom et date de naissance) est reprise et complétée.
   * fabrique : { personne(o), acte(type, o) }. options.avecTitre : le titre lui-même devient une origine.
   * Renvoie { personnes, actes, rapport }.
   */
  function integrer(dossier, lu, fabrique, options) {
    const opt = options || {};
    const personnes = (dossier.personnes || []).slice();
    const actes = (dossier.actes || []).slice();
    const rapport = { completees: 0, ajoutees: 0, personnesCreees: 0, ecarts: [] };
    const cleNom = (n) => sansAccent(n).toUpperCase().replace(/[^A-Z]/g, '');
    const premier = (p) => sansAccent((p.prenoms || '').split(/\s+/)[0]).toUpperCase();
    function personne(src) {
      const candidats = personnes.filter((p) => !p.morale && cleNom(p.nom) === cleNom(src.nom));
      let p = candidats.find((x) => x.prenoms && premier(x) === premier(src))
        || candidats.find((x) => x.naissanceDate && src.naissanceDate && x.naissanceDate === src.naissanceDate)
        || (candidats.length === 1 && !candidats[0].prenoms ? candidats[0] : null);
      if (!p) {
        p = fabrique.personne({ civilite: src.civilite, prenoms: src.prenoms, nom: src.nom, naissanceDate: src.naissanceDate, naissanceLieu: src.naissanceLieu, importe: true });
        personnes.push(p);
        rapport.personnesCreees++;
      }
      ['prenoms', 'naissanceDate', 'naissanceLieu'].forEach((k) => { if (!p[k] && src[k]) p[k] = src[k]; });
      if (src.decesDate && !p.decesDate) Object.assign(p, { decede: true, decesDate: src.decesDate });
      return p.id;
    }
    const dateCle = (a) => a.date || (a.publication && a.publication.date) || '';
    const origines = (opt.avecTitre && lu.titre ? [Object.assign({ titre: true }, lu.titre)] : []).concat(lu.origines || []);
    origines.forEach((o) => {
      const acq = o.acquereurs.map(personne), ced = o.cedants.map(personne);
      const existant = actes.find((a) => memeActe(a, o));
      if (existant) {
        // Compléter sans écraser ; signaler les écarts.
        if (!existant.date && o.date) existant.date = o.date; else if (o.date && existant.date !== o.date) rapport.ecarts.push('Acte du ' + existant.date + ' : le titre indique le ' + o.date + '.');
        existant.notaire = existant.notaire || { nom: '', ville: '' };
        if (!existant.notaire.nom && o.notaire.nom) existant.notaire.nom = o.notaire.nom;
        if (!existant.notaire.ville && o.notaire.ville) existant.notaire.ville = o.notaire.ville;
        existant.publication = existant.publication || {};
        ['service', 'date', 'volume', 'numero'].forEach((k) => { if (!existant.publication[k] && o.publication[k]) existant.publication[k] = o.publication[k]; });
        if (o.prix) {
          if (typeof existant.prix !== 'number') { existant.prix = o.prix.montant; existant.prixDevise = o.prix.devise; } else if (Math.abs(existant.prix - o.prix.montant) > 1 && existant.prixDevise === o.prix.devise) rapport.ecarts.push('Acte du ' + (existant.date || o.date) + ' : prix ' + existant.prix + ' (déjà saisi) / ' + o.prix.montant + ' (titre).');
        }
        if (!(existant.acquereurs || []).length) existant.acquereurs = acq;
        if (!(existant.cedants || []).length) existant.cedants = ced;
        existant.importNotes = (existant.importNotes ? existant.importNotes + '\n' : '') + 'Complété avec le titre de propriété.';
        rapport.completees++;
        return;
      }
      const a = fabrique.acte(o.type, {
        date: o.date, notaire: o.notaire, publication: o.publication, acquereurs: acq, cedants: ced,
        importNotes: (o.titre ? 'Le titre de propriété lui-même.' : 'Relevé dans l\'origine de propriété du titre.') + (o.date ? '' : '\nDate de l\'acte à compléter (non lue).') + (o.type === 'succession' ? '\nActe : attestation immobilière ; compléter le lien des héritiers et l\'acte de notoriété.' : ''),
      });
      if (o.prix && ['vente', 'adjudication'].includes(o.type)) { a.prix = o.prix.montant; a.prixDevise = o.prix.devise; }
      actes.push(a);
      rapport.ajoutees++;
    });
    // De la plus récente à la plus ancienne (les origines sans date restent à leur place relative).
    const avecDate = actes.map((a, i) => ({ a, i, d: dateCle(a) }));
    avecDate.sort((x, y) => (x.d && y.d ? y.d.localeCompare(x.d) : x.i - y.i) || x.i - y.i);
    // Chaîne : les vendeurs d'une origine doivent être les acquéreurs de l'origine antérieure.
    // Même nom mais personnes différentes (prénoms différents) : à vérifier.
    const tries = avecDate.map((x) => x.a);
    const pers = (id) => personnes.find((p) => p.id === id) || {};
    for (let i = 0; i + 1 < tries.length; i++) {
      const vendeurs = (tries[i].cedants || []).map(pers), acquereurs = (tries[i + 1].acquereurs || []).map(pers);
      const ids = (l) => new Set(l.map((x) => x.id));
      const idsV = ids(vendeurs), idsA = ids(acquereurs);
      vendeurs.filter((v) => !idsA.has(v.id)).forEach((v) => acquereurs.filter((q) => !idsV.has(q.id)).forEach((q) => {
        if (v.nom && cleNom(v.nom) === cleNom(q.nom) && v.civilite === q.civilite) rapport.ecarts.push('À vérifier : ' + v.nom + ' — « ' + v.prenoms + ' » (vendeur en ' + (tries[i].date || '?').slice(0, 4) + ') et « ' + q.prenoms + ' » (acquéreur en ' + (tries[i + 1].date || '?').slice(0, 4) + ') : même personne ?');
      }));
    }
    return { personnes, actes: avecDate.map((x) => x.a), rapport };
  }

  return { integrer, lireTitre, lireOrigine, sectionOrigine, blocsOrigine, personnes, publication, notaireEtDate, prix, typeOrigine, dateIso, dateEnLettres, enChiffres, memeActe, clePersonne };
});
