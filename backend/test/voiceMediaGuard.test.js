'use strict';

/**
 * VOICE MEDIA IS NEVER RETAINED — a red-list rail, enforced by source scan.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS EXISTS, AND WHY IT OUTLIVES THE VOICE LAB
 * ═════════════════════════════════════════════════════════════════════════════
 * Voice decision V-2: media is never persisted. Azure's real-time and fast
 * speech-to-text retain nothing by default. The 2026-10-06 Azure inspection
 * found the ways that changes, and every one of them is a NAME in code:
 *
 *   - the SDK's audio-logging switch (`enableAudioLogging()`, or the
 *     `SpeechServiceConnection_EnableAudioLogging` property) — 30-day retention
 *   - `storeAudio=true` on a request
 *   - a custom-model endpoint with content logging (`contentLoggingEnabled`,
 *     and the SDK's custom-model hooks `endpointId` / `fromEndpoint`)
 *   - a batch job told where to drop results (`destinationContainerUrl`)
 *   - `setServiceProperty`, the SDK's generic way to set any of the above
 *
 * So the rail is: none of those names appears in backend/ or the dashboard;
 * no code writes audio to disk or /data; the browser never records audio
 * locally (MediaRecorder); and the Speech SDK is imported in exactly ONE
 * dashboard file.
 *
 * ITEM 35 (perio voice) is the inheritance this header promised. The lab's
 * session moved to lib/speech/speechSession.ts and became the ONE shared
 * session that both the lab page and the perio sheet load; SDK_ALLOWED moved
 * with it and is STILL one entry. Neither page may import the SDK itself, and
 * the old path may not come back — both are planted below and both fail. The
 * perio voice files are named in VOICE_FILES and held to the same
 * no-persistence rule as the lab's.
 *
 * VD-1 (notes dictation) adds two files to VOICE_FILES — the dictation UI and
 * its phrase list — and NOTHING to SDK_ALLOWED: dictation goes through the same
 * shared session. A plant below proves the dictation UI is held to both rules.
 *
 * The scan is a function over two roots, so the "it bites" tests below can run
 * it over a planted copy and watch it fail — the same proof item 32's audit
 * test gave. A guard that has never been seen to fail proves nothing.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BACKEND_ROOT = path.join(__dirname, '..');
const DASHBOARD_ROOT = path.join(__dirname, '..', '..', 'new-dashboard');
const DASHBOARD_DIRS = ['client', 'shared', 'server'];
const SOURCE_EXT = /\.(c|m)?(j|t)sx?$/;
const SDK = 'microsoft-cognitiveservices-speech-sdk';

/** The only dashboard file allowed to import the Speech SDK (posix, relative to new-dashboard/). */
const SDK_ALLOWED = Object.freeze(['client/src/lib/speech/speechSession.ts']);

/** Names that turn on Azure-side retention. Case-insensitive. */
const RETENTION_NAMES = Object.freeze([
  ['enableAudioLogging', /enableAudioLogging/i],
  ['storeAudio', /storeAudio/i],
  ['contentLoggingEnabled', /contentLoggingEnabled/i],
  ['destinationContainerUrl', /destinationContainerUrl/i],
  ['setServiceProperty', /setServiceProperty/i],
  // No \b: the SDK's property form is `SpeechServiceConnection_EndpointId`,
  // and `_` is a word character, so a word boundary would let it through.
  ['endpointId (custom model)', /endpointId/i],
  ['fromEndpoint (custom model)', /fromEndpoint/i],
]);

