import { danger, inkStrong } from '../../shared/styles/theme';
import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import appConfig from '../../../app.json';
import { useAppDialog } from '../../shared/components/AppDialog';
import { KeyboardAwareScrollView } from '../../shared/components/KeyboardAwareScrollView';
import { UserAvatar } from '../../shared/components/UserAvatar';
import type { ProfileSubpage, RouteInput } from '../../shared/domain/routes';
import type { AccountProfile, EventItem, TodoItem } from '../../shared/models/api';
import { styles } from '../../shared/styles/appStyles';
import { success } from '../../shared/styles/theme';
import { PrivacyDisclosureScreen } from '../auth/PrivacyDisclosureScreen';
import { SystemCalendarSettingsScreen } from '../calendar/SystemCalendarSettingsScreen';
import type { SystemCalendarController } from '../calendar/useSystemCalendar';
import { PersonalPasswordPage } from '../security/PersonalPasswordPage';
import { TaskBarHelpScreen } from '../taskbar/TaskBarHelpScreen';
import { TaskBarSettingsScreen } from '../taskbar/TaskBarSettingsScreen';
import type { useTaskBar } from '../taskbar/useTaskBar';
import { pinWidget } from '../widget/pinWidget';
import { WidgetSettingsScreen } from '../widget/WidgetSettingsScreen';
import { ChronoflowNumberPage, InfoRow, NavRow, NicknamePage, PersonalProfilePage, RealNamePage } from './ProfilePages';
import { MemberPage } from './MemberPage';
import type { useProfileController } from './useProfileController';
import { AnnouncementInboxScreen } from '../announcements/AnnouncementInboxScreen';
import type { useAppUpdateController } from '../updates/useAppUpdateController';

const APP_VERSION = appConfig.expo.version;
const APP_VERSION_CODE = appConfig.expo.android.versionCode;

type Props = {
  page: ProfileSubpage | null;
  routeHeading: string;
  onBack: () => void;
  account: AccountProfile | null;
  controller: ReturnType<typeof useProfileController>;
  navigateToRoute: (route: RouteInput) => void;
  onAvatarChoice: () => void;
  onRequestRealNameConsent: () => void;
  onRequestDelete: () => void;
  onLogout: () => void;
  onPasswordChanged: () => void;
  systemCalendar: SystemCalendarController;
  taskBar: ReturnType<typeof useTaskBar>;
  events: EventItem[];
  todos: TodoItem[];
  pullRefreshing: boolean;
  refreshLists: (scope: 'personal' | 'calendar') => Promise<void>;
  sessionToken: string;
  checkAppUpdate: () => Promise<void> | void;
  appUpdateBusy: boolean;
  updateController: ReturnType<typeof useAppUpdateController>;
};

