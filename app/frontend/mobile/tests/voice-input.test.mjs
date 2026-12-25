import assert from 'node:assert/strict';

const { appendVoiceTranscript, recordingFormat } = await import('../src/features/quickEntry/voice.ts');

assert.equal(appendVoiceTranscript('', '  明天下午开会 '), '明天下午开会');
assert.equal(appendVoiceTranscript('已有内容', '再补充一句'), '已有内容\n再补充一句');
assert.equal(appendVoiceTranscript('已有内容\n', '再补充一句'), '已有内容\n再补充一句');
assert.equal(appendVoiceTranscript('已有内容', '   '), '已有内容');
assert.equal(recordingFormat('file:///cache/recording.m4a'), 'm4a');
assert.equal(recordingFormat('file:///cache/recording.MP3?x=1'), 'mp3');
assert.equal(recordingFormat('file:///cache/unknown.3gp'), 'm4a');

const { voiceStreamUrl } = await import('../src/features/quickEntry/voiceStreamProtocol.ts');
assert.equal(voiceStreamUrl('https://chronocloud.top/api'), 'wss://chronocloud.top/api/ai/voice/stream');
assert.equal(voiceStreamUrl('http://10.0.2.2:8081/api/'), 'ws://10.0.2.2:8081/api/ai/voice/stream');
assert.throws(() => voiceStreamUrl('api'));

const { requestVoiceTranscription } = await import('../src/features/quickEntry/quickEntryService.ts');

const originalFetch = globalThis.fetch;
try {
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url, init };
    return { ok: true, json: async () => ({ text: '明天下午三点开会' }) };
  };
  const result = await requestVoiceTranscription('token-1', 'QUJD', 'm4a');
  assert.deepEqual(result, { text: '明天下午三点开会' });
  assert.equal(String(request.url).endsWith('/ai/voice/transcribe'), true);
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.headers.get('Authorization'), 'Bearer token-1');
  assert.deepEqual(JSON.parse(request.init.body), { audio: 'QUJD', format: 'm4a' });
} finally {
  globalThis.fetch = originalFetch;
}
