import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import type { AlertButton } from 'react-native';
import { styles } from '../styles/appStyles';

/** 在 React Native 原生按钮样式之外，允许显式指定主按钮或统一的中性选项样式。 */
export type AppDialogButton = AlertButton & { primary?: boolean; secondary?: boolean };
type Dialog = { title: string; message?: string; buttons: AppDialogButton[] };
export type DialogApi = { alert: (title: string, message?: string, buttons?: AppDialogButton[]) => void };
const DialogContext = createContext<DialogApi | null>(null);

/**
 * 应用内统一弹窗。
 *
 * 覆盖 React Native 的 Alert.alert：
 * - **排队**：并发弹窗按顺序逐个显示，不会互相覆盖（此前后者会静默顶掉前者）。
 * - **不延迟回调**：选择后立即触发 onPress，避免组件已卸载仍执行回调。
 */
export function AppDialogProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<Dialog[]>([]);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const alert = useCallback((title: string, message?: string, buttons?: AppDialogButton[]) => {
    setQueue(current => [...current, { title, message, buttons: buttons?.length ? buttons : [{ text: '知道了' }] }]);
  }, []);

  const api = useMemo(() => ({ alert }), [alert]);
  const dialog = queue.length > 0 ? queue[0] : null;

  const choose = useCallback((button: AppDialogButton) => {
    setQueue(current => current.slice(1));
    // 直接调用：弹窗已关闭，用户意图立即生效。
    button.onPress?.();
  }, []);

  const dismiss = useCallback(() => {
    if (!dialog) return;
    const cancel = dialog.buttons.find(button => button.style === 'cancel');
    if (cancel) choose(cancel);
    else if (dialog.buttons.length === 1) choose(dialog.buttons[0]);
    else setQueue(current => current.slice(1));
  }, [dialog, choose]);

  return <DialogContext.Provider value={api}>
    {children}
    <Modal visible={dialog !== null} transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.promptBackdrop}>
        <View style={styles.promptCard} accessibilityViewIsModal accessibilityRole="alert">
          {dialog && <>
            <Text style={styles.promptTitle}>{dialog.title}</Text>
            {!!dialog.message && <Text style={styles.promptBody}>{dialog.message}</Text>}
            <View style={styles.promptActions}>
              {dialog.buttons.map((button, index) => {
                const danger = button.style === 'destructive';
                const primary = !danger && button.style !== 'cancel' && !button.secondary
                  && (button.primary === true || index === dialog.buttons.length - 1);
                const secondary = !danger && !primary;
                return <Pressable
                  key={`${index}-${button.text}`}
                  accessibilityRole="button"
                  accessibilityLabel={button.text || '确定'}
                  onPress={() => choose(button)}
                  style={danger ? styles.promptDanger : primary ? styles.promptPrimary : styles.promptSecondary}
                >
                  <Text style={danger ? styles.promptDangerText : primary ? styles.promptPrimaryText : styles.promptSecondaryText}>
                    {button.text || '确定'}
                  </Text>
                </Pressable>;
              })}
            </View>
          </>}
        </View>
      </View>
    </Modal>
  </DialogContext.Provider>;
}

export function useAppDialog(): DialogApi {
  const context = useContext(DialogContext);
  if (!context) throw new Error('AppDialogProvider is missing');
  return context;
}

/** 给处于原生 Modal 内的操作提供同一层级的弹窗。 */
export function AppDialogBridge({ target, children }: { target: React.MutableRefObject<DialogApi | null>; children: React.ReactNode }) {
  const dialog = useAppDialog();
  useEffect(() => {
    target.current = dialog;
    return () => { if (target.current === dialog) target.current = null; };
  }, [dialog, target]);
  return <>{children}</>;
}
