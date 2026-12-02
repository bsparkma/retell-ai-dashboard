'use strict';

/**
 * /api/hyg/admin/note-lines — Administration → Hygiene note wording (HN-1).
 *
 *   GET  /?office=            every trigger's line for the office (saved, or
 *                             an empty unsaved row), in trigger order
 *   PUT  /:trigger?office=    save one trigger's { text, enabled, placement }
 *                             (placement omitted = under_assessment, HN-1b)
 *
 * THE GATES. Mounted under /api/hyg, so requireModule('hyg') and
 * requireReadWrite('hyg.read', 'hyg.write') have already run: GET is hyg read
 * access. PUT additionally needs `admin.all` — the permission the print
 * templates PUT (CO-3) is gated on — so a hygienist can read the wording her
 * notes will print but only the practice admin changes it.
 *
 * THE OFFICE is the validated `?office=` (hyg requireOffice: one of the
 * session tenant's offices), and it is in every statement. A body never names
 * an office.
 *
 * THE WORDING. `:trigger` must be on HYG_NOTE_LINE_TRIGGERS (404 otherwise).
 * The text must pass the platform's Open Dental sanitizer UNCHANGED — a line
 * it would rewrite is refused 400 HYG_NOTE_LINE_NOT_OD_SAFE rather than
 * silently altered — and the contract's rules (noteLineTextProblem: empty, too
 * long, a line break / control character, not plain ASCII), each refused 400
 * by its own code. Nothing is stored on a refusal.
 *
 * HONEST SAVE: the answer is the row AS READ BACK, and 500 SAVE_NOT_CONFIRMED
 * if what is stored is not what was asked.
 *
 * AUDIT: one row per save — resource_type 'hyg_note_line', resource_id
 * '<office>:<trigger>', prior_state '<was>:<now>_<length>_<placement>' where
 * was is none | off | on, now is off | on and placement is the saved
 * placement key (e.g. 'none:on_36_under_assessment'; the longest,
 * 'off_200_under_assessment_spaced', is exactly the grammar's 31 after the
 * colon). Trigger, on/off, length and placement only — never the wording. A failed audit write after the save answers
 * 500 SAVED_AUDIT_FAILED (the Practice staff page's pattern: the hyg harness and
 * routes run without a transaction). Reading is a config read, not audited.
 *
 * ZERO OPEN DENTAL. Neither route resolves an Open Dental handle;
 * hygNoteLines.test.js drives both against the throwing OD client.
 */

const express = require('express');

const contract = require('../../hyg/contract.gen.cjs');
const tenantDb = require('../../platform/tenantDb');
const { audit, AuditError } = require('../../platform/audit');
const { requirePermission } = require('../../config/permissions');
const { sanitizeForOd } = require('../../utils/sanitizeForOd');
const { actorEmail } = require('./helpers');
const store = require('../../services/hyg/noteLineStore');

const router = express.Router();

function fail(res, status, error, code, extra = {}) {
  return res.status(status).json({ success: false, error, code, ...extra });
}

/** Async handler with the platform's error shape. */
function h(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error('[hyg-note-lines] ' + req.method + ' failed:', err && err.message ? err.message : err);
      if (res.headersSent) return;
      if (err instanceof AuditError) fail(res, 500, 'The audit trail could not be written.', 'AUDIT_FAILED');
      else fail(res, 500, 'Could not save the note wording', 'INTERNAL_ERROR');
    }
  };
}

/** `'none' | 'off' | 'on'` for a row or its absence. */
function stateSlug(line) {
  if (!line) return 'none';
  return line.enabled ? 'on' : 'off';
}

router.get(
  '/',
  h(async (req, res) => {
    const office = req.hygOffice;
    const lines = await tenantDb.withTenantDb(req, (pool) => store.listForOffice(pool, office));
    return res.json({ success: true, office, lines });
  })
);

router.put(
  '/:trigger',
  requirePermission('admin.all'),
  h(async (req, res) => {
    const office = req.hygOffice;
    const trigger = contract.HygNoteLineTriggerSchema.safeParse(req.params.trigger);
    if (!trigger.success) {
      return fail(
        res,
        404,
        `No such Done-today item. Items: ${contract.HYG_NOTE_LINE_TRIGGERS.join(', ')}`,
        'HYG_NOTE_LINE_TRIGGER_NOT_FOUND'
      );
    }
    const parsed = contract.HygNoteLineSaveRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue && issue.path.length > 0 ? issue.path.join('.') : 'body';
      return fail(res, 400, `${field}: ${issue ? issue.message : 'is not valid'}`, 'INVALID_BODY', { field });
    }
    const { text, enabled, placement } = parsed.data;
    // The platform's own sanitizer FIRST, so a smart quote or a long dash is
    // named for what it is: wording Open Dental would not receive unchanged.
    if (sanitizeForOd(text) !== text) {
      return fail(
        res,
        400,
        'This wording would be changed on its way into Open Dental (curly quotes, long dashes or special spaces). Use plain keyboard characters.',
        'HYG_NOTE_LINE_NOT_OD_SAFE'
      );
    }
    const problem = contract.noteLineTextProblem(text);
    if (problem) return fail(res, 400, contract.HYG_NOTE_LINE_PROBLEM_MESSAGES[problem], problem);

    const actor = actorEmail(req);
    const { prior, after } = await tenantDb.withTenantDb(req, (pool) =>
      store.save(pool, { office, trigger: trigger.data, text, enabled, placement, actor })
    );
    if (!after || after.text !== text || after.enabled !== enabled || after.placement !== placement) {
      return fail(res, 500, 'The wording could not be read back as saved. Reload before trusting it.', 'SAVE_NOT_CONFIRMED');
    }
    try {
      await audit(req, {
        action: prior ? 'UPDATE' : 'CREATE',
        resourceType: 'hyg_note_line',
        resourceId: `${office}:${trigger.data}`,
        result: 'SUCCESS',
        office,
        sourceRef: null,
        priorState: `${stateSlug(prior)}:${after.enabled ? 'on' : 'off'}_${text.length}_${after.placement}`,
      });
    } catch (err) {
      if (!(err instanceof AuditError)) throw err;
      console.error('[hyg-note-lines] saved, but the audit write failed:', err.message);
      return fail(
        res,
        500,
        'The wording was saved, but its audit entry could not be written. Reload to see it, and tell your administrator.',
        'SAVED_AUDIT_FAILED'
      );
    }
    return res.json({ success: true, office, line: after });
  })
);

module.exports = router;
