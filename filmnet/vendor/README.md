Third-party files, kept here so the page loads nothing from other sites.

- `three-0.188.0.min.js`: three.js 0.188.0 (MIT) and its OrbitControls, only the
  parts the page uses. Built from npm's `three@0.188.0` with esbuild:
  `esbuild entry.js --bundle --minify --format=esm --legal-comments=inline`, where
  `entry.js` re-exports the names imported at the top of `../js/scene.js`.
- `sofia-sans*.woff2`: Sofia Sans and Sofia Sans Extra Condensed (SIL OFL 1.1),
  from npm's `@fontsource-variable/sofia-sans` and `…-extra-condensed`.
