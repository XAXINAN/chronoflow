import React from 'react';
import { Modal, Platform, Pressable, SafeAreaView, ScrollView, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { LegalWebView } from '../../shared/components/LegalWebView';
import { KeyboardAwareScrollView } from '../../shared/components/KeyboardAwareScrollView';
import { styles } from '../../shared/styles/appStyles';

export type LegalPage = 'privacy' | 'terms' | 'childPrivacy' | 'filing';
type Props = {
  policyAccepted: boolean; consentDeclined: boolean; phone: string; code: string; password: string; loginMode: 'code' | 'password';
  setPassword: (value: string) => void; setLoginMode: (value: 'code' | 'password') => void;
  codeSending: boolean; codeCooldown: number; codeMessage: string; error: string;
  ageConfirmed: boolean; busy: boolean; permissionsBusy: boolean;
  legalPage: LegalPage | null; legalPageTitles: Record<LegalPage,string>; legalPageUrls: Record<LegalPage,string>;
  setPhone: (value: string) => void; setCode: (value: string) => void;
  setError: (value: string) => void; setCodeMessage: (value: string) => void;
  setLegalPage: (value: LegalPage) => void;
  requestCode: () => void; signIn: () => void; toggleAgeConfirmation: () => void;
  declinePrivacyConsent: () => void; acceptPrivacyConsent: () => void; closeLegalPage: () => void;
};

export function LoginScreen({ policyAccepted, consentDeclined, phone, code, password, loginMode, setPassword, setLoginMode, codeSending, codeCooldown,
  codeMessage, error, ageConfirmed, busy, permissionsBusy, legalPage, legalPageTitles, legalPageUrls,
  setPhone, setCode, setError, setCodeMessage, setLegalPage, requestCode, signIn, toggleAgeConfirmation,
  declinePrivacyConsent, acceptPrivacyConsent, closeLegalPage }: Props) {
  return (<SafeAreaView style={styles.login}><StatusBar style="dark" />
    <KeyboardAwareScrollView contentContainerStyle={styles.loginScroll} showsVerticalScrollIndicator={false}>
    <View style={styles.brand}><Text style={styles.loginTitle}>时纪流</Text><Text style={styles.loginSub}>把时间，留给重要的事。</Text></View>
    {policyAccepted && !consentDeclined && <View style={styles.loginCard}>
      <Text style={styles.fieldLabel}>手机号</Text><TextInput value={phone} onChangeText={value => { setPhone(value); setError(''); setCodeMessage(''); }} placeholder="请输入手机号" keyboardType="phone-pad" style={styles.input} />
      <Pressable accessibilityRole="button" onPress={() => { setLoginMode(loginMode === 'code' ? 'password' : 'code'); setError(''); setCodeMessage(''); setPassword(''); }} style={{ alignSelf: 'flex-end', marginTop: 12 }}><Text style={styles.legalConsentLink}>{loginMode === 'code' ? '使用密码登录' : '使用验证码登录'}</Text></Pressable>
      {loginMode === 'code' ? <><Text style={[styles.fieldLabel, { marginTop: 8 }]}>短信验证码</Text><View style={styles.codeRow}><TextInput value={code} onChangeText={setCode} placeholder="输入验证码" keyboardType="number-pad" style={[styles.input, { flex: 1 }]} /><Pressable disabled={codeSending || codeCooldown > 0} style={[styles.codeButton, (codeSending || codeCooldown > 0) && styles.codeButtonDisabled]} onPress={requestCode}><Text style={styles.codeButtonText}>{codeSending ? '发送中…' : codeCooldown > 0 ? `${codeCooldown} 秒后重试` : '获取验证码'}</Text></Pressable></View>{!!codeMessage && <Text style={styles.successHint}>{codeMessage}</Text>}</> : <><Text style={[styles.fieldLabel, { marginTop: 8 }]}>密码</Text><TextInput accessibilityLabel="登录密码" value={password} onChangeText={setPassword} placeholder="请输入已设置的密码" secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" style={styles.input} /><Text style={styles.legalAgeHint}>还没有密码？先使用验证码登录，再到“我的 → 设置 → 账号密码”设置。</Text></>}
      {!!error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.ageConsentRow}>
        <Pressable onPress={() => void toggleAgeConfirmation()} accessibilityRole="checkbox" accessibilityState={{ checked: ageConfirmed }} hitSlop={6} style={styles.legalCheckboxTouch}>
          <View style={[styles.legalCheckbox, ageConfirmed && styles.legalCheckboxChecked]}>{ageConfirmed && <MaterialDesignIcons name="check" size={15} color="#ffffff" />}</View>
        </Pressable>
        <View style={styles.legalConsentBody}>
        <Text style={styles.legalConsentText}>我已阅读并同意<Text accessibilityRole="link" onPress={() => setLegalPage('terms')} style={styles.legalConsentLink}>《用户协议》</Text><Text accessibilityRole="link" onPress={() => setLegalPage('privacy')} style={styles.legalConsentLink}>《隐私政策》</Text>和<Text accessibilityRole="link" onPress={() => setLegalPage('childPrivacy')} style={styles.legalConsentLink}>《儿童隐私保护规则》</Text></Text>
        <Text style={styles.legalAgeHint}>时纪流适合 12 周岁及以上用户使用；未满 14 周岁的用户，需在监护人陪同下使用并取得监护人同意。</Text>
        </View>
      </View>
      <Pressable style={[styles.primary, { marginTop: 14 }, busy && styles.profileActionDisabled]} onPress={signIn} disabled={busy}><Text style={styles.primaryText}>{busy ? '登录中…' : loginMode === 'password' ? '登录' : '登录 / 注册'}</Text></Pressable>
    </View>}
    </KeyboardAwareScrollView>
      <Modal visible={!policyAccepted && !consentDeclined} transparent animationType="fade" onRequestClose={declinePrivacyConsent}>
        <View style={styles.privacyConsentOverlay}>
          <View style={styles.privacyConsentCard}>
            <Text style={styles.privacyConsentTitle}>欢迎使用时纪流</Text>
            <ScrollView style={styles.privacyConsentScroll} showsVerticalScrollIndicator>
              <Text style={styles.privacyConsentBody}>时纪流适合12周岁及以上用户使用。登录、日程和待办同步会处理手机号及你填写的内容。使用地图定位、日程提醒或相机等功能时，应用可能申请相应的设备权限；你可分别拒绝。地图和实名认证等可选功能会在使用前另行说明。</Text>
              <Text style={styles.privacyConsentBody}>未成年人特别说明：若你未满14周岁，请在父母或其他监护人陪同下阅读下述规则，并在取得监护人同意后，再使用本服务。监护人可在我们的《儿童隐私保护规则》中了解儿童个人信息的处理目的、范围、保存期限、安全保障措施，以及拒绝的后果与更正、删除的途径。</Text>
              <Text style={styles.privacyConsentBody}>请阅读<Text accessibilityRole="link" style={styles.privacyConsentInlineLink} onPress={() => setLegalPage('terms')}>《用户协议》</Text><Text accessibilityRole="link" style={styles.privacyConsentInlineLink} onPress={() => setLegalPage('privacy')}>《隐私政策》</Text>和<Text accessibilityRole="link" style={styles.privacyConsentInlineLink} onPress={() => setLegalPage('childPrivacy')}>《儿童隐私保护规则》</Text>，了解信息处理方式、保存期限以及如何行使个人信息权利。</Text>
            </ScrollView>
            <View style={styles.privacyConsentActions}>
              <Pressable style={styles.privacyDeclineButton} disabled={permissionsBusy} onPress={declinePrivacyConsent}><Text style={styles.privacyDeclineText}>暂不同意</Text></Pressable>
              <Pressable style={styles.privacyAcceptButton} disabled={permissionsBusy} onPress={() => void acceptPrivacyConsent()}><Text style={styles.privacyAcceptText}>{permissionsBusy ? '正在保存…' : '同意并继续'}</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={legalPage !== null} transparent animationType="fade" statusBarTranslucent={Platform.OS === 'android'} onRequestClose={closeLegalPage}>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(0,0,0,0.38)' }}><SafeAreaView style={[styles.legalWebSafe, { flex: 0, height: '85%', borderRadius: 22, overflow: 'hidden' }]}>
          <View style={styles.legalWebHeader}><Pressable onPress={closeLegalPage} hitSlop={10} style={styles.legalWebBack}><MaterialDesignIcons name="chevron-left" size={27} color="#242424" /></Pressable><Text style={styles.legalWebTitle}>{legalPage ? legalPageTitles[legalPage] : ''}</Text><View style={styles.legalWebBack} /></View>
          {legalPage && <LegalWebView key={legalPage} url={legalPageUrls[legalPage]} />}
        </SafeAreaView></View>
      </Modal>
    </SafeAreaView>);
}
