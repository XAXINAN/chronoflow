import { useEffect, useState } from 'react';
import * as Camera from 'expo-camera';
import type { Dispatch, SetStateAction } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { AccountProfile } from '../../shared/models/api';
import { api } from '../../shared/services/api';
import { secureRealNameUrl } from './realNameUrl';
import { uploadAvatar, removeAvatar, pickAvatarImage, captureAvatarImage } from './avatar';
import type { ProfileSubpage } from '../../app/useAppNavigation';

export function useProfileController(token: string | null, account: AccountProfile | null, setAccount: Dispatch<SetStateAction<AccountProfile | null>>, profileSubpage: ProfileSubpage | null) {
  const Alert = useAppDialog();
  const [emailDraft, setEmailDraft] = useState(''); const [emailCode, setEmailCode] = useState(''); const [emailHint, setEmailHint] = useState(''); const [emailBusy, setEmailBusy] = useState(false); const [emailCodeCooldown, setEmailCodeCooldown] = useState(0);
  const [emailEditing, setEmailEditing] = useState(false);
  const [emailStep, setEmailStep] = useState<1 | 2>(1);
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(''); const [nicknameHint, setNicknameHint] = useState(''); const [nicknameBusy, setNicknameBusy] = useState(false);
  const [phoneStep, setPhoneStep] = useState<1 | 2>(1);
  const [phoneDraft, setPhoneDraft] = useState(''); const [currentPhoneCode, setCurrentPhoneCode] = useState(''); const [newPhoneCode, setNewPhoneCode] = useState(''); const [phoneHint, setPhoneHint] = useState(''); const [phoneBusy, setPhoneBusy] = useState(false); const [currentPhoneCooldown, setCurrentPhoneCooldown] = useState(0); const [newPhoneCooldown, setNewPhoneCooldown] = useState(0);
  const [realNameModal, setRealNameModal] = useState(false); const [realName, setRealName] = useState(''); const [idNumber, setIdNumber] = useState(''); const [metaInfo, setMetaInfo] = useState<Record<string, unknown> | null>(null); const [realNameBusy, setRealNameBusy] = useState(false);
  const [realNameWebVisible, setRealNameWebVisible] = useState(false); const [certifyUrl, setCertifyUrl] = useState(''); const [realNameReturnUrl, setRealNameReturnUrl] = useState(''); const [certifyHint, setCertifyHint] = useState('完成认证后会自动查询结果。');

  useEffect(() => {
    if (profileSubpage !== '实名认证' || !token) return;
    let current = true;
    void api<AccountProfile>('/auth/me', token).then(profile => { if (current) setAccount(profile); }).catch(() => {});
    return () => { current = false; };
  }, [profileSubpage, token, setAccount]);
  useEffect(() => { if (emailCodeCooldown <= 0) return; const timer = setTimeout(() => setEmailCodeCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [emailCodeCooldown]);
  useEffect(() => { if (currentPhoneCooldown <= 0) return; const timer = setTimeout(() => setCurrentPhoneCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [currentPhoneCooldown]);
  useEffect(() => { if (newPhoneCooldown <= 0) return; const timer = setTimeout(() => setNewPhoneCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [newPhoneCooldown]);

  async function requestEmailBindingCode(): Promise<boolean> {
    if (!token || emailCodeCooldown > 0 || emailBusy) return false;
    setEmailBusy(true); setEmailHint('');
    try {
      const result = await api<{ message: string; development_code?: string }>('/auth/email/request-code', token, { method: 'POST', body: JSON.stringify({ email: emailDraft.trim() }) });
      setEmailHint(result.development_code ? `开发验证码：${result.development_code}` : result.message);
      setEmailCodeCooldown(60);
      return true;
    } catch (err) { setEmailHint(err instanceof Error ? err.message : '验证码发送失败'); return false; }
    finally { setEmailBusy(false); }
  }

  async function bindEmail() {
    if (!token) return;
    setEmailBusy(true); setEmailHint('');
    try {
      await api('/auth/email/verify', token, { method: 'POST', body: JSON.stringify({ email: emailDraft.trim(), code: emailCode.trim() }) });
      setAccount(await api<AccountProfile>('/auth/me', token)); setEmailDraft(''); setEmailCode(''); setEmailHint('邮箱更新成功'); setEmailEditing(false); setEmailStep(1);
    } catch (err) { setEmailHint(err instanceof Error ? err.message : '邮箱绑定失败'); }
    finally { setEmailBusy(false); }
  }

  // 头像：选图 → 直传 OSS → 服务端校验并返回新地址。
  async function changeAvatar(source: 'library' | 'camera') {
    if (!token || !account || avatarBusy) return;
    try {
      const picked = source === 'camera' ? await captureAvatarImage() : await pickAvatarImage();
      if (!picked) return;
      setAvatarBusy(true);
      const uploaded = await uploadAvatar(token, picked);
      setAccount({ ...account, avatar_url: uploaded });
    } catch (error) {
      Alert.alert('头像更换失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setAvatarBusy(false);
    }
  }
  function requestRemoveAvatar() {
    if (!token || !account?.avatar_url) return;
    Alert.alert('移除头像', '确定要移除当前头像吗？', [
      { text: '取消', style: 'cancel' },
      { text: '移除', style: 'destructive', onPress: () => { void (async () => {
        try { await removeAvatar(token); setAccount({ ...account, avatar_url: null }); }
        catch (error) { Alert.alert('移除失败', error instanceof Error ? error.message : '请稍后重试'); }
      })(); } },
    ]);
  }
  async function updateNickname() {
    if (!token || nicknameBusy) return;
    setNicknameBusy(true); setNicknameHint('');
    try {
      await api('/auth/profile/nickname', token, { method: 'PATCH', body: JSON.stringify({ nickname: nicknameDraft.trim() }) });
      setAccount(await api<AccountProfile>('/auth/me', token));
      setNicknameHint('昵称已更新');
    } catch (err) { setNicknameHint(err instanceof Error ? err.message : '昵称更新失败'); }
    finally { setNicknameBusy(false); }
  }

  async function requestPhoneChangeCode(target: 'current' | 'new') {
    if (!token || phoneBusy) return;
    const phoneNumber = target === 'current' ? account?.phone || '' : phoneDraft.trim();
    if (!phoneNumber) { setPhoneHint('请先输入新手机号'); return; }
    setPhoneBusy(true); setPhoneHint('');
    try {
      const result = await api<{ message: string; development_code?: string }>('/auth/phone-change/request-code', token, { method: 'POST', body: JSON.stringify({ phone: phoneNumber, target }) });
      setPhoneHint(result.development_code ? `开发验证码：${result.development_code}` : result.message);
      if (target === 'current') setCurrentPhoneCooldown(60); else setNewPhoneCooldown(60);
    } catch (err) { setPhoneHint(err instanceof Error ? err.message : '验证码发送失败'); }
    finally { setPhoneBusy(false); }
  }

  async function changePhone() {
    if (!token || phoneBusy) return;
    setPhoneBusy(true); setPhoneHint('');
    try {
      await api('/auth/phone-change/verify', token, { method: 'POST', body: JSON.stringify({ phone: phoneDraft.trim(), current_code: currentPhoneCode.trim(), new_code: newPhoneCode.trim() }) });
      setAccount(await api<AccountProfile>('/auth/me', token));
      setPhoneHint('手机号已更新'); setPhoneStep(1); setPhoneDraft(''); setCurrentPhoneCode(''); setNewPhoneCode('');
    } catch (err) { setPhoneHint(err instanceof Error ? err.message : '手机号更新失败'); }
    finally { setPhoneBusy(false); }
  }

  async function startRealNameVerification() {
    if (!token || !metaInfo) return;
    setRealNameBusy(true);
    try {
      const permission = await Camera.Camera.requestCameraPermissionsAsync();
      if (!permission.granted) { Alert.alert('需要相机权限', '人脸认证需要使用相机，请在系统设置中允许相机权限。'); return; }
      const result = await api<{ certify_url: string; return_url?: string }>('/auth/realname', token, { method: 'POST', body: JSON.stringify({ realName, idNumber, metaInfo }) });
      if (!secureRealNameUrl(result.certify_url) || (result.return_url && !secureRealNameUrl(result.return_url))) throw new Error('认证地址不安全，请稍后重试');
      setCertifyUrl(result.certify_url); setRealNameReturnUrl(result.return_url || ''); setCertifyHint('完成认证后会自动查询结果。');
      setRealName(''); setIdNumber(''); setMetaInfo(null);
      setRealNameModal(false);
      setRealNameWebVisible(true);
    } catch (err) { Alert.alert('无法发起认证', err instanceof Error ? err.message : '请稍后重试'); }
    finally { setRealNameBusy(false); }
  }


  async function refreshRealNameStatus(showMessage = true) {
    if (!token) return;
    setRealNameBusy(true);
    try {
      const result = await api<{ status: AccountProfile['real_name_status']; verified: boolean; message: string }>('/auth/realname/result', token);
      setAccount(await api<AccountProfile>('/auth/me', token));
      setCertifyHint(result.message);
      if (result.verified) { setRealNameWebVisible(false); setCertifyUrl(''); }
      if (showMessage) Alert.alert('实名认证', result.message);
    } catch (err) { if (showMessage) Alert.alert('查询失败', err instanceof Error ? err.message : '请稍后重试'); }
    finally { setRealNameBusy(false); }
  }

  return { emailDraft, setEmailDraft, emailCode, setEmailCode, emailHint, setEmailHint, emailBusy, setEmailBusy, emailCodeCooldown, setEmailCodeCooldown, emailEditing, setEmailEditing, emailStep, setEmailStep, emailCodeSent, setEmailCodeSent, avatarBusy, setAvatarBusy, nicknameDraft, setNicknameDraft, nicknameHint, setNicknameHint, nicknameBusy, setNicknameBusy, phoneStep, setPhoneStep, phoneDraft, setPhoneDraft, currentPhoneCode, setCurrentPhoneCode, newPhoneCode, setNewPhoneCode, phoneHint, setPhoneHint, phoneBusy, setPhoneBusy, currentPhoneCooldown, setCurrentPhoneCooldown, newPhoneCooldown, setNewPhoneCooldown, realNameModal, setRealNameModal, realName, setRealName, idNumber, setIdNumber, metaInfo, setMetaInfo, realNameBusy, setRealNameBusy, realNameWebVisible, setRealNameWebVisible, certifyUrl, setCertifyUrl, realNameReturnUrl, setRealNameReturnUrl, certifyHint, setCertifyHint, requestEmailBindingCode, bindEmail, changeAvatar, requestRemoveAvatar, updateNickname, requestPhoneChangeCode, changePhone, startRealNameVerification, refreshRealNameStatus };
}
