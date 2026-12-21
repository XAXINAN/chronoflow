import { createContext } from 'react';
import type { MapEntry, MapEntryDecision } from '../../shared/domain/mapConsent';

export type MapConsentApi = {
  accepted: boolean;
  request: (entry: MapEntry) => Promise<MapEntryDecision>;
  accept: () => Promise<void>;
  withdraw: () => Promise<void>;
};

export const MapConsentContext = createContext<MapConsentApi | null>(null);