/** A disk write on a line that names audio. */
const DISK_WRITE = /\b(writeFile|writeFileSync|createWriteStream|appendFile|appendFileSync)\s*\(/;
const AUDIO_WORD = /audio|recording|\.(wav|mp3|pcm|webm|ogg|m4a|opus|flac)\b/i;

/** The lab's own files may not touch persistence of any kind. */
const LAB_FILE = /(^|\/)(voiceLab|voicelab)(\/|\.|$)/;

/**
 * Item 35: perio voice's files, by NAME (tree-prefixed posix paths), held to the
 * same rule. Named rather than matched by a pattern so a test can assert each
 * one exists — a list that silently stopped matching would guard nothing.
 * HygPerio.tsx is deliberately NOT here: it keeps a legend preference in
 * localStorage, which is why the voice UI is its own file.
 */
const VOICE_FILES = Object.freeze([
  'backend/config/hygVoice.js',
  'backend/routes/hyg/voice.js',
  'backend/services/hyg/voiceBudget.js',
  'new-dashboard/client/src/lib/speech/speechSession.ts',
  'new-dashboard/client/src/features/hyg/perio/voiceGrammar.ts',
  'new-dashboard/client/src/features/hyg/perio/PerioVoiceEntry.tsx',
  // VD-1: the notes box's dictation. AdditionalNotesField.tsx is NOT here: it
  // holds no audio and no speech text of its own — it is the plain box.
  'new-dashboard/client/src/features/hyg/visit/NoteDictation.tsx',
  'new-dashboard/client/src/features/hyg/visit/dictationPhrases.ts',
]);
const LAB_PERSISTENCE = Object.freeze([
  ['fs module', /require\(\s*['"](node:)?fs(\/promises)?['"]\s*\)|from\s+['"](node:)?fs/],
  ['localStorage', /\blocalStorage\b/],
  ['sessionStorage', /\bsessionStorage\b/],
  ['indexedDB', /\bindexedDB\b/],
  ['a /data path', /['"`]\/data\b/],
  ['createObjectURL', /createObjectURL/],
]);

/**
 * Strip comments — used ONLY for the two heuristic rules (audio disk writes,
 * lab persistence), where prose like "never write the recording to disk" would
 * otherwise trip them. The red-list names, the SDK import and MediaRecorder are
 * matched against the RAW source: a regex comment-stripper cannot know about
 * strings, so `"src/*"` followed by code would hide that code. Matching raw
 * means a red-list name cannot be hidden, and the price is that no comment may
 * name one either — explain the rule without spelling the call.
 */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** Every source file under `root`, skipping node_modules, build output, and dotdirs. */
function walk(root) {
  const out = [];
  if (!fs.existsSync(root)) return out;
  const visit = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === 'dist' || ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) visit(full);
      else if (SOURCE_EXT.test(ent.name)) out.push(full);
    }
  };
  visit(root);
  return out;
}

/**
 * Scan both trees. Returns offenders as `{ file, rule }` with posix paths
 * relative to their root, prefixed `backend/` or `new-dashboard/`.
 *
 * @param {{ backendRoot: string, dashboardRoot: string, self?: string }} roots
 */
function scan({ backendRoot, dashboardRoot, self = __filename }) {
  /** @type {{ file: string, rule: string }[]} */
  const offenders = [];
  /** @type {string[]} */
  const sdkImporters = [];

  const files = [
    ...walk(backendRoot).map((f) => ({ f, tree: 'backend', root: backendRoot })),
    ...DASHBOARD_DIRS.flatMap((d) =>
      walk(path.join(dashboardRoot, d)).map((f) => ({ f, tree: 'new-dashboard', root: dashboardRoot }))
    ),
  ];

  for (const { f, tree, root } of files) {
    if (path.resolve(f) === path.resolve(self)) continue; // this file names the red list to define it
    const rel = path.relative(root, f).split(path.sep).join('/');
    const label = `${tree}/${rel}`;
    const raw = fs.readFileSync(f, 'utf8');
    const code = stripComments(raw);
    const isTest = /\.test\.(c|m)?(j|t)sx?$/.test(rel) || rel.startsWith('test/') || rel.startsWith('tests/');

    for (const [rule, re] of RETENTION_NAMES) {
      if (re.test(raw)) offenders.push({ file: label, rule });
    }

    if (raw.includes(SDK)) {
      if (tree === 'backend') offenders.push({ file: label, rule: 'speech SDK imported in the backend' });
      else sdkImporters.push(rel);
    }

    if (tree === 'new-dashboard' && /\bMediaRecorder\b/.test(raw)) {
      offenders.push({ file: label, rule: 'MediaRecorder (local audio recording)' });
    }

    if (!isTest) {
      for (const line of code.split('\n')) {
        if (DISK_WRITE.test(line) && AUDIO_WORD.test(line)) {
          offenders.push({ file: label, rule: 'writes audio to disk' });
          break;
        }
      }
    }

    if (LAB_FILE.test(rel) && !isTest) {
      for (const [rule, re] of LAB_PERSISTENCE) {
        if (re.test(code)) offenders.push({ file: label, rule: `lab file names ${rule}` });
      }
    } else if (VOICE_FILES.includes(label)) {
      for (const [rule, re] of LAB_PERSISTENCE) {
        if (re.test(code)) offenders.push({ file: label, rule: `voice file names ${rule}` });
      }
    }
  }

  for (const rel of sdkImporters) {
    if (!SDK_ALLOWED.includes(rel)) {
      offenders.push({ file: `new-dashboard/${rel}`, rule: 'speech SDK imported outside the shared speech session' });
    }
  }

  return { offenders, sdkImporters, fileCount: files.length };
}

// ── the real tree ───────────────────────────────────────────────────────────

test('the scan is scanning something: both trees, and the one SDK file really imports it', () => {
  const { sdkImporters, fileCount } = scan({ backendRoot: BACKEND_ROOT, dashboardRoot: DASHBOARD_ROOT });
  assert.ok(fileCount > 200, 'expected hundreds of source files across both trees, found ' + fileCount);
  assert.ok(
    fs.existsSync(path.join(DASHBOARD_ROOT, 'client', 'src', 'App.tsx')),
    'the dashboard tree is present, so its half of the scan is not vacuous'
  );
  assert.deepEqual(sdkImporters, [...SDK_ALLOWED], 'the allow-listed file is the SDK importer, and the only one');
});

test('item 35: every named voice file exists, so the no-persistence rule over them is not vacuous', () => {
  const root = path.join(BACKEND_ROOT, '..');
  for (const label of VOICE_FILES) {
    assert.ok(fs.existsSync(path.join(root, ...label.split('/'))), label + ' is missing — rename it here too');
  }
  assert.ok(
    !fs.existsSync(path.join(DASHBOARD_ROOT, 'client', 'src', 'pages', 'voicelab', 'speechSession.ts')),
    'the lab session moved to lib/speech; the old copy must not linger'
  );
});

test('RED LIST: nothing in backend/ or the dashboard can turn on Azure-side audio or text retention', () => {
  const { offenders } = scan({ backendRoot: BACKEND_ROOT, dashboardRoot: DASHBOARD_ROOT });
  assert.deepEqual(offenders, []);
});

test('the backend does not depend on the Speech SDK at all', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(BACKEND_ROOT, 'package.json'), 'utf8'));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  assert.ok(!(SDK in deps), 'backend/package.json lists ' + SDK);
});

