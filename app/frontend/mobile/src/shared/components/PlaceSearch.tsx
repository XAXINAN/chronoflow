import React, { useEffect, useMemo, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import type { PickedPlace } from './MapPicker';

export type PlaceResult = PickedPlace & { address: string };
type Props = { keyword: string; onSearching: (keyword: string) => void; onResults: (keyword: string, results: PlaceResult[], error: boolean) => void };

export default function PlaceSearch({ keyword, onSearching, onResults }: Props) {
  const web = useRef<WebView<{}>>(null);
  const [ready, setReady] = useState(false);
  const generation = useRef(0);
  const html = useMemo(() => {
    const key = process.env.EXPO_PUBLIC_AMAP_KEY || '';
    // 同 MapPicker：密钥留在服务端代理，客户端不携带 securityJsCode。
    const serviceHost = process.env.EXPO_PUBLIC_AMAP_SERVICE_HOST || '';
    return `<!doctype html><html><head><script>window._AMapSecurityConfig=${JSON.stringify(serviceHost ? { serviceHost } : {})}</script><script src="https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.PlaceSearch"></script></head><body><script>
      let search; if(window.AMap) search=new AMap.PlaceSearch({pageSize:8,city:'全国'});
      window.searchPlaces=function(keyword,id){if(!search){window.ReactNativeWebView.postMessage(JSON.stringify({keyword,id,results:[],error:true}));return} search.search(keyword,function(status,result){const pois=result?.poiList?.pois||[];window.ReactNativeWebView.postMessage(JSON.stringify({keyword,id,results:pois.filter(p=>p.location).map(p=>({name:p.name||'未命名地点',address:typeof p.address==='string'?p.address:(p.cityname||''),latitude:p.location.lat,longitude:p.location.lng})),error:status==='error'}))})};
      window.ReactNativeWebView.postMessage(JSON.stringify({ready:true}));
    </script></body></html>`;
  }, []);
  useEffect(() => {
    const term = keyword.trim();
    const id = ++generation.current;
    if (!term) return;
    onSearching(term);
    const timeout = setTimeout(() => { if (generation.current === id) { ++generation.current; onResults(term, [], true); } }, 12000);
    const timer = ready ? setTimeout(() => web.current?.injectJavaScript(`window.searchPlaces(${JSON.stringify(term)},${id}); true;`), 350) : undefined;
    return () => { clearTimeout(timeout); if (timer) clearTimeout(timer); };
  }, [keyword, ready]);
  return <WebView ref={web} source={{ html }} style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }} onMessage={event => {
    try { const data = JSON.parse(event.nativeEvent.data); if (data.ready) setReady(true); else if (data.id === generation.current) { ++generation.current; onResults(data.keyword, data.results, data.error); } } catch { /* ignore invalid messages */ }
  }} />;
}
