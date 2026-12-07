/**
 * Honest placeholder for settings sections with no captured reference
 * yet (General) — shown instead of inventing controls.
 */
export default function EmptySection({ label }: { label: string }) {
  return (
    <div className="cm-set-card">
      <p className="cm-set-empty-card">
        {label} settings aren’t part of this preview yet.
      </p>
    </div>
  );
}