test('the dashboard pins the Speech SDK to an exact version', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(DASHBOARD_ROOT, 'package.json'), 'utf8'));
  const spec = (pkg.dependencies || {})[SDK];
  assert.match(String(spec), /^\d+\.\d+\.\d+$/, 'expected an exact pin, found ' + spec);
});

// ── it bites ────────────────────────────────────────────────────────────────

/**
 * A planted copy: the real voice lab session file and a real backend route,
 * copied into a temp tree, with one line added. The scan must name it.
 */
function plantedTree({
  sessionAppend = '',
  homeAppend = '',
  backendAppend = '',
  labBackendAppend = '',
  perioVoiceAppend = '',
  dictationAppend = '',
  hygVoiceBackendAppend = '',
  oldSessionContent = null,
}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-guard-'));
  const backendRoot = path.join(root, 'backend');
  const dashboardRoot = path.join(root, 'new-dashboard');
  const copy = (from, to, append) => {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, fs.readFileSync(from, 'utf8') + (append ? '\n' + append + '\n' : ''));
  };
  copy(
    path.join(DASHBOARD_ROOT, 'client', 'src', 'lib', 'speech', 'speechSession.ts'),
    path.join(dashboardRoot, 'client', 'src', 'lib', 'speech', 'speechSession.ts'),
    sessionAppend
  );
  copy(
    path.join(DASHBOARD_ROOT, 'client', 'src', 'features', 'hyg', 'perio', 'PerioVoiceEntry.tsx'),
    path.join(dashboardRoot, 'client', 'src', 'features', 'hyg', 'perio', 'PerioVoiceEntry.tsx'),
    perioVoiceAppend
  );
  copy(
    path.join(DASHBOARD_ROOT, 'client', 'src', 'features', 'hyg', 'visit', 'NoteDictation.tsx'),
    path.join(dashboardRoot, 'client', 'src', 'features', 'hyg', 'visit', 'NoteDictation.tsx'),
    dictationAppend
  );
  copy(
    path.join(BACKEND_ROOT, 'routes', 'hyg', 'voice.js'),
    path.join(backendRoot, 'routes', 'hyg', 'voice.js'),
    hygVoiceBackendAppend
  );
  if (oldSessionContent !== null) {
    // The lab session's OLD home, recreated — the allow-list must have MOVED, not grown.
    const old = path.join(dashboardRoot, 'client', 'src', 'pages', 'voicelab', 'speechSession.ts');
    fs.mkdirSync(path.dirname(old), { recursive: true });
    fs.writeFileSync(old, oldSessionContent);
  }
  copy(
    path.join(DASHBOARD_ROOT, 'client', 'src', 'pages', 'Home.tsx'),
    path.join(dashboardRoot, 'client', 'src', 'pages', 'Home.tsx'),
    homeAppend
  );
  copy(path.join(BACKEND_ROOT, 'routes', 'mango.js'), path.join(backendRoot, 'routes', 'mango.js'), backendAppend);
  copy(
    path.join(BACKEND_ROOT, 'routes', 'voiceLab.js'),
    path.join(backendRoot, 'routes', 'voiceLab.js'),
    labBackendAppend
  );
  return { backendRoot, dashboardRoot };
}

