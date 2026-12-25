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
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 单向导出：把时纪流的个人日程写进应用专用的本地日历「时纪流」。
 *
 * 只写入我们自己创建的专用日历：发生 key（eventId@startMillis）→ {系统事件 id, 内容指纹}
 * 的映射按 accountId 分区存在本机，每次同步按 key + 指纹做增量创建/更新/删除；
 * 关闭同步 / 登出 / 切号 / 撤回同意时删除专用日历，不触碰用户其他日历。
 */
public class CalendarSyncModule extends ReactContextBaseJavaModule {

  private static final String PREFS = "chronoflow_calendar_sync";
  private static final String KEY_CALENDAR_ID = "calendar_id";
  private static final String CALENDAR_NAME = "时纪流";
  private static final String ACCOUNT_NAME = "时纪流";
  private static final String PREFIX_ID = "id_";
  private static final String PREFIX_FP = "fp_";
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

  private static String idKey(long accountId, String key) {
    return PREFIX_ID + accountId + "_" + key;
  }

  private static String fpKey(long accountId, String key) {
    return PREFIX_FP + accountId + "_" + key;
  }

  private static long parseLongSafe(String value) {
    try {
      return Long.parseLong(value);
    } catch (NumberFormatException ignored) {
      return -1L;
    }
  }

  /** 全量对账：按发生 key + 内容指纹对 accountId 的条目做增量创建/更新/删除。 */
  @ReactMethod
  public void reconcile(double rawAccountId, String planJson, Promise promise) {
    WORKER.execute(() -> {
      try {
        long accountId = (long) rawAccountId;
        if (accountId <= 0 || accountId != rawAccountId) throw new IllegalArgumentException("无效账号编号");
        JSONArray entries = new JSONArray(planJson);
        long calendarId = ensureDedicatedCalendar();
        if (calendarId <= 0) throw new IllegalStateException("无法创建专用日历");
        SharedPreferences p = prefs(reactContext);
        Set<String> desired = new LinkedHashSet<>();
        for (int i = 0; i < entries.length(); i++) {
          JSONObject item = entries.getJSONObject(i);
          String key = item.getString("key");
          if (item.getLong("eventId") <= 0) throw new IllegalArgumentException("无效日程编号");
          if (!desired.add(key)) throw new IllegalArgumentException("日程时间重复");
          writeEntry(p, accountId, key, item, calendarId);
        }
        deleteStaleKeys(p, accountId, desired);
        promise.resolve("true");
      } catch (Exception error) {
        promise.reject("E_CALENDAR_WRITE", error.getMessage() != null ? error.getMessage() : "同步系统日历失败", error);
      }
    });
  }

  /** 单条日程对账：更新/创建该日程的发生，删除该日程已不存在的发生。 */
  @ReactMethod
  public void reconcileEvent(double rawAccountId, double rawEventId, String occurrencesJson, Promise promise) {
    WORKER.execute(() -> {
      try {
        long accountId = (long) rawAccountId;
        long eventId = (long) rawEventId;
        if (accountId <= 0 || accountId != rawAccountId) throw new IllegalArgumentException("无效账号编号");
        if (eventId <= 0 || eventId != rawEventId) throw new IllegalArgumentException("无效日程编号");
        JSONArray items = new JSONArray(occurrencesJson);
        long calendarId = ensureDedicatedCalendar();
        if (calendarId <= 0) throw new IllegalStateException("无法创建专用日历");
        SharedPreferences p = prefs(reactContext);
        Set<String> desired = new LinkedHashSet<>();
        for (int i = 0; i < items.length(); i++) {
          JSONObject item = items.getJSONObject(i);
          if (item.getLong("eventId") != eventId) throw new IllegalArgumentException("日程编号不匹配");
          String key = item.getString("key");
          if (!desired.add(key)) throw new IllegalArgumentException("日程时间重复");
          writeEntry(p, accountId, key, item, calendarId);
        }
        deleteStaleKeys(p, accountId, desired, eventId);
        promise.resolve(true);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_WRITE", error.getMessage() != null ? error.getMessage() : "同步系统日历失败", error);
      }
    });
  }

  /** 删除一条日程的全部发生。 */
  @ReactMethod
  public void deleteEvent(double rawAccountId, double rawEventId, Promise promise) {
    WORKER.execute(() -> {
      try {
        long accountId = (long) rawAccountId;
        long eventId = (long) rawEventId;
        if (accountId <= 0 || accountId != rawAccountId) throw new IllegalArgumentException("无效账号编号");
        if (eventId <= 0 || eventId != rawEventId) throw new IllegalArgumentException("无效日程编号");
        deleteStaleKeys(prefs(reactContext), accountId, new LinkedHashSet<>(), eventId);
        promise.resolve(true);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_DELETE", error.getMessage() != null ? error.getMessage() : "删除系统日历日程失败", error);
      }
    });
  }

