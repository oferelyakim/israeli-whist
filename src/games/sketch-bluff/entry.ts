/**
 * How the app decides to open Sketch Bluff straight away, without the menu:
 * a scanned QR (`/?party=CODE`) or a saved session (a host TV or a phone that
 * reloaded mid-game). Kept free of Firebase imports so it costs nothing in
 * the main bundle.
 */
export const PARTY_SESSION_KEY = 'sketch-bluff-session';

export interface PartyEntry {
  partyCode?: string;
}

export function detectPartyEntry(): PartyEntry | null {
  try {
    const code = new URLSearchParams(window.location.search).get('party');
    if (code) return { partyCode: code };
    if (localStorage.getItem(PARTY_SESSION_KEY)) return {};
  } catch {
    /* no URL or storage access: just show the menu */
  }
  return null;
}
