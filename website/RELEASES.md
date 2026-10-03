# The in-app update notice

VerseLuma checks `public/releases/latest.json` (live at
https://verseluma.sholemsreal.workers.dev/releases/latest.json) once a day. When `version` is newer than the
installed copy, it shows an "Update available" pop-up with these `notes`.

Change `version` and `notes` only **after the Microsoft Store has approved and published** the new version.
Otherwise churches are told about an update the Store cannot give them yet. Then:

    node build.mjs
    npx wrangler deploy
