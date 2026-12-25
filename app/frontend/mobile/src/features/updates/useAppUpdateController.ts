import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import { plannedTransferBytes } from './deltaPolicy';
import { emptyUpdateStatus, getUpdateInfo, installUpdate, installedApkSha256, startUpdate, updateStatus, updateSupported } from './softwareUpdateModule';
import { boundDownloadStatus, canInstall } from './updateBinding';
import type { UpdateInfo, UpdateStatus } from './softwareUpdateModule';

type Options = { booting: boolean; policyAccepted: boolean; ageConfirmed: boolean; legalPageOpen: boolean; version: string; versionCode: number };

/** 仅在真正下载时轮询；空闲/暂停/完成都不轮询。 */
const POLLING_INTERVAL_MS = 1_000;

export function useAppUpdateController({ booting, policyAccepted, ageConfirmed, legalPageOpen, version, versionCode }: Options) {
  const Alert = useAppDialog();
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<UpdateStatus>(emptyUpdateStatus);
  const [appUpdateBusy, setAppUpdateBusy] = useState(false);
  const [manualUpdateCheckSerial, setManualUpdateCheckSerial] = useState(0);
  const [updateChecked, setUpdateChecked] = useState(!updateSupported);
  const [installedBaseSha256, setInstalledBaseSha256] = useState<string | null>(null);
  const startupUpdateChecked = useRef(false);
  const checkingRef = useRef(false);
  const autoInstallWhenReady = useRef(false);
  const installPermissionRetryUsed = useRef(false);

  function runStartupUpdateCheck(force = false) {
    if (booting || !policyAccepted || !ageConfirmed || legalPageOpen || checkingRef.current || !updateSupported) return;
    if (!force && startupUpdateChecked.current) return;
    startupUpdateChecked.current = true;
    void checkAppUpdate(true).then(ok => { if (!ok) startupUpdateChecked.current = false; });
  }

  useEffect(() => {
    runStartupUpdateCheck();
  }, [booting, policyAccepted, ageConfirmed, legalPageOpen]);

  // 每次回到前台都重新检查版本，保证刚发布的更新公告能获得最新元数据。
  useEffect(() => {
    if (!updateSupported) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') runStartupUpdateCheck(true);
    });
    return () => subscription.remove();
  }, [booting, policyAccepted, ageConfirmed, legalPageOpen]);

  const isDownloading = downloadStatus.state === 'downloading';
  // 在原生状态轮询前，先展示实际将传输的量：差量只有在本机 APK 摘要与 base_sha256 一致时才计入。
  const plannedDownloadBytes = updateInfo ? plannedTransferBytes(updateInfo.deltas, versionCode, updateInfo.size_bytes, installedBaseSha256) : 0;

  // 只在下载中轮询原生下载状态；其余状态由 AppState 回到前台时刷新一次即可。
  useEffect(() => {
    if (!updateSupported || !policyAccepted || !isDownloading) return;
    let active = true;
    const refresh = () => {
      void updateStatus().then(status => {
        if (!active) return;
        const bound = boundDownloadStatus(status, updateInfo);
        setDownloadStatus(bound);
      }).catch(() => { /* 轮询失败不打断下载，下一次继续 */ });
    };
    const timer = setInterval(refresh, POLLING_INTERVAL_MS);
    return () => { active = false; clearInterval(timer); };
  }, [policyAccepted, isDownloading, updateInfo]);

  // 回到前台时刷新一次状态（覆盖后台被系统暂停轮询的情况）。
  useEffect(() => {
    if (!updateSupported || !policyAccepted) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      void updateStatus().then(status => {
        const bound = boundDownloadStatus(status, updateInfo);
        setDownloadStatus(bound);
      }).catch(() => {});
    });
    return () => subscription.remove();
  }, [policyAccepted, updateInfo]);

  useEffect(() => {
    if (!autoInstallWhenReady.current || AppState.currentState !== 'active' || !canInstall(downloadStatus, updateInfo)) return;
    autoInstallWhenReady.current = false;
    void installAppUpdate();
  }, [downloadStatus, updateInfo]);

  async function checkAppUpdate(automatic = false): Promise<boolean> {
    if (checkingRef.current) return false;
    if (!updateSupported) {
      setUpdateChecked(true);
      if (!automatic) {
        if (Platform.OS === 'ios') Alert.alert('请前往 App Store 更新', 'iOS 版本由 App Store 负责更新。');
        else Alert.alert('请通过应用商店更新', '当前安装包由应用商店负责更新，请前往应用商店获取新版本。');
      }
      return false;
    }
    checkingRef.current = true;
    setUpdateChecked(false);
    setAppUpdateBusy(true);
    try {
      const info = await getUpdateInfo(versionCode);
      if (!info) {
        if (!automatic) Alert.alert('已是最新版本', `当前版本 ${version}。`);
        return true;
      }
      const current = await updateStatus();
      // 桥接本机 APK 摘要，供「差量是否命中 / 预计传输量」在下载前判定。
      setInstalledBaseSha256(await installedApkSha256());
      // 只展示属于该版本的下载状态：版本已更替时旧安装包不再显示"立即安装"。
      setDownloadStatus(boundDownloadStatus(current, info));
      setUpdateInfo(info);
      if (info.version_code <= versionCode) { if (!automatic) Alert.alert('已是最新版本', `当前版本 ${version}。`); return true; }
      if (!automatic) setManualUpdateCheckSerial(value => value + 1);
      return true;
    } catch { if (!automatic) Alert.alert('检查失败', '请检查网络连接后重试。'); return false; }
    finally { checkingRef.current = false; setAppUpdateBusy(false); setUpdateChecked(true); }
  }
  function adoptUpdateInfo(info: UpdateInfo) {
    setUpdateInfo(previous => previous?.version_code === info.version_code && previous.sha256 === info.sha256 ? previous : info);
    void installedApkSha256().then(hash => setInstalledBaseSha256(hash)).catch(() => {});
  }
  async function downloadAppUpdate(infoOverride?: UpdateInfo) {
    const info = infoOverride ?? updateInfo;
    if (!info) return;
    try {
      setUpdateInfo(info);
      installPermissionRetryUsed.current = false;
      autoInstallWhenReady.current = true;
      await startUpdate(info, versionCode, installedBaseSha256);
      setDownloadStatus({
        ...emptyUpdateStatus,
        state: 'downloading',
        total: info.size_bytes,
        transferTotal: plannedTransferBytes(info.deltas, versionCode, info.size_bytes, installedBaseSha256),
        url: info.download_url,
        hash: info.sha256,
      });
    } catch (error) {
      autoInstallWhenReady.current = false; installPermissionRetryUsed.current = false;
      Alert.alert('无法开始下载', error instanceof Error ? error.message : '请稍后重试。');
    }
  }
  async function installAppUpdate() {
    // 安装边界再校验一次：下载状态必须与当前版本元数据完全一致。
    if (!updateInfo || !canInstall(downloadStatus, updateInfo)) {
      autoInstallWhenReady.current = false;
      Alert.alert('需要重新下载', '已下载的安装包与当前版本不一致，请重新检查更新并下载。');
      return;
    }
    try {
      const result = await installUpdate(updateInfo);
      if (result === 'permission') {
        if (!installPermissionRetryUsed.current) {
          // The first denial has already opened the system settings page. Retry once after returning.
          installPermissionRetryUsed.current = true;
          autoInstallWhenReady.current = true;
        } else {
          autoInstallWhenReady.current = false;
          Alert.alert('请允许安装应用', '在系统设置中允许时纪流安装应用，返回后在“关于”中检查更新，再在更新公告中点击“立即安装”。');
        }
      }
    } catch (error) {
      autoInstallWhenReady.current = false;
      Alert.alert('无法安装', error instanceof Error ? error.message : '请重新下载更新。');
    }
  }

  return { updateInfo, downloadStatus, updateChecked, manualUpdateCheckSerial, appUpdateBusy, plannedDownloadBytes, adoptUpdateInfo, checkAppUpdate, downloadAppUpdate, installAppUpdate };
}
