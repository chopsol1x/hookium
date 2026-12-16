export const shortAddr = (a: string, n = 4) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}...${a.slice(-n)}` : a);

export function fmtUnits(raw: bigint, decimals: number, max = 4) {
  const neg = raw < 0n;
  const v = neg ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  let frac = (v % base).toString().padStart(decimals, "0").slice(0, max).replace(/0+$/, "");
  const w = whole.toLocaleString("en-US");
  if (!frac) frac = "";
  return (neg ? "-" : "") + w + (frac ? "." + frac : "");
}

export function parseUnits(s: string, decimals: number): bigint {
  const t = s.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) throw new Error("Enter an amount like 12.5");
  const [a, b = ""] = t.split(".");
  if (b.length > decimals) throw new Error(`This token has ${decimals} decimals`);
  return BigInt(a) * 10n ** BigInt(decimals) + BigInt((b + "0".repeat(decimals)).slice(0, decimals) || "0");
}

export const n0 = (v: number | bigint) => Number(v).toLocaleString("en-US");
