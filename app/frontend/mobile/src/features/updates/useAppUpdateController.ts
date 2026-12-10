import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import { emptyUpdateStatus, getUpdateInfo, installUpdate, startUpdate, updateStatus, updateSupported } from './softwareUpdate';
import type { UpdateInfo, UpdateStatus } from './softwareUpdate';

type Options = { booting: boolean; policyAccepted: boolean; ageConfirmed: boolean; legalPageOpen: boolean; version: string; versionCode: number };

/** 仅在真正下载时轮询；空闲/暂停/完成都不轮询。 */
const POLLING_INTERVAL_MS = 1_000;

export function useAppUpdateController({ booting, policyAccepted, ageConfirmed, legalPageOpen, version, versionCode }: Options) {
  const Alert = useAppDialog();
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<UpdateStatus>(emptyUpdateStatus);
  const [updateVisible, setUpdateVisible] = useState(false);
  const [appUpdateBusy, setAppUpdateBusy] = useState(false);
  const startupUpdateChecked = useRef(false);
  const downloadStartedHere = useRef(false);
  const autoInstallWhenReady = useRef(false);

  useEffect(() => {
    if (booting || !policyAccepted || !ageConfirmed || legalPageOpen || appUpdateBusy || startupUpdateChecked.current || !updateSupported) return;
    startupUpdateChecked.current = true;
    void checkAppUpdate(true);
  }, [booting, policyAccepted, ageConfirmed, legalPageOpen, appUpdateBusy]);

  const isDownloading = downloadStatus.state === 'downloading';

  // 只在下载中轮询原生下载状态；其余状态由 AppState 回到前台时刷新一次即可。
  useEffect(() => {
    if (!updateSupported || !policyAccepted || !isDownloading) return;
    let active = true;
    const refresh = () => {
      void updateStatus().then(status => {
        if (!active) return;
        setDownloadStatus(status);
        if (downloadStartedHere.current && status.state === 'complete') setUpdateVisible(true);
      }).catch(() => { /* 轮询失败不打断下载，下一次继续 */ });
    };
    const timer = setInterval(refresh, POLLING_INTERVAL_MS);
    return () => { active = false; clearInterval(timer); };
  }, [policyAccepted, isDownloading]);

  // 回到前台时刷新一次状态（覆盖后台被系统暂停轮询的情况）。
  useEffect(() => {
    if (!updateSupported || !policyAccepted) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') { autoInstallWhenReady.current = false; return; }
      void updateStatus().then(status => {
        setDownloadStatus(status);
        if (downloadStartedHere.current && status.state === 'complete') setUpdateVisible(true);
      }).catch(() => {});
    });
    return () => subscription.remove();
  }, [policyAccepted]);

  useEffect(() => {
    if (!autoInstallWhenReady.current || AppState.currentState !== 'active' || downloadStatus.state !== 'complete' || !updateInfo || downloadStatus.hash !== updateInfo.sha256) return;
    autoInstallWhenReady.current = false;
    void installAppUpdate();
  }, [downloadStatus, updateInfo]);

  async function checkAppUpdate(automatic = false) {
    if (appUpdateBusy) return;
    if (!updateSupported) { if (!automatic) Alert.alert('暂不支持', '此安装包不支持 Android 安装包更新。'); return; }
    setAppUpdateBusy(true);
    try {
      const info = await getUpdateInfo();
      const current = await updateStatus();
      setDownloadStatus(current); setUpdateInfo(info);
      if (info.version_code <= versionCode) { if (!automatic) Alert.alert('已是最新版本', `当前版本 ${version}。`); return; }
      setUpdateVisible(true);
    } catch { if (!automatic) Alert.alert('检查失败', '请检查网络连接后重试。'); }
    finally { setAppUpdateBusy(false); }
  }
  async function downloadAppUpdate() {
    if (!updateInfo) return;
    try {
      downloadStartedHere.current = true; autoInstallWhenReady.current = true;
      await startUpdate(updateInfo);
      setDownloadStatus({ ...emptyUpdateStatus, state: 'downloading', total: updateInfo.size_bytes, url: updateInfo.download_url, hash: updateInfo.sha256 });
    } catch (error) {
      autoInstallWhenReady.current = false; downloadStartedHere.current = false; setUpdateVisible(false);
      Alert.alert('无法开始下载', error instanceof Error ? error.message : '请稍后重试。');
    }
  }
  async function installAppUpdate() {
    try {
      const result = await installUpdate();
      if (result === 'permission') { setUpdateVisible(false); Alert.alert('请允许安装应用', '在系统设置中允许时纪流安装应用，返回后在“关于”中检查更新，再点击“立即安装”。'); }
    } catch (error) { setUpdateVisible(false); Alert.alert('无法安装', error instanceof Error ? error.message : '请重新下载更新。'); }
  }

  return { updateInfo, downloadStatus, updateVisible, setUpdateVisible, appUpdateBusy, checkAppUpdate, downloadAppUpdate, installAppUpdate };
}
