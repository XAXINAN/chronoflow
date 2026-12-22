import * as themeTokens from '../shared/styles/theme';
import { inkStrong } from '../shared/styles/theme';
import React from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles } from '../shared/styles/appStyles';
import { LegalPageModal } from '../features/auth/LegalPageModal';
import type { LegalPage } from '../features/auth/legalPages';
import type { useProfileController } from '../features/profile/useProfileController';
import { RealNameDialogs } from '../features/profile/RealNameDialogs';
import { SoftwareUpdate } from '../features/updates/SoftwareUpdate';
import { pauseUpdate } from '../features/updates/softwareUpdateModule';
import { boundDownloadStatus } from '../features/updates/updateBinding';
import type { useAppUpdateController } from '../features/updates/useAppUpdateController';

type Props = {
  legalPage: LegalPage | null;
  onCloseLegal: () => void;
  consentPrompt: 'map' | 'realname' | null;
  onCloseConsent: () => void;
  onOpenPrivacy: () => void;
  onAcceptConsent: () => void;
  deletePromptVisible: boolean;
  deleteBusy: boolean;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;
  avatarChoiceOpen: boolean;
  onCloseAvatarChoice: () => void;
  profileController: ReturnType<typeof useProfileController>;
  update: ReturnType<typeof useAppUpdateController>;
  screenWidth: number;
  statusBarOffset: number;
};

/** 所有应用级弹层的统一宿主：法律文本、授权说明、注销确认、头像选择、更新与实名认证。 */
export function AppModalHost({
  legalPage,
  onCloseLegal,
  consentPrompt,
  onCloseConsent,
  onOpenPrivacy,
  onAcceptConsent,
  deletePromptVisible,
  deleteBusy,
  onCloseDelete,
  onConfirmDelete,
  avatarChoiceOpen,
  onCloseAvatarChoice,
  profileController,
  update,
  screenWidth,
  statusBarOffset,
}: Props) {
  const { updateInfo, downloadStatus, updateVisible, setUpdateVisible, plannedDownloadBytes, downloadAppUpdate, installAppUpdate } = update;
  return <>
    <Modal visible={avatarChoiceOpen} transparent animationType="fade" onRequestClose={() => onCloseAvatarChoice()}>
      <View style={styles.promptBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => onCloseAvatarChoice()} accessibilityRole="button" accessibilityLabel="关闭" />
        <View style={[styles.promptCard, { paddingVertical: 14 }]} accessibilityViewIsModal>
          <Text style={styles.promptTitle}>更换头像</Text>
          {([{ label: '相册', icon: 'image-outline', source: 'library' }, { label: '拍照', icon: 'camera-outline', source: 'camera' }] as const).map((option, index) => <Pressable key={option.source} accessibilityRole="button" accessibilityLabel={option.label} onPress={() => { onCloseAvatarChoice(); setTimeout(() => { void profileController.changeAvatar(option.source); }, Platform.OS === 'ios' ? 300 : 0); }} style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: index === 0 ? StyleSheet.hairlineWidth : 0, borderBottomColor: themeTokens.borderSoftAlt }}>
            <MaterialDesignIcons name={option.icon} size={21} color={themeTokens.textDarkMuted} /><Text style={{ flex: 1, fontSize: 15, color: inkStrong, fontWeight: '500' }}>{option.label}</Text><MaterialDesignIcons name="chevron-right" size={21} color={themeTokens.textFaint} />
          </Pressable>)}
        </View>
      </View>
    </Modal>
    <Modal visible={consentPrompt !== null} transparent animationType="fade" onRequestClose={() => onCloseConsent()}>
      <View style={styles.promptBackdrop}><Pressable style={StyleSheet.absoluteFill} onPress={() => onCloseConsent()} /><View style={styles.promptCard}>
        <View style={[styles.promptEyebrow, consentPrompt === 'realname' && styles.dangerEyebrow]}><Text style={[styles.promptEyebrowText, consentPrompt === 'realname' && styles.dangerText]}>{consentPrompt === 'map' ? '地图服务' : '敏感个人信息'}</Text></View>
        <Text style={styles.promptTitle}>{consentPrompt === 'map' ? '使用高德地图' : '实名认证单独授权'}</Text>
        <Text style={styles.promptBody}>{consentPrompt === 'map' ? '地图和地点搜索由北京高德图强科技有限公司提供。搜索词及你选择的地点坐标会发送给高德，用于地图和地点搜索。打开地图时可授权获取当前位置并用于地图定位；拒绝定位仍可搜索或手动选点。' : '为核验身份，你的姓名、身份证号码和认证设备信息会提交给时纪流运营主体及阿里云智能核身；认证过程中可能处理人脸图像或视频。实名认证为可选功能，不影响日历和待办。'}</Text>
        <Text onPress={onOpenPrivacy} style={styles.promptLink}>查看隐私政策</Text>
        <View style={styles.promptActions}><Pressable style={styles.promptSecondary} onPress={() => onCloseConsent()}><Text style={styles.promptSecondaryText}>{consentPrompt === 'map' ? '暂不使用' : '暂不认证'}</Text></Pressable><Pressable style={styles.promptPrimary} onPress={onAcceptConsent}><Text style={styles.promptPrimaryText}>{consentPrompt === 'map' ? '同意并继续' : '同意并认证'}</Text></Pressable></View>
      </View></View>
    </Modal>

    <Modal visible={deletePromptVisible} transparent animationType="fade" onRequestClose={() => { if (!deleteBusy) onCloseDelete(); }}>
      <View style={styles.promptBackdrop}><Pressable style={StyleSheet.absoluteFill} onPress={() => !deleteBusy && onCloseDelete()} /><View style={styles.promptCard}>
        <View style={[styles.promptEyebrow, styles.dangerEyebrow]}><Text style={[styles.promptEyebrowText, styles.dangerText]}>不可撤销操作</Text></View>
        <Text style={styles.promptTitle}>确认注销账号？</Text><Text style={styles.promptBody}>账号及关联的日程、待办、邮箱绑定和实名认证资料将被删除。注销后无法恢复，依法需保留的记录除外。</Text>
        <View style={styles.promptActions}><Pressable disabled={deleteBusy} style={styles.promptSecondary} onPress={() => onCloseDelete()}><Text style={styles.promptSecondaryText}>再想想</Text></Pressable><Pressable disabled={deleteBusy} style={[styles.promptDanger, deleteBusy && styles.profileActionDisabled]} onPress={() => onConfirmDelete()}><Text style={styles.promptDangerText}>{deleteBusy ? '处理中…' : '确认注销'}</Text></Pressable></View>
      </View></View>
    </Modal>
    <LegalPageModal page={legalPage} onClose={onCloseLegal} />
    <SoftwareUpdate visible={updateVisible} info={updateInfo} status={boundDownloadStatus(downloadStatus, updateInfo)} plannedBytes={plannedDownloadBytes} onClose={() => setUpdateVisible(false)} onStart={() => void downloadAppUpdate()} onPause={() => void pauseUpdate()} onInstall={() => void installAppUpdate()} />
    <RealNameDialogs state={profileController} screenWidth={screenWidth} statusBarOffset={statusBarOffset} />
  </>;
}
