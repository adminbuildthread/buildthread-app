import createQrCode from 'qrcode-generator';

export type QrMatrix = {
  size: number;
  margin: number;
  dark: (row: number, column: number) => boolean;
};

export function createQrMatrix(value: string, margin = 4): QrMatrix {
  const code = createQrCode(0, 'Q');
  code.addData(value);
  code.make();
  const count = code.getModuleCount();
  return {
    size: count + margin * 2,
    margin,
    dark: (row, column) => {
      const moduleRow = row - margin;
      const moduleColumn = column - margin;
      if (moduleRow < 0 || moduleColumn < 0 || moduleRow >= count || moduleColumn >= count) {
        return false;
      }
      return code.isDark(moduleRow, moduleColumn);
    },
  };
}

/** Vector QR as inline SVG. Rects only, so print and preview stay sharp. */
export function qrSvg(value: string, margin = 4): string {
  const matrix = createQrMatrix(value, margin);
  let path = '';
  for (let row = 0; row < matrix.size; row += 1) {
    for (let column = 0; column < matrix.size; column += 1) {
      if (matrix.dark(row, column)) {
        path += `M${column} ${row}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${matrix.size} ${matrix.size}" shape-rendering="crispEdges" role="img"><rect width="100%" height="100%" fill="#ffffff"/><path fill="#111111" d="${path}"/></svg>`;
}

export function qrSvgDataUri(value: string, margin = 4): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(value, margin))}`;
}
