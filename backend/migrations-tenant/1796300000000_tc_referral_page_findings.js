'use strict';

/**
 * SP-1b — findings from the specialist, sent back through the secure referral
 * page (routes/referralPageWebhooks.js, POST /p/findings).
 *
 * One submission = ONE correspondence event (direction 'from', party
 * 'specialist', channel 'secure_page', actor system:specialist-page) plus 0–5
 * attachment rows linked to it. Append-only, like every referral event.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_referral_events
 * ═════════════════════════════════════════════════════════════════════════════
 *   correspondence_channel CHECK   R6.9's four + 'secure_page'. Equal to
 *                                  TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS
 *                                  in shared/tc/referrals.ts (the staff list,
 *                                  TC_REFERRAL_CORRESPONDENCE_CHANNELS, stays
 *                                  the four: staff can never log 'secure_page').
 *   correspondence_note CHECK      R6.9's rule (1–2000 characters, trimmed), OR
 *                                  a 'secure_page' row with a note of at most
 *                                  2000 characters — a specialist may send files
 *                                  with no note at all (the route refuses a
 *                                  submission with neither).
 *   secure_page CHECK (new)        a 'secure_page' row is a correspondence row
 *                                  FROM the specialist, written by the page's
 *                                  actor and nobody else. Written with IS NOT
 *                                  DISTINCT FROM throughout, so a NULL verb,
 *                                  direction or party cannot slip through (the
 *                                  #359 lesson: a CHECK that evaluates to NULL
 *                                  PASSES).
 *   UNIQUE (office_id, referral_id, event_id)  (new) — the target of the
 *                                  attachments' composite FK below. event_id is
 *                                  already the PK, so this refuses nothing that
 *                                  exists; it lets the FK say "an event of THIS
 *                                  referral in THIS office".
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_referral_attachments
 * ═════════════════════════════════════════════════════════════════════════════
 *   source text NOT NULL DEFAULT 'staff'     'staff' | 'specialist_page'. Every
 *                                  existing row is 'staff' (the default fills
 *                                  it; no data is rewritten).
 *   correspondence_event_id uuid NULL        the submission a specialist file
 *                                  came with. Composite FK (office_id,
 *                                  referral_id, correspondence_event_id) →
 *                                  tc_referral_events(office_id, referral_id,
 *                                  event_id): a file can never point at another
 *                                  referral's or another office's event. No ON
 *                                  DELETE: an event with files cannot be deleted
 *                                  on its own (the referral's own cascade
 *                                  removes both together, and only a never-sent
 *                                  draft can be deleted — a draft never has
 *                                  specialist files).
 *   source CHECK                   the two literals.
 *   source_event CHECK             (source = 'specialist_page') =
 *                                  (correspondence_event_id IS NOT NULL): a
 *                                  specialist file always has its submission, a
 *                                  staff file never has one. Two-valued (source
 *                                  is NOT NULL; IS NOT NULL never yields NULL).
 *   specialist_type CHECK          a specialist file is a PDF, PNG or JPEG only
 *                                  (equal to TC_REFERRAL_FINDINGS_FILE_TYPES);
 *                                  staff files keep R4's five types.
 *   specialist_actor CHECK         a specialist file is uploaded by
 *                                  system:specialist-page and nobody else.
 *
 * The 5-file caps (staff 5, specialist 5, counted separately) are enforced
 * by the routes under a row lock on the referral, as R4's has always been.
 *
 * CHECK LITERALS INLINE (house rule). No CHECK names an office key.
 *
 * GRANTS: none in this migration, deliberately. No table is created; the
 * app role's table-level SELECT, INSERT, UPDATE, DELETE on both tables
 * (1791800000000) already covers columns added later, and widening or
 * narrowing them is not this change. The verifier proves carein_app can
 * write a specialist row and its event through the real store.
 *
 * DOWN refuses (RAISE) while any 'secure_page' event or 'specialist_page' file
 * exists: dropping them would lose what a specialist sent and orphan the
 * bytes in storage. Empty, it restores R6.9's CHECKs exactly.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time
 * was 1796200000000_hyg_note_lines.js (#371, merged 2026-12-01); this sorts
 * strictly above it. Re-checked at push (docs/reports/feature-referral-page-
 * findings.md).
 *
 * Proven against real Postgres by scripts/referral-page-findings-verify-queries.js
 * (CI runs it after migrate), which nests the HN-1 verifier's down/up (and
 * everything that nests) so none of them SKIPs.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const EVENTS = 'tc_referral_events';
const ATTACHMENTS = 'tc_referral_attachments';

const CHANNEL_CHECK = 'tc_referral_events_correspondence_channel_check';
const NOTE_CHECK = 'tc_referral_events_correspondence_note_check';
const SECURE_PAGE_CHECK = 'tc_referral_events_secure_page_check';
const EVENT_UNIQUE = 'tc_referral_events_office_referral_event_unique';

const SOURCE_CHECK = 'tc_referral_attachments_source_check';
const SOURCE_EVENT_CHECK = 'tc_referral_attachments_source_event_check';
const SPECIALIST_TYPE_CHECK = 'tc_referral_attachments_specialist_type_check';
const SPECIALIST_ACTOR_CHECK = 'tc_referral_attachments_specialist_actor_check';
const EVENT_FK = 'tc_referral_attachments_correspondence_event_fk';

/** R6.9's CHECKs (1793100000000), restored by down(). */
const R69_CHANNEL_CHECK = "correspondence_channel IS NULL OR correspondence_channel IN ('phone', 'email', 'fax', 'other')";
const R69_NOTE_CHECK = "verb IS DISTINCT FROM 'correspondence' OR char_length(btrim(note)) BETWEEN 1 AND 2000";

