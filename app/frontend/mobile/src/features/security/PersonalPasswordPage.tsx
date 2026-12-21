import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';
import { usePersonalPasswordController } from './usePersonalPasswordController';

export function PersonalPasswordPage({ token, onChanged }: { token: string; onChanged: () => void }) {
  const { code, setCode, password, setPassword, again, setAgain, busy, request, save } = usePersonalPasswordController(token, onChanged);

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
