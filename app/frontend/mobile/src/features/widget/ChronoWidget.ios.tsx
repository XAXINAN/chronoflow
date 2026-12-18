import React from 'react';
import { Button, Divider, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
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
  const currentKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const tomorrowKey = `${tomorrow.getFullYear()}-${tomorrow.getMonth()}-${tomorrow.getDate()}`;
  const keyOf = (iso: string) => {
    const date = new Date(iso);
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  };
  const timeOf = (iso: string) => {
    const date = new Date(iso);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  };
  const endTimeOf = (iso: string) => {
    const date = new Date(new Date(iso).getTime() + EVENT_DURATION_MS);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  };
  const dayOf = (iso: string) => {
    const key = keyOf(iso);
    if (key === currentKey) return '今天';
    if (key === tomorrowKey) return '明天';
    const date = new Date(iso);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  };
  const shortDayOf = (iso: string) => {
    const key = keyOf(iso);
    if (key === currentKey) return timeOf(iso);
    if (key === tomorrowKey) return '明天';
    const date = new Date(iso);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  };
  const dueOf = (dueAt: string | null | undefined) => {
    if (!dueAt) return null;
    const date = new Date(dueAt);
    if (!Number.isFinite(date.getTime())) return null;
    return `${dayOf(dueAt)} ${timeOf(dueAt)}`;
  };

  const large = environment?.widgetFamily === 'systemLarge';
  const limit = large ? 4 : 3;
  const activeTab = props.activeTab === 'todos' ? 'todos' : 'events';
  const pendingSync = Array.isArray(props.pendingSync) ? props.pendingSync : [];
  const pendingIds = new Set(pendingSync
    .filter(item => item.accountId === props.accountId)
    .map(item => item.id));
  const todos = props.todos.filter(todo => !pendingIds.has(todo.id));
  const future = props.events
    .filter(event => new Date(event.at).getTime() >= now.getTime())
    .sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime());
  const past = props.events
    .filter(event => new Date(event.at).getTime() < now.getTime()
      && keyOf(event.at) === currentKey)
    .sort((left, right) => new Date(right.at).getTime() - new Date(left.at).getTime());
  const ordered = [...future, ...past];
  const visibleEvents = ordered.slice(0, limit);
  const visibleTodos = todos.slice(0, limit);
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
        foregroundStyle(activeTab === tab ? '#20211e' : '#6f7773'),
        padding({ horizontal: 10, vertical: 5 }),
        background(activeTab === tab ? '#ffffff' : '#e4e9e6',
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
            foregroundStyle('#6f7773'),
            frame({ width: 46, alignment: 'leading' }),
          ]}>
            {shortDayOf(event.at)}
          </Text>
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle('#20211e'), lineLimit(1)]}>
              {event.title}
            </Text>
            <Text modifiers={[font({ size: 11 }), foregroundStyle('#8a918c'), lineLimit(1)]}>
              {meta}
            </Text>
          </VStack>
          <Spacer />
          <Text modifiers={[font({ size: 18 }), foregroundStyle('#b6bdb8')]}>›</Text>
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
              pendingSync: pendingSync.some(item =>
                item.id === todo.id && item.accountId === props.accountId)
                ? pendingSync
                : [...pendingSync, { id: todo.id, accountId: props.accountId as number }],
            })}
            modifiers={[buttonStyle('plain'), font({ size: 18 }), foregroundStyle('#20211e')]}
          />}
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 15, weight: 'semibold' }), foregroundStyle('#20211e'), lineLimit(1)]}>
              {todo.title}
            </Text>
            {due != null && <Text modifiers={[font({ size: 11 }), foregroundStyle('#8a918c'), lineLimit(1)]}>
              {due}
            </Text>}
          </VStack>
          <Spacer />
          <Text modifiers={[font({ size: 18 }), foregroundStyle('#b6bdb8')]}>›</Text>
        </HStack>
        {index < visibleTodos.length - 1 && <Divider />}
      </VStack>
    );
  };

  const eventsEmpty = ordered.length === 0;
  const todosEmpty = todos.length === 0;
  const moreEvents = Math.max(0, ordered.length - visibleEvents.length);
  const moreTodos = Math.max(0, todos.length - visibleTodos.length);

  return <VStack alignment="leading" spacing={0} modifiers={[
    padding({ all: large ? 16 : 14 }),
    containerBackground('#f2f5f3', 'widget'),
    widgetURL('chronoflow://'),
  ]}>
    <HStack spacing={8} modifiers={[padding({ bottom: 6 })]}>
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={[font({ size: 22, weight: 'bold' }), foregroundStyle('#1f2421')]}>今天</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle('#6f7773')]}>{dateLabel}</Text>
      </VStack>
      <Spacer />
      <HStack spacing={2} modifiers={[
        padding({ all: 2 }),
        background('#e4e9e6', shapes.roundedRectangle({ cornerRadius: 16 })),
      ]}>
        {tabButton('events', `日程 ${ordered.length}`)}
        {tabButton('todos', `待办 ${todos.length}`)}
      </HStack>
    </HStack>

    {props.accountId == null
      ? <Text modifiers={[font({ size: 13 }), foregroundStyle('#8a918c'), padding({ vertical: 16 })]}>
          打开 App 登录
        </Text>
      : activeTab === 'events'
        ? (eventsEmpty
            ? <Text modifiers={[font({ size: 13 }), foregroundStyle('#8a918c'), padding({ vertical: 16 })]}>
                今天没有日程
              </Text>
            : visibleEvents.map(eventRow))
        : (todosEmpty
            ? <Text modifiers={[font({ size: 13 }), foregroundStyle('#8a918c'), padding({ vertical: 16 })]}>
                没有未完成待办
              </Text>
            : visibleTodos.map(todoRow))}

    <HStack spacing={8} modifiers={[padding({ top: 4 })]}>
      <Text modifiers={[font({ size: 11 }), foregroundStyle('#8a918c'), lineLimit(1)]}>
        {activeTab === 'events'
          ? (moreEvents > 0 ? `还有 ${moreEvents} 项目程` : '')
          : (moreTodos > 0 ? `还有 ${moreTodos} 条待办` : '')}
      </Text>
      <Spacer />
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#5f6a64')]}>
        {activeTab === 'events' ? '打开日程 ›' : '打开待办 ›'}
      </Text>
    </HStack>
  </VStack>;
};

export default createWidget('ChronoWidget', ChronoWidget, initialData);
