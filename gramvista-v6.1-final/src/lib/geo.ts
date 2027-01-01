// Geographic helpers shared by client and server.
// Coordinates are WGS84 decimal degrees.

export interface LatLng {
  lat: number;
  lng: number;
}

/** Parse one coordinate. Empty strings, blanks and non-numeric values are invalid (never 0). */
function toCoord(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** True when lat/lng are finite numbers inside valid WGS84 ranges. Missing or blank values are false. */
export function hasValidCoords(lat: unknown, lng: unknown): boolean {
  const a = toCoord(lat);
  const b = toCoord(lng);
  if (a === null || b === null) return false;
  // Reject the null island (0, 0) produced by blank or zeroed coordinates.
  if (a === 0 && b === 0) return false;
  return a >= -90 && a <= 90 && b >= -180 && b <= 180;
}

function point(lat: number, lng: number): string {
  return `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
}

/** Google Maps link that opens the location marker. Returns null for invalid coordinates. */
export function googleMapsViewUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (!hasValidCoords(lat, lng)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${point(Number(lat), Number(lng))}`;
}

/** Google Maps directions link (driving) to the location. Returns null for invalid coordinates. */
export function googleMapsDirectionsUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (!hasValidCoords(lat, lng)) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${point(Number(lat), Number(lng))}&travelmode=driving`;
}

/**
 * Optional Google Maps embed URL. Requires a browser key with the Maps Embed
 * API enabled and HTTP-referrer restrictions. Without a key, returns null and
 * the app uses Leaflet + OpenStreetMap only.
 */
export function googleMapsEmbedUrl(lat: number | null | undefined, lng: number | null | undefined, key: string | undefined): string | null {
  if (!key || !hasValidCoords(lat, lng)) return null;
  return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${point(Number(lat), Number(lng))}&zoom=14`;
}

/** Public (non-secret) embed key, if the operator chose to configure one. */
export const GOOGLE_MAPS_EMBED_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY || undefined;

export const INDIA_CENTER: LatLng = { lat: 8.1833, lng: 77.4311 };
