import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

type Props = { icon: React.ComponentProps<typeof MaterialDesignIcons>['name']; label: string; card?: boolean; compact?: boolean };

export function EmptyState({ icon, label, card = true, compact = false }: Props) {
  return <View style={[styles.container, card && styles.card, compact && styles.compact]} accessibilityRole="text">
    <MaterialDesignIcons name={icon} size={compact ? 20 : 26} color="#a5a5a5" />
    <Text style={styles.label}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 10 },
  card: { backgroundColor: '#ffffff', borderRadius: 20, borderWidth: 1, borderColor: '#e5e5e5' },
  compact: { minHeight: 86, gap: 7 },
  label: { color: '#999999', fontSize: 14, textAlign: 'center' },
});
