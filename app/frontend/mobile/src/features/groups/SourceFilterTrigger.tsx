import React from 'react';
import { Pressable, Text } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { GroupSummary } from '../../shared/models/api';
import { textSecondaryMid } from '../../shared/styles/theme';
import type { ContentSourceFilter } from './sourceSelection';
import { isAllContentSourcesSelected, sourceFilterLabel } from './sourceSelection';
import { groupStyles as gs } from './groupStyles';

type Props = {
  groups: readonly GroupSummary[];
  value: ContentSourceFilter;
  onPress: () => void;
};

export function SourceFilterTrigger({ groups, value, onPress }: Props) {
  const active = !isAllContentSourcesSelected(value, groups);
  return <Pressable
    onPress={onPress}
    hitSlop={8}
    accessibilityRole="button"
    accessibilityLabel={`按来源筛选，当前${sourceFilterLabel(value, groups)}`}
    style={gs.sourceFilterTrigger}
  >
    <Text style={gs.sourceFilterPrefix}>来源</Text>
    <Text numberOfLines={1} style={[gs.sourceFilterLabel, active && gs.sourceFilterLabelActive]}>{sourceFilterLabel(value, groups)}</Text>
    <MaterialDesignIcons name="chevron-down" size={15} color={textSecondaryMid} />
  </Pressable>;
}
