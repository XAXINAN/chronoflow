package com.chronocloud.chronoflow.voice;

import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Raw 16 kHz mono PCM16 capture for server-side streaming ASR. */
public class VoiceStreamModule extends ReactContextBaseJavaModule {
  public static final int SAMPLE_RATE = 16000;
  private static final int CHUNK_SAMPLES = 1600; // 100 ms
  private final ReactApplicationContext context;
  private AudioRecord recorder;
  private Thread readerThread;
  private volatile boolean running;
  private volatile boolean reading;

  public VoiceStreamModule(ReactApplicationContext context) {
    super(context);
    this.context = context;
  }

  @Override public String getName() { return "ChronoflowVoiceStream"; }

  @ReactMethod public synchronized void start(Promise promise) {
    if (running) {
      promise.reject("already_recording", "正在录音");
      return;
    }
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      promise.reject("permission_denied", "需要麦克风权限");
      return;
    }
    try {
      int minimum = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
      if (minimum <= 0) throw new IllegalStateException("设备不支持录音格式");
      int bufferBytes = Math.max(minimum * 2, CHUNK_SAMPLES * 2 * 4);
      AudioRecord candidate = null;
      int[] sources = new int[] {MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC};
      for (int source : sources) {
        AudioRecord probe = null;
        try {
          probe = new AudioRecord(source, SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufferBytes);
          if (probe.getState() == AudioRecord.STATE_INITIALIZED) { candidate = probe; break; }
        } catch (Exception ignored) {}
        if (probe != null) probe.release();
      }
      if (candidate == null) {
        promise.reject("start_failed", "无法初始化麦克风");
        return;
      }
      final AudioRecord chosen = candidate;
      recorder = chosen;
      recorder.startRecording();
      running = true;
      reading = true;
      readerThread = new Thread(() -> readLoop(chosen), "ChronoflowVoiceStream");
      readerThread.start();
      WritableMap info = Arguments.createMap();
      info.putInt("sampleRate", SAMPLE_RATE);
      info.putInt("chunkMillis", 100);
      promise.resolve(info);
    } catch (Exception error) {
      running = false;
      reading = false;
      if (recorder != null) { try { recorder.release(); } catch (Exception ignored) {} }
      recorder = null;
      promise.reject("start_failed", error.getMessage() == null ? "无法开始录音" : error.getMessage(), error);
    }
  }

  private void readLoop(AudioRecord active) {
    short[] samples = new short[CHUNK_SAMPLES];
    while (reading && active == recorder) {
      int count;
      try {
        count = active.read(samples, 0, samples.length);
      } catch (Exception error) {
        emitError("录音读取失败");
        break;
      }
      if (count < 0) { emitError("录音读取失败"); break; }
      if (count == 0) continue;
      ByteBuffer bytes = ByteBuffer.allocate(count * 2).order(ByteOrder.LITTLE_ENDIAN);
      double sumSquares = 0;
      for (int i = 0; i < count; i++) {
        short sample = samples[i];
        bytes.putShort(sample);
        sumSquares += (double) sample * sample;
      }
      double rms = Math.sqrt(sumSquares / count);
      double level = Math.min(1.0, rms / 7000.0);
      WritableMap event = Arguments.createMap();
      event.putString("data", Base64.encodeToString(bytes.array(), Base64.NO_WRAP));
      event.putDouble("level", level);
      event.putInt("samples", count);
      try {
        context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class).emit("ChronoflowVoiceStreamChunk", event);
      } catch (Exception ignored) {}
    }
  }

  private void emitError(String message) {
    try {
      WritableMap event = Arguments.createMap();
      event.putString("message", message);
      context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class).emit("ChronoflowVoiceStreamError", event);
    } catch (Exception ignored) {}
  }

  @ReactMethod public synchronized void stop(Promise promise) {
    stopInternal();
    promise.resolve(null);
  }

  @ReactMethod public synchronized void cancel(Promise promise) {
    stopInternal();
    promise.resolve(null);
  }

  private synchronized void stopInternal() {
    reading = false;
    running = false;
    AudioRecord active = recorder;
    if (active != null) { try { active.stop(); } catch (Exception ignored) {} }
    Thread thread = readerThread;
    if (thread != null && thread != Thread.currentThread()) {
      try { thread.join(800); } catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); }
    }
    if (active != null) { try { active.release(); } catch (Exception ignored) {} }
    if (recorder == active) { recorder = null; readerThread = null; }
  }

  @Override public void invalidate() {
    stopInternal();
    super.invalidate();
  }
}
