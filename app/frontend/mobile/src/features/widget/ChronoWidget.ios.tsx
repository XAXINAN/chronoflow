import * as themeTokens from '../../shared/styles/theme';
import { surface } from '../../shared/styles/theme';
import React from 'react';
import { Button, Divider, HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  background,
  buttonStyle,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
  shapes,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import type { WidgetEnvironment } from 'expo-widgets';
import type { WidgetData } from './widgetData';
import { WIDGET_ROW_LIMIT, formatWidgetDue, formatWidgetShortDay, formatWidgetTime, orderWidgetEvents } from '../../shared/domain/widgetDisplay';

const initialData: WidgetData = {
  version: 1,
  generatedAt: new Date(0).toISOString(),
  accountId: null,
  events: [],
  todos: [],
  pendingSync: [],
  activeTab: 'events',
};

const EVENT_DURATION_MS = 30 * 60_000;

/**
 * iOS WidgetKit 布局。组件运行在隔离进程里：不能访问 hooks、模块级变量或网络，
 * 只能使用 props/environment 和 @expo/ui 组件。勾选操作写入 pendingSync，
 * 标签页切换写入 activeTab，均由 WidgetKit 持久化；App 打开时通过 getTimeline()
 * 取回 pendingSync 并同步服务器。
 */
const ChronoWidget = (props: WidgetData, environment: WidgetEnvironment) => {
  'widget';
  const now = environment?.date ?? new Date();
  const timeOf = (iso: string) => formatWidgetTime(iso);
  const endTimeOf = (iso: string) => formatWidgetTime(new Date(new Date(iso).getTime() + EVENT_DURATION_MS).toISOString());
  const shortDayOf = (iso: string) => formatWidgetShortDay(iso, now);
  const dueOf = (dueAt: string | null | undefined) => formatWidgetDue(dueAt, now);

  const large = environment?.widgetFamily === 'systemLarge';
  // 每类最多 3 条（TR-MOBILE-03）；systemLarge 也不例外。
  const limit = WIDGET_ROW_LIMIT;
  const activeTab = props.activeTab === 'todos' ? 'todos' : 'events';
  const ordered = orderWidgetEvents(props.events, now);
  const visibleEvents = ordered.slice(0, limit);
  const visibleTodos = props.todos.slice(0, limit);
  const weekday = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日·周${weekday}`;

  const tabButton = (tab: 'events' | 'todos', label: string) => (
    <Button
      key={tab}
      target={`tab:${tab}`}
      label={label}
      onPress={() => ({ ...props, activeTab: tab })}
      modifiers={[
        buttonStyle('plain'),
        font({ size: 12, weight: activeTab === tab ? 'bold' : 'semibold' }),
        foregroundStyle(activeTab === tab ? themeTokens.ink : themeTokens.textOliveMuted),
        padding({ horizontal: 10, vertical: 5 }),
        background(activeTab === tab ? surface : themeTokens.borderGreenTint,
          shapes.roundedRectangle({ cornerRadius: 14 })),
      ]}
    />
  );

  const eventRow = (event: WidgetData['events'][number], index: number) => {
    const at = new Date(event.at);
    const pastEvent = at.getTime() < now.getTime();
    const place = event.placeName?.trim();
    let meta = `${timeOf(event.at)}–${endTimeOf(event.at)}`;
    if (pastEvent) meta += ' · 已过';
    if (place) meta += ` · ${place}`;
    return (
      <VStack key={`${event.id}-${event.at}`} spacing={0}>
        <HStack spacing={8} modifiers={[padding({ vertical: 8 })]}>
          <Text modifiers={[
            font({ size: 12 }),
            foregroundStyle(themeTokens.textOliveMuted),
            frame({ width: 46, alignment: 'leading' }),
          ]}>
            {shortDayOf(event.at)}
          </Text>
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(themeTokens.ink), lineLimit(1)]}>
              {event.title}
            </Text>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(themeTokens.textTertiaryMid), lineLimit(1)]}>
              {meta}
            </Text>
          </VStack>
          <Spacer />
          <Text modifiers={[font({ size: 18 }), foregroundStyle(themeTokens.borderMutedGreen)]}>›</Text>
        </HStack>
        {index < visibleEvents.length - 1 && <Divider />}
      </VStack>
    );
  };

  const todoRow = (todo: WidgetData['todos'][number], index: number) => {
    const due = dueOf(todo.dueAt);
    return (
      <VStack key={`${todo.id}-${todo.title}`} spacing={0}>
        <HStack spacing={10} modifiers={[padding({ vertical: 8 })]}>
          {props.accountId != null && <Button
            target={`toggle:${props.accountId}:${todo.id}`}
            label="☐"
            onPress={() => ({
              ...props,
              todos: props.todos.filter(item => item.id !== todo.id),
              pendingSync: props.pendingSync.some(item =>
                item.id === todo.id && item.accountId === props.accountId)
                ? props.pendingSync
                : [...props.pendingSync, { id: todo.id, accountId: props.accountId as number }],
            })}
            modifiers={[buttonStyle('plain'), font({ size: 18 }), foregroundStyle(themeTokens.ink)]}
          />}
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle(themeTokens.ink), lineLimit(1)]}>
              {todo.title}
            </Text>
            {due != null && <Text modifiers={[font({ size: 11 }), foregroundStyle(themeTokens.textTertiaryMid), lineLimit(1)]}>
              {due}
            </Text>}
          </VStack>
          <Spacer />
          <Text modifiers={[font({ size: 18 }), foregroundStyle(themeTokens.borderMutedGreen)]}>›</Text>
        </HStack>
        {index < visibleTodos.length - 1 && <Divider />}
      </VStack>
    );
  };

  const eventsEmpty = ordered.length === 0;
  const todosEmpty = props.todos.length === 0;
  const moreEvents = Math.max(0, ordered.length - visibleEvents.length);
  const moreTodos = Math.max(0, props.todos.length - visibleTodos.length);

  return <VStack alignment="leading" spacing={0} modifiers={[
    padding({ all: large ? 16 : 14 }),
    containerBackground(themeTokens.surfaceGreenTintSoft, 'widget'),
    widgetURL('chronoflow://'),
  ]}>
    <HStack spacing={8} modifiers={[padding({ bottom: 6 })]}>
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={[font({ size: 22, weight: 'bold' }), foregroundStyle(themeTokens.inkGreenDark)]}>今天</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(themeTokens.textOliveMuted)]}>{dateLabel}</Text>
      </VStack>
      <Spacer />
      <HStack spacing={2} modifiers={[
        padding({ all: 2 }),
        background(themeTokens.borderGreenTint, shapes.roundedRectangle({ cornerRadius: 16 })),
      ]}>
        {tabButton('events', `日程 ${ordered.length}`)}
        {tabButton('todos', `待办 ${props.todos.length}`)}
      </HStack>
    </HStack>

    {props.accountId == null || (activeTab === 'events' ? eventsEmpty : todosEmpty)
      ? <HStack><Spacer /><VStack alignment="center" spacing={7} modifiers={[padding({ vertical: 14 })]}>
          <Image systemName={activeTab === 'events' ? 'calendar' : 'checklist'} size={24} color={themeTokens.textTertiaryGray3} />
          <Text modifiers={[font({ size: 13 }), foregroundStyle(themeTokens.textMutedSoft)]}>{props.accountId == null ? '打开 App 登录' : activeTab === 'events' ? '暂无日程' : '暂无待办'}</Text>
        </VStack><Spacer /></HStack>
      : activeTab === 'events' ? visibleEvents.map(eventRow) : visibleTodos.map(todoRow)}

    <HStack spacing={8} modifiers={[padding({ top: 4 })]}>
      <Text modifiers={[font({ size: 11 }), foregroundStyle(themeTokens.textTertiaryMid), lineLimit(1)]}>
        {activeTab === 'events'
          ? (moreEvents > 0 ? `还有 ${moreEvents} 项目程` : '')
          : (moreTodos > 0 ? `还有 ${moreTodos} 条待办` : '')}
      </Text>
      <Spacer />
      <Text modifiers={[font({ size: 12 }), foregroundStyle(themeTokens.textOliveDeep2)]}>
        {activeTab === 'events' ? '打开日程 ›' : '打开待办 ›'}
      </Text>
    </HStack>
  </VStack>;
};

export default createWidget('ChronoWidget', ChronoWidget, initialData);
