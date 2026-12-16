export function doveMenuGeometry(width: number) {
  const height = 86;
  const minDim = Math.min(width, height),
    safe = minDim * 0.06;
  const u = (minDim / 1080) * 5;
  const requestedD = 190 * u,
    requestedSp = 236 * u;
  const fit = Math.min(
    1,
    (width - 2 * safe) / (4.6 * requestedSp + requestedD * 1.15),
    (height - 2 * safe) / (requestedD * 1.3),
  );
  const diameter = requestedD * fit,
    spacing = requestedSp * fit;
  return {
    width,
    height,
    diameter,
    spacing,
    mainX: width / 2 - 2 * spacing,
    cy: height - safe - diameter * 0.65,
  };
}
