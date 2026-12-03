/*
 * Glisser-déposer d'un document dans n'importe quel outil.
 *
 * Le fichier déposé est confié au bouton d'import de l'écran (« Lire la déclaration… », « Importer un titre… »,
 * « Ouvrir » pour un dossier enregistré .json). S'il y en a plusieurs, l'outil demande lequel utiliser.
 * Le bouton ouvre normalement le sélecteur de fichier : on le court-circuite en donnant directement le fichier
 * déposé au champ de fichier qu'il crée. Les zones de dépôt propres à un outil (Courriers, Dossiers) restent prioritaires.
 */
(function (root) {
  'use strict';
  const A = root.Atelier;
  const { h } = A.util;
  const ui = A.ui;

  // Fichier en attente d'être remis au prochain champ de fichier ouvert par un bouton.
  let enAttente = null;
  const cliquerOrigine = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file' && enAttente && Date.now() - enAttente.depuis < 15000) {
      const f = enAttente.fichier;
      enAttente = null;
      try {
        const dt = new DataTransfer();
        dt.items.add(f);
        this.files = dt.files;
        this.dispatchEvent(new Event('change', { bubbles: true }));
        return undefined;
      } catch (e) { /* navigateur ancien : sélecteur habituel */ }
    }
    return cliquerOrigine.call(this);
  };

  // Boutons d'import visibles dans l'outil ouvert.
  const RE_IMPORT = /^(?:Lire|Importer|Choisir un fichier)\b/i;
  const EXCLUS = /Lire les servitudes/i;
  function visibles(sel) {
    const app = document.getElementById('app') || document.body;
    return [...app.querySelectorAll(sel)].filter((b) => b.offsetParent !== null && !b.disabled);
  }
  function candidats(fichier) {
    const nom = (fichier.name || '').toLowerCase();
    const boutons = visibles('button');
    if (/\.json$/.test(nom)) return boutons.filter((b) => /^\s*Ouvrir\s*$/i.test(b.textContent));
    return boutons.filter((b) => RE_IMPORT.test(b.textContent.trim()) && !EXCLUS.test(b.textContent));
  }

  // Le bouton dont le libellé ressemble au nom du fichier passe en premier (« Declaration_de_succession.pdf »).
  const mots = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bdds\b/g, 'declaration').split(/[^a-z]+/).filter((w) => w.length > 3);
  function score(bouton, fichier) {
    const m = mots(fichier.name);
    return mots(bouton.textContent).filter((w) => m.some((x) => x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5)))).length;
  }
  async function deposer(fichier) {
    const l = candidats(fichier).map((b, i) => ({ b, i, s: score(b, fichier) })).sort((x, y) => y.s - x.s || x.i - y.i).map((x) => x.b);
    if (!l.length) return ui.toast('Cet écran n\'importe pas de document : ouvrez l\'outil concerné, puis déposez le fichier.', 'error');
    let bouton = l[0];
    if (l.length > 1) {
      const i = await ui.dialog('Que faire de « ' + fichier.name + ' » ?', null,
        [{ label: 'Annuler', value: null, variant: 'ghost' }].concat(l.map((b, k) => ({ label: b.textContent.trim().replace(/\s*\((?:PDF|Word)\)\s*$/i, ''), value: k, variant: k ? 'soft' : 'primary' }))));
      if (i === null || i === undefined) return;
      bouton = l[i];
    }
    enAttente = { fichier, depuis: Date.now() };
    bouton.click();
    // Un bouton qui n'ouvre pas de sélecteur ne garde pas le fichier en attente.
    setTimeout(() => { if (enAttente && enAttente.fichier === fichier) enAttente = null; }, 15000);
  }

  // Voile visuel pendant le glisser (il laisse passer le dépôt aux zones propres des outils).
  const voile = h('div', { class: 'depot-voile', 'aria-hidden': 'true' }, h('div', { class: 'depot-voile-cadre' }, ui.icon('upload', 34), h('strong', null, 'Déposez le document'), h('span', null, 'Il sera lu par l\'outil ouvert, sur ce poste.')));
  let profondeur = 0;
  const avecFichiers = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  root.addEventListener('dragenter', (e) => {
    if (!avecFichiers(e)) return;
    profondeur++;
    if (!voile.isConnected) document.body.appendChild(voile);
    voile.classList.add('actif');
  });
  root.addEventListener('dragleave', (e) => {
    if (!avecFichiers(e)) return;
    profondeur = Math.max(0, profondeur - 1);
    if (!profondeur) voile.classList.remove('actif');
  });
  root.addEventListener('dragover', (e) => { if (avecFichiers(e)) e.preventDefault(); });
  root.addEventListener('drop', (e) => {
    profondeur = 0;
    voile.classList.remove('actif');
    if (!avecFichiers(e)) return;
    // Une zone de dépôt propre à l'outil (Courriers, Dossiers) a déjà traité le fichier.
    const dejaTraite = e.defaultPrevented;
    e.preventDefault(); // jamais d'ouverture du fichier par le navigateur
    if (dejaTraite) return;
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) deposer(f);
  });

  A.depot = { deposer };
})(typeof self !== 'undefined' ? self : this);
