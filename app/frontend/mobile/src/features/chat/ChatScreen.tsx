import React, { useCallback, useRef } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { MarkdownStream } from '@ronradtke/react-native-markdown-display';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { ChatMessage } from './chatSession';
import { useAppDialog } from '../../shared/components/AppDialog';
import { isSafeExternalUrl } from './safeUrl';
import { accent, ink } from '../../shared/styles/theme';
import { styles } from '../../shared/styles/appStyles';

type Props = {
  enabled: boolean;
  messages: ChatMessage[];
  draft: string;
  sending: boolean;
  error: string;
  contextUsagePercent: number;
  onDraftChange: (value: string) => void;
  onSend: () => void;
};

const chatMarkdownStyles = {
  body: { color: ink, fontSize: 15, lineHeight: 23 },
  paragraph: { marginTop: 0, marginBottom: 8 },
  heading1: { color: ink, fontSize: 20, fontWeight: '700' as const, marginTop: 8, marginBottom: 8 },
  heading2: { color: ink, fontSize: 17, fontWeight: '700' as const, marginTop: 8, marginBottom: 6 },
  heading3: { color: ink, fontSize: 15, fontWeight: '700' as const, marginTop: 6, marginBottom: 5 },
  strong: { color: ink, fontWeight: '700' as const },
  link: { color: '#1a6fd4', textDecorationLine: 'underline' as const },
  code_inline: { color: ink, backgroundColor: '#eeeeee', fontSize: 12 },
  fence: { backgroundColor: '#f1f1f1', borderColor: '#e2e2e2', borderWidth: 1, borderRadius: 10, marginVertical: 6 },
  fence_code: { color: ink, fontSize: 12, lineHeight: 18 },
  blockquote: { borderLeftColor: '#555555', backgroundColor: '#f5f6f2' },
  bullet_list: { marginVertical: 3 },
  ordered_list: { marginVertical: 3 },
};

type BubbleProps = {
  message: ChatMessage;
  onLinkPress: (url: string) => boolean;
  showLimitNotice: boolean;
};

/** 单条消息气泡。memo 化后，流式输出时只有正在变化的那条会重渲染。 */
const ChatBubble = React.memo(function ChatBubble({ message, onLinkPress, showLimitNotice }: BubbleProps) {
  const isUser = message.role === 'user';
  return <React.Fragment>
    <View style={[styles.chatMessageRow, isUser && styles.chatUserRow]}>
      <View style={[styles.chatBubble, isUser ? styles.chatUserBubble : styles.chatAssistantBubble]}>
        {isUser
          ? <Text style={[styles.chatMessageText, styles.chatUserText]}>{message.content}</Text>
          : <>
            {message.content
              ? <MarkdownStream style={chatMarkdownStyles} streaming={Boolean(message.streaming)} cursorColor={accent} onLinkPress={onLinkPress}>{message.content}</MarkdownStream>
              : message.streaming ? <ActivityIndicator size="small" color={accent} /> : null}
            {!!message.toolCalls?.length && <View style={{ marginTop: 6 }}>{message.toolCalls.map(call =>
              <Text key={call.id} style={{ color: '#666666', fontSize: 11, marginTop: 3 }}>
                {call.status === 'started' ? '正在调用' : call.status === 'failed' ? '调用失败' : '已调用'} · {call.name}
              </Text>)}</View>}
          </>}
      </View>
    </View>
    {showLimitNotice && <Text style={styles.chatLimitNotice}>当前会话快到上限了，建议新建会话继续。</Text>}
  </React.Fragment>;
});

