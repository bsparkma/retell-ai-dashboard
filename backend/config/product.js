'use strict';

/**
 * The product name and URL a public page may credit in its footer (SP-1a: the
 * secure referral page's "Sent with {PRODUCT_NAME}"). Process-wide, not
 * per-office, read from process.env only.
 *
 *   PRODUCT_NAME   default "CareIN". One line, at most 60 characters; anything
 *                  else falls back to the default.
 *   PRODUCT_URL    default https://carein.ai. Must be an https URL with no
 *                  query string, fragment or credentials (the footer link
 *                  carries nothing about the page it is on); anything else
 *                  falls back to the default.
 */

const DEFAULT_NAME = 'CareIN';
const DEFAULT_URL = 'https://carein.ai';

/** @returns {string} */
function productName() {
  const v = String(process.env.PRODUCT_NAME ?? '').replace(/\s+/g, ' ').trim();
  return v && v.length <= 60 && !/[\u0000-\u001f<>]/.test(v) ? v : DEFAULT_NAME;
}

/** @returns {string} */
function productUrl() {
  const raw = String(process.env.PRODUCT_URL ?? '').trim();
  if (!raw) return DEFAULT_URL;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.search || u.hash || u.username || u.password) return DEFAULT_URL;
    return u.toString().replace(/\/$/, '');
  } catch {
    return DEFAULT_URL;
  }
}

module.exports = { DEFAULT_NAME, DEFAULT_URL, productName, productUrl };
