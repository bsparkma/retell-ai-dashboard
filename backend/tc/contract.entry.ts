/**
 * Bundle entry for the TC shared contract (Slice 3).
 *
 * The strict TC contract is TypeScript + zod and lives in
 * new-dashboard/shared/tc/ (design authority, PR #23). The backend is plain
 * CommonJS with NO build step (see backend/Dockerfile: "no transpile"), so it
 * cannot require .ts at runtime. This entry re-exports the contract surface the
 * routes need; esbuild bundles it (zod included) into contract.gen.cjs, which
 * is COMMITTED so the Docker image needs no build step and the backend gains
 * no new dependency.
 *
 * Regenerate whenever shared/tc changes (from new-dashboard/, so the PINNED
 * esbuild devDependency is used — never a floating npx version):
 *
 *   pnpm exec esbuild ../backend/tc/contract.entry.ts --bundle --platform=node \
 *     --format=cjs --alias:zod=./node_modules/zod \
 *     --outfile=../backend/tc/contract.gen.cjs
 *
 * Drift guard: new-dashboard/tests/tc-contract-bundle.test.ts re-bundles with
 * these exact options and fails the build on any diff — a stale bundle is a
 * red build, not a discovery.
 *
 * The --alias is REQUIRED: without it this entry's own `zod` import resolves
 * from backend/node_modules (openai's transitive zod) while the contract's
 * resolves from new-dashboard — two zod instances in one bundle silently break
 * schema composition (".extend: expected a Zod schema").
 *
 * legacy.ts is deliberately NOT exported — legacy-JSON mapping belongs to the
 * Slice 2 importer, not the API surface.
 */
export * from "../../new-dashboard/shared/tc/contract";
export * from "../../new-dashboard/shared/tc/rows";
export * from "../../new-dashboard/shared/tc/emailBlocks";
// Patient messaging (item 38): drafts, the consent gate vocabulary, bodies.
export * from "../../new-dashboard/shared/tc/messaging";
// Email rendering (item 40): the ONE block-model → HTML implementation, shared
// with the dashboard's preview helpers.
export * from "../../new-dashboard/shared/tc/emailRender";
// Nurture campaigns v1 (item 47): the frozen tracks, presets, caps and copy.
export * from "../../new-dashboard/shared/tc/nurture";
// The checkout handoff and the intake-kind / source-key vocabulary (item 49).
export * from "../../new-dashboard/shared/tc/checkout";
// CO-6 / CO-7: "Route to…" from a checkout card, and the ask-hygiene thread.
export * from "../../new-dashboard/shared/tc/checkoutRouting";
// HM-1: the private "Message to checkout" from the hygienist.
export * from "../../new-dashboard/shared/tc/checkoutMessages";
// In-app alert preferences (item 51).
export * from "../../new-dashboard/shared/tc/notifications";
// Referrals (items 52-55): status/urgency vocabulary, directory, settings.
export * from "../../new-dashboard/shared/tc/referrals";
// The office email identity (R5c): reply-to, practice name and phone.
export * from "../../new-dashboard/shared/tc/emailIdentity";
// The provider directory (referring provider / pre-auth doctor) and the
// pre-auth "Start case" body.
export * from "../../new-dashboard/shared/tc/providers";
// Print templates (CO-3): the excuse and appointment card, their closed
// placeholder menu and the one composer the preview and the PDF share.
export * from "../../new-dashboard/shared/tc/printTemplates";
// Print template styling (CO-3b): the closed styling schema and the ONE layout
// engine the PDF and the Settings preview both draw from.
export * from "../../new-dashboard/shared/tc/printStyling";
// Referral note templates: per-office prefill wording, its closed placeholder
// menu and the validator a save with an unknown placeholder is refused by.
export * from "../../new-dashboard/shared/tc/referralTemplates";
// Next touch: the earliest pending follow-up per open case, its open-status
// test, and the human status route's nextTouch body. One derivation for
// server and dashboard.
export * from "../../new-dashboard/shared/tc/nextTouch";
// The TC patient email library (EL-1): the office's wording answers, their
// one-code-per-failure validator, and the catalog / profile / preview shapes.
export * from "../../new-dashboard/shared/tc/emailLibrary";
// CB-T: the consult's case types and content blocks — vocabulary, plain-text
// rules, the approval hash, CareIN's shipped library and the office merge.
export * from "../../new-dashboard/shared/tc/consultContent";
// CB-P1: the patient plan page — its frozen snapshot, the one builder and the
// one renderer the public page and the coordinator's preview share, and the
// plan's money math (moved from the dashboard so both sides compute alike).
export * from "../../new-dashboard/shared/tc/planMoney";
export * from "../../new-dashboard/shared/tc/planPage";
// CB-A: "Accept this plan" — the consent hash, the accept form, the section and
// the printable record, the device label and the ready-made chart-note wording.
export * from "../../new-dashboard/shared/tc/planAccept";
// CB-P2: the office logo — its allowed types, size limits, the magic-byte
// reader the upload route refuses by, and the settings card's shapes.
export * from "../../new-dashboard/shared/tc/officeLogo";
// The routes compose small request shapes (status-transition bodies, complete/
// reschedule payloads) from contract pieces; export the SAME zod instance so
// those shapes and the contract schemas share one library version.
export { z, ZodError } from "zod";
// How a stored tooth prints: "#30", or a primary tooth as its bare letter.
// One home for the encoding, shared with the client's tooth picker.
export * from "../../new-dashboard/shared/hyg/teeth";
