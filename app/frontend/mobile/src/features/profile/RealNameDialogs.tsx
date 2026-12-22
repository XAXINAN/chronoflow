import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, SafeAreaView, Text, TextInput, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useAppDialog } from '../../shared/components/AppDialog';
import { KeyboardAwareScrollView } from '../../shared/components/KeyboardAwareScrollView';
import { PageTransition } from '../../shared/components/PageTransition';
import { styles } from '../../shared/styles/appStyles';
import { allowedRealNameNavigation, isRealNameReturnUrl } from './realNameUrl';
import type { useProfileController } from './useProfileController';

const metaInfoHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><script src="https://o.alicdn.com/yd-cloudauth/cloudauth-cdn/jsvm_all.js" onload="try { window.ReactNativeWebView.postMessage(JSON.stringify(window.getMetaInfo())); } catch (e) { window.ReactNativeWebView.postMessage(JSON.stringify({error:'无法读取设备认证信息'})); }" onerror="window.ReactNativeWebView.postMessage(JSON.stringify({error:'实名认证组件加载失败'}))"></script></body></html>`;

type RealNameState = Pick<ReturnType<typeof useProfileController>,
  'realNameModal' | 'setRealNameModal' | 'realName' | 'setRealName' | 'idNumber' | 'setIdNumber' |
  'metaInfo' | 'setMetaInfo' | 'realNameBusy' | 'realNameWebVisible' | 'setRealNameWebVisible' |
  'certifyUrl' | 'realNameReturnUrl' | 'certifyHint' | 'startRealNameVerification' | 'refreshRealNameStatus' |
  'cancelRealName' | 'closeRealNameWeb'>;

type Props = { state: RealNameState; screenWidth: number; statusBarOffset: number };

export function RealNameDialogs({ state, screenWidth, statusBarOffset }: Props) {
  const Alert = useAppDialog();
  const [webError, setWebError] = useState(false);
  const [webAttempt, setWebAttempt] = useState(0);
  const { realNameModal, setRealNameModal, realName, setRealName, idNumber, setIdNumber,
    metaInfo, setMetaInfo, realNameBusy, realNameWebVisible, setRealNameWebVisible,
    certifyUrl, realNameReturnUrl, certifyHint, startRealNameVerification, refreshRealNameStatus,
    cancelRealName, closeRealNameWeb } = state;
  const cannotSubmit = realNameBusy || !realName.trim() || idNumber.length !== 18 || !metaInfo;
  // 关闭人脸认证页，用户可在本次会话中继续。
  const closeVerification = () => { closeRealNameWeb(); };

  return <>
    <Modal visible={realNameModal} animationType="none" onRequestClose={cancelRealName}>
      <SafeAreaView style={styles.modalSafe}>
        <PageTransition routeKey="realname-form" direction="forward" screenWidth={screenWidth} style={{ flex: 1 }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={statusBarOffset}>
            <View style={styles.formHeader}>
              <Pressable onPress={cancelRealName}><Text style={styles.closeText}>取消</Text></Pressable>
              <Text style={styles.formTitle}>实名认证</Text><View style={{ width: 28 }} />
            </View>
            <KeyboardAwareScrollView contentContainerStyle={styles.formContent}>
              <Text style={styles.profileCaption}>姓名与身份证号将加密保存，并提交给阿里云实人认证核验。</Text>
              <Text style={styles.formLabel}>真实姓名</Text>
              <TextInput value={realName} onChangeText={setRealName} placeholder="请输入身份证上的姓名" style={styles.formInput} autoComplete="name" />
              <Text style={styles.formLabel}>身份证号码</Text>
              <TextInput value={idNumber} onChangeText={setIdNumber} placeholder="请输入 18 位身份证号码" style={styles.formInput} autoCapitalize="characters" maxLength={18} />
              {realNameModal && <WebView source={{ html: metaInfoHtml, baseUrl: 'https://aliyundoc.com' }} javaScriptEnabled originWhitelist={['https://*']} style={{ width: 1, height: 1, opacity: 0 }} onMessage={event => {
                try {
                  const value = JSON.parse(event.nativeEvent.data);
                  if (value.error) { setMetaInfo(null); Alert.alert('设备校验不可用', value.error); return; }
                  setMetaInfo(typeof value === 'string' ? JSON.parse(value) : value);
                } catch { setMetaInfo(null); }
              }} />}
              <Pressable disabled={cannotSubmit} onPress={() => void startRealNameVerification()} style={[styles.primary, cannotSubmit && styles.profileActionDisabled]}>
                <Text style={styles.primaryText}>{realNameBusy ? '正在发起…' : '继续进行人脸认证'}</Text>
              </Pressable>
            </KeyboardAwareScrollView>
          </KeyboardAvoidingView>
        </PageTransition>
      </SafeAreaView>
    </Modal>
    <Modal visible={realNameWebVisible} animationType="none" onRequestClose={closeVerification}>
      <SafeAreaView style={styles.modalSafe}>
        <PageTransition routeKey="realname-web" direction="forward" screenWidth={screenWidth} style={{ flex: 1 }}>
          <View style={styles.formHeader}>
            <Pressable onPress={closeVerification}><Text style={styles.closeText}>返回</Text></Pressable>
            <Text style={styles.formTitle}>人脸认证</Text>
            <Pressable disabled={realNameBusy} onPress={() => void refreshRealNameStatus()}><Text style={styles.saveText}>{realNameBusy ? '查询中…' : '查询结果'}</Text></Pressable>
          </View>
          {realNameWebVisible && !!certifyUrl && <WebView key={webAttempt} source={{ uri: certifyUrl }} javaScriptEnabled domStorageEnabled sharedCookiesEnabled setSupportMultipleWindows={false} mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback originWhitelist={['*']} onLoadStart={() => setWebError(false)} onError={() => setWebError(true)} onShouldStartLoadWithRequest={request => {
            if (realNameReturnUrl && isRealNameReturnUrl(request.url, realNameReturnUrl)) { void refreshRealNameStatus(false); return false; }
            // 只允许认证服务商域名、认证起始地址同源页面与配置的回跳域名（第 22 项）。
            return allowedRealNameNavigation(request.url, { certifyUrl, returnUrl: realNameReturnUrl });
          }} style={styles.realNameWebView} />}
          {webError && <Pressable onPress={() => { setWebError(false); setWebAttempt(value => value + 1); }} style={styles.profileAction}><Text style={styles.profileActionText}>认证页面加载失败，点击重试</Text></Pressable>}
          <Text style={styles.certifyHint}>{certifyHint}</Text>
        </PageTransition>
      </SafeAreaView>
    </Modal>
  </>;
}
