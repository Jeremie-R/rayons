package com.roberrini.rayons;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Draws the two widgets from what WidgetStore holds. Their colours come from the phone's own
 * theme (Material You on Android 12 and later, see res/values-v31/colors.xml) and follow light
 * and dark.
 */
final class Widgets {

    static final String PREVIOUS = "com.roberrini.rayons.widget.PREVIOUS";
    static final String NEXT = "com.roberrini.rayons.widget.NEXT";

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

    private Widgets() {}

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, UnreadWidget.class))) manager.updateAppWidget(id, unread(context));
        for (int id : manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class))) manager.updateAppWidget(id, today(context));
    }

    static boolean anyPlaced(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.getAppWidgetIds(new ComponentName(context, UnreadWidget.class)).length > 0
            || manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class)).length > 0;
    }

    /** Opens the app on a page (/inbox, /calendar): the web app gets it as appUrlOpen. */
    private static PendingIntent open(Context context, String path, int requestCode) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(WidgetStore.WEBSITE + path), context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent step(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, TodayWidget.class).setAction(action);
        return PendingIntent.getBroadcast(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // Unread mail -------------------------------------------------------------------------------

    static RemoteViews unread(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_unread);
        SharedPreferences prefs = WidgetStore.prefs(context);
        int count = prefs.getInt(WidgetStore.UNREAD, -1);
        String title;
        String subtitle;
        if (!WidgetStore.signedIn(context)) {
            title = "Rayons";
            subtitle = "Open to sign in";
        } else if (count < 0) {
            title = "Inbox";
            subtitle = "Checking…";
        } else if (count == 0) {
            title = "No unread mail";
            subtitle = "Inbox";
        } else {
            title = count + " unread";
            subtitle = "Inbox";
        }
        views.setTextViewText(R.id.title, title);
        views.setTextViewText(R.id.subtitle, subtitle);
        views.setContentDescription(android.R.id.background, title + ", " + subtitle);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/inbox", 1));
        return views;
    }

    // Today ---------------------------------------------------------------------------------------

    static RemoteViews today(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_today);
        SharedPreferences prefs = WidgetStore.prefs(context);
        LocalDate today = LocalDate.now();
        String date = today.format(DateTimeFormatter.ofPattern("EEE, MMM d", Locale.getDefault()));
        views.setTextViewText(R.id.day, String.valueOf(today.getDayOfMonth()));
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/calendar", 2));

        JSONArray events = today.toString().equals(prefs.getString(WidgetStore.DAY, "")) ? parse(prefs.getString(WidgetStore.EVENTS, "[]")) : new JSONArray();
        int count = events.length();
        String title;
        String subtitle;
        if (!WidgetStore.signedIn(context)) {
            title = "Rayons";
            subtitle = "Open to sign in";
        } else if (count == 0) {
            title = "No events today";
            subtitle = date;
        } else {
            int index = Math.max(0, Math.min(count - 1, prefs.getInt(WidgetStore.INDEX, 0)));
            JSONObject event = events.optJSONObject(index);
            title = event.optString("title", "(no title)");
            subtitle = when(event) + (count > 1 ? " · " + (index + 1) + " of " + count : "");
            views.setInt(R.id.previous, "setImageAlpha", index > 0 ? 255 : 80);
            views.setInt(R.id.next, "setImageAlpha", index < count - 1 ? 255 : 80);
        }
        boolean stepping = WidgetStore.signedIn(context) && count > 1;
        views.setViewVisibility(R.id.arrows, stepping ? View.VISIBLE : View.GONE);
        views.setOnClickPendingIntent(R.id.previous, step(context, PREVIOUS, 3));
        views.setOnClickPendingIntent(R.id.next, step(context, NEXT, 4));
        views.setTextViewText(R.id.title, title);
        views.setTextViewText(R.id.subtitle, subtitle);
        views.setContentDescription(R.id.content, title + ", " + subtitle);
        return views;
    }

    /** "09:10 – 11:00", "All day", or "Now · until 11:00". */
    private static String when(JSONObject event) {
        if (event.optBoolean("allDay")) return "All day";
        try {
            ZoneId zone = ZoneId.systemDefault();
            OffsetDateTime start = OffsetDateTime.parse(event.getString("start"));
            OffsetDateTime end = OffsetDateTime.parse(event.getString("end"));
            OffsetDateTime now = OffsetDateTime.now(zone);
            String until = end.atZoneSameInstant(zone).format(TIME);
            if (!now.isBefore(start) && now.isBefore(end)) return "Now · until " + until;
            return start.atZoneSameInstant(zone).format(TIME) + " – " + until;
        } catch (Exception error) {
            return "";
        }
    }

    /** The first event not over yet (or the last one when the day is done). */
    static int firstUpcoming(JSONArray events) {
        OffsetDateTime now = OffsetDateTime.now();
        for (int i = 0; i < events.length(); i++) {
            JSONObject event = events.optJSONObject(i);
            if (event == null) continue;
            if (event.optBoolean("allDay")) continue;
            try {
                if (OffsetDateTime.parse(event.getString("end")).isAfter(now)) return i;
            } catch (Exception ignored) {
                // Unreadable time: skip it.
            }
        }
        // Only all-day events left (or nothing): show the first one.
        for (int i = 0; i < events.length(); i++) if (events.optJSONObject(i) != null && events.optJSONObject(i).optBoolean("allDay")) return i;
        return Math.max(0, events.length() - 1);
    }

    private static JSONArray parse(String json) {
        try {
            return new JSONArray(json);
        } catch (Exception error) {
            return new JSONArray();
        }
    }
}
