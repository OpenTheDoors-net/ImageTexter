'use strict';
/* Minimal i18n: English / French. Auto-detected from the browser, overridable from the header selector
 * (the choice is remembered in localStorage). To add a language, add a dictionary below and an <option>
 * in #uilang. Missing keys fall back to English. */
const I18N = {
  en: {
    brandSub: 'Replace the same text across a batch of images',
    pill: '100% local · no image is uploaded',
    pillTip: 'All processing (OCR, erasing, ZIP export) runs in your browser.',
    uiLang: 'Interface language', langAuto: 'Auto',
    settings: 'Settings',
    s1: 'Text', find: 'Text to find', findPh: 'e.g. Acme Corp', replace: 'Replace with', replacePh: 'e.g. Globex',
    cs: 'Match case', whole: 'Whole word only', fuzzy: 'Tolerate OCR misreads',
    fuzzyTip: 'Accepts up to ~25% misread characters (whole words).',
    s2: 'New text rendering', font: 'Font', fontSystem: 'System', loadFont: 'Load a font…', italic: 'Italic',
    weight: 'Weight', wAuto: 'Automatic (match original)', wNormal: 'Regular', wBold: 'Bold', size: 'Size',
    width: 'Width', fitReflow: 'Shift the rest of the line (recommended)', fitShrink: 'Compress if too long',
    fitAlways: 'Always fit the original width', fitNone: 'Keep natural width',
    align: 'Alignment within the original spot', left: 'Left', center: 'Centered', right: 'Right',
    autoColor: 'Auto color', colorAria: 'Text color', pad: 'Erase margin',
    s3: 'Recognition (OCR)', ocrLang: 'Text language', lEng: 'English', lFra: 'French', lEngFra: 'English + French',
    lSpa: 'Spanish', lDeu: 'German', psm: 'Image type', auto: 'Automatic', psmSparse: 'Sparse text (logos, posters, UI)',
    psmBlock: 'Uniform text block', scale: 'Upscale before scanning',
    s4: 'Export', outfmt: 'Output format', fmtSame: 'Same as original', quality: 'JPEG / WebP quality',
    suffix: 'Suffix added to file names', suffixPh: '(none)', keepall: 'Also include images without matches',
    dlzip: 'Download ZIP',
    dropTitle: 'Drop your images or a ZIP here', dropSub: 'PNG, JPEG, WebP, BMP, GIF — you can also paste (Ctrl+V)',
    dropOverlay: 'Drop your images or a ZIP',
    pick: 'Choose files', pickDir: 'Choose a folder', clear: 'Remove all',
    viewer: 'Image preview', prev: 'Previous image (←)', next: 'Next image (→)', display: 'Display',
    after: 'After', before: 'Before', compare: 'Compare', ocrWords: 'OCR words',
    ocrWordsTip: 'Shows the words detected by OCR, to understand why a text is not found.',
    manualZone: 'Manual zone', manualTip: 'Draw a box around text the OCR missed or mis-bounded',
    download: 'Download', close: 'Close (Esc)', busy: 'OCR scan in progress…', splitAria: 'Comparison position',
    matches: 'Matches',
    drawHint: '<strong>Manual zone mode</strong>: draw a rectangle around the text to replace. It is snapped to the ink, then replaced with the global text (or the text typed for that zone).',
    copyZones: 'Copy zones to images with the same proportions',
    vHelp: 'Click a box (Before / Compare mode) or untick a row to exclude that replacement.',
    // dynamic
    remove: 'Remove', fit: 'Fit', scanning: 'Scanning…', queued: 'Waiting…', scanError: 'Scan error',
    noMatch: 'No match', rep_1: '{n} replacement', rep_n: '{n} replacements', img_1: '{n} image', img_n: '{n} images',
    words_1: '{n} word read', words_n: '{n} words read', inWord: 'in', analyzing: 'scanning {done}/{total}',
    typeToFind: 'type the text to find',
    hint: 'No match. Try enabling “Tolerate OCR misreads”, changing the language or image type, or open an image: “OCR words” shows what is read, and “Manual zone” lets you point at the text by hand.',
    zoneRemove: 'Delete this zone', zonePh: 'Replace with… (empty = global text)', zoneLabel: '(manual zone)',
    matchTip: '“{text}” — click to {action}', include: 'include', exclude: 'exclude',
    zonesCopied: '{n} zone(s) copied to images with the same proportions', zonesNone: 'No other image with the same proportions',
    noImagesInZip: 'No image found in {name}', zipBad: 'Unreadable ZIP: {name}', skipped: '{n} file(s) ignored (unsupported format)',
    ocrStartFail: 'Could not start the OCR engine: ', exporting: 'Export {i}/{n}…', compressing: 'Compressing…',
    exportFail: 'Export failed: ', fontBad: 'Unreadable font',
  },
  fr: {
    brandSub: 'Remplacer un texte dans un lot d\'images',
    pill: '100 % local · aucune image n\'est envoyée',
    pillTip: 'Tout le traitement (OCR, effacement, export ZIP) s\'exécute dans votre navigateur.',
    uiLang: 'Langue de l\'interface', langAuto: 'Auto',
    settings: 'Réglages',
    s1: 'Texte', find: 'Texte à trouver', findPh: 'ex. Acme Corp', replace: 'Remplacer par', replacePh: 'ex. Globex',
    cs: 'Respecter la casse', whole: 'Mot entier uniquement', fuzzy: 'Tolérer les erreurs de lecture OCR',
    fuzzyTip: 'Accepte jusqu\'à ~25 % de caractères mal lus par l\'OCR (mots entiers).',
    s2: 'Rendu du nouveau texte', font: 'Police', fontSystem: 'Système', loadFont: 'Charger une police…', italic: 'Italique',
    weight: 'Graisse', wAuto: 'Automatique (comme l\'original)', wNormal: 'Normal', wBold: 'Gras', size: 'Taille',
    width: 'Largeur', fitReflow: 'Décaler la suite de la ligne (recommandé)', fitShrink: 'Compresser si trop long',
    fitAlways: 'Toujours ajuster à la largeur d\'origine', fitNone: 'Garder la largeur naturelle',
    align: 'Alignement dans l\'emplacement d\'origine', left: 'Gauche', center: 'Centré', right: 'Droite',
    autoColor: 'Couleur auto', colorAria: 'Couleur du texte', pad: 'Marge d\'effacement',
    s3: 'Reconnaissance (OCR)', ocrLang: 'Langue du texte', lEng: 'Anglais', lFra: 'Français', lEngFra: 'Anglais + Français',
    lSpa: 'Espagnol', lDeu: 'Allemand', psm: 'Type d\'image', auto: 'Automatique', psmSparse: 'Texte épars (logos, affiches, UI)',
    psmBlock: 'Bloc de texte uniforme', scale: 'Agrandissement avant analyse',
    s4: 'Export', outfmt: 'Format de sortie', fmtSame: 'Identique à l\'original', quality: 'Qualité JPEG / WebP',
    suffix: 'Suffixe ajouté aux noms', suffixPh: '(aucun)', keepall: 'Inclure aussi les images sans correspondance',
    dlzip: 'Télécharger le ZIP',
    dropTitle: 'Déposez vos images ou un ZIP ici', dropSub: 'PNG, JPEG, WebP, BMP, GIF — vous pouvez aussi coller (Ctrl+V)',
    dropOverlay: 'Déposez vos images ou un ZIP',
    pick: 'Choisir des fichiers', pickDir: 'Choisir un dossier', clear: 'Tout retirer',
    viewer: 'Aperçu de l\'image', prev: 'Image précédente (←)', next: 'Image suivante (→)', display: 'Affichage',
    after: 'Après', before: 'Avant', compare: 'Comparer', ocrWords: 'Mots OCR',
    ocrWordsTip: 'Affiche les mots détectés par l\'OCR pour comprendre pourquoi un texte n\'est pas trouvé.',
    manualZone: 'Zone manuelle', manualTip: 'Dessiner un cadre autour d\'un texte que l\'OCR n\'a pas trouvé ou mal délimité',
    download: 'Télécharger', close: 'Fermer (Échap)', busy: 'Analyse OCR en cours…', splitAria: 'Position de la comparaison',
    matches: 'Correspondances',
    drawHint: '<strong>Mode zone manuelle</strong> : tracez un rectangle autour du texte à remplacer. Il sera ajusté à l\'encre, puis remplacé par le texte global (ou celui saisi pour la zone).',
    copyZones: 'Copier les zones sur les images de mêmes proportions',
    vHelp: 'Cliquez sur un cadre (mode Avant / Comparer) ou décochez une ligne pour exclure ce remplacement.',
    remove: 'Retirer', fit: 'Ajuster', scanning: 'Analyse…', queued: 'En attente…', scanError: 'Erreur d\'analyse',
    noMatch: 'Aucune correspondance', rep_1: '{n} remplacement', rep_n: '{n} remplacements', img_1: '{n} image', img_n: '{n} images',
    words_1: '{n} mot lu', words_n: '{n} mots lus', inWord: 'dans', analyzing: 'analyse {done}/{total}',
    typeToFind: 'saisissez le texte à trouver',
    hint: 'Aucune correspondance. Essayez d\'activer « Tolérer les erreurs de lecture OCR », de changer la langue ou le type d\'image, ou ouvrez une image : « Mots OCR » montre ce qui est lu, et « Zone manuelle » permet de désigner le texte à la main.',
    zoneRemove: 'Supprimer cette zone', zonePh: 'Remplacer par… (vide = texte global)', zoneLabel: '(zone manuelle)',
    matchTip: '« {text} » — cliquer pour {action}', include: 'inclure', exclude: 'exclure',
    zonesCopied: '{n} zone(s) copiée(s) sur les images de mêmes proportions', zonesNone: 'Aucune autre image de mêmes proportions',
    noImagesInZip: 'Aucune image trouvée dans {name}', zipBad: 'ZIP illisible : {name}', skipped: '{n} fichier(s) ignoré(s) (format non pris en charge)',
    ocrStartFail: 'Impossible de démarrer le moteur OCR : ', exporting: 'Export {i}/{n}…', compressing: 'Compression…',
    exportFail: 'Échec de l\'export : ', fontBad: 'Police illisible',
  },
};

