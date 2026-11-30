#!/usr/bin/env bash
# Gets a fresh cloud session ready for the daily run.
set -euo pipefail
cd "$(dirname "$0")"
npm ci --no-audit --no-fund >/dev/null
command -v ffmpeg >/dev/null || (apt-get update -qq && apt-get install -y -qq ffmpeg >/dev/null)
node -e "require('playwright')" 2>/dev/null || { echo "Playwright is missing (it comes with the cloud image)"; exit 1; }
node --input-type=module -e "
import fs from 'node:fs';
const { games } = await import('./src/util.mjs');
for (const g of games()) console.log((fs.existsSync(g.path) ? 'ok      ' : 'MISSING ') + g.slug.padEnd(14) + g.path);
"
[ -n "${TOKI_DRIVE_UPLOAD_URL:-}" ] && echo "Drive uploader: set" || echo "Drive uploader: TOKI_DRIVE_UPLOAD_URL not set, the connector fallback will be used"
