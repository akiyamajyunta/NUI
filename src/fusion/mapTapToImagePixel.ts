/** resizeMode=contain の矩形内タップを画像画素座標へ */
export function mapTapToImagePixel(
  tapX: number,
  tapY: number,
  boxW: number,
  boxH: number,
  imgW: number,
  imgH: number,
): { x: number; y: number; inside: boolean } {
  if (imgW <= 0 || imgH <= 0 || boxW <= 0 || boxH <= 0) {
    return { x: 0, y: 0, inside: false };
  }
  const scale = Math.min(boxW / imgW, boxH / imgH);
  const drawnW = imgW * scale;
  const drawnH = imgH * scale;
  const offsetX = (boxW - drawnW) / 2;
  const offsetY = (boxH - drawnH) / 2;
  const lx = tapX - offsetX;
  const ly = tapY - offsetY;
  if (lx < 0 || ly < 0 || lx > drawnW || ly > drawnH) {
    return { x: 0, y: 0, inside: false };
  }
  const x = Math.min(imgW - 1, Math.max(0, Math.floor((lx / drawnW) * imgW)));
  const y = Math.min(imgH - 1, Math.max(0, Math.floor((ly / drawnH) * imgH)));
  return { x, y, inside: true };
}