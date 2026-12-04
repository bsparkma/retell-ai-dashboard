/**
 * VD-1 — the phrase list the Additional notes dictation hands Azure Speech.
 *
 * A phrase list BIASES recognition toward these words; it does not limit it,
 * so anything else she says is still written down. Static and synthetic: dental
 * vocabulary only — no names, no patients, nothing from a chart. It is sent to
 * Azure with each dictation session and nowhere else.
 */
export const DICTATION_PHRASES: readonly string[] = Object.freeze([
  "periodontal",
  "periodontitis",
  "gingivitis",
  "gingival",
  "calculus",
  "plaque",
  "subgingival",
  "supragingival",
  "furcation",
  "recession",
  "bleeding on probing",
  "pocket depths",
  "prophy",
  "periodontal maintenance",
  "scaling and root planing",
  "fluoride varnish",
  "bitewings",
  "panoramic",
  "occlusal",
  "interproximal",
  "mesial",
  "distal",
  "buccal",
  "lingual",
  "facial",
  "xerostomia",
  "bruxism",
  "sealant",
  "Cavitron",
  "chlorhexidine",
  "oral hygiene instructions",
  "home care",
]);
