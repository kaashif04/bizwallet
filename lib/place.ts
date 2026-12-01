// The restaurant this phone last came from (table QR, receipt QR or its link).
// BizEazy Wallet has no app-wide home: signing in or opening the bare domain lands there
// (or on the scanner, when this phone has never been to one).
export const PLACE_COOKIE = "bw_place";

export const placeHome = (outletId?: string | null) =>
  outletId && /^[0-9a-f-]{36}$/i.test(outletId) ? `/s/${outletId}` : "/scan";

export function rememberPlace(outletId: string) {
  document.cookie = `${PLACE_COOKIE}=${outletId}; path=/; max-age=31536000; samesite=lax`;
}
