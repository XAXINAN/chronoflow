import { useContext } from 'react';
import { MapConsentContext } from './MapConsentContext';

export function useMapConsent() {
  const value = useContext(MapConsentContext);
  if (!value) throw new Error('MapConsentProvider is missing');
  return value;
}
