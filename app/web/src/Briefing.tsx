// The one-line briefing on Tonight. Soft orbit (2026-12-02): it is no longer typed out like a terminal. The sentence is there whole from the first
// frame (so no half-typed time or count is ever on screen); motion.css lets the page rise in softly. The full sentence is read by screen readers.

export function Briefing({ text }: { text: string }) {
  return (
    <p class="answer keep briefing">
      <span class="sr-only">{text}</span>
      <span aria-hidden="true">{text}</span>
    </p>
  );
}
