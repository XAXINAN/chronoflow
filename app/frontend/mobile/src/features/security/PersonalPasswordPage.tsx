import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import { styles } from '../../shared/styles/appStyles';
import { api } from '../../shared/services/api';

export function PersonalPasswordPage({ token, onChanged }: { token: string; onChanged: () => void }) {
  const dialog = useAppDialog();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);

  async function request() {
    setBusy(true);
    try {
      await api('/me/password/request-code', token, { method: 'POST' });
      dialog.alert('验证码已发送', '请输入发送到个人账号手机号的验证码。');
    } catch (error) {
      dialog.alert('发送失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(false); }
  }

  async function save() {
    if (!code.trim() || password.length < 12 || password !== again) {
      dialog.alert('请检查输入', '请输入验证码及至少 12 个字符的密码，并确保两次密码一致。');
      return;
    }
    setBusy(true);
    try {
      await api('/me/password', token, { method: 'PUT', body: JSON.stringify({ code: code.trim(), password }) });
      setCode(''); setPassword(''); setAgain(''); onChanged();
    } catch (error) {
      dialog.alert('设置失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(false); }
  }

  return <View style={[styles.profileCard, { paddingBottom: 15 }]}>
    <View style={styles.emailBindRow}>
      <TextInput accessibilityLabel="短信验证码" value={code} onChangeText={setCode} placeholder="请输入验证码" keyboardType="number-pad" editable={!busy} style={[styles.profileInput, styles.emailCodeInput]} />
      <Pressable disabled={busy} onPress={() => void request()} style={[styles.profileAction, busy && styles.profileActionDisabled]}><Text style={styles.profileActionText}>获取验证码</Text></Pressable>
    </View>
    <TextInput accessibilityLabel="新密码" value={password} onChangeText={setPassword} placeholder="请输入新密码（至少 12 个字符）" secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!busy} style={styles.profileInput} />
    <TextInput accessibilityLabel="再次输入密码" value={again} onChangeText={setAgain} placeholder="请再次输入密码" secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!busy} style={styles.profileInput} />
    <Pressable disabled={busy} onPress={() => void save()} style={[styles.profileAction, busy && styles.profileActionDisabled]}><Text style={styles.profileActionText}>保存密码</Text></Pressable>
  </View>;
}
