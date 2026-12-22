import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';
import { PASSWORD_MIN_LENGTH } from './passwordService';
import { usePersonalPasswordController } from './usePersonalPasswordController';

export function PersonalPasswordPage({ token, onChanged }: { token: string; onChanged: () => void }) {
  const {
    step, code, setCode, password, setPassword, again, setAgain, oldPassword, setOldPassword,
    hasPassword, busy, codeSending, codeCooldown, codeMessage, request, verify, save, backToVerification,
  } = usePersonalPasswordController(token, onChanged);

  if (step === 'verify') {
    const codeDisabled = busy || codeSending || codeCooldown > 0;
    return <>
      <Text style={styles.profileSectionTitle}>第一步 · 验证手机号</Text>
      <View style={[styles.profileCard, { paddingBottom: 15 }]}>
        <View style={styles.emailBindRow}>
          <TextInput accessibilityLabel="短信验证码" value={code} onChangeText={setCode} placeholder="请输入验证码" keyboardType="number-pad" editable={!busy} style={[styles.profileInput, styles.emailCodeInput]} />
          <Pressable disabled={codeDisabled} onPress={() => void request()} style={[styles.profileAction, codeDisabled && styles.profileActionDisabled]}>
            <Text style={styles.profileActionText}>{codeSending ? '发送中…' : codeCooldown > 0 ? `${codeCooldown} 秒后重试` : '获取验证码'}</Text>
          </Pressable>
        </View>
        {!!codeMessage && <Text style={styles.successHint}>{codeMessage}</Text>}
        <Pressable disabled={busy} onPress={() => void verify()} style={[styles.profileAction, busy && styles.profileActionDisabled]}>
          <Text style={styles.profileActionText}>{busy ? '验证中…' : '下一步'}</Text>
        </Pressable>
      </View>
    </>;
  }

  return <>
    <Text style={styles.profileSectionTitle}>第二步 · 设置新密码</Text>
    <View style={[styles.profileCard, { paddingBottom: 15 }]}>
      <Text style={styles.profileHint}>{hasPassword ? '请输入当前密码，再设置新的登录密码。' : '请设置新的登录密码。'}密码至少 {PASSWORD_MIN_LENGTH} 位，需包含大写字母、小写字母、数字和符号。</Text>
      {hasPassword && <TextInput accessibilityLabel="当前密码" value={oldPassword} onChangeText={setOldPassword} placeholder="请输入当前密码" secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" editable={!busy} style={styles.profileInput} />}
      <TextInput accessibilityLabel="新密码" value={password} onChangeText={setPassword} placeholder={`请输入新密码（至少 ${PASSWORD_MIN_LENGTH} 位，含大小写字母、数字和符号）`} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" editable={!busy} style={styles.profileInput} />
      <TextInput accessibilityLabel="再次输入密码" value={again} onChangeText={setAgain} placeholder="请再次输入密码" secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" editable={!busy} style={styles.profileInput} />
      <Pressable disabled={busy} onPress={() => void save()} style={[styles.profileAction, busy && styles.profileActionDisabled]}>
        <Text style={styles.profileActionText}>{busy ? '保存中…' : '保存新密码'}</Text>
      </Pressable>
      <Pressable disabled={busy} onPress={backToVerification} style={[styles.profileAction, busy && styles.profileActionDisabled]}>
        <Text style={styles.profileActionText}>返回上一步</Text>
      </Pressable>
    </View>
  </>;
}
