export type MillimetreSize = {
  widthMm: number;
  heightMm: number;
};

/** expo-print page width and height are CSS pixels at 72 per inch. */
export function mmToPoints(mm: number): number {
  return Math.round((mm / 25.4) * 72);
}

export function pagePoints(page: MillimetreSize): { width: number; height: number } {
  return {
    width: mmToPoints(page.widthMm),
    height: mmToPoints(page.heightMm),
  };
}
