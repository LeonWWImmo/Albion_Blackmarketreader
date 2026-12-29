import { useEffect } from "react";

const CITIES = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon", "Brecilien"];

/**
 * Colours the side rail and the page's ground in the city a tool has picked (cityColors.css). Anything else ("ALL", null)
 * leaves them to the account's crest.
 */
export function useRailCity(city: string | null) {
  useEffect(() => {
    if (!city || !CITIES.includes(city)) return;
    document.body.dataset.city = city;
    return () => {
      delete document.body.dataset.city;
    };
  }, [city]);
}