  /** 关闭同步 / 登出 / 切号 / 撤回同意：删除专用本地日历并清空全部映射。 */
  @ReactMethod
  public void deleteCalendar(Promise promise) {
    WORKER.execute(() -> {
      try {
        long calendarId = prefs(reactContext).getLong(KEY_CALENDAR_ID, -1L);
        if (calendarId > 0) {
          reactContext.getContentResolver().delete(
              ContentUris.withAppendedId(CalendarContract.Calendars.CONTENT_URI, calendarId), null, null);
        }
        prefs(reactContext).edit().clear().apply();
        promise.resolve(true);
      } catch (Exception error) {
        promise.reject("E_CALENDAR_CLEAR", error.getMessage() != null ? error.getMessage() : "清理系统日历失败", error);
      }
    });
  }

  /** 诊断用：权限状态 + 专用日历是否存在。 */
  @ReactMethod
  public void diagnostics(Promise promise) {
    try {
      int read = reactContext.checkSelfPermission(Manifest.permission.READ_CALENDAR);
      int write = reactContext.checkSelfPermission(Manifest.permission.WRITE_CALENDAR);
      long calendarId = findDedicatedCalendarId();
      JSONObject result = new JSONObject();
      result.put("readGranted", read == android.content.pm.PackageManager.PERMISSION_GRANTED);
      result.put("writeGranted", write == android.content.pm.PackageManager.PERMISSION_GRANTED);
      result.put("calendarId", calendarId);
      promise.resolve(result.toString());
    } catch (Exception error) {
      promise.reject("E_CALENDAR_DIAG", error.getMessage() != null ? error.getMessage() : "读取日历状态失败", error);
    }
  }