test('it bites: the unplanted copy is clean, so any failure below comes from the plant', () => {
  const { offenders, sdkImporters } = scan(plantedTree({}));
  assert.deepEqual(offenders, []);
  assert.deepEqual(sdkImporters, [...SDK_ALLOWED]);
});

test('it bites: enableAudioLogging planted in a copy of the lab session FAILS the guard', () => {
  const { offenders } = scan(plantedTree({ sessionAppend: 'speechConfig.enableAudioLogging();' }));
  assert.deepEqual(offenders, [
    { file: 'new-dashboard/client/src/lib/speech/speechSession.ts', rule: 'enableAudioLogging' },
  ]);
});

test('it bites: every red-list name is caught, in either tree', () => {
  const plants = [
    ['speechConfig.setProperty(PropertyId.SpeechServiceConnection_EnableAudioLogging, "true");', 'enableAudioLogging'],
    ['const body = { storeAudio: true };', 'storeAudio'],
    ['const props = { contentLoggingEnabled: true };', 'contentLoggingEnabled'],
    ['const job = { destinationContainerUrl: "https://x" };', 'destinationContainerUrl'],
    ['speechConfig.setServiceProperty("x", "y", 0);', 'setServiceProperty'],
    ['speechConfig.endpointId = "custom";', 'endpointId (custom model)'],
    ['speechConfig.setProperty(PropertyId.SpeechServiceConnection_EndpointId, "custom");', 'endpointId (custom model)'],
    ['SpeechConfig.fromEndpoint(new URL("https://x"));', 'fromEndpoint (custom model)'],
  ];
  for (const [line, rule] of plants) {
    const dash = scan(plantedTree({ sessionAppend: line })).offenders.map((o) => o.rule);
    assert.ok(dash.includes(rule), `dashboard plant "${line}" → ${JSON.stringify(dash)}`);
    const back = scan(plantedTree({ backendAppend: line })).offenders.map((o) => o.rule);
    assert.ok(back.includes(rule), `backend plant "${line}" → ${JSON.stringify(back)}`);
  }
});

