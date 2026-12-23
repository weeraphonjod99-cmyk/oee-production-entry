# JRTL Production System (JRTL-PS)

## Bilingual text (Thai + English) — required

Every piece of text a user sees must be in both Thai and English. This applies to
everything added from now on as well as existing screens.

- Headings, buttons, menu items, tabs, labels, chips, legends, table headers,
  empty states, notes and tooltips: write `ภาษาไทย / English`, for example
  `ภาพรวม / Overview`, `ล่าสุด / Latest`, `ไม่มีเป้า / No target`.
- Where space is tight (small chips, axis units, mobile labels), keep both
  languages and shorten the English, or put the English in a second smaller line.
- Units may stay short and shared (`ชิ้น / pcs`, `ชม. / h`, `นาที / min`).
- Numbers, dates, machine names, part numbers and customer names are not translated.
- `docs/bilingual-labels.js` adds English to Thai-only text that the compiled bundle
  renders. When a new Thai-only label appears in the bundle, add it to that
  script's dictionary; when writing a new add-on script, write both languages
  directly instead.

## Language switch (Thai / English / Chinese)

`docs/lang.js` shows one language of the bilingual text, chosen with the small switch
under the logo (default: both, exactly as written). Keep writing `ภาษาไทย / English`; do
not write separate text per language. After adding or changing labels:

1. Run `node scripts/build-lang.mjs` (rebuilds `docs/lang-pairs.js`; never edit it by hand).
2. Add the Chinese of each new label to `docs/lang-words.js` (format at the top of the
   file). A label without Chinese is shown in English.
3. Bump `V` in `docs/lang.js` and its `?v=` in the pages, and run `node --test tests/lang.test.mjs`.

Scripts that look labels up by text keep working: reading `textContent`, `title` and
similar returns the text as written. Put `data-no-lang` on an element that must never change.

## How the site is built

- The live site is GitHub Pages served from `docs/` on `main`.
- The React app is a compiled bundle stored inside `docs/index.html`; it is not
  rebuilt. Changes are made with add-on scripts and CSS in `docs/`, loaded from
  `docs/index.html` with a `?v=` version that is bumped on every change.
