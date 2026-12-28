import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { GroupJoinResult } from '../../shared/models/api';
import { surface } from '../../shared/styles/theme';
import { inviteCodeFromPayload } from './groupFormat';
import { GroupModalSafeArea } from './GroupModalSafeArea';
import { GroupPageHeader } from './GroupPageHeader';
import { GroupScreenModal } from './GroupScreenModal';
import type { GroupScreenModalHandle } from './GroupScreenModal';
import { groupStyles as gs } from './groupStyles';

type Props = {
  onBack: () => void;
  initialCode?: string;
  onJoin: (code: string, source: 'code' | 'qr') => Promise<GroupJoinResult>;
  onJoined: (result: GroupJoinResult) => void;
};

export function JoinGroupScreen({ onBack, initialCode = '', onJoin, onJoined }: Props) {
  const Alert = useAppDialog();
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const scanLocked = useRef(false);
  const scannerRef = useRef<GroupScreenModalHandle>(null);

  useEffect(() => {
    const next = initialCode.trim();
    if (next) setCode(next.toUpperCase());
  }, [initialCode]);

  async function submit(rawCode = code, source: 'code' | 'qr' = 'code') {
    const normalized = rawCode.trim().toUpperCase();
    if (busy) return;
    if (!normalized) { Alert.alert('请输入邀请码'); return; }
    setBusy(true);
    try {
      const result = await onJoin(normalized, source);
      if (result.status === 'pending') {
        Alert.alert('申请已提交', `加入「${result.group_name}」需要管理员审核，通过后会通知你。`, [
          { text: '知道了', onPress: onBack },
        ]);
      } else {
        onJoined(result);
      }
    } catch (error) {
      Alert.alert('加入失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setBusy(false);
    }
  }

  async function openScanner() {
    if (!cameraPermission?.granted) {
      const next = await requestCameraPermission();
      if (!next.granted) {
        Alert.alert('无法使用相机', '请在系统设置中允许时纪流使用相机，以便扫描群二维码。');
        return;
      }
    }
    scanLocked.current = false;
    setScannerOpen(true);
  }

  function handleBarcodeScanned(result: { data: string }) {
    if (scanLocked.current || busy) return;
    const scannedCode = inviteCodeFromPayload(result.data);
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(scannedCode)) return;
    scanLocked.current = true;
    setCode(scannedCode.toUpperCase());
    scannerRef.current?.close(() => {
      setScannerOpen(false);
      void submit(scannedCode, 'qr');
    });
  }

  return <View style={{ flex: 1 }}>
    <GroupPageHeader title="加入群组" onBack={onBack} rightIcon="qrcode-scan" rightLabel="扫描群二维码" onRightPress={() => void openScanner()} />
    <ScrollView contentContainerStyle={gs.compactScroll} keyboardShouldPersistTaps="handled">
      <Text style={gs.formLabel}>邀请码</Text>
      <TextInput
        value={code}
        onChangeText={setCode}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={32}
        placeholder="请输入邀请码"
        style={gs.formInput}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
      />
      <Pressable disabled={busy || !code.trim()} onPress={() => void submit()} style={[gs.primaryButton, (busy || !code.trim()) && gs.primaryButtonDisabled]} accessibilityRole="button">
        <Text style={gs.primaryButtonText}>{busy ? '正在加入…' : '加入群组'}</Text>
      </Pressable>
    </ScrollView>

    {scannerOpen && <GroupScreenModal ref={scannerRef} onClose={() => setScannerOpen(false)} backgroundColor="#111111">
      <GroupModalSafeArea style={{ flex: 1, backgroundColor: '#111111' }}>
        <View style={[gs.modalHeader, { borderBottomColor: 'transparent' }]}>
          <Pressable onPress={() => scannerRef.current?.close()} style={gs.headerButton} accessibilityRole="button" accessibilityLabel="关闭扫码">
            <MaterialDesignIcons name="close" size={25} color={surface} />
          </Pressable>
          <Text style={[gs.modalTitle, { color: surface }]}>扫描群二维码</Text>
          <View style={gs.headerButton} />
        </View>
        <View style={{ flex: 1, overflow: 'hidden' }}>
          {cameraPermission?.granted ? <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scannerOpen ? handleBarcodeScanned : undefined}
          /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <Text style={{ color: surface, fontSize: 15, textAlign: 'center' }}>需要相机权限才能扫描群二维码</Text>
          </View>}
        </View>
        <Text style={{ color: surface, textAlign: 'center', paddingHorizontal: 28, paddingTop: 16, paddingBottom: 34, lineHeight: 20 }}>
          将群二维码放入画面，识别后自动加入
        </Text>
      </GroupModalSafeArea>
    </GroupScreenModal>}
  </View>;
}
