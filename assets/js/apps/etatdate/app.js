/*
 * Application « États datés » : lit l'état daté ou le pré-état daté reçu du syndic (PDF, même scanné)
 * et le met en forme selon la trame de l'étude, à copier dans l'acte : titres, tableaux sans bordure
 * (libellé / montant aligné à droite), échéances, totaux recalculés.
 */
(function (root) {
  'use strict';
  const A = root.Atelier;
  const { h } = A.util;
  const ui = A.ui;
  const E = A.engines.etatDate;

  const app = {
    id: 'etat-date',
    fileSuffix: 'etat-date',
    title: 'États datés',
    caption: 'État daté ou pré-état daté du syndic mis en forme pour l\'acte',
    icon: 'etatDate',
    gradient: 'linear-gradient(150deg, #1f5f7a 0%, #6fb1c9 100%)',
  };
  const TYPES = { etat: 'État daté', pre: 'Pré-état daté' };

  const empty = () => ({ reference: '', fichier: '', texte: '', type: 'auto' });
  const isEmpty = (s) => !s.reference && !s.texte;
  const compute = (s) => {
    if (!s.texte) return { lu: null, blocs: [] };
    const lu = E.lire(s.texte, { ocr: s.scannees > 0 });
    if (s.type && s.type !== 'auto') lu.type = s.type;
    // Le document du syndic est relaté tel quel ; à défaut (formulaire non reconnu), mise en forme selon la trame.
    const t = E.transcrire(lu, { ocr: s.scannees > 0 });
    return { lu, blocs: t.length ? t : E.blocs(lu) };
  };

  async function lirePdf(ctx) {
    const fichier = await new Promise((ok) => { const i = h('input', { type: 'file', accept: '.pdf,application/pdf' }); i.addEventListener('change', () => ok(i.files && i.files[0])); i.click(); });
    if (!fichier) return;
    const statut = h('p', null, 'Ouverture du document…');
    const overlay = h('div', { class: 'overlay' }, h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' }, h('h3', { class: 'dialog-title' }, 'Lecture de l\'état daté'), h('div', { class: 'dialog-body' }, statut)));
    document.body.appendChild(overlay);
    // Lecture jusqu'à la fin de la partie financière (les renseignements et annexes ne sont pas repris).
    const assez = (t) => /3\s*\S{0,4}\s*PARTIE|TROISI[ÈE]ME PARTIE/i.test(t) && /RENSEIGNEMENTS COMPL[ÉE]MENTAIRES|CERTIFICAT (?:DE L.)?ART(?:ICLE)?\.? ?20|VIE DE LA COPROPRI/i.test(t);
    let lu;
    try {
      lu = await A.ocr.lirePdf(fichier, { etape: (m) => { statut.textContent = m; }, assez, effacerCadres: true, lignes: E.texteDesItems });
    } catch (e) {
      overlay.remove();
      return ui.toast('Lecture impossible : ' + e.message, 'error');
    }
    overlay.remove();
    const s = ctx.state;
    s.texte = lu.texte;
    s.fichier = fichier.name;
    s.scannees = lu.scannees;
    if (!s.reference) s.reference = fichier.name.replace(/\.pdf$/i, '');
    ctx.render(); ctx.changed();
    const r = ctx.result.lu;
    ui.toast(r && !r.avertissements.some((a) => /non lue/.test(a)) ? TYPES[r.type] + ' lu : vérifiez puis copiez-le dans l\'acte.' : 'Document lu, mais la 1ère partie n\'a pas été trouvée : vérifiez qu\'il s\'agit d\'un état daté.', r && r.p1 && Object.values(r.p1).some((x) => typeof x === 'number') ? undefined : 'error');
  }

  /* ---------- Rendu pour Word (styles en ligne, repris au collage) ---------- */
  const I = 'font-style:italic;';
  const TITRE = 'margin:12pt 0 4pt 0;font-weight:bold;font-style:italic;text-decoration:underline;';
  const TABLE = 'border-collapse:collapse;border:none;width:100%;margin:0 0 6pt 0;';
  const TD = 'border:none;padding:1pt 4pt;vertical-align:bottom;' + I;
  function vueWord(blocs) {
    const out = [];
    blocs.forEach((b, k) => {
      const ouvre = k === 0 ? '« ' : '';
      if (b.type === 'partie') out.push(h('p', { style: TITRE }, ouvre + b.rang[0], h('sup', null, b.rang[1]), ' Partie : ' + b.texte + ' :'));
      else if (b.type === 'sousTitre') out.push(h('p', { style: TITRE }, ouvre + b.texte));
      else if (b.type === 'sousTitre2') out.push(h('p', { style: 'margin:6pt 0 2pt 0;font-weight:bold;' + I }, b.texte));
      else if (b.type === 'p') out.push(h('p', { style: 'margin:0 0 4pt 0;text-align:justify;' + I }, b.texte));
      else if (b.type === 'vide') out.push(h('p', { style: 'margin:0;' }, ' '));
      else if (b.type === 'tableau') {
        out.push(h('table', { style: TABLE, border: '0', cellpadding: '0', cellspacing: '0' }, h('tbody', null, b.lignes.map((l) => h('tr', null,
          h('td', { style: TD + 'width:75%;' + (l.gras || l.sousTitre ? 'font-weight:bold;' : '') }, l.libelle),
          h('td', { style: TD + 'width:25%;text-align:right;white-space:nowrap;' + (l.gras ? 'font-weight:bold;' : '') }, l.montant || ' '))))));
      } else if (b.type === 'grille') {
        out.push(h('table', { style: TABLE, border: '0', cellpadding: '0', cellspacing: '0' }, h('tbody', null,
          h('tr', null, h('td', { style: TD }, ' '), h('td', { style: TD + 'text-align:center;font-weight:bold;', colspan: '2' }, b.entete[0][1]), h('td', { style: TD + 'text-align:center;font-weight:bold;', colspan: '2' }, b.entete[0][2])),
          h('tr', null, b.entete[1].map((c) => h('td', { style: TD + 'text-align:center;' }, c || ' '))),
          b.lignes.map((l) => h('tr', null, l.map((c, i) => h('td', { style: TD + (i ? 'text-align:right;' : '') }, c || ' ')))))));
      }
    });
    // Guillemet fermant après le dernier montant ou le dernier texte.
    const dernier = out[out.length - 1];
    if (dernier) {
      const cibles = dernier.querySelectorAll ? dernier.querySelectorAll('td') : [];
      const c = cibles.length ? cibles[cibles.length - 1] : dernier;
      c.appendChild(document.createTextNode(' »'));
    }
    return out;
  }
  async function copier(el, brut) {
    try {
      if (root.ClipboardItem) await navigator.clipboard.write([new root.ClipboardItem({ 'text/html': new Blob(['<html><body>' + el.innerHTML + '</body></html>'], { type: 'text/html' }), 'text/plain': new Blob([brut], { type: 'text/plain' }) })]);
      else await navigator.clipboard.writeText(brut);
      ui.toast('Copié : collez dans l\'acte (Ctrl+V), tableaux compris.');
    } catch (e) {
      const r = document.createRange(); r.selectNodeContents(el);
      const sel = root.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      ui.toast('Copie automatique impossible : le texte est sélectionné, faites Ctrl+C.', 'error');
    }
  }

  const f = (label, control, opts) => ui.field(label, control, opts);
  function tabEtat(ctx) {
    const s = ctx.state, r = ctx.result;
    const lecture = ui.card('Le document du syndic', h('div', { class: 'stack-sm' },
      f('Dossier', ctx.text(s, 'reference', { placeholder: 'ex. Vente GONDOUIN / …' })),
      f('Type', ctx.segmented(s, 'type', [{ value: 'auto', label: 'Reconnaître' }, { value: 'etat', label: 'État daté' }, { value: 'pre', label: 'Pré-état daté' }], { small: true, structural: true })),
      h('div', { class: 'chips' }, ui.button(s.texte ? 'Lire un autre document' : 'Lire l\'état daté (PDF)', { icon: 'upload', variant: s.texte ? 'soft' : 'primary', small: true, onClick: () => lirePdf(ctx) })),
      r.lu ? h('p', { class: 'small muted' }, [s.fichier, TYPES[r.lu.type], r.lu.dateMutation ? 'mutation envisagée le ' + r.lu.dateMutation : null, s.scannees ? s.scannees + ' page(s) scannée(s) lue(s) par reconnaissance de caractères' : null].filter(Boolean).join(' · ')) : h('p', { class: 'small muted' }, 'Le document est lu sur le poste, jusqu\'à la fin de la partie financière (les renseignements complémentaires et annexes ne sont pas repris).'),
      ...(r.lu ? r.lu.avertissements.map((a) => ui.note(a, 'warn')) : [])));
    if (!r.lu) return h('div', { class: 'stack' }, lecture);
    const zone = h('div', { class: 'ed-apercu', contenteditable: 'true', spellcheck: 'false' }, vueWord(r.blocs));
    const resultat = ui.card('Pour l\'acte', h('div', { class: 'stack-sm' },
      h('div', { class: 'chips' },
        ui.button('Copier pour Word', { icon: 'copy', variant: 'primary', small: true, onClick: () => copier(zone, E.texte(r.blocs)) }),
        ui.button('Remettre le document lu', { variant: 'ghost', small: true, onClick: () => ctx.render() })),
      h('p', { class: 'small muted' }, 'Vérifiez les montants avec le document (surtout s\'il est scanné) ; vous pouvez corriger directement ci-dessous avant de copier. Les totaux sont recalculés.'),
      zone));
    return h('div', { class: 'stack' }, lecture, resultat);
  }

  function aside(ctx) {
    const r = ctx.result.lu;
    if (!r) return ui.card('En un coup d\'œil', h('p', { class: 'small muted' }, 'Lisez un état daté.'), { className: 'aside-card' });
    const ligne = (l, v, sous) => h('li', null, h('span', null, l, sous ? h('span', { class: 'small muted', style: { display: 'block' } }, sous) : null), h('strong', null, v));
    const eur = (x) => (typeof x === 'number' ? E.euros(x) + ' €' : '—');
    const n = (x) => (typeof x === 'number' ? x : null);
    // Fonds de roulement : avance constituant la réserve (2ème partie, sinon 1ère ou 3ème).
    const roulement = [r.p2.a1, r.p1.av1, r.p3.r1].map(n).find((x) => x !== null);
    // Fonds de travaux : provisions spéciales / cotisations, et part du fonds rattachée au lot (pré-état daté).
    const travaux = [r.p2.a2, r.p1.av2, r.p3.r2].map(n).find((x) => x !== null);
    const solution = r.modalites.solution === 2
      ? 'Solution 2 : l\'acquéreur verse les avances au syndic, qui rembourse le vendeur'
      : 'Solution 1 : l\'acquéreur rembourse directement le vendeur';
    return ui.card('En un coup d\'œil', h('ul', { class: 'aside-list' },
      ligne('Document', TYPES[r.type]),
      ligne('1. Sommes dues par le vendeur', eur(r.p1.totalCalcule), '1ère partie, total'),
      ligne('2. Fonds de roulement', eur(roulement), 'avance constituant la réserve'),
      ligne('3. Fonds de travaux', eur(travaux), r.provisionsSpeciales ? 'avances nommées provisions (provisions spéciales)' : 'avances, cotisations et provisions'),
      typeof r.p1.fonds === 'number' ? ligne('Cotisations au fonds de travaux exigibles', eur(r.p1.fonds)) : null,
      typeof r.alur.fondsPart === 'number' ? ligne('Part du fonds de travaux rattachée au lot', eur(r.alur.fondsPart)) : null,
      ligne('4. Remboursement des avances', eur(r.modalites.montant), solution + (r.modalites.cases && Object.values(r.modalites.cases).includes('cochee') ? ' (case cochée)' : ' (à vérifier sur le document)')),
      ligne('Échéances à venir', String(r.p3.budget.length + r.p3.horsBudget.length + r.p3.fondsTravaux.length))), { className: 'aside-card' });
  }
  function print(ctx) {
    if (!ctx.result.lu) return ui.toast('Lisez d\'abord un état daté.', 'error');
    ui.print(ui.printDoc({ title: TYPES[ctx.result.lu.type], subtitle: ctx.state.reference || null, meta: [], body: h('div', { class: 'ed-apercu' }, vueWord(ctx.result.blocs)), footer: 'Mise en forme du document du syndic ; à vérifier avant reprise dans l\'acte.' }), 'Etat date ' + (ctx.state.reference || ''));
  }

  const mount = A.simulator({
    app, paramsSection: 'commun', empty, isEmpty, compute, aside, print, normalize: (s) => s,
    reference: (s) => s.reference,
    tabs: [{ id: 'etat', label: 'État daté', render: tabEtat }],
  });
  A.apps = A.apps || [];
  A.apps.push(Object.assign({}, app, { mount }));
})(typeof self !== 'undefined' ? self : this);
