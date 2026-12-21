import * as themeTokens from '../styles/theme';
import { surface } from '../styles/theme';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

type Props = { icon: React.ComponentProps<typeof MaterialDesignIcons>['name']; label: string; card?: boolean; compact?: boolean };

export function EmptyState({ icon, label, card = true, compact = false }: Props) {
  return <View style={[styles.container, card && styles.card, compact && styles.compact]} accessibilityRole="text">
    <MaterialDesignIcons name={icon} size={compact ? 20 : 26} color={themeTokens.textTertiaryGray3} />
    <Text style={styles.label}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 10 },
  card: { backgroundColor: surface, borderRadius: 20, borderWidth: 1, borderColor: themeTokens.line },
  compact: { minHeight: 86, gap: 7 },
  label: { color: themeTokens.textMutedSoft, fontSize: 14, textAlign: 'center' },
});
