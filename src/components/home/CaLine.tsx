"use client";
import { useState } from "react";
import { useCA } from "@/lib/hookium/ca";

/** The $HOOKIUM contract address with a copy button, as set from the admin page. Until one is set it renders `empty`,
 *  or with `placeholder` the same box saying "Coming soon" (the hero keeps its place for the address). */
export function CaLine({ empty, placeholder }: { empty?: React.ReactNode; placeholder?: boolean }) {
  const { st } = useCA();
  const [copied, setCopied] = useState(false);
  if (!st?.ca)
    return placeholder ? (
      <div className="ca-line">
        <span className="ca-k">CA</span>
        <span className="ca-v muted">Coming soon</span>
      </div>
    ) : (
      <>{empty ?? null}</>
    );
  const copy = () => {
    navigator.clipboard?.writeText(st.ca!).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  };
  return (
    <div className="ca-line">
      <span className="ca-k">CA</span>
      <span className="ca-v">{st.ca}</span>
      <button className="ca-copy" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