exports.EVENTS = EVENTS;
exports.ATTACHMENTS = ATTACHMENTS;
exports.CHANNEL_CHECK = CHANNEL_CHECK;
exports.NOTE_CHECK = NOTE_CHECK;
exports.SECURE_PAGE_CHECK = SECURE_PAGE_CHECK;
exports.EVENT_UNIQUE = EVENT_UNIQUE;
exports.SOURCE_CHECK = SOURCE_CHECK;
exports.SOURCE_EVENT_CHECK = SOURCE_EVENT_CHECK;
exports.SPECIALIST_TYPE_CHECK = SPECIALIST_TYPE_CHECK;
exports.SPECIALIST_ACTOR_CHECK = SPECIALIST_ACTOR_CHECK;
exports.EVENT_FK = EVENT_FK;
exports.R69_CHANNEL_CHECK = R69_CHANNEL_CHECK;
exports.R69_NOTE_CHECK = R69_NOTE_CHECK;

/** @param {MigrationBuilder} pgm */
exports.up = (pgm) => {
  // ── events: the channel, the note rule, who may write a secure_page row ──
  pgm.dropConstraint(EVENTS, CHANNEL_CHECK, { ifExists: true });
  pgm.addConstraint(EVENTS, CHANNEL_CHECK, {
    check: "correspondence_channel IS NULL OR correspondence_channel IN ('phone', 'email', 'fax', 'other', 'secure_page')",
  });
  pgm.dropConstraint(EVENTS, NOTE_CHECK, { ifExists: true });
  pgm.addConstraint(EVENTS, NOTE_CHECK, {
    check:
      "verb IS DISTINCT FROM 'correspondence' OR char_length(btrim(note)) BETWEEN 1 AND 2000 OR (correspondence_channel IS NOT DISTINCT FROM 'secure_page' AND char_length(note) <= 2000)",
  });
  pgm.addConstraint(EVENTS, SECURE_PAGE_CHECK, {
    check:
      "correspondence_channel IS DISTINCT FROM 'secure_page' OR (verb IS NOT DISTINCT FROM 'correspondence' AND correspondence_direction IS NOT DISTINCT FROM 'from' AND correspondence_party IS NOT DISTINCT FROM 'specialist' AND actor = 'system:specialist-page')",
  });
  pgm.addConstraint(EVENTS, EVENT_UNIQUE, { unique: ['office_id', 'referral_id', 'event_id'] });

  // ── attachments: where a file came from, and its submission ──────────────
  pgm.addColumns(ATTACHMENTS, {
    source: { type: 'text', notNull: true, default: 'staff' },
    correspondence_event_id: { type: 'uuid' },
  });
  pgm.addConstraint(ATTACHMENTS, SOURCE_CHECK, { check: "source IN ('staff', 'specialist_page')" });
  pgm.addConstraint(ATTACHMENTS, SOURCE_EVENT_CHECK, {
    check: "(source = 'specialist_page') = (correspondence_event_id IS NOT NULL)",
  });
  pgm.addConstraint(ATTACHMENTS, SPECIALIST_TYPE_CHECK, {
    check: "source = 'staff' OR content_type IN ('application/pdf', 'image/png', 'image/jpeg')",
  });
  pgm.addConstraint(ATTACHMENTS, SPECIALIST_ACTOR_CHECK, {
    check: "source = 'staff' OR uploaded_by = 'system:specialist-page'",
  });
  pgm.addConstraint(ATTACHMENTS, EVENT_FK, {
    foreignKeys: {
      columns: ['office_id', 'referral_id', 'correspondence_event_id'],
      references: `${EVENTS}(office_id, referral_id, event_id)`,
    },
  });
};

/** @param {MigrationBuilder} pgm */
exports.down = (pgm) => {
  pgm.sql(`DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM ${ATTACHMENTS} WHERE source = 'specialist_page')
     OR EXISTS (SELECT 1 FROM ${EVENTS} WHERE correspondence_channel = 'secure_page') THEN
    RAISE EXCEPTION 'tc_referral_page_findings down(): findings from a specialist exist; refusing to drop them';
  END IF;
END
$$;`);
  pgm.dropConstraint(ATTACHMENTS, EVENT_FK, { ifExists: true });
  for (const name of [SPECIALIST_ACTOR_CHECK, SPECIALIST_TYPE_CHECK, SOURCE_EVENT_CHECK, SOURCE_CHECK]) {
    pgm.dropConstraint(ATTACHMENTS, name, { ifExists: true });
  }
  pgm.dropColumns(ATTACHMENTS, ['correspondence_event_id', 'source'], { ifExists: true });

  pgm.dropConstraint(EVENTS, EVENT_UNIQUE, { ifExists: true });
  pgm.dropConstraint(EVENTS, SECURE_PAGE_CHECK, { ifExists: true });
  pgm.dropConstraint(EVENTS, NOTE_CHECK, { ifExists: true });
  pgm.addConstraint(EVENTS, NOTE_CHECK, { check: R69_NOTE_CHECK });
  pgm.dropConstraint(EVENTS, CHANNEL_CHECK, { ifExists: true });
  pgm.addConstraint(EVENTS, CHANNEL_CHECK, { check: R69_CHANNEL_CHECK });
};
