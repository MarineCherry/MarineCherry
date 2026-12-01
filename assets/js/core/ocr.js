/*
 * Lecture du texte d'un PDF, sur le poste : texte de la page s'il existe, sinon reconnaissance de caractères
 * (Tesseract embarqué, hors connexion) sur l'image scannée de la page.
 * A.ocr.lirePdf(fichier, { etape(message), assez(texteLu) }) → { texte, scannees, pages }.
 * `assez` permet d'arrêter la lecture dès que le passage cherché est lu (les titres font souvent 20 pages).
 */
(function (root) {
  'use strict';
  const A = root.Atelier;
  const { h } = A.util;

  function script(src) {
    return new Promise((ok, ko) => {
      if (document.querySelector('script[data-src="' + src + '"]')) return ok();
      const s = h('script', { src, 'data-src': src });
      s.onload = () => ok();
      s.onerror = () => ko(new Error('Impossible de charger ' + src));
      document.head.appendChild(s);
    });
  }
  async function pdfjs() {
    if (!root.pdfjsLib) {
      await script('assets/vendor/pdfjs/pdf.worker.min.js');
      await script('assets/vendor/pdfjs/pdf.min.js');
      root.pdfjsLib.GlobalWorkerOptions.workerSrc = 'assets/vendor/pdfjs/pdf.worker.min.js';
    }
    return root.pdfjsLib;
  }
  function deBase64(s) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  let moteur = null;
  async function moteurOcr() {
    if (!moteur) {
      await script('assets/vendor/tesseract/tesseract-core-lstm.wasm.js');
      await script('assets/vendor/tesseract/fra-traineddata.js');
      const M = await root.TesseractCore();
      const gz = deBase64(root.ATELIER_TESSDATA_FRA);
      const donnees = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      M.FS.writeFile('/fra.traineddata', donnees);
      const api = new M.TessBaseAPI();
      if (api.Init('/', 'fra')) throw new Error('initialisation de la reconnaissance impossible');
      moteur = { M, api };
    }
    return moteur;
  }
  const enPng = (c) => new Promise((ok) => c.toBlob((b) => b.arrayBuffer().then((x) => ok(new Uint8Array(x))), 'image/png'));
  // Image scannée principale de la page, à sa résolution d'origine ; sinon la page redessinée.
  async function imagePage(lib, page) {
    try {
      const ops = await page.getOperatorList();
      let best = null;
      ops.fnArray.forEach((fn, i) => {
        if (fn !== lib.OPS.paintImageXObject) return;
        const [id, l, ht] = ops.argsArray[i];
        if (!best || l * ht > best.l * best.ht) best = { id, l, ht };
      });
      if (best && best.l >= 800) {
        const img = await new Promise((ok) => (page.objs.has(best.id) ? ok(page.objs.get(best.id)) : page.objs.get(best.id, ok)));
        if (img) {
          const c = h('canvas', { width: img.width, height: img.height });
          const g = c.getContext('2d');
          if (img.bitmap) { g.drawImage(img.bitmap, 0, 0); return c; }
          if (img.data && (img.kind === 2 || img.kind === 3)) {
            const px = g.createImageData(img.width, img.height);
            const src = img.data, dst = px.data, nb = img.width * img.height;
            if (img.kind === 3) dst.set(src.subarray(0, nb * 4));
            else for (let k = 0, j = 0; k < nb; k++) { dst[j++] = src[k * 3]; dst[j++] = src[k * 3 + 1]; dst[j++] = src[k * 3 + 2]; dst[j++] = 255; }
            g.putImageData(px, 0, 0);
            return c;
          }
        }
      }
    } catch (e) { /* page redessinée ci-dessous */ }
    const vp = page.getViewport({ scale: 2.5 });
    const c = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) });
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return c;
  }
  const pause = () => new Promise((ok) => setTimeout(ok, 30));

  // Texte d'une page : lignes reconstituées (même hauteur = même ligne).
  function texteDePage(items) {
    const lignes = [];
    items.filter((i) => String(i.str).trim()).forEach((i) => {
      const y = i.transform[5];
      let l = lignes.find((x) => Math.abs(x.y - y) < 2);
      if (!l) { l = { y, items: [] }; lignes.push(l); }
      l.items.push(i);
    });
    return lignes.sort((a, b) => b.y - a.y).map((l) => l.items.sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str).join(' ')).join('\n');
  }

  async function lirePdf(fichier, opts) {
    const o = opts || {};
    const etape = o.etape || (() => {});
    const lib = await pdfjs();
    const pdf = await lib.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
    let texte = '';
    let scannees = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const t = texteDePage((await page.getTextContent()).items);
      if (t.replace(/\s/g, '').length > 80) {
        etape('Lecture de la page ' + n + ' sur ' + pdf.numPages + '…');
        texte += t + '\n';
      } else {
        scannees++;
        etape('Page ' + n + ' sur ' + pdf.numPages + ' : reconnaissance du texte (quelques secondes par page)…');
        await pause();
        const { M, api } = await moteurOcr();
        M.FS.writeFile('/input', await enPng(await imagePage(lib, page)));
        api.SetImageFile(1, 0);
        api.Recognize(null);
        texte += api.GetUTF8Text() + '\n';
      }
      if (o.assez && o.assez(texte)) return { texte, scannees, pages: n, total: pdf.numPages };
    }
    return { texte, scannees, pages: pdf.numPages, total: pdf.numPages };
  }

  A.ocr = { lirePdf };
})(typeof self !== 'undefined' ? self : this);
