const PALETTE = ["#c9a13b", "#8c2b3a", "#2f5d62", "#5b3a8c", "#3f6b4f", "#a15c2f", "#3a5a8c", "#8c5a8c", "#6b6b2f", "#2f4f8c", "#8c3f2f", "#3f8c7a", "#8c6b2f", "#5f2f8c"];

export function fallbackColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function contrastColor(hex) {
  if (!hex) return "#241b12";
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? "#241b12" : "#ffffff";
}

export function colorOf(person) {
  const bg = person?.color || fallbackColor(person?.name || "");
  return { bg, fg: contrastColor(bg) };
}
