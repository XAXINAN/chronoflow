package com.chronocloud.chronoflow.widget;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.bridge.UiThreadUtil;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashSet;
import java.util.Set;

public class ChronoWidgetModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext context;

    public ChronoWidgetModule(ReactApplicationContext context) {
        super(context);
        this.context = context;
    }

    @Override
    public String getName() {
        return "ChronoflowWidget";
    }

    @ReactMethod
    public void setSnapshot(String json, Promise promise) {
        try {
            JSONObject parsed = new JSONObject(json);
            if (parsed.optInt("version", 0) != 1) throw new IllegalArgumentException("invalid snapshot");
            WidgetStore.setSnapshot(context, json);
            WidgetStore.retainPendingForAccount(context, parsed.optLong("accountId", -1L));
            ChronoWidget.updateAll(context);
            promise.resolve(true);
        } catch (Exception exception) {
            promise.reject("widget_snapshot_invalid", exception);
        }
    }

    @ReactMethod
    public void clear(Promise promise) {
        WidgetStore.setSnapshot(context, "");
        WidgetStore.clearPending(context);
        WidgetStore.clearChecking(context);
        ChronoWidget.updateAll(context);
        promise.resolve(true);
    }

    @ReactMethod
    public void getPendingActions(Promise promise) {
        try {
            JSONArray array = new JSONArray();
            for (WidgetStore.PendingItem item : WidgetStore.pending(context)) {
                JSONObject object = new JSONObject();
                object.put("id", item.id);
                object.put("accountId", item.accountId);
                array.put(object);
            }
            promise.resolve(array.toString());
        } catch (Exception exception) {
            promise.reject("widget_pending_invalid", exception);
        }
    }

    @ReactMethod
    public void clearPendingActions(ReadableArray ids, Promise promise) {
        try {
            Set<Integer> remove = new LinkedHashSet<>();
            for (int i = 0; i < ids.size(); i += 1) remove.add(ids.getInt(i));
            WidgetStore.removePending(context, remove);
            ChronoWidget.updateAll(context);
            promise.resolve(true);
        } catch (Exception exception) {
            promise.reject("widget_pending_invalid", exception);
        }
    }

    @ReactMethod
    public void requestPin(Promise promise) {
        UiThreadUtil.runOnUiThread(() -> {
            try {
                AppWidgetManager manager = AppWidgetManager.getInstance(context);
                if (android.os.Build.VERSION.SDK_INT < 26 || !manager.isRequestPinAppWidgetSupported()) {
                    promise.resolve(false);
                    return;
                }
                ComponentName provider = new ComponentName(context, ChronoWidget.class);
                promise.resolve(manager.requestPinAppWidget(provider, null, null));
            } catch (Exception exception) {
                promise.resolve(false);
            }
        });
    }
}
