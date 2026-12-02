/**
 * Photograph the SP-1b dumps (feature/referral-page-findings):
 *   - sp1b-0[12]-*.html  the secure page's form and "sent" state, dumped by the
 *     backend suite (routes/tc/tcReferralPageFindings.test.js, SP_SHOTS_DIR):
 *     standalone documents with their own CSS — shot as they are;
 *   - sp1b-03-*.html     the hub card + files, dumped by
 *     tests/referral-page-findings-shots.test.tsx — wrapped in the built CSS.
 *
 *   pnpm exec vite build
 *   TC_SHOTS=1 pnpm exec vitest run tests/referral-page-findings-shots.test.tsx
 *   (cd ../backend && SP_SHOTS_DIR=../new-dashboard/tests/.shots node --test routes/tc/tcReferralPageFindings.test.js)
 *   node scripts/shoot-tc-page-findings.mjs
 *
 * scripts/shoot-tc-secure-page.mjs with its own prefix: 1280 x 900 desktop,
 * LIGHT only, into docs/screenshots/tc/. A dump may ask for another frame with
 * a `@WxH` suffix.
 *
 * NO NETWORK, NO BACKEND, NO PHI. The markup is fixture data.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const shotsDir = resolve(here, "../tests/.shots");
const assetsDir = resolve(here, "../dist/public/assets");
const outDir = resolve(here, "../../docs/screenshots/tc");
const tmpDir = resolve(shotsDir, ".render-sp1b");

const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => existsSync(p));
if (!CHROME) {
  console.error("No Chrome found.");
  process.exit(1);
}
if (!existsSync(shotsDir)) {
  console.error(`No dumps in ${shotsDir}.`);
  process.exit(1);
}
const cssFile = existsSync(assetsDir) ? readdirSync(assetsDir).find((f) => f.endsWith(".css")) : null;
const css = cssFile ? readFileSync(resolve(assetsDir, cssFile), "utf8") : null;

mkdirSync(outDir, { recursive: true });
mkdirSync(tmpDir, { recursive: true });

const WIDTH = 1280;
const HEIGHT = 900;

function frameOf(rawName) {
  const at = rawName.lastIndexOf("@");
  if (at === -1) return { name: rawName, width: WIDTH, height: HEIGHT };
  const size = /^(\d+)x(\d+)$/.exec(rawName.slice(at + 1));
  if (!size) return { name: rawName, width: WIDTH, height: HEIGHT };
  return { name: rawName.slice(0, at), width: Number(size[1]), height: Number(size[2]) };
}

const dumps = readdirSync(shotsDir).filter((f) => f.startsWith("sp1b-") && f.endsWith(".html")).sort();
if (dumps.length === 0) {
  console.error("No sp1b-*.html dumps to shoot.");
  process.exit(1);
}

for (const dump of dumps) {
  const { name, width, height } = frameOf(dump.replace(/\.html$/, ""));
  const body = readFileSync(resolve(shotsDir, dump), "utf8");
  const standalone = /^<!doctype html>/i.test(body);
  if (!standalone && !css) {
    console.error(`No built CSS for ${dump}. Run \`pnpm exec vite build\` first.`);
    process.exit(1);
  }
  const page = standalone
    ? body
    : `<!doctype html>
<html lang="en" class="light">
<head><meta charset="utf-8"><style>${css}</style>
<style>
  html, body { background: var(--background); color: var(--foreground); }
  *, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }
</style>
</head>
<body>${body}</body>
</html>`;
  const slug = `${name}-${width}x${height}-light`;
  const htmlPath = resolve(tmpDir, `${slug}.html`);
  writeFileSync(htmlPath, page, "utf8");
  const out = resolve(outDir, `${slug}.png`);
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=2",
      `--window-size=${width},${height}`,
      "--virtual-time-budget=3000",
      "--screenshot=" + out,
      "file:///" + htmlPath.replace(/\\/g, "/"),
    ],
    { stdio: "ignore" },
  );
  console.log(`wrote ${out}`);
}

rmSync(tmpDir, { recursive: true, force: true });
