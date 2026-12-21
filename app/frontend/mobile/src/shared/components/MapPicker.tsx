import * as themeTokens from '../styles/theme';
import { inkStrong } from '../styles/theme';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { ActivityIndicator, AppState, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

export type PickedPlace = { name: string; latitude: number; longitude: number };
type Props = { visible: boolean; onClose: () => void; onPick: (place: PickedPlace) => void };

export default function MapPicker({ visible, onClose, onPick }: Props) {
  const web = useRef<WebView<{}>>(null);
  const [locationMessage, setLocationMessage] = useState('正在获取当前位置…');
  const [locationDenied, setLocationDenied] = useState(false);
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!visible) { setReady(false); setCoordinates(null); return; }
    let active = true;
    setLocationMessage('正在获取当前位置…'); setLocationDenied(false);
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!active) return;
        if (!permission.granted) { setLocationDenied(true); setLocationMessage('未开启定位，可搜索或拖动地图选点'); return; }
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (active) { setCoordinates(position.coords); setLocationMessage(''); }
      } catch { if (active) setLocationMessage('定位失败，可搜索或拖动地图选点'); }
    })();
    return () => { active = false; };
  }, [visible]);
  useEffect(() => {
    if (!visible || !locationDenied) return;
    let active = true;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      void (async () => {
        try {
          const permission = await Location.getForegroundPermissionsAsync();
          if (!active || !permission.granted) return;
          setLocationMessage('正在获取当前位置…');
          const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          if (active) { setCoordinates(position.coords); setLocationDenied(false); setLocationMessage(''); }
        } catch { if (active) setLocationMessage('定位失败，可搜索或拖动地图选点'); }
      })();
    });
    return () => { active = false; subscription.remove(); };
  }, [visible, locationDenied]);
  useEffect(() => {
    if (ready && coordinates) web.current?.injectJavaScript(`window.locate(${JSON.stringify(coordinates.longitude)},${JSON.stringify(coordinates.latitude)}); true;`);
  }, [coordinates, ready]);
  // 地图 Key 由构建环境注入；缺失时只影响地图功能，诊断信息仅出现在开发构建。
  const amapKey = (process.env.EXPO_PUBLIC_AMAP_KEY || '').trim();
  const html = useMemo(() => {
    const key = amapKey;
    // 安全密钥（securityJsCode）绝不能打进客户端：EXPO_PUBLIC_* 会被内联进 bundle，
    // 解包即可获取。改为指向服务端代理（serviceHost），由代理注入密钥。
    const serviceHost = process.env.EXPO_PUBLIC_AMAP_SERVICE_HOST || '';
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>
      html,body,#map{margin:0;width:100%;height:100%;font-family:system-ui}#map{position:absolute;inset:0}
      .search{position:absolute;z-index:2;top:12px;left:12px;right:12px;display:flex;gap:8px;background:white;border-radius:13px;padding:8px;box-shadow:0 3px 18px ${themeTokens.overlayFaint}}
      .search input{flex:1;min-width:0;border:0;outline:0;font-size:15px;padding:4px 6px}.search button,.result{border:0;background:${themeTokens.inkDeep};color:white;border-radius:9px;padding:9px 12px;font-size:14px}
      #results{position:absolute;z-index:3;top:66px;left:12px;right:12px;background:white;border-radius:12px;box-shadow:0 3px 18px ${themeTokens.overlayFaint};overflow:hidden;display:none;max-height:40%;overflow-y:auto}
      .result{display:block;width:100%;text-align:left;background:white;color:${themeTokens.inkDeep};border-radius:0;border-bottom:1px solid ${themeTokens.surfaceSoft};padding:12px 14px}.result small{display:block;color:${themeTokens.textSecondaryGray};margin-top:4px}
      .loader{width:20px;height:20px;margin:0 auto;border:2px solid ${themeTokens.borderSoftAlt3};border-top-color:${themeTokens.inkStrong};border-radius:50%;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
      .map-anchor{position:absolute;z-index:1;left:50%;top:50%;transform:translate(-50%,-100%);pointer-events:none}.map-pin{width:24px;height:24px;background:${themeTokens.ink};border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 7px ${themeTokens.overlayMedium};box-sizing:border-box}.map-pin:after{content:"";position:absolute;width:7px;height:7px;background:white;border-radius:50%;left:6px;top:6px}
      .hint{position:absolute;z-index:2;bottom:86px;left:12px;right:12px;text-align:center;background:white;border-radius:12px;padding:10px;box-shadow:0 3px 18px ${themeTokens.overlayFaint};color:${themeTokens.textDarkMuted};font-size:13px}
      .pick{position:absolute;z-index:2;bottom:18px;left:16px;right:16px;border:0;border-radius:14px;background:${themeTokens.inkDeep};color:white;padding:16px;font-size:16px}.pick:disabled{opacity:.5}
    </style><script>window._AMapSecurityConfig=${JSON.stringify(serviceHost ? { serviceHost } : {})}</script><script src="https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.Geocoder,AMap.PlaceSearch"></script></head><body>
      <div id="map"></div><div class="map-anchor"><div class="map-pin"></div></div><div class="search"><input id="keyword" placeholder="搜索地点" enterkeyhint="search"><button onclick="searchPlace()">搜索</button></div><div id="results"></div>
      <div class="hint">搜索地点，或拖动地图选择大概位置</div><button id="pick" class="pick" onclick="choose()" disabled>选择此地图位置</button>
      <script>
        let map,geo,placeSearch,selectedSearchPoi=false,place=null,userMoved=false,geocodeSerial=0;
        const results=document.getElementById('results');
        const pickButton=document.getElementById('pick');
        if(window.AMap){
          map=new AMap.Map('map',{zoom:15});
          geo=new AMap.Geocoder();placeSearch=new AMap.PlaceSearch({pageSize:8,city:'全国'});
          function resolve(){const serial=++geocodeSerial;const pos=map.getCenter();const selection={name:'地图所选位置',latitude:pos.lat,longitude:pos.lng};if(selectedSearchPoi){place={...place,latitude:pos.lat,longitude:pos.lng}}else{place=selection;geo.getAddress(pos,(s,r)=>{if(serial===geocodeSerial&&!selectedSearchPoi&&s==='complete'&&r.regeocode){place={...selection,name:r.regeocode.pois?.[0]?.name||r.regeocode.addressComponent?.district||'地图所选位置'}}})}pickButton.disabled=!place}
          map.on('moveend',resolve);resolve();map.on('dragstart',()=>{++geocodeSerial;userMoved=true;selectedSearchPoi=false;place=null;pickButton.disabled=true}); window.locate=(lng,lat)=>{if(userMoved||selectedSearchPoi)return;AMap.convertFrom([lng,lat],'gps',(status,result)=>{if(status==='complete'&&result.locations?.length&&!userMoved&&!selectedSearchPoi){selectedSearchPoi=false;map.setZoomAndCenter(16,result.locations[0])}else{window.ReactNativeWebView.postMessage(JSON.stringify({type:'location-error'}))}})};window.ReactNativeWebView.postMessage(JSON.stringify({type:'ready'}));
        }
        let searchSerial=0,searchTimer=null,composing=false;
        const input=document.getElementById('keyword');
        function searchPlace(){
          clearTimeout(searchTimer);
          const keyword=input.value.trim(),serial=++searchSerial;
          results.replaceChildren();
          if(!keyword){results.style.display='none';return}
          results.style.display='block';
          const waiting=document.createElement('div');waiting.className='result';if(placeSearch){const spinner=document.createElement('div');spinner.className='loader';spinner.setAttribute('aria-label','加载中');waiting.appendChild(spinner)}else waiting.textContent='地点搜索暂不可用';results.appendChild(waiting);
          if(!placeSearch)return;
          placeSearch.search(keyword,(status,result)=>{
            if(serial!==searchSerial || input.value.trim()!==keyword)return;
            results.replaceChildren();
            if(status!=='complete'||!result.poiList?.pois?.length){const empty=document.createElement('div');empty.className='result';empty.textContent='暂无搜索结果';results.appendChild(empty);return}
            result.poiList.pois.forEach(poi=>{const row=document.createElement('button');row.className='result';const name=document.createElement('span');name.textContent=poi.name||'未命名地点';row.appendChild(name);const address=document.createElement('small');address.textContent=typeof poi.address==='string'?poi.address:(poi.cityname||'');row.appendChild(address);row.onclick=()=>{const pos=poi.location;if(!pos)return;clearTimeout(searchTimer);++searchSerial;++geocodeSerial;input.value=poi.name||'地图所选位置';selectedSearchPoi=true;place={name:poi.name||'地图所选位置',latitude:pos.lat,longitude:pos.lng};pickButton.disabled=false;map.setZoom(17);map.setCenter(pos);results.style.display='none';input.blur()};results.appendChild(row)})
          });
        }
        function scheduleSearch(){clearTimeout(searchTimer);++searchSerial;results.replaceChildren();results.style.display='none';if(!composing&&input.value.trim())searchTimer=setTimeout(searchPlace,350)}
        input.addEventListener('compositionstart',()=>{composing=true;clearTimeout(searchTimer);++searchSerial;results.style.display='none'});
        input.addEventListener('compositionend',()=>{composing=false;scheduleSearch()});
        input.addEventListener('input',()=>{if(!composing)scheduleSearch()});
        input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!composing){event.preventDefault();searchPlace()}});
        function choose(){if(place)window.ReactNativeWebView?.postMessage(JSON.stringify(place))}
      </script></body></html>`;
  }, [amapKey]);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.backdrop}><View style={styles.root}><View style={styles.top}><Text style={styles.heading}>选择地图位置</Text><Pressable onPress={onClose}><Text style={styles.close}>关闭</Text></Pressable></View>
      {!!amapKey && <WebView ref={web} source={{ html }} onMessage={event => { try { const data = JSON.parse(event.nativeEvent.data); if (data.type === 'ready') setReady(true); else if (data.type === 'location-error') setLocationMessage('定位失败，可搜索或拖动地图选点'); else if (typeof data.name === 'string' && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) { onPick(data); onClose(); } } catch { /* ignore malformed map payload */ } }} />}
      {!!locationMessage && <View style={styles.note}>{locationMessage === '正在获取当前位置…' ? <ActivityIndicator color={inkStrong} accessibilityLabel="加载中" /> : <Text style={styles.noteText}>{locationMessage}</Text>}{locationDenied && <Pressable accessibilityRole="button" onPress={() => { void Linking.openSettings().catch(() => {}); }}><Text style={[styles.noteText, { marginTop: 6, textDecorationLine: 'underline' }]}>打开系统设置</Text></Pressable>}</View>}
      {!amapKey && <View style={styles.note}>
        <Text style={styles.noteText}>地图服务暂时不可用，请稍后重试。你仍可以直接输入地点名称后保存。</Text>
        {process.env.NODE_ENV !== 'production' && <Text style={styles.diagnosticText}>开发诊断：未配置 EXPO_PUBLIC_AMAP_KEY（mobile/.env）。</Text>}
      </View>}
    </View></View>
  </Modal>;
}

const styles = StyleSheet.create({ backdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(0,0,0,0.38)' }, root: { height: '80%', overflow: 'hidden', borderRadius: 22, backgroundColor: themeTokens.surfaceMutedAlt3 }, top: { height: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, heading: { fontSize: 17, fontWeight: '700', color: themeTokens.inkDeep }, close: { color: themeTokens.inkDeep, fontWeight: '600' }, note: { padding: 12, backgroundColor: themeTokens.surfaceAltSoft }, noteText: { color: themeTokens.textDarkMutedAlt, textAlign: 'center' }, diagnosticText: { color: themeTokens.textTertiaryGray2, textAlign: 'center', fontSize: 11, marginTop: 6 } });
