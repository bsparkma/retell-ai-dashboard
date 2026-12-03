/**
 * Bundle entry for the hygiene shared contract (H1 slice 2).
 *
 * The contract is TypeScript + zod and lives in new-dashboard/shared/hyg/. The
 * backend is plain CommonJS with NO build step (backend/Dockerfile: "no
 * transpile"), so it cannot require .ts at runtime. This entry re-exports the
 * surface the routes need; esbuild bundles it — zod included — into
 * contract.gen.cjs, which is COMMITTED so the Docker image needs no build step
 * and the backend gains no new dependency.
 *
 * Slice 1 deliberately shipped WITHOUT this. Its whole request surface was two
 * query params, and a second 650KB bundle to validate two strings was not worth
 * doubling a byte-compare guard this repo's CLAUDE.md already documents as
 * fragile under a plain `pnpm install`. Slice 2 introduces request BODIES that
 * become chart writes one slice later, and a body is exactly where a client and
 * a server most need the same schema — "the client validated it" is the RCM F3
 * finding restated as a design.
 *
 * Regenerate whenever shared/hyg changes (from new-dashboard/, so the PINNED
 * esbuild devDependency is used — never a floating npx version):
 *
 *   pnpm exec esbuild ../backend/hyg/contract.entry.ts --bundle --platform=node \
 *     --format=cjs --alias:zod=./node_modules/zod \
 *     --outfile=../backend/hyg/contract.gen.cjs
 *
 * Drift guard: new-dashboard/tests/hyg-contract-bundle.test.ts re-bundles with
 * these exact options and fails the build on any diff — a stale bundle is a red
 * build, not a discovery.
 *
 * The --alias is REQUIRED and is not optional tidiness: without it this entry's
 * own `zod` import resolves from backend/node_modules (openai's transitive zod)
 * while the contract's resolves from new-dashboard. Two zod instances in one
 * bundle silently break schema composition (".extend: expected a Zod schema").
 */
export * from "../../new-dashboard/shared/hyg/contract";
export * from "../../new-dashboard/shared/hyg/records";
// The auto-note templates and their renderer (slice 8). The composer runs
// `renderVisitNote` server-side and the visit form draws its chip rows from the
// SAME templates, which is the only way a row she can fill in and a row the note
// prints cannot drift apart. contract.ts imports from this file but deliberately
// does not re-export it — exporting a name twice here is an esbuild error.
export * from "../../new-dashboard/shared/hyg/noteTemplates";
// HN-1: the office note-line triggers, the chip → trigger mapping, the wording
// rules and the settings routes' bodies. noteTemplates.ts imports this file
// without re-exporting it, so nothing here is exported twice.
export * from "../../new-dashboard/shared/hyg/noteLines";
// The perio chart (H4 slice 10): its schema, its charting order, its counts and
// the preview the composer fingerprints. perio.ts imports from contract.ts, one
// direction only, so nothing here is exported twice.
export * from "../../new-dashboard/shared/hyg/perio";
// The perio send plan (item 12): the probe's position table, the arch-string
// predicate, the per-row rows and the read-back comparison. perioSend.ts imports
// from perio.ts and contract.ts, never the reverse.
export * from "../../new-dashboard/shared/hyg/perioSend";
// The ortho screening (item 33): its vocabularies, its schema and the ONE
// summary function the hygiene screen and the TC case both render. contract.ts
// imports it without re-exporting, so nothing here is exported twice.
export * from "../../new-dashboard/shared/hyg/orthoScreening";
// Existing treatment dispositions (Slice 2a): the CHECK vocabularies, the PUT
// body the route parses, and the Watch rule the server stamps on each item.
export * from "../../new-dashboard/shared/hyg/existingTx";
// The Practice staff page (hygienists the office manager enters): the bodies
// routes/hygStaff.js parses and the one sign-in normaliser.
export * from "../../new-dashboard/shared/hyg/staff";
// "Prescriptions needed" + "Pharmacy" (in-app only, never to Open Dental): the
// PUT body routes/hyg/visit.js parses and the caps the DB CHECKs share.
export * from "../../new-dashboard/shared/hyg/prescriptions";
// The routes compose small request shapes from contract pieces; export the SAME
// zod instance so those shapes and the contract schemas share one library
// version. ZodError is what the 400-shaping helper switches on.
export { z, ZodError } from "zod";
// How a stored tooth prints: "#30", or a primary tooth as its bare letter.
// One home for the encoding, shared with the client's tooth picker.
export * from "../../new-dashboard/shared/hyg/teeth";
// HN-2: the Additional notes box's note lines. noteTemplates.ts imports this
// file without re-exporting it, so nothing here is exported twice.
export * from "../../new-dashboard/shared/hyg/additionalNotes";
// TE-1: note templates as versioned data per office — the NoteLine schema, the
// smart-block rules (templateProblems) and the /note-templates API's shapes.
// noteTemplates.ts does not import this file, so nothing is exported twice.
export * from "../../new-dashboard/shared/hyg/noteTemplateData";
