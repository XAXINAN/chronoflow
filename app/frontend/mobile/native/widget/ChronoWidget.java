package com.chronocloud.chronoflow.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import com.chronocloud.chronoflow.R;
import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/**
 * 原生桌面组件：界面由 RemoteViews 直接渲染，勾选在原生层立即打勾并从组件移除，
 * 同步动作留在本地队列，由 App 下次打开时补发。
 */
public class ChronoWidget extends AppWidgetProvider {
    private static final String ACTION_TOGGLE = "com.chronocloud.chronoflow.widget.TOGGLE_TODO";
    private static final String ACTION_TAB = "com.chronocloud.chronoflow.widget.SWITCH_TAB";
    private static final String EXTRA_TODO_ID = "todo_id";
    private static final String EXTRA_TAB = "tab";
    private static final int CHECK_VISIBLE_MS = 280;
    private static final String TAB_EVENTS = "events";
    private static final String TAB_TODOS = "todos";

    // 3 行均分高度；超出数量用底栏“还有 N 项”提示。
    private static final int[] EVENT_ROWS = {R.id.event_row_0, R.id.event_row_1, R.id.event_row_2};
    private static final int[] EVENT_TIMES = {R.id.event_time_0, R.id.event_time_1, R.id.event_time_2};
    private static final int[] EVENT_TITLES = {R.id.event_title_0, R.id.event_title_1, R.id.event_title_2};
    private static final int[] EVENT_METAS = {R.id.event_meta_0, R.id.event_meta_1, R.id.event_meta_2};
    private static final int[] TODO_ROWS = {R.id.todo_row_0, R.id.todo_row_1, R.id.todo_row_2};
    private static final int[] TODO_CHECKS = {R.id.todo_check_0, R.id.todo_check_1, R.id.todo_check_2};
    private static final int[] TODO_TITLES = {R.id.todo_title_0, R.id.todo_title_1, R.id.todo_title_2};
    private static final int[] TODO_DUES = {R.id.todo_due_0, R.id.todo_due_1, R.id.todo_due_2};

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) updateWidget(context, manager, widgetId);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && ACTION_TAB.equals(intent.getAction())) {
            int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
            if (widgetId < 0) return;
            WidgetStore.setTab(context, widgetId, intent.getStringExtra(EXTRA_TAB));
            updateWidget(context, AppWidgetManager.getInstance(context), widgetId);
            return;
        }
        if (intent != null && ACTION_TOGGLE.equals(intent.getAction())) {
            int todoId = intent.getIntExtra(EXTRA_TODO_ID, -1);
            int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
            if (todoId <= 0) return;
            WidgetStore.addPending(context, todoId);
            WidgetStore.setChecking(context, todoId);
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (widgetId >= 0) {
                updateWidget(context, manager, widgetId);
            } else {
                updateAll(context);
            }
            // 先在原生层显示打勾，再移除；goAsync 保证短暂等待期间进程不被回收。
            final PendingResult pending = goAsync();
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                WidgetStore.clearChecking(context);
                if (widgetId >= 0) updateWidget(context, manager, widgetId);
                else updateAll(context);
                pending.finish();
            }, CHECK_VISIBLE_MS);
            return;
        }
        super.onReceive(context, intent);
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName provider = new ComponentName(context, ChronoWidget.class);
        for (int widgetId : manager.getAppWidgetIds(provider)) updateWidget(context, manager, widgetId);
    }

    static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.chrono_widget);
        JSONObject snapshot = WidgetStore.snapshotJson(context);
        Date now = new Date();
        views.setTextViewText(R.id.widget_date, dateLabel(now));
        PendingIntent openApp = openAppIntent(context);
        views.setOnClickPendingIntent(R.id.footer_action, openApp);

        boolean loggedIn = snapshot != null && snapshot.has("accountId") && !snapshot.isNull("accountId");
        if (!loggedIn) {
            hideAllRows(views);
            styleTab(views, R.id.tab_events, true, "日程 0");
            styleTab(views, R.id.tab_todos, false, "待办 0");
            views.setOnClickPendingIntent(R.id.tab_events, tabIntent(context, widgetId, TAB_EVENTS));
            views.setOnClickPendingIntent(R.id.tab_todos, tabIntent(context, widgetId, TAB_TODOS));
            views.setImageViewResource(R.id.widget_empty_icon, R.drawable.chrono_empty_calendar);
            views.setTextViewText(R.id.widget_empty, "打开 App 登录");
            views.setViewVisibility(R.id.widget_empty_state, View.VISIBLE);
            views.setViewVisibility(R.id.widget_footer, View.GONE);
            manager.updateAppWidget(widgetId, views);
            return;
        }

        // 日程：未到时间的按时间升序优先，已经过去的排最后；最多显示 3 条。
        // 排序与展示规则必须与 shared/domain/widgetDisplay.ts 保持一致。
        JSONArray events = snapshot.optJSONArray("events");
        List<JSONObject> futureEvents = new ArrayList<>();
        List<JSONObject> pastEvents = new ArrayList<>();
        String todayKey = dayKey(now);
        if (events != null) {
            for (int i = 0; i < events.length(); i += 1) {
                JSONObject event = events.optJSONObject(i);
                if (event == null) continue;
                Date at = parseDate(event.optString("at", ""));
                if (at.getTime() >= now.getTime()) {
                    futureEvents.add(event);
                } else if (todayKey.equals(dayKey(at))) {
                    pastEvents.add(event);
                }
            }
        }
        futureEvents.sort((left, right) -> parseDate(left.optString("at", ""))
                .compareTo(parseDate(right.optString("at", ""))));
        pastEvents.sort((left, right) -> parseDate(right.optString("at", ""))
                .compareTo(parseDate(left.optString("at", ""))));
        List<JSONObject> orderedEvents = new ArrayList<>(futureEvents);
        orderedEvents.addAll(pastEvents);

        // 待办：排除已经点选、等待同步的条目；正在打勾的条目短暂保留为勾选态。
        Set<Integer> pending = WidgetStore.pending(context);
        int checking = WidgetStore.checking(context);
        JSONArray todos = snapshot.optJSONArray("todos");
        List<JSONObject> allTodos = new ArrayList<>();
        if (todos != null) {
            for (int i = 0; i < todos.length(); i += 1) {
                JSONObject todo = todos.optJSONObject(i);
                if (todo == null) continue;
                int id = todo.optInt("id", -1);
                if (id <= 0) continue;
                boolean isChecking = id == checking;
                if (pending.contains(id) && !isChecking) continue;
                allTodos.add(todo);
            }
        }

        String tab = WidgetStore.tab(context, widgetId);
        boolean showTodos = TAB_TODOS.equals(tab);
        styleTab(views, R.id.tab_events, !showTodos, "日程 " + orderedEvents.size());
        styleTab(views, R.id.tab_todos, showTodos, "待办 " + allTodos.size());
        views.setOnClickPendingIntent(R.id.tab_events, tabIntent(context, widgetId, TAB_EVENTS));
        views.setOnClickPendingIntent(R.id.tab_todos, tabIntent(context, widgetId, TAB_TODOS));

        if (showTodos) {
            hideEventRows(views);
            int visible = renderTodos(views, allTodos, now, openApp, checking, context, widgetId);
            boolean empty = allTodos.isEmpty();
            views.setImageViewResource(R.id.widget_empty_icon, R.drawable.chrono_empty_todo);
            views.setTextViewText(R.id.widget_empty, "暂无待办");
            views.setViewVisibility(R.id.widget_empty_state, empty ? View.VISIBLE : View.GONE);
            int more = Math.max(0, allTodos.size() - visible);
            views.setTextViewText(R.id.footer_hint, more > 0 ? "还有 " + more + " 条待办" : "");
            views.setTextViewText(R.id.footer_action, "打开待办 ›");
            views.setViewVisibility(R.id.widget_footer, more > 0 ? View.VISIBLE : View.GONE);
        } else {
            hideTodoRows(views);
            int visible = renderEvents(views, orderedEvents, now, openApp);
            boolean empty = orderedEvents.isEmpty();
            views.setImageViewResource(R.id.widget_empty_icon, R.drawable.chrono_empty_calendar);
            views.setTextViewText(R.id.widget_empty, "暂无日程");
            views.setViewVisibility(R.id.widget_empty_state, empty ? View.VISIBLE : View.GONE);
            int more = Math.max(0, orderedEvents.size() - visible);
            views.setTextViewText(R.id.footer_hint, more > 0 ? "还有 " + more + " 项目程" : "");
            views.setTextViewText(R.id.footer_action, "打开日程 ›");
            views.setViewVisibility(R.id.widget_footer, more > 0 ? View.VISIBLE : View.GONE);
        }
        manager.updateAppWidget(widgetId, views);
    }

    private static int renderEvents(RemoteViews views, List<JSONObject> events, Date now, PendingIntent openApp) {
        int visible = Math.min(events.size(), EVENT_ROWS.length);
        for (int i = 0; i < EVENT_ROWS.length; i += 1) {
            if (i >= visible) {
                views.setViewVisibility(EVENT_ROWS[i], View.GONE);
                continue;
            }
            JSONObject event = events.get(i);
            Date at = parseDate(event.optString("at", ""));
            views.setTextViewText(EVENT_TIMES[i], shortDayLabel(at, now));
            views.setTextViewText(EVENT_TITLES[i], event.optString("title", ""));
            views.setTextViewText(EVENT_METAS[i], eventMeta(event, at, now));
            views.setViewVisibility(EVENT_ROWS[i], View.VISIBLE);
            views.setOnClickPendingIntent(EVENT_ROWS[i], openApp);
        }
        return visible;
    }

    /** 标题下的小字：具体时间 · 地点名（不含备注/地址）；已过时间的标记与 iOS 一致。 */
    private static String eventMeta(JSONObject event, Date at, Date now) {
        String place = event.optString("placeName", "").trim();
        String meta = timeLabel(at);
        if (at.getTime() < now.getTime()) meta += " · 已过";
        if (!place.isEmpty()) meta += " · " + place;
        return meta;
    }

    private static int renderTodos(
            RemoteViews views,
            List<JSONObject> todos,
            Date now,
            PendingIntent openApp,
            int checking,
            Context context,
            int widgetId
    ) {
        int visible = Math.min(todos.size(), TODO_ROWS.length);
        for (int i = 0; i < TODO_ROWS.length; i += 1) {
            if (i >= visible) {
                views.setViewVisibility(TODO_ROWS[i], View.GONE);
                continue;
            }
            JSONObject todo = todos.get(i);
            int id = todo.optInt("id", -1);
            boolean checked = id == checking;
            views.setTextViewText(TODO_CHECKS[i], checked ? "✓" : "");
            views.setInt(TODO_CHECKS[i], "setBackgroundResource",
                    checked ? R.drawable.chrono_checkbox_checked : R.drawable.chrono_checkbox);
            views.setTextViewText(TODO_TITLES[i], todo.optString("title", ""));
            String dueRaw = todo.isNull("dueAt") ? "" : todo.optString("dueAt", "");
            String due = dueRaw.isEmpty() ? "" : dueLabel(parseDate(dueRaw), now);
            views.setTextViewText(TODO_DUES[i], due);
            views.setViewVisibility(TODO_DUES[i], due.isEmpty() ? View.GONE : View.VISIBLE);
            views.setViewVisibility(TODO_ROWS[i], View.VISIBLE);
            views.setOnClickPendingIntent(TODO_TITLES[i], openApp);
            views.setOnClickPendingIntent(TODO_CHECKS[i], toggleIntent(context, widgetId, id));
        }
        return visible;
    }

    private static void hideAllRows(RemoteViews views) {
        hideEventRows(views);
        hideTodoRows(views);
    }

    private static void hideEventRows(RemoteViews views) {
        for (int i = 0; i < EVENT_ROWS.length; i += 1) {
            views.setViewVisibility(EVENT_ROWS[i], View.GONE);
        }
    }

    private static void hideTodoRows(RemoteViews views) {
        for (int i = 0; i < TODO_ROWS.length; i += 1) {
            views.setViewVisibility(TODO_ROWS[i], View.GONE);
        }
    }

    private static void styleTab(RemoteViews views, int id, boolean active, String label) {
        views.setTextViewText(id, label);
        views.setInt(id, "setBackgroundResource",
                active ? R.drawable.chrono_tab_active : R.drawable.chrono_tab_inactive);
        views.setTextColor(id, Color.parseColor(active ? "#20211e" : "#6f7773"));
    }

    private static PendingIntent openAppIntent(Context context) {
        Intent intent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (intent == null) intent = new Intent();
        return PendingIntent.getActivity(context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent toggleIntent(Context context, int widgetId, int todoId) {
        Intent intent = new Intent(context, ChronoWidget.class);
        intent.setAction(ACTION_TOGGLE);
        intent.putExtra(EXTRA_TODO_ID, todoId);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        intent.setData(Uri.parse("chronowidget://toggle/" + widgetId + "/" + todoId));
        return PendingIntent.getBroadcast(context, widgetId * 10000 + todoId, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent tabIntent(Context context, int widgetId, String tab) {
        Intent intent = new Intent(context, ChronoWidget.class);
        intent.setAction(ACTION_TAB);
        intent.putExtra(EXTRA_TAB, tab);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        intent.setData(Uri.parse("chronowidget://tab/" + widgetId + "/" + tab));
        int requestCode = widgetId * 2 + (TAB_TODOS.equals(tab) ? 1 : 0);
        return PendingIntent.getBroadcast(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Date parseDate(String raw) {
        if (raw == null || raw.isEmpty()) return new Date(0);
        String value = raw.endsWith("Z") ? raw.substring(0, raw.length() - 1) + "+00:00" : raw;
        String[] patterns = {"yyyy-MM-dd'T'HH:mm:ss.SSSXXX", "yyyy-MM-dd'T'HH:mm:ssXXX"};
        for (String pattern : patterns) {
            try {
                SimpleDateFormat format = new SimpleDateFormat(pattern, Locale.US);
                format.setTimeZone(TimeZone.getDefault());
                Date parsed = format.parse(value);
                if (parsed != null) return parsed;
            } catch (Exception ignored) {
                // Try the next pattern.
            }
        }
        return new Date(0);
    }

    private static String dayKey(Date date) {
        return new SimpleDateFormat("yyyy-M-d", Locale.US).format(date);
    }

    private static String timeLabel(Date date) {
        return new SimpleDateFormat("HH:mm", Locale.US).format(date);
    }

    /** 与 shared/domain/widgetDisplay.ts 的 formatWidgetDay 保持一致。 */
    private static String dayLabel(Date date, Date now) {
        String key = dayKey(date);
        if (key.equals(dayKey(now))) return "今天";
        if (key.equals(dayKey(nextLocalDay(now)))) return "明天";
        return new SimpleDateFormat("M月d日", Locale.CHINA).format(date);
    }

    /** 左侧时间列：今天只放时间，明天放“明天”，更远的日期用“12/13”。 */
    private static String shortDayLabel(Date date, Date now) {
        String key = dayKey(date);
        if (key.equals(dayKey(now))) return timeLabel(date);
        if (key.equals(dayKey(nextLocalDay(now)))) return "明天";
        return new SimpleDateFormat("M/d", Locale.US).format(date);
    }

    /** 按本地日历加一天，避免夏令时下 24 小时偏移跨过/回退一天。 */
    private static Date nextLocalDay(Date date) {
        java.util.Calendar calendar = calendar(date);
        calendar.add(java.util.Calendar.DAY_OF_MONTH, 1);
        return calendar.getTime();
    }

    private static String dueLabel(Date date, Date now) {
        return dayLabel(date, now) + " " + timeLabel(date);
    }

    private static String dateLabel(Date date) {
        String weekdays = "日一二三四五六";
        String weekday = String.valueOf(weekdays.charAt(calendar(date).get(java.util.Calendar.DAY_OF_WEEK) - 1));
        return new SimpleDateFormat("M月d日", Locale.CHINA).format(date) + "·周" + weekday;
    }

    private static java.util.Calendar calendar(Date date) {
        java.util.Calendar calendar = java.util.Calendar.getInstance();
        calendar.setTime(date);
        return calendar;
    }
}
