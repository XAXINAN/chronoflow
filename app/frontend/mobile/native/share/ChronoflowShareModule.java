package com.chronocloud.chronoflow.share;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

import org.json.JSONObject;

public class ChronoflowShareModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext context;

    public ChronoflowShareModule(ReactApplicationContext context) {
        super(context);
        this.context = context;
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