test('it bites: importing the Speech SDK outside the lab session, or in the backend', () => {
  const dash = scan(plantedTree({ homeAppend: `import { SpeechConfig } from "${SDK}";` }));
  assert.deepEqual(dash.offenders, [
    { file: 'new-dashboard/client/src/pages/Home.tsx', rule: 'speech SDK imported outside the shared speech session' },
  ]);
  const back = scan(plantedTree({ backendAppend: `const sdk = require('${SDK}');` }));
  assert.deepEqual(back.offenders, [{ file: 'backend/routes/mango.js', rule: 'speech SDK imported in the backend' }]);
});

test('it bites: writing audio to disk or /data, and recording audio in the browser', () => {
  const disk = scan(plantedTree({ backendAppend: "fs.writeFileSync('/data/call-audio.wav', buf);" }));
  assert.deepEqual(disk.offenders, [{ file: 'backend/routes/mango.js', rule: 'writes audio to disk' }]);

  const stream = scan(plantedTree({ backendAppend: 'fs.createWriteStream(recordingPath);' }));
  assert.deepEqual(stream.offenders, [{ file: 'backend/routes/mango.js', rule: 'writes audio to disk' }]);

  const rec = scan(plantedTree({ homeAppend: 'const r = new MediaRecorder(stream);' }));
  assert.deepEqual(rec.offenders, [
    { file: 'new-dashboard/client/src/pages/Home.tsx', rule: 'MediaRecorder (local audio recording)' },
  ]);
});

test('it bites: a lab file that reaches for any persistence at all', () => {
  const ls = scan(plantedTree({ sessionAppend: 'localStorage.setItem("lastRun", "x");' })).offenders;
  assert.deepEqual(ls, [
    { file: 'new-dashboard/client/src/lib/speech/speechSession.ts', rule: 'voice file names localStorage' },
  ]);
  const fsReq = scan(plantedTree({ labBackendAppend: "const fs = require('fs');" })).offenders;
  assert.deepEqual(fsReq, [{ file: 'backend/routes/voiceLab.js', rule: 'lab file names fs module' }]);
  const data = scan(plantedTree({ labBackendAppend: "const out = '/data/voicelab';" })).offenders;
  assert.deepEqual(data, [{ file: 'backend/routes/voiceLab.js', rule: 'lab file names a /data path' }]);
});

test('it bites: a red-list name cannot be hidden behind comment-looking strings or in a comment', () => {
  // A string holding "/*" used to swallow the code after it in a comment strip.
  const hidden = scan(
    plantedTree({ sessionAppend: 'const g = "src/*";\nspeechConfig.enableAudioLogging();\n/* ok */' })
  ).offenders;
  assert.deepEqual(hidden, [
    { file: 'new-dashboard/client/src/lib/speech/speechSession.ts', rule: 'enableAudioLogging' },
  ]);
  // Raw matching: even prose naming the call is refused, so nothing can be "commented" past it.
  const commented = scan(plantedTree({ sessionAppend: '// speechConfig.enableAudioLogging();' })).offenders;
  assert.equal(commented.length, 1);
});

test('the heuristic rules still ignore prose: a comment about not saving recordings is not a disk write', () => {
  const prose = scan(plantedTree({ backendAppend: '// never writeFile( the recording to disk' })).offenders;
  assert.deepEqual(prose, []);
});

// ── item 35: the widened tree still bites ───────────────────────────────────

test('item 35 bites: the PERIO voice UI importing the SDK itself FAILS — it must go through the shared session', () => {
  const { offenders } = scan(plantedTree({ perioVoiceAppend: `import { SpeechConfig } from "${SDK}";` }));
  assert.deepEqual(offenders, [
    {
      file: 'new-dashboard/client/src/features/hyg/perio/PerioVoiceEntry.tsx',
      rule: 'speech SDK imported outside the shared speech session',
    },
  ]);
});

