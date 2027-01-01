// ===========================================================================
// Tamil Nadu district master registry (reference list).
//
// State: Tamil Nadu (TN). This list holds the 38 districts of Tamil Nadu, their
// English & Tamil names, headquarters towns, and approximate headquarters
// coordinates (WGS84) from the public district list of the Government of
// Tamil Nadu. It is a REFERENCE registry only: blocks, panchayats and revenue
// villages are also surfaced from the bundled LGD snapshot (marked unverified)
// or imported from official files (LGD / TNRD / Census).
//
// No village, population, asset or boundary record is fabricated here.
// ===========================================================================

export const STATE_NAME = 'Tamil Nadu';
export const STATE_CODE = 'TN';
export const DEFAULT_DISTRICT_CODE = 'KKD';

export interface DistrictMaster {
  code: string;
  name: string;
  nameTa: string;
  headquarters: string;
  lat: number;
  lng: number;
}

export const TN_DISTRICTS: DistrictMaster[] = [
  { code: 'ARI', name: 'Ariyalur', nameTa: 'அரியலூர்', headquarters: 'Ariyalur', lat: 11.14, lng: 79.08 },
  { code: 'CGP', name: 'Chengalpattu', nameTa: 'செங்கல்பட்டு', headquarters: 'Chengalpattu', lat: 12.69, lng: 79.98 },
  { code: 'CHN', name: 'Chennai', nameTa: 'சென்னை', headquarters: 'Chennai', lat: 13.08, lng: 80.27 },
  { code: 'CBE', name: 'Coimbatore', nameTa: 'கோயம்புத்தூர்', headquarters: 'Coimbatore', lat: 11.02, lng: 76.96 },
  { code: 'CDL', name: 'Cuddalore', nameTa: 'கடலூர்', headquarters: 'Cuddalore', lat: 11.75, lng: 79.77 },
  { code: 'DHP', name: 'Dharmapuri', nameTa: 'தருமபுரி', headquarters: 'Dharmapuri', lat: 12.13, lng: 78.16 },
  { code: 'DIG', name: 'Dindigul', nameTa: 'திண்டுக்கல்', headquarters: 'Dindigul', lat: 10.37, lng: 77.98 },
  { code: 'ERD', name: 'Erode', nameTa: 'ஈரோடு', headquarters: 'Erode', lat: 11.34, lng: 77.72 },
  { code: 'KLK', name: 'Kallakurichi', nameTa: 'கள்ளக்குறிச்சி', headquarters: 'Kallakurichi', lat: 11.74, lng: 78.96 },
  { code: 'KPM', name: 'Kancheepuram', nameTa: 'காஞ்சிபுரம்', headquarters: 'Kancheepuram', lat: 12.83, lng: 79.7 },
  { code: 'KKD', name: 'Kanniyakumari', nameTa: 'கன்னியாகுமரி', headquarters: 'Nagercoil', lat: 8.1833, lng: 77.4311 },
  { code: 'KRR', name: 'Karur', nameTa: 'கரூர்', headquarters: 'Karur', lat: 10.96, lng: 78.08 },
  { code: 'KGI', name: 'Krishnagiri', nameTa: 'கிருஷ்ணகிரி', headquarters: 'Krishnagiri', lat: 12.52, lng: 78.21 },
  { code: 'MDU', name: 'Madurai', nameTa: 'மதுரை', headquarters: 'Madurai', lat: 9.93, lng: 78.12 },
  { code: 'MYD', name: 'Mayiladuthurai', nameTa: 'மயிலாடுதுறை', headquarters: 'Mayiladuthurai', lat: 11.1, lng: 79.65 },
  { code: 'NGP', name: 'Nagapattinam', nameTa: 'நாகப்பட்டினம்', headquarters: 'Nagapattinam', lat: 10.77, lng: 79.84 },
  { code: 'NMK', name: 'Namakkal', nameTa: 'நாமக்கல்', headquarters: 'Namakkal', lat: 11.22, lng: 78.17 },
  { code: 'NIL', name: 'Nilgiris', nameTa: 'நீலகிரி', headquarters: 'Udhagamandalam', lat: 11.41, lng: 76.7 },
  { code: 'PBR', name: 'Perambalur', nameTa: 'பெரம்பலூர்', headquarters: 'Perambalur', lat: 11.23, lng: 78.88 },
  { code: 'PDK', name: 'Pudukkottai', nameTa: 'புதுக்கோட்டை', headquarters: 'Pudukkottai', lat: 10.38, lng: 78.82 },
  { code: 'RMD', name: 'Ramanathapuram', nameTa: 'இராமநாதபுரம்', headquarters: 'Ramanathapuram', lat: 9.37, lng: 78.83 },
  { code: 'RNP', name: 'Ranipet', nameTa: 'இராணிப்பேட்டை', headquarters: 'Ranipet', lat: 12.92, lng: 79.33 },
  { code: 'SLM', name: 'Salem', nameTa: 'சேலம்', headquarters: 'Salem', lat: 11.65, lng: 78.16 },
  { code: 'SVG', name: 'Sivaganga', nameTa: 'சிவகங்கை', headquarters: 'Sivaganga', lat: 9.85, lng: 78.48 },
  { code: 'TNK', name: 'Tenkasi', nameTa: 'தென்காசி', headquarters: 'Tenkasi', lat: 8.96, lng: 77.31 },
  { code: 'TNJ', name: 'Thanjavur', nameTa: 'தஞ்சாவூர்', headquarters: 'Thanjavur', lat: 10.79, lng: 79.14 },
  { code: 'THN', name: 'Theni', nameTa: 'தேனி', headquarters: 'Theni', lat: 10.01, lng: 77.48 },
  { code: 'TUT', name: 'Thoothukudi', nameTa: 'தூத்துக்குடி', headquarters: 'Thoothukudi', lat: 8.76, lng: 78.13 },
  { code: 'TPR', name: 'Tiruchirappalli', nameTa: 'திருச்சிராப்பள்ளி', headquarters: 'Tiruchirappalli', lat: 10.79, lng: 78.7 },
  { code: 'TNL', name: 'Tirunelveli', nameTa: 'திருநெல்வேலி', headquarters: 'Tirunelveli', lat: 8.71, lng: 77.76 },
  { code: 'TPT', name: 'Tirupathur', nameTa: 'திருப்பத்தூர்', headquarters: 'Tirupathur', lat: 12.5, lng: 78.57 },
  { code: 'TUP', name: 'Tiruppur', nameTa: 'திருப்பூர்', headquarters: 'Tiruppur', lat: 11.11, lng: 77.34 },
  { code: 'TRL', name: 'Tiruvallur', nameTa: 'திருவள்ளூர்', headquarters: 'Tiruvallur', lat: 13.14, lng: 79.91 },
  { code: 'TVM', name: 'Tiruvannamalai', nameTa: 'திருவண்ணாமலை', headquarters: 'Tiruvannamalai', lat: 12.23, lng: 79.07 },
  { code: 'TVR', name: 'Thiruvarur', nameTa: 'திருவாரூர்', headquarters: 'Thiruvarur', lat: 10.77, lng: 79.64 },
  { code: 'VLR', name: 'Vellore', nameTa: 'வேலூர்', headquarters: 'Vellore', lat: 12.92, lng: 79.13 },
  { code: 'VPM', name: 'Viluppuram', nameTa: 'விழுப்புரம்', headquarters: 'Viluppuram', lat: 11.94, lng: 79.49 },
  { code: 'VNR', name: 'Virudhunagar', nameTa: 'விருதுநகர்', headquarters: 'Virudhunagar', lat: 9.59, lng: 77.96 },
];

