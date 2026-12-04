/**
 * The note template editor's address (TE-2). Its own module so the pages that
 * link to it (the day page, the visit page) do not import the editor itself.
 */
import type { VisitType } from "@shared/hyg/noteTemplates";

export const NOTE_TEMPLATES_PATH = "/hyg/note-templates";

/** `/hyg/note-templates?office=<office>&type=<visitType>`, each only when given. */
export function noteTemplatesHref(office?: string | null, type?: VisitType | null): string {
  const qs = new URLSearchParams();
  if (office) qs.set("office", office);
  if (type) qs.set("type", type);
  const s = qs.toString();
  return s ? `${NOTE_TEMPLATES_PATH}?${s}` : NOTE_TEMPLATES_PATH;
}
