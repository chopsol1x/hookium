import { MARK_PATH, MARK_VB } from "@/lib/mark";

/** The Hookium mark (chain steps into a hook) in one colour; takes the text colour. */
export function Mark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox={MARK_VB} className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={MARK_PATH} fill="currentColor" />
    </svg>
  );
}
