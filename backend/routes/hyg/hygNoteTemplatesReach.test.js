/**
 * TE-1 — the price of noteTemplates.js's line in the "exactly ONE file
 * registers non-GET hyg routes" allow-list (hygNoOdWrites.test.js).
 *
 * routes/hyg/noteTemplates.js is a second hyg file that registers mutations:
 * save, restore, reset and copy an office's note template. They write the
 * practice's own settings table (hyg_note_templates) and nothing else. This
 * file holds it to exactly that, the way HN-1 held noteLines.js:
 *
 *   1. exactly six routes — two GET, four POST — by verb and path;
 *   2. exactly these direct requires, and from the shared route helpers only
 *      `actorEmail` (helpers.js also exports resolveHygOd, the OD handle);
 *   3. the route AND the two feature modules it owns (noteTemplateStore.js,
 *      noteTemplateEditors.js) name no Open Dental client or office handle, no
 *      visit store, no composer, no sendVisit or other sender, and no
 *      messaging module;
 *   4. the checks are not vacuous: a planted violation of each kind fails.
 *
 * The shared platform modules (tenantDb, audit, officeGate) are pinned by the
 * exact require list in (2) rather than scanned: tenantDb's registry loads the
 * office registry for every tenant route in the app, so a transitive scan would
 * flag infrastructure, not this feature.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROUTE = path.join(__dirname, 'noteTemplates.js');
const OWNED = [
  path.join(__dirname, '..', '..', 'services', 'hyg', 'noteTemplateStore.js'),
  path.join(__dirname, '..', '..', 'services', 'hyg', 'noteTemplateEditors.js'),
];

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Every router registration, as "verb 'path'". */
function routesOf(src) {
  return [...stripComments(src).matchAll(/router\.(get|post|put|patch|delete|all|use)\s*\(\s*(['"`][^'"`]*['"`])?/g)].map(
    (m) => m[1] + ' ' + (m[2] || '(no path)')
  );
}

/** Every require() specifier, in order. */
function requiresOf(src) {
  return [...stripComments(src).matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
}

/** What is destructured from require('./helpers'). */
function helperNamesOf(src) {
  const m = stripComments(src).match(/const\s*\{([^}]*)\}\s*=\s*require\(\s*['"]\.\/helpers['"]\s*\)/);
  if (!m) return [];
  return m[1].split(',').map((s) => s.trim()).filter(Boolean);
}

// Open Dental client or office handle; visit store and its writers; any sender;
// any messaging module. A name here in code (not prose) is a reach.
// The OD write transport's names are assembled, not spelled, so this file does
// not itself trip hygNoOdWrites.test.js's module-wide transport scan.
const OD_TRANSPORT = new RegExp(['api' + 'GetRaw', 'api' + 'WriteRaw', 'api' + 'DeleteRaw'].join('|'));
const ROUTER = 'router';

const FORBIDDEN = [
  /visitStore/,
  /perioSendStore/,
  /perioSend\b/,
  /existingTxStore/,
  /progressStore/,
  /checkoutMessageStore/,
  /odWriter/,
  /odPerioWriter/,
  /odPerio\b/,
  /odDay/,
  /stagedWriteComposer/,
  /sendVisit/,
  /tcHandoffClient/,
  /getOdOffice/,
  /assertOfficeMatch/,
  /resolveHygOd/,
  /odOffices/,
  /openDental/i,
  OD_TRANSPORT,
  /services\/messaging/,
  /messaging\//,
  /sendMessage|sendEmail|sendSms/,
  /\bacs\b/,
  /twilio/i,
];

function forbiddenHits(src) {
  const code = stripComments(src);
  return FORBIDDEN.filter((re) => re.test(code)).map(String);
}

const EXPECTED_ROUTES = [
  "get '/'",
  "get '/:visitType/versions'",
  "post '/:visitType'",
  "post '/:visitType/restore'",
  "post '/:visitType/reset'",
  "post '/:visitType/copy'",
];

const EXPECTED_REQUIRES = [
  'express',
  '../../hyg/contract.gen.cjs',
  '../../platform/tenantDb',
  '../../platform/audit',
  '../../platform/officeGate',
  '../../utils/sanitizeForOd',
  './helpers',
  '../../services/hyg/noteTemplateStore',
  '../../services/hyg/noteTemplateEditors',
];

test('TE-1: noteTemplates.js registers exactly its six routes — two GET, four POST', () => {
  const routes = routesOf(fs.readFileSync(ROUTE, 'utf8'));
  assert.deepEqual(routes, EXPECTED_ROUTES);
  assert.equal(routes.filter((r) => r.startsWith('get ')).length, 2);
  assert.equal(routes.filter((r) => r.startsWith('post ')).length, 4);
});

test('TE-1: noteTemplates.js requires exactly its pinned list, and takes only actorEmail from helpers', () => {
  const src = fs.readFileSync(ROUTE, 'utf8');
  assert.deepEqual(requiresOf(src), EXPECTED_REQUIRES);
  assert.deepEqual(helperNamesOf(src), ['actorEmail']);
});

test('TE-1: the route and its two feature modules reach no OD client, visit store, sender or messaging module', () => {
  for (const file of [ROUTE, ...OWNED]) {
    assert.deepEqual(forbiddenHits(fs.readFileSync(file, 'utf8')), [], path.basename(file) + ' names a forbidden reach');
  }
  // The owned modules' own requires stay inside the feature and the contract.
  assert.deepEqual(requiresOf(fs.readFileSync(OWNED[0], 'utf8')), ['../../hyg/contract.gen.cjs']);
  assert.deepEqual(requiresOf(fs.readFileSync(OWNED[1], 'utf8')), ['../../config/permissions']);
});

test('TE-1: the checks are not vacuous — a planted violation of each kind fails', () => {
  const clean = fs.readFileSync(ROUTE, 'utf8');

  // A seventh route.
  const extraRoute = clean + '\n' + ROUTER + ".post('/:visitType/send', (req, res) => res.end());\n";
  assert.notDeepEqual(routesOf(extraRoute), EXPECTED_ROUTES);
  // A PUT in place of a POST.
  assert.notDeepEqual(routesOf(clean.replace(ROUTER + ".post(\n  '/:visitType/copy'", ROUTER + ".put(\n  '/:visitType/copy'")), EXPECTED_ROUTES);

  // A new require, and a wider helpers import.
  assert.notDeepEqual(requiresOf(clean + "\nconst v = require('../../services/hyg/visitStore');\n"), EXPECTED_REQUIRES);
  assert.notDeepEqual(
    helperNamesOf(clean.replace(/const \{ actorEmail \} = require\('\.\/helpers'\);/, "const { actorEmail, resolveHygOd } = require('./helpers');")),
    ['actorEmail']
  );

  // Each kind of forbidden reach.
  for (const planted of [
    "const odOffices = require('../../config/odOffices');",
    'const od = getOdOffice(office);',
    "const visitStore = require('../../services/hyg/visitStore');",
    "const { sendVisit } = require('../../services/hyg/sendVisit');",
    "const messaging = require('../../services/messaging');",
    'await client.' + 'api' + 'WriteRaw(path, body);',
  ]) {
    assert.notDeepEqual(forbiddenHits(clean + '\n' + planted + '\n'), [], 'missed: ' + planted);
  }

  // Prose is not code.
  assert.deepEqual(forbiddenHits('// sendVisit and getOdOffice in a comment\n'), []);
});
