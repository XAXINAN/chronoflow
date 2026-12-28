import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { iconMuted, inkStrong } from '../../shared/styles/theme';
import { GroupPageHeader } from './GroupPageHeader';
import { groupStyles as gs } from './groupStyles';

type Props = {
  title?: string;
  onBack: () => void;
  onCreate: () => void;
  onJoin: () => void;
};

export function AddGroupScreen({ title = '添加群组', onBack, onCreate, onJoin }: Props) {
  return <View style={{ flex: 1 }}>
    <GroupPageHeader title={title} onBack={onBack} />
    <ScrollView contentContainerStyle={gs.compactScroll}>
      <View style={gs.listCard}>
        <Pressable onPress={onCreate} style={gs.navRow} accessibilityRole="button" accessibilityLabel="创建群组">
          <View style={gs.rowGlyph}><MaterialDesignIcons name="plus" size={19} color={inkStrong} /></View>
          <Text style={[gs.rowTitle, gs.rowGrow]}>创建群组</Text>
          <MaterialDesignIcons name="chevron-right" size={20} color={iconMuted} />
        </Pressable>
        <Pressable onPress={onJoin} style={[gs.navRow, gs.navRowDivider]} accessibilityRole="button" accessibilityLabel="加入群组">
          <View style={gs.rowGlyph}><MaterialDesignIcons name="login-variant" size={19} color={inkStrong} /></View>
          <Text style={[gs.rowTitle, gs.rowGrow]}>加入群组</Text>
          <MaterialDesignIcons name="chevron-right" size={20} color={iconMuted} />
        </Pressable>
      </View>
    </ScrollView>
  </View>;
}
