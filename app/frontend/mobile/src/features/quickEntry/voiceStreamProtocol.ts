/** Build the authenticated WSS endpoint from the existing HTTPS API base. */
export function voiceStreamUrl(apiUrl: string): string {
  const base = apiUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) throw new Error('语音识别地址无效');
  return base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:') + '/ai/voice/stream';
}
