/**
 * SP-1a fix round 3 — the shared renderer's `code_request` footer: the secure
 * referral page's one-time code email is TRANSACTIONAL. Its footer keeps the
 * practice's name, address and phone, says why it was sent, and draws NO
 * unsubscribe line — not the link, not the preview placeholder — whatever
 * `unsubscribeUrl` holds. The patient and referral footers are unchanged.
 *
 * Invented practice only.
 */
import { describe, expect, it } from "vitest";

import { renderEmail, type EmailSystemFooter } from "../shared/tc/emailRender";

const BASE: EmailSystemFooter = {
  practiceName: "Example Family Dental",
  practiceAddress: "1 Example Street, Testville, OK 00000",
  practicePhone: "(555) 555-0100",
  unsubscribeUrl: null,
};
const REASON =
  "You are receiving this because a code was requested to open a referral from Example Family Dental. If that was not you, you can ignore this email.";
const URL = "https://dashboard.example.test/api/webhooks/email/unsubscribe?t=abc";

const render = (footer: EmailSystemFooter) =>
  renderEmail({
    subject: "Your secure code from Example Family Dental",
    content: { kind: "text", body: "Your code is 123456.\n\nIt expires in 10 minutes.", literal: true },
    values: {},
    footer,
  });

describe("the code_request footer", () => {
  it("keeps name, address and phone, says why, and has no unsubscribe line at all", () => {
    for (const unsubscribeUrl of [null, URL]) {
      const out = render({ ...BASE, unsubscribeUrl, audience: "code_request" });
      expect(out.text).toBe(
        [
          "Your code is 123456.",
          "",
          "It expires in 10 minutes.",
          "",
          REASON,
          "1 Example Street, Testville, OK 00000",
          "(555) 555-0100",
        ].join("\n"),
      );
      expect(out.html).toContain(REASON);
      expect(out.html).toContain("1 Example Street, Testville, OK 00000");
      expect(out.html).toContain("(555) 555-0100");
      expect(out.html.toLowerCase()).not.toContain("unsubscribe");
      expect(out.text.toLowerCase()).not.toContain("unsubscribe");
      expect(out.html).not.toMatch(/<a\b/i);
    }
  });

  it("leaves the patient and referral footers exactly as before", () => {
    const patient = render({ ...BASE, unsubscribeUrl: URL });
    expect(patient.text).toContain("You are receiving this email because you are a patient of Example Family Dental.");
    expect(patient.text).toContain(`Unsubscribe: ${URL}`);
    expect(patient.html).toContain(">Unsubscribe from these emails</a>");

    const referral = render({ ...BASE, unsubscribeUrl: URL, audience: "referral" });
    expect(referral.text).toContain("You are receiving this email because Example Family Dental sent your office a patient referral.");
    expect(referral.text).toContain(`Unsubscribe: ${URL}`);

    const preview = render({ ...BASE, unsubscribeUrl: null });
    expect(preview.text).toContain("Unsubscribe: (link added when sent)");
    expect(preview.html).toContain(">Unsubscribe from these emails</span>");
  });
});