export const DISTRICT_MASTER_BY_CODE: Record<string, DistrictMaster> = Object.fromEntries(
  TN_DISTRICTS.map((d) => [d.code, d]),
);

export const DISTRICT_MASTER_SOURCE =
  'Tamil Nadu district registry: district names and headquarters from the Government of Tamil Nadu district list (tn.gov.in); headquarters coordinates are approximate reference points.';

export type CoverageStatus = 'available' | 'partial' | 'awaiting_import' | 'demo_only';

export const COVERAGE_STATUS_LABEL: Record<CoverageStatus, string> = {
  available: 'Available',
  partial: 'Partially available',
  awaiting_import: 'Awaiting import',
  demo_only: 'Demonstration data only',
};

export const COVERAGE_STATUS_NOTE: Record<CoverageStatus, string> = {
  available: 'Imported geographic hierarchy with at least one assessed village.',
  partial: 'Some administrative units are imported, but no village records are available yet.',
  awaiting_import: 'Geographic master data is not yet available for this district.',
  demo_only: 'Only the clearly labelled synthetic demonstration dataset is loaded. Not official geographic data.',
};

/**
 * Coverage status derived from the records that actually exist. A synthetic
 * demonstration dataset is never shown as "Available" (official).
 */
export function coverageStatus(input: {
  villages: number;
  blocks: number;
  panchayats: number;
  isSynthetic: boolean;
  hasImportedRows: boolean;
}): CoverageStatus {
  if (input.villages > 0) return input.isSynthetic && !input.hasImportedRows ? 'demo_only' : 'available';
  if (input.blocks > 0 || input.panchayats > 0) return 'partial';
  return 'awaiting_import';
}

/**
 * Compare districts only when their data coverage is disclosed. Two districts
 * with different coverage status are not directly comparable.
 */
export function coverageComparable(a: CoverageStatus, b: CoverageStatus): boolean {
  return a === b && (a === 'available' || a === 'demo_only');
}
