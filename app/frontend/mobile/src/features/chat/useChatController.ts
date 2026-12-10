import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Dimensions } from 'react-native';
import { api } from '../../shared/services/api';
import type { ChatConversation, ChatMessageItem, ChatToolCallAudit } from '../../shared/models/api';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { ChatMessage } from './chatSession';
import { ChatSession } from './chatSession';
import { streamChat } from './chatStreamService';

export function useChatController(token: string | null, tab: string, enabled: boolean) {
  const Alert = useAppDialog();
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]); const [chatDraft, setChatDraft] = useState(''); const [chatSending, setChatSending] = useState(false); const [chatError, setChatError] = useState('');
  const [chatConversations, setChatConversations] = useState<ChatConversation[]>([]); const [activeConversationId, setActiveConversationId] = useState<number | null>(null); const [chatHistoryVisible, setChatHistoryVisible] = useState(false); const [chatHistoryLoading, setChatHistoryLoading] = useState(false);
  const chatRetry = useRef<{ message: string; conversationId: number; requestId: string; assistantId: string } | null>(null);
  const chatSession = useRef(new ChatSession()).current;
  const currentToken = useRef(token);
  currentToken.current = token;
  const pendingTimeWrites = useRef(new Set<Promise<void>>());
  const timeWritesStopped = useRef(false);
  const chatHistoryDrawerWidth = Math.min(Dimensions.get('window').width * 0.82, 340);
  const chatHistoryTranslateX = useRef(new Animated.Value(-chatHistoryDrawerWidth)).current;
  const chatLastRequestAt = useRef(Date.now()); const chatTabVisited = useRef(false); const previousTab = useRef(tab);

  useEffect(() => {
    resetChatSession();
    timeWritesStopped.current = false;
    if (enabled && token) void loadChatConversations(token);
  }, [token, enabled]);
  useEffect(() => () => { chatSession.reset(); }, []);

  function resetChatSession() {
    chatSession.reset();
    chatRetry.current = null;
    chatTabVisited.current = false;
    chatLastRequestAt.current = Date.now();
    chatHistoryTranslateX.setValue(-chatHistoryDrawerWidth);
    setChatMessages([]); setChatDraft(''); setChatError(''); setChatSending(false);
    setChatConversations([]); setActiveConversationId(null);
    setChatHistoryVisible(false); setChatHistoryLoading(false);
  }
  function saveLastRequestTime() {
    chatLastRequestAt.current = Date.now();
    if (timeWritesStopped.current || !token || currentToken.current !== token) return;
    const write = AsyncStorage.setItem('chronoflow-chat-last-request-at', String(chatLastRequestAt.current));
    pendingTimeWrites.current.add(write);
    void write.catch(() => {}).finally(() => pendingTimeWrites.current.delete(write));
  }
  async function stopTimeWrites() {
    timeWritesStopped.current = true;
    await Promise.allSettled([...pendingTimeWrites.current]);
  }
  function openChatHistory() {
    setChatHistoryVisible(true);
    void loadChatConversations(token, false);
    Animated.spring(chatHistoryTranslateX, { toValue: 0, damping: 26, stiffness: 250, useNativeDriver: true }).start();
  }
  function closeChatHistory() {
    Animated.timing(chatHistoryTranslateX, { toValue: -chatHistoryDrawerWidth, duration: 180, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setChatHistoryVisible(false);
    });
  }
  async function loadChatConversations(authToken = token, selectLatest = true) {
    if (!authToken || authToken !== currentToken.current) return;
    const generation = chatSession.generation;
    const selection = chatSession.selection;
    const list = ++chatSession.list;
    try {
      const conversations = await api<ChatConversation[]>('/ai/conversations', authToken);
      if (!chatSession.isCurrent(generation) || list !== chatSession.list) return;
      setChatConversations(conversations);
      if (selectLatest && chatSession.isCurrent(generation, selection) && conversations.length) await selectChatConversation(conversations[0].id, authToken);
    } catch (e) { if (chatSession.isCurrent(generation) && list === chatSession.list) setChatError(e instanceof Error ? e.message : '会话加载失败'); }
  }
  async function selectChatConversation(conversationId: number, authToken = token) {
    if (!authToken || authToken !== currentToken.current) return;
    const generation = chatSession.generation;
    const selection = ++chatSession.selection;
    setChatHistoryLoading(true); setChatError('');
    try {
      const [messages, audits] = await Promise.all([
        api<ChatMessageItem[]>(`/ai/conversations/${conversationId}/messages`, authToken),
        api<ChatToolCallAudit[]>(`/ai/conversations/${conversationId}/tool-call-audits`, authToken),
      ]);
      if (!chatSession.isCurrent(generation, selection)) return;
      const auditById = new Map(audits.map(audit => [audit.id, audit]));
      setActiveConversationId(conversationId);
      setChatMessages(messages.map(item => ({ id: String(item.id), role: item.role, content: item.content, toolCalls: (item.metadata?.toolCallIds || []).flatMap(id => { const audit = auditById.get(id); return audit ? [{ id, name: audit.tool_name, status: audit.status, input: audit.arguments, output: audit.result_summary || audit.error_message || undefined }] : []; }) })));
      closeChatHistory();
    } catch (e) { if (chatSession.isCurrent(generation, selection)) setChatError(e instanceof Error ? e.message : '消息加载失败'); }
    finally { if (chatSession.isCurrent(generation, selection)) setChatHistoryLoading(false); }
  }
  async function startNewChat() {
    if (!token || chatSending || chatSession.controller) return;
    chatSession.selection++;
    setChatHistoryLoading(false);
    setChatError('');
    saveLastRequestTime();
    setActiveConversationId(null); setChatMessages([]); closeChatHistory();
  }
  function deleteChatConversation(item: ChatConversation) {
    if (!token) return;
    const generation = chatSession.generation;
    const selection = chatSession.selection;
    Alert.alert('删除会话', `确定删除“${item.title}”及其中的消息吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: async () => {
        if (!chatSession.isCurrent(generation)) return;
        try {
          await api(`/ai/conversations/${item.id}`, token, { method: 'DELETE' });
          if (!chatSession.isCurrent(generation)) return;
          // A list requested before deletion must not reintroduce this item.
          chatSession.list++;
          setChatConversations(current => current.filter(conversation => conversation.id !== item.id));
          if (activeConversationId === item.id && selection === chatSession.selection) {
            chatSession.selection++;
            setActiveConversationId(null); setChatMessages([]);
          }
        } catch (e) { if (chatSession.isCurrent(generation)) Alert.alert('删除失败', e instanceof Error ? e.message : '请稍后重试'); }
      } },
    ]);
  }
  async function sendChat() {
    const message = chatDraft.trim();
    if (!token || !message || chatSending || chatSession.controller) return;
    const generation = chatSession.generation;
    // A history lookup started before this send must not replace its conversation.
    chatSession.selection++;
    setChatHistoryLoading(false);
    const controller = new AbortController();
    chatSession.controller = controller;
    const assistantId = `${Date.now()}-assistant`;
    let receivedTokens = false;
    setChatDraft(''); setChatError(''); setChatSending(true);
    saveLastRequestTime();
    let conversationId = activeConversationId;
    try {
      if (conversationId == null) {
        const created = await api<ChatConversation>('/ai/conversations', token, { method: 'POST', signal: controller.signal });
        if (!chatSession.isCurrent(generation)) return;
        conversationId = created.id; setActiveConversationId(created.id);
      }
    } catch (e) {
      if (chatSession.isCurrent(generation)) { setChatSending(false); setChatDraft(message); setChatError(e instanceof Error ? e.message : '无法创建会话'); }
      chatSession.finish(controller);
      return;
    }
    const retrying = chatRetry.current?.message === message && chatRetry.current.conversationId === conversationId;
    const requestId = retrying ? chatRetry.current!.requestId : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const previousAssistantId = retrying ? chatRetry.current!.assistantId : null;
    chatRetry.current = { message, conversationId: conversationId!, requestId, assistantId };
    if (!retrying) setChatMessages(current => [...current, { id: `${Date.now()}-user`, role: 'user', content: message }, { id: assistantId, role: 'assistant', content: '', streaming: true }]);
    else setChatMessages(current => [...current.filter(item => item.id !== previousAssistantId), { id: assistantId, role: 'assistant', content: '', streaming: true }]);
    try {
      await streamChat(token, { message, conversation_id: conversationId!, request_id: requestId }, {
        onContent: delta => {
          if (!chatSession.isCurrent(generation)) return;
          receivedTokens = true;
          setChatMessages(current => current.map(item => item.id === assistantId ? { ...item, content: item.content + delta } : item));
        },
        onToolCall: toolCall => {
          if (!chatSession.isCurrent(generation)) return;
          setChatMessages(current => current.map(item => item.id === assistantId ? { ...item, toolCalls: [...(item.toolCalls || []).filter(call => call.id !== toolCall.id), toolCall] } : item));
        },
      }, controller.signal);
      if (!chatSession.isCurrent(generation)) return;
      chatRetry.current = null;
      setChatMessages(current => current.map(item => item.id === assistantId ? { ...item, streaming: false } : item));
      await loadChatConversations(token, false);
      if (!chatSession.isCurrent(generation)) return;
      if (conversationId != null) await selectChatConversation(conversationId, token);
    } catch (e) {
      if (!chatSession.isCurrent(generation)) return;
      setChatError(e instanceof Error ? e.message : '发送失败，请稍后重试');
      setChatDraft(message);
      setChatMessages(current => receivedTokens
        ? current.map(item => item.id === assistantId ? { ...item, streaming: false } : item)
        : current.filter(item => item.id !== assistantId));
    } finally {
      chatSession.finish(controller);
      if (chatSession.isCurrent(generation)) setChatSending(false);
    }
  }

  useEffect(() => {
    const wasInChat = previousTab.current === '纪灵';
    if (tab === '纪灵' && !wasInChat) {
      const previouslyVisited = chatTabVisited.current;
      const generation = chatSession.generation;
      const selection = chatSession.selection;
      const requestAt = chatLastRequestAt.current;
      chatTabVisited.current = true;
      void AsyncStorage.getItem('chronoflow-chat-last-request-at').then(value => {
        if (!chatSession.isCurrent(generation, selection) || requestAt !== chatLastRequestAt.current) return;
        const lastRequestAt = value ? Number(value) : chatLastRequestAt.current;
        if (previousTab.current === '纪灵' && (previouslyVisited || value) && Date.now() - lastRequestAt >= 10 * 60 * 1000) void startNewChat();
      }).catch(() => {});
    }
    previousTab.current = tab;
  }, [tab, token]);

  useEffect(() => {
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', nextState => {
      if (previousState?.match(/inactive|background/) && nextState === 'active' && tab === '纪灵' && Date.now() - chatLastRequestAt.current >= 10 * 60 * 1000) void startNewChat();
      previousState = nextState;
    });
    return () => subscription.remove();
  }, [tab, token]);

  const activeChatConversation = chatConversations.find(item => item.id === activeConversationId);
  const contextUsagePercent = Math.max(0, Math.min(100, Math.round(activeChatConversation?.context_usage_percent ?? 0)));
  return { chatMessages, chatDraft, setChatDraft, chatSending, chatError, chatConversations,
    activeConversationId, chatHistoryVisible, chatHistoryLoading, chatHistoryDrawerWidth,
    chatHistoryTranslateX, contextUsagePercent, resetChatSession, stopTimeWrites, openChatHistory, closeChatHistory,
    selectChatConversation, startNewChat, deleteChatConversation, sendChat };
}
