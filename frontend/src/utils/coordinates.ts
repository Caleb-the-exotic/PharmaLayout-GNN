import type { DisplayUnit, Point2D } from "../types/layout";

export const METERS_TO_FEET = 3.280839895013123;

/**
 * Shared Coordinate & Rotation Convention (Single Source of Truth):
 *
 * 1. Internal units: metres (m).
 * 2. 2D Plan coordinates:
 *    - Origin (0, 0) at facility top-left.
 *    - +x points right (east), +y points downward (south).
 *    - Rotation in degrees: positive rotation is clockwise in the 2D plan
 *      around the item's bounding-box center.
 * 3. 3D World coordinates (Three.js / React Three Fiber):
 *    - Plan (x, y) maps to World (x, z), with +y pointing UP for elevation/height.
 *    - Clockwise 2D rotation (+deg) around +y-down corresponds to negative
 *      rotation (-deg in radians) around Three.js +Y-up axis.
 */
export function planToWorld3D(x: number, y: number, elevation = 0): [number, number, number] {
  return [x, elevation, y];
}

export function planRectCenterToWorld3D(
  x: number,
  y: number,
  length: number,
  width: number,
  centerY = 0
): [number, number, number] {
  return [x + length / 2, centerY, y + width / 2];
}

export function world3DToPlan(worldX: number, worldZ: number): Point2D {
  return { x: worldX, y: worldZ };
}

export function planRotationDegToWorldRadY(rotationDeg: number): number {
  return (-rotationDeg * Math.PI) / 180;
}

export function metersToDisplay(meters: number, unit: DisplayUnit): number {
  return unit === "ft" ? meters * METERS_TO_FEET : meters;
}

export function displayToMeters(value: number, unit: DisplayUnit): number {
  return unit === "ft" ? value / METERS_TO_FEET : value;
}

export function areaM2ToDisplay(areaM2: number, unit: DisplayUnit): number {
  return unit === "ft" ? areaM2 * METERS_TO_FEET * METERS_TO_FEET : areaM2;
}

export function formatLength(meters: number, unit: DisplayUnit, decimals = 2): string {
  const converted = metersToDisplay(meters, unit);
  return `${converted.toFixed(decimals)} ${unit}`;
}

export function formatArea(areaM2: number, unit: DisplayUnit, decimals = 1): string {
  const converted = areaM2ToDisplay(areaM2, unit);
  return `${converted.toFixed(decimals)} ${unit === "ft" ? "ft²" : "m²"}`;
}
