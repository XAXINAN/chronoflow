package com.chronocloud.chronoflow.calendar;

import android.Manifest;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;
import org.json.JSONArray;

/**
 * 单向导出：把时纪流的日程写进手机自带的日历。
 *
 * 只写入我们自己创建的事件：事件 id 与系统日历 id 的对应关系存在本机，
 * 修改/删除都按这个映射走，不会碰用户在系统日历里自己记的东西。
 * 写入目标是系统里的主日历（没有主日历时选第一个可写日历）。
 */
public class CalendarSyncModule extends ReactContextBaseJavaModule {

  private static final String PREFS = "chronoflow_calendar_sync";
  private static final String KEY_CALENDAR_ID = "calendar_id";
  private static final String KEY_EVENT_PREFIX = "event_";
  private static final ExecutorService WORKER = Executors.newSingleThreadExecutor();

  private final ReactApplicationContext reactContext;

  public CalendarSyncModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.reactContext = reactContext;
  }

  @Override
  public String getName() {
    return "ChronoflowCalendar";
  }

  private SharedPreferences prefs(Context context) {
    return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  private static String mappingKey(long eventId) {
    return KEY_EVENT_PREFIX + eventId;
  }

  /** 写入或更新一条日程；返回系统日历里的事件 id。 */
  @ReactMethod
  public void upsertEvent(String payloadJson, Promise promise) {
    WORKER.execute(() -> {
      try {
        JSONObject payload = new JSONObject(payloadJson);
        long eventId = payload.getLong("eventId");
        long calendarId = resolveCalendarId();
        if (calendarId <= 0) {
          promise.reject("E_CALENDAR_NONE", "手机里没有可写入的日历");
          return;
        }
        ContentValues values = buildValues(payload, calendarId);
        long existing = prefs(reactContext).getLong(mappingKey(eventId), -1L);
        long systemId = -1L;
        if (existing > 0) {
          Uri uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, existing);
          int updated = reactContext.getContentResolver().update(uri, values, null, null);
          if (updated > 0) {
            systemId = existing;
          }
        }
        if (systemId <= 0) {
          Uri uri = reactContext.getContentResolver().insert(
              CalendarContract.Events.CONTENT_URI,
              values
          );
          String segment = uri == null ? null : uri.getLastPathSegment();
          if (segment != null) {
            try {
              systemId = Long.parseLong(segment);
            } catch (NumberFormatException ignored) {
              systemId = -1L;
            }
          }
        }
        if (systemId <= 0) {
          promise.reject("E_CALENDAR_WRITE", "系统日历没有接受这条日程");
          return;
        }
        prefs(reactContext).edit()
            .putLong(KEY_CALENDAR_ID, calendarId)
            .putLong(mappingKey(eventId), systemId)
            .apply();
        promise.resolve((double) systemId);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_WRITE", error.getMessage() != null ? error.getMessage() : "写入系统日历失败", error);
      }
    });
  }

  @ReactMethod
  public void replaceEventOccurrences(double rawId, String payloadJson, Promise promise) {
    WORKER.execute(() -> {
      try {
        long eventId = (long) rawId;
        if (eventId <= 0 || eventId != rawId) throw new IllegalArgumentException("无效日程编号");
        JSONArray items = new JSONArray(payloadJson);
        if (items.length() > 500) throw new IllegalArgumentException("日程次数过多");
        long calendarId = resolveCalendarId();
        if (calendarId <= 0) throw new IllegalStateException("手机里没有可写入的日历");
        String base = mappingKey(eventId);
        Set<String> desired = new LinkedHashSet<>();
        for (int i = 0; i < items.length(); i++) {
          JSONObject item = items.getJSONObject(i);
          if (item.getLong("eventId") != eventId) throw new IllegalArgumentException("日程编号不匹配");
          String key = base + "@" + item.getLong("startMillis");
          if (!desired.add(key)) throw new IllegalArgumentException("日程时间重复");
          ContentValues values = buildValues(item, calendarId);
          long existing = prefs(reactContext).getLong(key, -1L);
          long systemId = -1L;
          if (existing > 0 && reactContext.getContentResolver().update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, existing), values, null, null) > 0) systemId = existing;
          if (systemId <= 0) {
            Uri uri = reactContext.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("系统日历没有接受这条日程");
            systemId = ContentUris.parseId(uri);
          }
          if (!prefs(reactContext).edit().putLong(key, systemId).putLong(KEY_CALENDAR_ID, calendarId).commit()) throw new IllegalStateException("保存日历映射失败");
        }
        for (Map.Entry<String, ?> entry : prefs(reactContext).getAll().entrySet()) {
          String key = entry.getKey();
          if ((key.equals(base) || key.startsWith(base + "@")) && !desired.contains(key) && entry.getValue() instanceof Long) {
            long id = (Long) entry.getValue();
            if (id > 0) reactContext.getContentResolver().delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), null, null);
            prefs(reactContext).edit().remove(key).commit();
          }
        }
        promise.resolve(true);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_WRITE", error.getMessage(), error);
      }
    });
  }

  /** 删除一条我们导出过的日程；系统里已不存在时也当作成功。 */
  @ReactMethod
  public void deleteEvent(double eventId, Promise promise) {
    WORKER.execute(() -> {
      try {
        long id = (long) eventId;
        String base = mappingKey(id);
        for (Map.Entry<String, ?> entry : prefs(reactContext).getAll().entrySet()) {
          String key = entry.getKey();
          if ((key.equals(base) || key.startsWith(base + "@")) && entry.getValue() instanceof Long) {
            long systemId = (Long) entry.getValue();
            if (systemId > 0) reactContext.getContentResolver().delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, systemId), null, null);
            prefs(reactContext).edit().remove(key).commit();
          }
        }
        promise.resolve(true);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_DELETE", error.getMessage() != null ? error.getMessage() : "删除系统日历日程失败", error);
      }
    });
  }

  /** Remove only legacy events still in the app's recorded calendar. */
  @ReactMethod
  public void removeLegacyEvents(String calendarId, String eventIdsJson, Promise promise) {
    WORKER.execute(() -> {
      try {
        long legacyCalendarId = Long.parseLong(calendarId);
        if (legacyCalendarId <= 0) throw new IllegalArgumentException("无效的旧日历编号");
        JSONArray ids = new JSONArray(eventIdsJson);
        for (int i = 0; i < ids.length(); i++) {
          long eventId = Long.parseLong(ids.getString(i));
          if (eventId <= 0) throw new IllegalArgumentException("无效的旧事件编号");
          Uri uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId);
          reactContext.getContentResolver().delete(uri, CalendarContract.Events.CALENDAR_ID + " = ?", new String[] { calendarId });
        }
        promise.resolve(true);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_MIGRATE", "清理旧日历记录失败", error);
      }
    });
  }

  /** Return only app-owned mapping keys for upgrading existing sync selections. */
  @ReactMethod
  public void getMappedKeys(Promise promise) {
    WORKER.execute(() -> {
      try {
        JSONArray keys = new JSONArray();
        for (Map.Entry<String, ?> entry : prefs(reactContext).getAll().entrySet()) {
          if (entry.getKey().startsWith(KEY_EVENT_PREFIX) && entry.getValue() instanceof Long && ((Long) entry.getValue()) > 0) {
            keys.put(entry.getKey().substring(KEY_EVENT_PREFIX.length()));
          }
        }
        promise.resolve(keys.toString());
      } catch (Exception error) { promise.reject("E_CALENDAR_MAPPING", "读取日历映射失败", error); }
    });
  }

  /** 关闭同步时清掉所有由时纪流写入的事件。 */
  @ReactMethod
  public void clearAll(Promise promise) {
    WORKER.execute(() -> {
      try {
        Map<String, ?> all = prefs(reactContext).getAll();
        for (Map.Entry<String, ?> entry : all.entrySet()) {
          if (!entry.getKey().startsWith(KEY_EVENT_PREFIX)) {
            continue;
          }
          Object value = entry.getValue();
          if (!(value instanceof Long)) {
            continue;
          }
          long systemId = (Long) value;
          if (systemId > 0) {
            Uri uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, systemId);
            reactContext.getContentResolver().delete(uri, null, null);
          }
        }
        prefs(reactContext).edit().clear().apply();
        promise.resolve(true);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_CLEAR", error.getMessage() != null ? error.getMessage() : "清理系统日历失败", error);
      }
    });
  }

  /** 诊断用：当前能不能写系统日历。 */
  @ReactMethod
  public void diagnostics(Promise promise) {
    try {
      int read = reactContext.checkSelfPermission(Manifest.permission.READ_CALENDAR);
      int write = reactContext.checkSelfPermission(Manifest.permission.WRITE_CALENDAR);
      long calendarId = resolveCalendarId();
      JSONObject result = new JSONObject();
      result.put("readGranted", read == android.content.pm.PackageManager.PERMISSION_GRANTED);
      result.put("writeGranted", write == android.content.pm.PackageManager.PERMISSION_GRANTED);
      result.put("calendarId", calendarId);
      promise.resolve(result.toString());
    } catch (Exception error) {
      promise.reject("E_CALENDAR_DIAG", error.getMessage() != null ? error.getMessage() : "读取日历状态失败", error);
    }
  }

  private long resolveCalendarId() {
    long cached = prefs(reactContext).getLong(KEY_CALENDAR_ID, -1L);
    if (cached > 0 && calendarExists(cached)) {
      return cached;
    }
    String[] projection = new String[] {
        CalendarContract.Calendars._ID,
        CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL,
        CalendarContract.Calendars.IS_PRIMARY,
        CalendarContract.Calendars.VISIBLE,
    };
    long fallback = -1L;
    long visibleFallback = -1L;
    long primary = -1L;
    // 不按 VISIBLE 过滤：有的机型把「主日历」标成不可见但依然可写，
    // 过滤掉会误报「手机里没有可写入的日历」。优先主日历，其次可见的，最后任意可写的。
    Cursor cursor = reactContext.getContentResolver().query(
        CalendarContract.Calendars.CONTENT_URI,
        projection,
        null,
        null,
        null
    );
    if (cursor != null) {
      try {
        while (cursor.moveToNext()) {
          long id = cursor.getLong(0);
          int access = cursor.getInt(1);
          boolean isPrimary = cursor.getInt(2) == 1;
          boolean visible = cursor.getInt(3) == 1;
          if (access < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR) {
            continue;
          }
          if (fallback <= 0) {
            fallback = id;
          }
          if (visible && visibleFallback <= 0) {
            visibleFallback = id;
          }
          if (isPrimary) {
            primary = id;
            break;
          }
        }
      } finally {
        cursor.close();
      }
    }
    if (primary > 0) {
      return primary;
    }
    if (visibleFallback > 0) {
      return visibleFallback;
    }
    return fallback;
  }

  private boolean calendarExists(long calendarId) {
    Uri uri = ContentUris.withAppendedId(CalendarContract.Calendars.CONTENT_URI, calendarId);
    Cursor cursor = reactContext.getContentResolver().query(
        uri,
        new String[] { CalendarContract.Calendars._ID },
        null,
        null,
        null
    );
    if (cursor == null) {
      return false;
    }
    try {
      return cursor.moveToFirst();
    } finally {
      cursor.close();
    }
  }

  private ContentValues buildValues(JSONObject payload, long calendarId) throws Exception {
    long start = payload.getLong("startMillis");
    long end = payload.getLong("endMillis");
    boolean allDay = payload.optBoolean("allDay", false);
    String rawRrule = payload.optString("rrule", "");
    String rrule = rawRrule.trim().isEmpty() ? null : rawRrule;
    long durationSeconds = Math.max(0L, (end - start) / 1000L);

    Set<String> locationParts = new LinkedHashSet<>();
    for (String field : new String[] { "locationName", "locationDetail", "locationAddress" }) {
      String value = payload.optString(field, "").trim();
      if (!value.isEmpty()) {
        locationParts.add(value);
      }
    }
    String location = String.join(" · ", locationParts);
    String note = payload.optString("description", "");
    String description = note.trim().isEmpty() ? "来自时纪流" : note + "\n\n来自时纪流";

    ContentValues values = new ContentValues();
    values.put(CalendarContract.Events.CALENDAR_ID, calendarId);
    values.put(CalendarContract.Events.TITLE, payload.getString("title"));
    values.put(CalendarContract.Events.DESCRIPTION, description);
    // 编辑时地点可能被清空：显式写 null，避免旧地点留在系统日历里。
    if (!location.isEmpty()) {
      values.put(CalendarContract.Events.EVENT_LOCATION, location);
    } else {
      values.putNull(CalendarContract.Events.EVENT_LOCATION);
    }
    // 全天事件必须按 UTC 零点落库；否则华为 / OPPO 日历可能整体偏一天。
    String timezone = allDay ? "UTC" : payload.optString("timezone", "Asia/Shanghai");
    values.put(CalendarContract.Events.DTSTART, start);
    values.put(CalendarContract.Events.EVENT_TIMEZONE, timezone);
    values.put(CalendarContract.Events.EVENT_END_TIMEZONE, timezone);
    values.put(CalendarContract.Events.ALL_DAY, allDay ? 1 : 0);
    values.put(CalendarContract.Events.HAS_ALARM, 0);
    values.put(CalendarContract.Events.STATUS, CalendarContract.Events.STATUS_CONFIRMED);
    if (rrule != null) {
      // 重复日程用 DURATION 表示每次多久，系统日历不接受 DTEND + RRULE 的组合。
      values.put(CalendarContract.Events.RRULE, rrule);
      if (allDay) {
        long durationDays = Math.max(1L, (end - start) / 86_400_000L);
        values.put(CalendarContract.Events.DURATION, "P" + durationDays + "D");
      } else {
        values.put(CalendarContract.Events.DURATION, "PT" + durationSeconds + "S");
      }
      values.putNull(CalendarContract.Events.DTEND);
    } else {
      // 从「重复」改回「不重复」时，必须把旧的 RRULE / DURATION 清掉，
      // 否则系统日历仍然按老规则展开。
      values.putNull(CalendarContract.Events.RRULE);
      values.putNull(CalendarContract.Events.DURATION);
      values.put(CalendarContract.Events.DTEND, end);
    }
    return values;
  }
}