export function ChatScreen({ enabled, messages: chatMessages, draft: chatDraft, sending: chatSending,
  error: chatError, contextUsagePercent, onDraftChange: setChatDraft, onSend: sendChat }: Props) {
  const Alert = useAppDialog();
  const chatScroll = useRef<FlatList<ChatMessage>>(null);
  const lastAssistantMessageId = [...chatMessages].reverse().find(message => message.role === 'assistant')?.id;

  // 模型输出基于用户日历自由文本，属于不可信内容：链接必须显式确认后才能打开。
  // 返回 false 表示已消费该点击（阻止库默认的 Linking.openURL）。
  const handleLinkPress = useCallback((url: string): boolean => {
    if (!isSafeExternalUrl(url)) {
      Alert.alert('链接已阻止', '该链接格式不受支持，为保护账号安全已阻止打开。');
      return false;
    }
    const target = url.trim();
    Alert.alert('打开外部链接？', `${target}\n\n该链接由纪灵生成，可能来自对话内容。请确认来源可信后再打开。`, [
      { text: '取消', style: 'cancel' },
      { text: '打开链接', onPress: () => { Linking.openURL(target).catch(() => Alert.alert('无法打开', '请检查链接是否正确。')); } },
    ]);
    return false;
  }, [Alert]);

  const renderItem = useCallback(({ item }: { item: ChatMessage }) => (
    <ChatBubble
      message={item}
      onLinkPress={handleLinkPress}
      showLimitNotice={contextUsagePercent >= 90 && item.id === lastAssistantMessageId && !item.streaming && !!item.content.trim()}
    />
  ), [contextUsagePercent, handleLinkPress, lastAssistantMessageId]);

  const keyExtractor = useCallback((item: ChatMessage) => item.id, []);

  if (!enabled) {
    return <View style={styles.comingSoon}>
      <View style={styles.comingSoonBadge}><Text style={styles.comingSoonBadgeText}>即将上线</Text></View>
      <Text style={styles.comingSoonTitle}>敬请期待</Text>
      <Text style={styles.comingSoonText}>纪灵正在准备中，稍后与你见面。</Text>
      <Text style={styles.comingSoonHint}>在此之前，你可以继续使用日程和待办。</Text>
    </View>;
  }

  return <KeyboardAvoidingView style={styles.chatScreen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <FlatList
      ref={chatScroll}
      data={chatMessages}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      style={styles.chatHistory}
      contentContainerStyle={[styles.chatHistoryContent, chatMessages.length === 0 && styles.chatWelcomeCentered]}
      keyboardShouldPersistTaps="handled"
      removeClippedSubviews={Platform.OS === 'android'}
      initialNumToRender={12}
      maxToRenderPerBatch={8}
      windowSize={11}
      onContentSizeChange={() => chatScroll.current?.scrollToEnd({ animated: true })}
      ListEmptyComponent={<View style={styles.chatWelcome}>
        <Text style={styles.chatWelcomeEyebrow}>时纪流 · 纪灵</Text>
        <Text style={styles.chatWelcomeTitle}>今天想先处理什么？</Text>
        <Text style={styles.chatWelcomeText}>安排计划、整理待办，或从一个问题开始聊。</Text>
      </View>}
    />
    {!!chatError && <Text style={styles.chatError} accessibilityRole="alert">{chatError}</Text>}
    <View style={styles.chatComposer}>
      <TextInput
        value={chatDraft}
        onChangeText={setChatDraft}
        placeholder="发消息给纪灵…"
        style={styles.chatInput}
        multiline
        maxLength={4000}
        editable={!chatSending}
        onSubmitEditing={sendChat}
        blurOnSubmit={false}
        accessibilityLabel="消息输入框"
      />
      <Pressable
        onPress={sendChat}
        disabled={!chatDraft.trim() || chatSending}
        accessibilityRole="button"
        accessibilityLabel="发送消息"
        accessibilityState={{ disabled: !chatDraft.trim() || chatSending }}
        style={[styles.chatSend, (!chatDraft.trim() || chatSending) && styles.chatSendDisabled]}
      >
        <MaterialDesignIcons name="arrow-up" size={22} color="#ffffff" />
      </Pressable>
    </View>
  </KeyboardAvoidingView>;
}