const LANG_KEY = 'imagetexter.lang';
let uiLang = 'en';
function detectLang() {
  const pref = (() => { try { return localStorage.getItem(LANG_KEY); } catch (e) { return null; } })();
  if (pref && I18N[pref]) return pref;
  for (const l of navigator.languages || [navigator.language || 'en']) {
    const code = String(l).slice(0, 2).toLowerCase();
    if (I18N[code]) return code;
  }
  return 'en';
}
function t(key, vars) {
  let s = (I18N[uiLang] && I18N[uiLang][key]) ?? I18N.en[key] ?? key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
  return s;
}
/* plural: French treats 0 and 1 as singular, English only 1 */
function tn(key, n, vars) {
  const one = uiLang === 'fr' ? n < 2 : n === 1;
  return t(key + (one ? '_1' : '_n'), { n, ...vars });
}
function applyI18n() {
  uiLang = detectLang();
  document.documentElement.lang = uiLang;
  document.querySelectorAll('[data-i18n]').forEach(e => (e.textContent = t(e.dataset.i18n)));
  document.querySelectorAll('[data-i18n-html]').forEach(e => (e.innerHTML = t(e.dataset.i18nHtml)));
  for (const [sel, attr] of [['[data-i18n-title]', 'title'], ['[data-i18n-ph]', 'placeholder'], ['[data-i18n-aria]', 'aria-label']])
    document.querySelectorAll(sel).forEach(e => e.setAttribute(attr, t(e.getAttribute('data-i18n-' + (attr === 'placeholder' ? 'ph' : attr === 'title' ? 'title' : 'aria')))));
  document.body.dataset.drop = t('dropOverlay');
  const sel = document.getElementById('uilang');
  if (sel) sel.value = (() => { try { return localStorage.getItem(LANG_KEY) || 'auto'; } catch (e) { return 'auto'; } })();
}
function setLangPref(pref) {
  try { pref === 'auto' ? localStorage.removeItem(LANG_KEY) : localStorage.setItem(LANG_KEY, pref); } catch (e) { /* private mode */ }
  applyI18n();
}
