import { voiceStreamUrl } from './voiceStreamProtocol';

type SessionCallbacks = {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
};

type ServerMessage = { type?: string; text?: string; message?: string };

/** One WebSocket session per hold-to-talk gesture. */
export class VoiceStreamSession {
  private socket: WebSocket | null = null;
  private readySettled = false;
  private readyResolve: (() => void) | null = null;
  private readyReject: ((error: Error) => void) | null = null;
  private finalResolve: ((text: string) => void) | null = null;
  private finalReject: ((error: Error) => void) | null = null;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private finished = false;
  private closedByClient = false;

  constructor(private readonly token: string, private readonly callbacks: SessionCallbacks) {}

  connect(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.readyResolve = () => { if (!this.readySettled) { this.readySettled = true; resolve(); } };
      this.readyReject = reject;
      try {
        const socket = new WebSocket(voiceStreamUrl(url));
        this.socket = socket;
        socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', token: this.token }));
        socket.onmessage = event => {
          let message: ServerMessage;
          try { message = JSON.parse(String(event.data)) as ServerMessage; } catch { return; }
          if (message.type === 'ready') this.readyResolve?.();
          else if (message.type === 'partial') this.callbacks.onPartial(String(message.text ?? ''));
          else if (message.type === 'final') {
            this.finished = true;
            this.clearTimeout();
            const text = String(message.text ?? '');
            this.finalResolve?.(text);
            this.finalResolve = null; this.finalReject = null;
            this.socket?.close();
          } else if (message.type === 'error') this.fail(String(message.message || '语音识别失败，请稍后重试'));
        };
        socket.onerror = () => this.fail('语音识别连接失败，请重试');
        socket.onclose = () => {
          if (!this.readySettled) this.fail('语音识别连接失败，请重试');
          else if (!this.finished && !this.closedByClient) this.fail('语音识别连接已断开，请重试');
        };
      } catch {
        this.fail('语音识别连接失败，请重试');
      }
    });
  }

  sendAudio(data: string): void {
    if (this.finished || !this.socket || this.socket.readyState !== 1) return;
    this.socket.send(JSON.stringify({ type: 'audio', data }));
  }

  finish(timeoutMs = 45_000): Promise<string> {
    if (this.finished) return Promise.resolve('');
    if (!this.socket || this.socket.readyState !== 1) return Promise.reject(new Error('语音识别连接已断开，请重试'));
    return new Promise((resolve, reject) => {
      this.finalResolve = resolve;
      this.finalReject = reject;
      this.timeout = setTimeout(() => this.fail('语音识别超时，请重试'), timeoutMs);
      try { this.socket?.send(JSON.stringify({ type: 'finish' })); }
      catch { this.fail('语音识别连接已断开，请重试'); }
    });
  }

  cancel(): void {
    this.closedByClient = true;
    this.finished = true;
    this.clearTimeout();
    try { this.socket?.close(); } catch {}
    this.socket = null;
  }

  private clearTimeout(): void {
    if (this.timeout !== null) { clearTimeout(this.timeout); this.timeout = null; }
  }

  private fail(message: string): void {
    if (this.finished && !this.finalReject) return;
    if (this.closedByClient) return;
    this.finished = true;
    this.closedByClient = true;
    this.clearTimeout();
    const error = new Error(message);
    if (!this.readySettled) {
      this.readySettled = true;
      this.readyReject?.(error);
    } else if (this.finalReject) {
      this.finalReject(error);
    } else {
      this.callbacks.onError(message);
    }
    this.finalResolve = null; this.finalReject = null;
    try { this.socket?.close(); } catch {}
  }
}