test("item 35 bites: the lab session's OLD path coming back with the SDK FAILS — the allow-list moved, it did not grow", () => {
  const { offenders, sdkImporters } = scan(
    plantedTree({ oldSessionContent: `import { SpeechConfig } from "${SDK}";\nexport const x = SpeechConfig;\n` })
  );
  assert.deepEqual(offenders, [
    {
      file: 'new-dashboard/client/src/pages/voicelab/speechSession.ts',
      rule: 'speech SDK imported outside the shared speech session',
    },
  ]);
  assert.equal(sdkImporters.length, 2, 'both importers were seen; only the shared one is allowed');
});

test('item 35 bites: a red-list name planted in the perio voice UI or its backend route FAILS', () => {
  const ui = scan(plantedTree({ perioVoiceAppend: 'speechConfig.enableAudioLogging();' })).offenders;
  assert.deepEqual(ui, [
    { file: 'new-dashboard/client/src/features/hyg/perio/PerioVoiceEntry.tsx', rule: 'enableAudioLogging' },
  ]);
  const route = scan(plantedTree({ hygVoiceBackendAppend: 'const body = { storeAudio: true };' })).offenders;
  assert.deepEqual(route, [{ file: 'backend/routes/hyg/voice.js', rule: 'storeAudio' }]);
});

test('item 35 bites: a perio voice file reaching for persistence or recording FAILS', () => {
  const ls = scan(plantedTree({ perioVoiceAppend: 'localStorage.setItem("voiceArmed", "1");' })).offenders;
  assert.deepEqual(ls, [
    { file: 'new-dashboard/client/src/features/hyg/perio/PerioVoiceEntry.tsx', rule: 'voice file names localStorage' },
  ]);
  const ss = scan(plantedTree({ perioVoiceAppend: 'sessionStorage.setItem("heard", text);' })).offenders;
  assert.deepEqual(ss, [
    { file: 'new-dashboard/client/src/features/hyg/perio/PerioVoiceEntry.tsx', rule: 'voice file names sessionStorage' },
  ]);
  const fsReq = scan(plantedTree({ hygVoiceBackendAppend: "const fs = require('fs');" })).offenders;
  assert.deepEqual(fsReq, [{ file: 'backend/routes/hyg/voice.js', rule: 'voice file names fs module' }]);
  const rec = scan(plantedTree({ perioVoiceAppend: 'const r = new MediaRecorder(stream);' })).offenders;
  assert.deepEqual(rec, [
    { file: 'new-dashboard/client/src/features/hyg/perio/PerioVoiceEntry.tsx', rule: 'MediaRecorder (local audio recording)' },
  ]);
});

// ── VD-1: the notes dictation is held to the same rules ─────────────────────

test('VD-1 bites: the notes dictation importing the SDK itself, or reaching for storage or a recorder, FAILS', () => {
  const file = 'new-dashboard/client/src/features/hyg/visit/NoteDictation.tsx';
  const sdkImport = scan(plantedTree({ dictationAppend: `import { SpeechConfig } from "${SDK}";` })).offenders;
  assert.deepEqual(sdkImport, [{ file, rule: 'speech SDK imported outside the shared speech session' }]);
  const ls = scan(plantedTree({ dictationAppend: 'localStorage.setItem("voiceToken", token);' })).offenders;
  assert.deepEqual(ls, [{ file, rule: 'voice file names localStorage' }]);
  const ss = scan(plantedTree({ dictationAppend: 'sessionStorage.setItem("heard", text);' })).offenders;
  assert.deepEqual(ss, [{ file, rule: 'voice file names sessionStorage' }]);
  const idb = scan(plantedTree({ dictationAppend: 'indexedDB.open("notes");' })).offenders;
  assert.deepEqual(idb, [{ file, rule: 'voice file names indexedDB' }]);
  const rec = scan(plantedTree({ dictationAppend: 'const r = new MediaRecorder(stream);' })).offenders;
  assert.deepEqual(rec, [{ file, rule: 'MediaRecorder (local audio recording)' }]);
  const red = scan(plantedTree({ dictationAppend: 'speechConfig.enableAudioLogging();' })).offenders;
  assert.deepEqual(red, [{ file, rule: 'enableAudioLogging' }]);
});
