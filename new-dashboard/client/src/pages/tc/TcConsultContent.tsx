/**
 * /tc/consult-content — the consult content library on its own page (CB-T).
 *
 * The same library as Settings → Consult content. Everyone with tc.full can
 * open it (the "/tc" route permission): a treatment coordinator reads the
 * wording her consults are filled from, read-only; an admin or office manager
 * (tc.consult_content — the server's `canEdit`) gets the actions. The server
 * refuses every write without tc.consult_content regardless.
 */
import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TcOfficeGate, TcPageHeader, useTcOffice } from "@/features/tc/components/TcShell";
import { ConsultContentSection } from "@/features/tc/settings/ConsultContentSection";

export default function TcConsultContent() {
  const office = useTcOffice();
  if (!office) {
    return (
      <div className="p-6">
        <TcOfficeGate />
      </div>
    );
  }
  return (
    <div className="p-6 space-y-4 max-w-5xl mx-auto">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="h-8 w-8">
          <Link href="/tc" aria-label="Back to cases">
            <ArrowLeft className="w-4 h-4" />
          </Link>
        </Button>
        <TcPageHeader title="Consult content" subtitle="The approved wording your consults are filled from" />
      </div>
      {/* Keyed by office: switching offices reloads that office's library. */}
      <ConsultContentSection key={office} office={office} />
    </div>
  );
}
