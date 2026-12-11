// Token count formatting for the context ring/tray (pure).

/** 542 -> "542", 4600 -> "4.6K", 165900 -> "165.9K". */
export function formatTokens(value: number): string {
  if (!Number.isFinite(value) || value < 1000) return String(Math.max(0, Math.round(value)));
  const k = value / 1000;
  return `${parseFloat(k.toFixed(1))}K`;
}