  /** Return only app-owned mapping keys (occurrence keys across accounts). */
  @ReactMethod
  public void getMappedKeys(Promise promise) {
    WORKER.execute(() -> {
      try {
        JSONArray keys = new JSONArray();
        for (Map.Entry<String, ?> entry : prefs(reactContext).getAll().entrySet()) {
          String key = entry.getKey();
          if (key.startsWith(PREFIX_ID) && entry.getValue() instanceof String && !((String) entry.getValue()).isEmpty()) {
            String rest = key.substring(PREFIX_ID.length());
            int sep = rest.indexOf('_');
            if (sep > 0) keys.put(rest.substring(sep + 1));
          }
        }
        promise.resolve(keys.toString());
      } catch (Exception error) {
        promise.reject("E_CALENDAR_MAPPING", "读取日历映射失败", error);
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

  private void writeEntry(SharedPreferences p, long accountId, String key, JSONObject item, long calendarId) throws Exception {
    String fingerprint = item.getString("fingerprint");
    String existingId = p.getString(idKey(accountId, key), "");
    String existingFp = p.getString(fpKey(accountId, key), "");
    ContentValues values = buildValues(item, calendarId);
    long systemId = -1L;
    if (!existingId.isEmpty() && fingerprint.equals(existingFp)) {
      // 内容未变化：跳过写入。
      systemId = parseLongSafe(existingId);
    } else if (!existingId.isEmpty()) {
      long parsed = parseLongSafe(existingId);
      int updated = reactContext.getContentResolver().update(
          ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, parsed), values, null, null);
      if (updated > 0) systemId = parsed;
    }
    if (systemId <= 0) {
      Uri uri = reactContext.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, values);
      if (uri == null) throw new IllegalStateException("系统日历没有接受这条日程");
      systemId = ContentUris.parseId(uri);
    }
    p.edit().putString(idKey(accountId, key), String.valueOf(systemId))
        .putString(fpKey(accountId, key), fingerprint)
        .putLong(KEY_CALENDAR_ID, calendarId)
        .commit();
  }

  private void deleteStaleKeys(SharedPreferences p, long accountId, Set<String> desired) {
    deleteStaleKeys(p, accountId, desired, -1L);
  }

  private void deleteStaleKeys(SharedPreferences p, long accountId, Set<String> desired, long eventId) {
    String idPrefix = PREFIX_ID + accountId + "_";
    String eventPrefix = eventId > 0 ? (idPrefix + eventId + "@") : null;
    for (Map.Entry<String, ?> entry : p.getAll().entrySet()) {
      String k = entry.getKey();
      if (!k.startsWith(idPrefix) || !(entry.getValue() instanceof String)) continue;
      if (eventPrefix != null && !k.startsWith(eventPrefix)) continue;
      String key = k.substring(idPrefix.length());
      if (desired.contains(key)) continue;
      long systemId = parseLongSafe((String) entry.getValue());
      if (systemId > 0) {
        reactContext.getContentResolver().delete(
            ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, systemId), null, null);
      }
      p.edit().remove(k).remove(fpKey(accountId, key)).commit();
    }
  }

  private long findDedicatedCalendarId() {
    long cached = prefs(reactContext).getLong(KEY_CALENDAR_ID, -1L);
    if (cached > 0 && calendarExists(cached)) return cached;
    Cursor cursor = reactContext.getContentResolver().query(
        CalendarContract.Calendars.CONTENT_URI,
        new String[] { CalendarContract.Calendars._ID },
        CalendarContract.Calendars.CALENDAR_DISPLAY_NAME + " = ?",
        new String[] { CALENDAR_NAME },
        null);
    long existing = -1L;
    if (cursor != null) {
      try {
        if (cursor.moveToFirst()) existing = cursor.getLong(0);
      } finally {
        cursor.close();
      }
    }
    if (existing > 0) {
      prefs(reactContext).edit().putLong(KEY_CALENDAR_ID, existing).apply();
    }
    return existing;
  }

  private long ensureDedicatedCalendar() {
    long existing = findDedicatedCalendarId();
    if (existing > 0) return existing;
    ContentValues values = new ContentValues();
    values.put(CalendarContract.Calendars.ACCOUNT_NAME, ACCOUNT_NAME);
    values.put(CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL);
    values.put(CalendarContract.Calendars.NAME, CALENDAR_NAME);
    values.put(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, CALENDAR_NAME);
    values.put(CalendarContract.Calendars.CALENDAR_COLOR, 0xFF2E7D32);
    values.put(CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.CAL_ACCESS_OWNER);
    values.put(CalendarContract.Calendars.OWNER_ACCOUNT, ACCOUNT_NAME);
    values.put(CalendarContract.Calendars.VISIBLE, 1);
    values.put(CalendarContract.Calendars.SYNC_EVENTS, 1);
    Uri uri = reactContext.getContentResolver().insert(CalendarContract.Calendars.CONTENT_URI, values);
    long id = uri == null ? -1L : ContentUris.parseId(uri);
    if (id > 0) prefs(reactContext).edit().putLong(KEY_CALENDAR_ID, id).apply();
    return id;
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
    if (cursor == null) return false;
    try {
      return cursor.moveToFirst();
    } finally {
      cursor.close();
    }
  }

  private ContentValues buildValues(JSONObject payload, long calendarId) throws Exception {
    long start = payload.getLong("startMillis");
    long end = payload.getLong("endMillis");

    Set<String> locationParts = new LinkedHashSet<>();
    for (String field : new String[] { "locationName", "locationDetail", "locationAddress" }) {
      String value = payload.optString(field, "").trim();
      if (!value.isEmpty()) locationParts.add(value);
    }
    String location = String.join(" · ", locationParts);
    String note = payload.optString("description", "");
    String description = note.trim().isEmpty() ? "来自时纪流" : note + "\n\n来自时纪流";

    ContentValues values = new ContentValues();
    values.put(CalendarContract.Events.CALENDAR_ID, calendarId);
    values.put(CalendarContract.Events.TITLE, payload.getString("title"));
    values.put(CalendarContract.Events.DESCRIPTION, description);
    if (!location.isEmpty()) {
      values.put(CalendarContract.Events.EVENT_LOCATION, location);
    } else {
      values.putNull(CalendarContract.Events.EVENT_LOCATION);
    }
    String timezone = payload.optString("timezone", "Asia/Shanghai");
    values.put(CalendarContract.Events.DTSTART, start);
    values.put(CalendarContract.Events.EVENT_TIMEZONE, timezone);
    values.put(CalendarContract.Events.EVENT_END_TIMEZONE, timezone);
    values.put(CalendarContract.Events.ALL_DAY, 0);
    values.put(CalendarContract.Events.HAS_ALARM, 0);
    values.put(CalendarContract.Events.STATUS, CalendarContract.Events.STATUS_CONFIRMED);
    values.putNull(CalendarContract.Events.RRULE);
    values.putNull(CalendarContract.Events.DURATION);
    values.put(CalendarContract.Events.DTEND, end);
    return values;
  }
}
