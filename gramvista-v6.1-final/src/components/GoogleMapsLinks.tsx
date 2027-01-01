import { Icon } from '@/components/Icon';
import { googleMapsDirectionsUrl, googleMapsViewUrl } from '@/lib/geo';

/**
 * Safe Google Maps navigation links for any record with valid WGS84 coordinates.
 * Renders nothing when the coordinates are missing or invalid.
 */
export function GoogleMapsLinks({
  lat,
  lng,
  compact = false,
  className = '',
}: {
  lat: number | null | undefined;
  lng: number | null | undefined;
  compact?: boolean;
  className?: string;
}) {
  const view = googleMapsViewUrl(lat, lng);
  const dir = googleMapsDirectionsUrl(lat, lng);
  if (!view || !dir) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <a
        href={view}
        target="_blank"
        rel="noopener noreferrer"
        className={compact ? 'btn-secondary btn-sm' : 'btn-secondary'}
        title="Open this location in Google Maps"
      >
        <Icon name="map" className="h-3.5 w-3.5" /> Open in Google Maps
      </a>
      <a
        href={dir}
        target="_blank"
        rel="noopener noreferrer"
        className={compact ? 'btn-secondary btn-sm' : 'btn-secondary'}
        title="Get driving directions in Google Maps"
      >
        <Icon name="arrowUpRight" className="h-3.5 w-3.5" /> Directions
      </a>
    </span>
  );
}
