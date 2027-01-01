# The app in Pi Roam

`apps/pi` is reeve as an app in Pi Roam: a plugin named `cagin.reeve`. It is the third start of one
web app, beside the browser and the desktop app.

## The plugin is glue

- Plugin sources live in `apps/pi/src`. Pi builds them from a folder of their own, so they import no
  reeve package. `pnpm package:pi` writes that folder, `apps/pi/release` (gitignored): the sources,
  the page (`reeve/web`), the web app for a browser or the desktop app that attaches to the same
  server (`reeve/site`), the server (`reeve/server.mjs`) and the catalog as data
  (`reeve/operations.json`).
- React and `.tsx` are allowed in this folder only.

Enforced by: `oxlint.config.ts` (`apps/pi/src/**`), `scripts/check-rules.ts` ("React stays out")
