/** Paleta fixa (cores em hex, não em classes Tailwind, para poder ser atribuída dinamicamente). */
export const BARBER_PALETTE: { bg: string; text: "white" | "dark" }[] = [
  { bg: "#2563eb", text: "white" }, // azul
  { bg: "#db2777", text: "white" }, // rosa
  { bg: "#059669", text: "white" }, // verde
  { bg: "#ea580c", text: "white" }, // laranja
  { bg: "#7c3aed", text: "white" }, // violeta
  { bg: "#0891b2", text: "white" }, // ciano
  { bg: "#ca8a04", text: "dark" }, // amarelo
  { bg: "#e11d48", text: "white" }, // vermelho
  { bg: "#4f46e5", text: "white" }, // índigo
  { bg: "#65a30d", text: "dark" }, // lima
];

export function barberColor(index: number) {
  return BARBER_PALETTE[index % BARBER_PALETTE.length];
}

export function hexToRgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
