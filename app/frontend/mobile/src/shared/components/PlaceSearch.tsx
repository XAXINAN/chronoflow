import { useEffect, useRef } from 'react';
import { searchMapPlaces } from '../services/api';
import type { PickedPlace } from './MapPicker';

export type PlaceResult = PickedPlace & { address: string };
type Props = { keyword: string; onSearching: (keyword: string) => void; onResults: (keyword: string, results: PlaceResult[], error: boolean) => void };

export default function PlaceSearch({ keyword, onSearching, onResults }: Props) {
  const callbacks = useRef({ onSearching, onResults });
  callbacks.current = { onSearching, onResults };
  useEffect(() => {
    const term = keyword.trim();
    if (!term) return;
    const controller = new AbortController();
    let current = true;
    callbacks.current.onSearching(term);
    const debounce = setTimeout(() => {
      const timeout = setTimeout(() => controller.abort(), 12_000);
      void searchMapPlaces(term, controller.signal).then(results => {
        if (current) callbacks.current.onResults(term, results, false);
      }).catch(() => {
        if (current) callbacks.current.onResults(term, [], true);
      }).finally(() => clearTimeout(timeout));
    }, 350);
    return () => { current = false; clearTimeout(debounce); controller.abort(); };
  }, [keyword]);
  return null;
}
