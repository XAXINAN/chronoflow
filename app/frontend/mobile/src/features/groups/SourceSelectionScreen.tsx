import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { GroupSummary } from '../../shared/models/api';
import { inkStrong, iconMuted, surface } from '../../shared/styles/theme';
import { groupStyles as gs } from './groupStyles';
import { contentSourceIdentity, PERSONAL_SOURCE_IDENTITY } from './groupIdentity';
import type { ContentSourceFilter } from './sourceSelection';
import {
  allVisibleSourcesSelected,
  normalizeSourceQuery,
  sourceFilterSummary,
  toggleAllVisibleSources,
  toggleGroupSource,
  togglePersonalSource,
  visibleSourceGroups,
} from './sourceSelection';

type Props = {
  groups: readonly GroupSummary[];
  value: ContentSourceFilter;
  viewLabel: '日程' | '待办';
  itemCount: number;
  onBack: () => void;
  onChange: (value: ContentSourceFilter) => void;
};

export function SourceSelectionScreen({ groups, value, viewLabel, itemCount, onBack, onChange }: Props) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const normalizedQuery = normalizeSourceQuery(query);
  const hasQuery = normalizedQuery.length > 0;
  const visibleGroups = useMemo(() => visibleSourceGroups(groups, normalizedQuery), [groups, normalizedQuery]);
  const allSelected = allVisibleSourcesSelected(value, groups, normalizedQuery);
  const selectAllDisabled = hasQuery && visibleGroups.length === 0;

  function updateQuery(next: string) {
    setQuery(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  function clearQuery() {
    setQuery('');
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    inputRef.current?.focus();
  }

  return <View style={gs.sourcePage}>
    <View style={gs.pageHeader}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="返回" style={gs.headerButton}>
        <MaterialDesignIcons name="chevron-left" size={27} color={inkStrong} />
      </Pressable>
      <Text style={gs.pageHeaderCenterTitle}>来源</Text>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="完成来源选择" style={gs.headerButton}>
        <Text style={gs.headerActionText}>完成</Text>
      </Pressable>
    </View>

    <View style={gs.sourceSearchWrap}>
      <View style={gs.sourceSearchBox}>
        <MaterialDesignIcons name="magnify" size={19} color={iconMuted} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={updateQuery}
          placeholder="搜索群组"
          placeholderTextColor={iconMuted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="搜索群组"
          style={gs.sourceSearchInput}
        />
        {query.length > 0 && <Pressable onPress={clearQuery} hitSlop={8} accessibilityRole="button" accessibilityLabel="清空搜索" style={gs.sourceSearchClear}>
          <MaterialDesignIcons name="close" size={15} color={iconMuted} />
        </Pressable>}
      </View>
    </View>

    <View style={gs.sourceSubhead}>
      <Text numberOfLines={1} style={gs.sourceSummary}>{sourceFilterSummary(value, groups, itemCount, viewLabel)}</Text>
      <Pressable
        onPress={() => onChange(toggleAllVisibleSources(value, groups, normalizedQuery))}
        disabled={selectAllDisabled}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityState={{ disabled: selectAllDisabled }}
        style={[gs.sourceSelectAllButton, selectAllDisabled && gs.sourceSelectAllDisabled]}
      >
        <Text style={gs.sourceSelectAll}>{allSelected ? '清空' : '全选'}</Text>
      </Pressable>
    </View>

    <ScrollView
      ref={scrollRef}
      style={gs.sourceScroll}
      contentContainerStyle={gs.sourceScrollContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <View style={gs.sourceListCard}>
        {!hasQuery && <Pressable
          onPress={() => onChange(togglePersonalSource(value))}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: value.personal }}
          style={gs.sourceRow}
        >
          <View style={[gs.sourceRowDot, { backgroundColor: PERSONAL_SOURCE_IDENTITY.rail }]} />
          <Text numberOfLines={1} style={gs.sourceRowName}>个人</Text>
          <View style={[gs.sourceCheckbox, value.personal && gs.sourceCheckboxChecked]}>
            {value.personal && <MaterialDesignIcons name="check" size={13} color={surface} />}
          </View>
        </Pressable>}
        {visibleGroups.map((group, index) => {
          const selected = value.groupIds === null || value.groupIds.includes(group.id);
          const identity = contentSourceIdentity('group', group.id);
          return <Pressable
            key={group.id}
            onPress={() => onChange(toggleGroupSource(value, group.id, groups))}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            style={[gs.sourceRow, (hasQuery ? index > 0 : true) && gs.sourceRowDivider]}
          >
            <View style={[gs.sourceRowDot, { backgroundColor: identity.rail }]} />
            <Text numberOfLines={1} style={gs.sourceRowName}>{group.name}</Text>
            <View style={[gs.sourceCheckbox, selected && gs.sourceCheckboxChecked]}>
              {selected && <MaterialDesignIcons name="check" size={13} color={surface} />}
            </View>
          </Pressable>;
        })}
        {visibleGroups.length === 0 && <View style={[gs.sourceEmpty, !hasQuery && gs.sourceRowDivider]}>
          <Text style={gs.sourceEmptyText}>{hasQuery ? '没有找到相关群组' : '还没有加入群组'}</Text>
        </View>}
      </View>
    </ScrollView>
  </View>;
}
