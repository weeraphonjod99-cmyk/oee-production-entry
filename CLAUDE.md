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

## How the site is built

- The live site is GitHub Pages served from `docs/` on `main`.
- The React app is a compiled bundle stored inside `docs/index.html`; it is not
  rebuilt. Changes are made with add-on scripts and CSS in `docs/`, loaded from
  `docs/index.html` with a `?v=` version that is bumped on every change.
