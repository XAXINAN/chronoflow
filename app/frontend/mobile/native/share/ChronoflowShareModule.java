package com.chronocloud.chronoflow.share;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

import androidx.core.content.ContextCompat;

import org.json.JSONObject;

public class ChronoflowShareModule extends ReactContextBaseJavaModule {
    public static final String ACTION_SHARE_READY = "com.chronocloud.chronoflow.share.ACTION_SHARE_READY";
    private static final String EVENT_SHARE_READY = "ChronoflowShareReady";

    private final ReactApplicationContext context;
    private boolean receiverRegistered = false;
    private final BroadcastReceiver shareReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context ignored, Intent intent) {
            if (!ACTION_SHARE_READY.equals(intent == null ? null : intent.getAction())) return;
            ReactApplicationContext reactContext = getReactApplicationContext();
            if (reactContext.hasActiveReactInstance()) reactContext.emitDeviceEvent(EVENT_SHARE_READY);
        }
    };

    public ChronoflowShareModule(ReactApplicationContext context) {
        super(context);
        this.context = context;
    }

    @Override
    public void initialize() {
        super.initialize();
        if (receiverRegistered) return;
        ContextCompat.registerReceiver(
                context,
                shareReceiver,
                new IntentFilter(ACTION_SHARE_READY),
                ContextCompat.RECEIVER_NOT_EXPORTED
        );
        receiverRegistered = true;
    }

    @Override
    public void invalidate() {
        if (receiverRegistered) {
            try {
                context.unregisterReceiver(shareReceiver);
            } catch (Exception ignored) {
                // ReactContext 销毁时系统可能已经解绑。
            }
            receiverRegistered = false;
        }
        super.invalidate();
    }

    @Override
    public String getName() {
        return "ChronoflowShare";
    }

    /** 返回待处理截图的 JSON；没有时返回 null。取走即清空。 */
    @ReactMethod
    public void consumePending(Promise promise) {
        try {
            JSONObject value = ShareStore.consume(context);
            promise.resolve(value == null ? null : value.toString());
        } catch (Exception error) {
            promise.resolve(null);
        }
    }
}
