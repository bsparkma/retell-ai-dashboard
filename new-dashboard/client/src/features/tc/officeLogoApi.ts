/**
 * (CB-P2) The office logo on the patient plan page: Admin → Office settings.
 * One function per route; every JSON answer is parsed through the shared
 * contract, so a server that drifted is a loud error here. The list goes
 * through the practice's settings door (lib/api); upload, remove and the
 * preview bytes use TC's transport (the office in ?office=, multipart).
 */
import { z } from "zod";

import { TcApiError, tcFetchObjectUrl, tcRequest, tcUpload } from "@/features/tc/api";
import { api } from "@/lib/api";
import {
  OFFICE_LOGO_MAX_BYTES,
  TcOfficeLogoSaveResponse,
  TcOfficeLogosResponse,
  type TcOfficeLogo,
} from "@shared/tc/officeLogo";
import type { OfficeId } from "@shared/tc/contract";

const PATH = "/admin/office-settings/office-logos";

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new TcApiError("The office logo answer could not be read", 0, "CONTRACT_MISMATCH", null, []);
  return parsed.data;
}

/** Every office of the practice, with its logo (or none). */
export async function getOfficeLogos(): Promise<TcOfficeLogosResponse> {
  return parse(TcOfficeLogosResponse, await api.getOfficeLogos());
}

/** Upload or replace one office's logo; answers it as read back. */
export async function uploadOfficeLogo(office: OfficeId, file: File): Promise<TcOfficeLogo | null> {
  return parse(TcOfficeLogoSaveResponse, await tcUpload<unknown>(PATH, office, file)).logo;
}

/** The office has no logo again. */
export async function removeOfficeLogo(office: OfficeId): Promise<TcOfficeLogo | null> {
  return parse(TcOfficeLogoSaveResponse, await tcRequest<unknown>(`${PATH}/remove`, { office, method: "POST", body: {} })).logo;
}

/** The logo's bytes as an object URL, for the card's preview. The caller revokes it. */
export function fetchOfficeLogoUrl(office: OfficeId): Promise<string> {
  return tcFetchObjectUrl(`${PATH}/image`, office);
}

/**
 * A quick check before uploading: a sentence when the file is plainly too
 * large, else null. The TYPE is the server's to decide, from the bytes.
 */
export function officeLogoFileProblem(file: File): string | null {
  if (file.size > OFFICE_LOGO_MAX_BYTES) return "A logo must be 500 KB or smaller.";
  return null;
}
