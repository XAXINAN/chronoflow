import assert from 'node:assert/strict';
import { searchMapPlaces } from '../src/shared/services/api.ts';

const oldFetch = globalThis.fetch;
const oldHost = process.env.EXPO_PUBLIC_AMAP_SERVICE_HOST;
const oldKey = process.env.EXPO_PUBLIC_AMAP_KEY;
try {
  process.env.EXPO_PUBLIC_AMAP_SERVICE_HOST = 'https://maps.example/_AMapService';
  process.env.EXPO_PUBLIC_AMAP_KEY = 'test-public-key';
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).searchParams.get('keywords'), '杭州');
    assert.equal(options.headers, undefined);
    return { ok: true, json: async () => ({ status: '1', pois: [
      { name: '西湖', location: '120.15,30.25', address: '杭州' },
      { name: '无效位置', location: '999,30' },
    ] }) };
  };
  assert.deepEqual(await searchMapPlaces('杭州', new AbortController().signal), [
    { name: '西湖', address: '杭州', latitude: 30.25, longitude: 120.15 },
  ]);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ status: '0' }) });
  await assert.rejects(searchMapPlaces('杭州', new AbortController().signal));
} finally {
  globalThis.fetch = oldFetch;
  if (oldHost === undefined) delete process.env.EXPO_PUBLIC_AMAP_SERVICE_HOST; else process.env.EXPO_PUBLIC_AMAP_SERVICE_HOST = oldHost;
  if (oldKey === undefined) delete process.env.EXPO_PUBLIC_AMAP_KEY; else process.env.EXPO_PUBLIC_AMAP_KEY = oldKey;
}
