/**
 * A content block's wording, READ-ONLY, exactly as the patient will read it
 * (CB-T). Plain text only: every string is rendered as a React text node —
 * never as HTML, never as markdown, never as a link. An education block's
 * video link is stored only; it is never embedded, linked or fetched here.
 */
import { CONSULT_IF_WE_WAIT_NOTE, paragraphsOf, type ConsultBlockContent } from "@shared/tc/consultContent";

export function BlockWording({ content, compact = false }: { content: ConsultBlockContent; compact?: boolean }) {
  if (content.kind === "if_we_wait") {
    return (
      <div className="space-y-2" data-testid="block-wording">
        <p className="text-sm font-semibold text-foreground">If we wait: {content.condition}</p>
        <ol className="space-y-1.5">
          {content.stages.map((s, i) => (
            <li key={i} className="flex gap-2 text-sm text-foreground">
              {/* A later slice puts an illustration here, beside each stage. */}
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                {i + 1}
              </span>
              <span>
                <span className="font-medium">{s.label}.</span> {s.sentence}
              </span>
            </li>
          ))}
        </ol>
        {!compact && <p className="text-xs italic text-muted-foreground">{CONSULT_IF_WE_WAIT_NOTE}</p>}
      </div>
    );
  }
  const paragraphs = paragraphsOf(content.body);
  return (
    <div className="space-y-1.5" data-testid="block-wording">
      <p className="text-sm font-semibold text-foreground">{content.title}</p>
      {(compact ? paragraphs.slice(0, 1) : paragraphs).map((p, i) => (
        <p key={i} className="whitespace-pre-line text-sm text-foreground/90">
          {p}
        </p>
      ))}
      {compact && paragraphs.length > 1 && <p className="text-xs text-muted-foreground">…</p>}
      {content.kind === "education" && content.videoUrl !== null && (
        <p className="text-xs text-muted-foreground">A video link is saved with this block (not shown to patients yet).</p>
      )}
    </div>
  );
}