/** 「我的」标签下的全部子页面，页面状态与请求由 useProfileController 提供。 */
export function ProfileContent({
  page: profileSubpage,
  routeHeading,
  onBack: goBack,
  account,
  controller,
  navigateToRoute,
  onAvatarChoice,
  onRequestRealNameConsent,
  onRequestDelete,
  onLogout,
  onPasswordChanged,
  systemCalendar,
  taskBar,
  events,
  todos,
  pullRefreshing,
  refreshLists,
  sessionToken,
  checkAppUpdate,
  appUpdateBusy,
  updateController,
}: Props) {
  const Alert = useAppDialog();
  const profileScrollRef = useRef<React.ComponentRef<typeof KeyboardAwareScrollView>>(null);
  const lastProfileSubpage = useRef<string>('');
  useEffect(() => {
    const next = profileSubpage ?? '';
    if (next === lastProfileSubpage.current) return;
    lastProfileSubpage.current = next;
    if (next) profileScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [profileSubpage]);
  const { emailDraft, setEmailDraft, emailCode, setEmailCode, emailHint, setEmailHint, emailBusy, emailCodeCooldown, emailEditing, setEmailEditing, emailStep, setEmailStep, setEmailCodeSent, avatarBusy, nicknameDraft, setNicknameDraft, nicknameHint, setNicknameHint, nicknameBusy, phoneStep, setPhoneStep, phoneDraft, setPhoneDraft, currentPhoneCode, setCurrentPhoneCode, newPhoneCode, setNewPhoneCode, phoneHint, setPhoneHint, phoneBusy, currentPhoneCooldown, newPhoneCooldown, realNameModal, setRealNameModal, setRealName, setIdNumber, setMetaInfo, realNameBusy, realNameWebVisible, requestEmailBindingCode, bindEmail, changeAvatar, updateNickname, requestPhoneChangeCode, changePhone, refreshRealNameStatus } = controller;
  const { numberDraft, setNumberDraft, numberHint, setNumberHint, numberBusy, updateNumber } = controller;
  function navigateProfileSubpage(nextPage: ProfileSubpage) {
    if (nextPage === '昵称修改') {
      setNicknameDraft(account?.nickname || (account?.phone ? `${account.phone.slice(-4)}用户` : ''));
      setNicknameHint('');
    }
    if (nextPage === '时纪号修改') {
      setNumberDraft(account?.chronoflow_number || '');
      setNumberHint('');
    }
    if (nextPage === '手机号修改') {
      setPhoneStep(1); setPhoneDraft(''); setCurrentPhoneCode(''); setNewPhoneCode(''); setPhoneHint('');
    }
    if (nextPage === '邮箱绑定') {
      setEmailStep(1); setEmailCodeSent(false);
      setEmailDraft(''); setEmailCode(''); setEmailHint(''); setEmailEditing(false);
    }
    navigateToRoute({ tab: '我的', profileSubpage: nextPage });
  }
  const nicknameAvailableAt = account?.nickname_change_available_at ? new Date(account.nickname_change_available_at) : null;
  const nicknameCoolingDown = Boolean(nicknameAvailableAt && nicknameAvailableAt.getTime() > Date.now());
  return <>
      {profileSubpage && <View style={styles.profileSubpageHeader}><Pressable onPress={goBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="返回"><MaterialDesignIcons name="chevron-left" size={27} color={inkStrong} /></Pressable><Text style={styles.profileSubpageTitle}>{routeHeading}</Text><View style={{ width: 22 }} /></View>}
      {profileSubpage === '系统日历' ? <SystemCalendarSettingsScreen refreshing={pullRefreshing} onRefresh={() => void refreshLists('personal')} events={events} todos={todos} busy={systemCalendar.busy} onAdd={systemCalendar.addSelected} /> : <KeyboardAwareScrollView ref={profileScrollRef} contentContainerStyle={styles.content}>
      {!profileSubpage && <>
      <Pressable style={styles.profileHero} onPress={() => navigateProfileSubpage('个人资料')} accessibilityRole="button" accessibilityLabel="个人资料">
        <Pressable accessibilityRole="button" accessibilityLabel="更换头像" onPress={event => { event.stopPropagation(); if (!avatarBusy) onAvatarChoice(); }}><UserAvatar url={account?.avatar_url} size={48} boxSize={70} /></Pressable>
        <View style={styles.profileHeroDetails}>
          <Text style={styles.profileName}>{account?.nickname || (account?.phone ? `${account.phone.slice(-4)}用户` : '时纪流用户')}</Text>
          <Text style={styles.profilePhone}>{account?.phone || ''}</Text>
          <Text style={styles.profileId}>时纪号：{account?.chronoflow_number || '—'}</Text>
        </View>
      </Pressable>
      <View style={styles.settingsActionGroupSingle}>
        <NavRow icon="bullhorn-outline" label="公告" onPress={() => navigateProfileSubpage('公告')} />
        <NavRow icon="crown-outline" label="会员" onPress={() => navigateProfileSubpage('会员')} />
        <NavRow icon="cog-outline" label="设置" onPress={() => navigateProfileSubpage('设置')} last />
      </View>
      </>}
      {profileSubpage === '公告' && <AnnouncementInboxScreen update={updateController} versionCode={APP_VERSION_CODE} />}
      {profileSubpage === '会员' && <MemberPage />}
      {profileSubpage === '设置' && <>
        <Text style={styles.profileSectionTitle}>账号</Text>
        <View style={[styles.settingsActionGroupSingle, { marginTop: 0 }]}>
          <NavRow icon="account-box-outline" label="个人资料" onPress={() => navigateProfileSubpage('个人资料')} />
          <NavRow icon="lock-outline" label="修改密码" onPress={() => navigateProfileSubpage('账号密码')} last />
        </View>

        <Text style={styles.profileSectionTitle}>日历与桌面</Text>
        <View style={[styles.settingsActionGroupSingle, { marginTop: 0 }]}>
          {systemCalendar.available && <NavRow icon="calendar-sync-outline" label="系统日历同步" onPress={() => navigateProfileSubpage('系统日历')} />}
          {Platform.OS === 'android' && <NavRow icon="widgets-outline" label="桌面小组件" onPress={() => navigateProfileSubpage('桌面组件')} />}
          <NavRow icon="view-dashboard-outline" label="悬浮窗与通知" onPress={() => navigateProfileSubpage('任务条')} last />
        </View>

        <Text style={styles.profileSectionTitle}>隐私与关于</Text>
        <View style={[styles.settingsActionGroupSingle, { marginTop: 0 }]}>
          <NavRow icon="clipboard-text-outline" label="个人信息清单" onPress={() => navigateProfileSubpage('个人信息清单')} />
          <NavRow icon="share-variant-outline" label="第三方共享清单" onPress={() => navigateProfileSubpage('第三方共享清单')} />
          <NavRow icon="help-circle-outline" label="帮助" onPress={() => navigateProfileSubpage('帮助')} />
          <NavRow icon="information-outline" label="关于" onPress={() => navigateProfileSubpage('关于')} last />
        </View>

        <View style={styles.settingsActionGroup}>
          <Pressable onPress={() => Alert.alert('注销账号', '账号及关联的日程、待办、邮箱绑定和实名资料将被永久删除，无法恢复。', [{ text: '取消', style: 'cancel' }, { text: '确认注销', style: 'destructive', onPress: onRequestDelete }])} style={styles.settingsAction}>
            <Text style={[styles.settingsActionText, { color: danger }]}>注销账号</Text>
          </Pressable>
          <Pressable onPress={onLogout} style={styles.settingsAction}>
            <Text style={styles.settingsActionText}>退出登录</Text>
          </Pressable>
        </View>
      </>}
      {profileSubpage === '桌面组件' && <WidgetSettingsScreen onAdd={() => { void pinWidget().then(opened => { if (!opened) Alert.alert('无法一键添加', '请长按桌面空白处，在小组件中选择时纪流。'); }); }} />}
      {profileSubpage === '账号密码' && !!sessionToken && <PersonalPasswordPage token={sessionToken} onChanged={onPasswordChanged} />}
      {profileSubpage === '任务条' && <TaskBarSettingsScreen
        available={taskBar.available}
        desktopEnabled={taskBar.desktopEnabled}
        statusEnabled={taskBar.statusEnabled}
        busy={taskBar.busy}
        running={taskBar.running}
        overlayPermission={taskBar.overlayPermission}
        usageAccess={taskBar.usageAccess}
        notificationsAllowed={taskBar.notificationsAllowed}
        batteryOptimizationIgnored={taskBar.batteryOptimizationIgnored}
        backgroundSettingsConfirmed={taskBar.backgroundSettingsConfirmed}
        lockScreenHideTitles={taskBar.lockScreenHideTitles}
        pendingCount={taskBar.pendingCount}
        onToggleDesktop={taskBar.setDesktopEnabled}
        onToggleStatus={taskBar.setStatusEnabled}
        onRequestOverlay={taskBar.requestOverlayPermission}
        onRequestUsage={taskBar.requestUsagePermission}
        onRequestNotification={taskBar.requestNotificationPermission}
        onRequestBatteryOptimization={taskBar.requestBatteryOptimizationSetting}
        onOpenBackgroundSettings={taskBar.requestBackgroundSettings}
        onRestart={taskBar.restart}
        onToggleLockScreenPrivacy={taskBar.setLockScreenPrivacy}
        onRetryPending={taskBar.retryPendingCompletions}
      />}
      {profileSubpage === '帮助' && <TaskBarHelpScreen
        enabled={taskBar.enabled}
        desktopEnabled={taskBar.desktopEnabled}
        statusEnabled={taskBar.statusEnabled}
        running={taskBar.running}
        overlayPermission={taskBar.overlayPermission}
        usageAccess={taskBar.usageAccess}
        notificationsAllowed={taskBar.notificationsAllowed}
        itemCount={taskBar.itemCount}
      />}
      {profileSubpage === '个人资料' && <PersonalProfilePage
        account={account}
        onEditAvatar={() => { if (!avatarBusy) onAvatarChoice(); }}
        onEditNickname={() => navigateProfileSubpage('昵称修改')}
        onEditNumber={() => navigateProfileSubpage('时纪号修改')}
        onEditPhone={() => navigateProfileSubpage('手机号修改')}
        onEditEmail={() => navigateProfileSubpage('邮箱绑定')}
        onRealName={() => navigateProfileSubpage('实名认证')}
      />}
      {profileSubpage === '昵称修改' && <NicknamePage
        draft={nicknameDraft} setDraft={setNicknameDraft}
        hint={nicknameHint} busy={nicknameBusy} coolingDown={nicknameCoolingDown}
        availableAt={nicknameAvailableAt}
        onSave={updateNickname}
      />}
      {profileSubpage === '时纪号修改' && <ChronoflowNumberPage
        draft={numberDraft} setDraft={setNumberDraft} hint={numberHint} busy={numberBusy}
        availableAt={account?.chronoflow_number_change_available_at ? new Date(account.chronoflow_number_change_available_at) : null}
        coolingDown={Boolean(account?.chronoflow_number_change_available_at && new Date(account.chronoflow_number_change_available_at).getTime() > Date.now())}
        onSave={updateNumber}
      />}
      {profileSubpage === '手机号修改' && <>
        {phoneStep === 1 ? <>
          <Text style={styles.profileSectionTitle}>第一步 · 验证当前手机号</Text>
          <View style={styles.profileCard}>
            <View style={[styles.profileRow, styles.profileRowLast]}><Text style={styles.profileLabel}>当前手机号</Text><Text style={styles.profileValue}>{account?.phone || '—'}</Text></View>
            <View style={styles.emailBindRow}>
              <TextInput value={currentPhoneCode} onChangeText={setCurrentPhoneCode} keyboardType="number-pad" placeholder="请输入验证码" style={[styles.profileInput, styles.emailCodeInput]} />
              <Pressable disabled={phoneBusy || currentPhoneCooldown > 0} onPress={() => void requestPhoneChangeCode('current')} style={[styles.profileAction, (phoneBusy || currentPhoneCooldown > 0) && styles.profileActionDisabled]}>
                <Text style={styles.profileActionText}>{currentPhoneCooldown ? `${currentPhoneCooldown} 秒` : '获取验证码'}</Text>
              </Pressable>
            </View>
            {!!phoneHint && <Text style={styles.profileHint}>{phoneHint}</Text>}
            <Pressable
              disabled={currentPhoneCode.trim().length < 4 || phoneBusy}
              onPress={() => { setPhoneHint(''); setPhoneStep(2); }}
              style={[styles.profileAction, currentPhoneCode.trim().length < 4 && styles.profileActionDisabled]}
            >
              <Text style={styles.profileActionText}>下一步</Text>
            </Pressable>
          </View>
        </> : <>
          <Text style={styles.profileSectionTitle}>第二步 · 绑定新手机号</Text>
          <View style={styles.profileCard}>
            <TextInput value={phoneDraft} onChangeText={setPhoneDraft} keyboardType="phone-pad" placeholder="请输入新手机号" style={styles.profileInput} />
            <View style={styles.emailBindRow}>
              <TextInput value={newPhoneCode} onChangeText={setNewPhoneCode} keyboardType="number-pad" placeholder="新手机号验证码" style={[styles.profileInput, styles.emailCodeInput]} />
              <Pressable disabled={!phoneDraft.trim() || phoneBusy || newPhoneCooldown > 0} onPress={() => void requestPhoneChangeCode('new')} style={[styles.profileAction, (!phoneDraft.trim() || phoneBusy || newPhoneCooldown > 0) && styles.profileActionDisabled]}>
                <Text style={styles.profileActionText}>{newPhoneCooldown ? `${newPhoneCooldown} 秒` : '获取验证码'}</Text>
              </Pressable>
            </View>
            {!!phoneHint && <Text style={[styles.profileHint, phoneHint.includes('已更新') && { color: success }]}>{phoneHint}</Text>}
            <View style={styles.realNameActions}>
              <Pressable onPress={() => { setPhoneHint(''); setPhoneStep(1); }} style={[styles.profileAction, styles.realNameRefresh, { flex: 1 }]}>
                <Text style={styles.profileActionText}>上一步</Text>
              </Pressable>
              <Pressable
                disabled={!phoneDraft.trim() || !currentPhoneCode.trim() || !newPhoneCode.trim() || phoneBusy}
                onPress={changePhone}
                style={[styles.profileAction, { flex: 1 }, (!phoneDraft.trim() || !currentPhoneCode.trim() || !newPhoneCode.trim() || phoneBusy) && styles.profileActionDisabled]}
              >
                <Text style={styles.profileActionText}>{phoneBusy ? '提交中…' : '确认更换'}</Text>
              </Pressable>
            </View>
          </View>
        </>}
      </>
      }
      {profileSubpage === '邮箱绑定' && <>
        {account?.email && !emailEditing ? (
          <>
            <Text style={styles.profileSectionTitle}>已绑定邮箱</Text>
            <View style={styles.profileCard}>
              <View style={[styles.profileRow, styles.profileRowLast]}><Text style={styles.profileLabel}>邮箱</Text><Text style={styles.profileValue}>{account.email}</Text></View>
              <Pressable onPress={() => { setEmailStep(1); setEmailDraft(''); setEmailCode(''); setEmailHint(''); setEmailEditing(true); }} style={styles.profileAction}>
                <Text style={styles.profileActionText}>更换邮箱</Text>
              </Pressable>
            </View>
          </>
        ) : emailStep === 1 ? (
          <>
            <Text style={styles.profileSectionTitle}>第一步 · 填写邮箱</Text>
            <View style={styles.profileCard}>
              <TextInput value={emailDraft} onChangeText={setEmailDraft} autoCapitalize="none" keyboardType="email-address" placeholder="请输入邮箱地址" style={styles.profileInput} />
              {!!emailHint && <Text style={styles.profileHint}>{emailHint}</Text>}
              <Pressable
                disabled={!emailDraft.trim() || emailBusy}
                onPress={async () => {
                  const ok = await requestEmailBindingCode();
                  if (ok) { setEmailStep(2); setEmailCode(''); setEmailHint(''); }
                }}
                style={[styles.profileAction, (!emailDraft.trim() || emailBusy) && styles.profileActionDisabled]}
              >
                <Text style={styles.profileActionText}>{emailBusy ? '发送中…' : '发送验证码'}</Text>
              </Pressable>
              {!!account?.email && <Pressable onPress={() => { setEmailEditing(false); setEmailDraft(''); setEmailCode(''); setEmailHint(''); }} style={styles.profileAction}><Text style={styles.profileActionText}>取消</Text></Pressable>}
            </View>
          </>
        ) : (
          <>
            <Text style={styles.profileSectionTitle}>第二步 · 验证邮箱</Text>
            <View style={styles.profileCard}>
              <View style={[styles.profileRow, styles.profileRowLast]}><Text style={styles.profileLabel}>邮箱</Text><Text style={styles.profileValue}>{emailDraft.trim()}</Text></View>
              <View style={styles.emailBindRow}>
                <TextInput value={emailCode} onChangeText={setEmailCode} keyboardType="number-pad" placeholder="邮箱验证码" style={[styles.profileInput, styles.emailCodeInput]} />
                <Pressable disabled={emailBusy || emailCodeCooldown > 0} onPress={requestEmailBindingCode} style={[styles.profileAction, (emailBusy || emailCodeCooldown > 0) && styles.profileActionDisabled]}>
                  <Text style={styles.profileActionText}>{emailCodeCooldown > 0 ? `${emailCodeCooldown} 秒` : '重新发送'}</Text>
                </Pressable>
              </View>
              {!!emailHint && <Text style={[styles.profileHint, emailHint.includes('成功') && { color: success }]}>{emailHint}</Text>}
              <View style={styles.realNameActions}>
                <Pressable onPress={() => { setEmailStep(1); setEmailCode(''); setEmailHint(''); }} style={[styles.profileAction, styles.realNameRefresh, { flex: 1 }]}>
                  <Text style={styles.profileActionText}>上一步</Text>
                </Pressable>
                <Pressable disabled={!emailCode.trim() || emailBusy} onPress={bindEmail} style={[styles.profileAction, { flex: 1 }, (!emailCode.trim() || emailBusy) && styles.profileActionDisabled]}>
                  <Text style={styles.profileActionText}>{emailBusy ? '提交中…' : '确认绑定'}</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </>}
      {profileSubpage === '实名认证' && <RealNamePage
        account={account} busy={realNameBusy}
        onStart={() => { setRealName(''); setIdNumber(''); setMetaInfo(null); onRequestRealNameConsent(); }}
        onRefresh={() => void refreshRealNameStatus()}
      />}
      {profileSubpage === '关于' && <>
        <Text style={styles.profileSectionTitle}>时纪流</Text>
        <View style={styles.profileCard}>
          <View style={[styles.profileRow, styles.profileRowLast]}><Text style={styles.profileLabel}>当前版本</Text><Text style={styles.profileValue}>{APP_VERSION}</Text></View>
          <Pressable disabled={appUpdateBusy} onPress={() => void checkAppUpdate()} accessibilityRole="button" accessibilityLabel="检查更新" style={[styles.profileAction, appUpdateBusy && styles.profileActionDisabled]}><Text style={styles.profileActionText}>{appUpdateBusy ? '正在检查…' : '检查更新'}</Text></Pressable>
        </View>
      </>}
      {profileSubpage === '个人信息清单' && <PrivacyDisclosureScreen kind="collected" />}
      {profileSubpage === '第三方共享清单' && <PrivacyDisclosureScreen kind="shared" />}
      </KeyboardAwareScrollView>}
  </>;
}
