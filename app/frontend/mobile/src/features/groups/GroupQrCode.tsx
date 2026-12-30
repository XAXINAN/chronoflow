import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { surface, textSecondaryMid } from '../../shared/styles/theme';
import { encodeQrCode } from './qrCode';
import { groupStyles as gs } from './groupStyles';

type Props = {
  value: string;
  maxSize?: number;
  compact?: boolean;
};

type Segment = { dark: boolean; length: number };

function segmentsOf(row: readonly boolean[]): Segment[] {
  const segments: Segment[] = [];
  for (const dark of row) {
    const last = segments[segments.length - 1];
    if (last && last.dark === dark) last.length += 1;
    else segments.push({ dark, length: 1 });
  }
  return segments;
}

export function GroupQrCode({ value, maxSize = 208, compact = false }: Props) {
  const matrix = useMemo(() => {
    try {
      return encodeQrCode(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) return <Text style={[gs.helper, { color: textSecondaryMid }]}>二维码生成失败，请分享邀请码。</Text>;
  const quietModules = 4;
  const cell = Math.max(2, Math.floor(maxSize / (matrix.size + quietModules * 2)));
  const quiet = cell * quietModules;
  const side = matrix.size * cell;
  const rows = matrix.modules.map(segmentsOf);

  return <View style={[gs.qrWrap, compact && gs.qrWrapCompact]}>
    <View style={[gs.qrFrame, compact && gs.qrFrameCompact, { padding: quiet }]} accessibilityRole="image" accessibilityLabel="群二维码">
      {rows.map((segments, rowIndex) => <View key={rowIndex} style={{ flexDirection: 'row', width: side, height: cell }}>
        {segments.map((segment, segmentIndex) => <View key={segmentIndex} style={{
          width: segment.length * cell,
          height: cell,
          backgroundColor: segment.dark ? '#111111' : surface,
        }} />)}
      </View>)}
    </View>
  </View>;
}
