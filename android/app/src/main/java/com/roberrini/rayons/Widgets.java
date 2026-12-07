package com.roberrini.rayons;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.os.Build;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Draws the three widgets from what WidgetStore holds. Colours: the phone's own (Material You on
 * Android 12 and later, res/values-v31/widget_colors.xml), or one of Rayons' colours chosen in
 * Settings → Widgets. Both follow light and dark.
 */
final class Widgets {

    static final String PREVIOUS = "com.roberrini.rayons.widget.PREVIOUS";
    static final String NEXT = "com.roberrini.rayons.widget.NEXT";

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");

    /** Rayons' colours (src/styles/flat.css). */
    private static final Map<String, Integer> FILLS = new HashMap<>();

    static {
        FILLS.put("pink", 0xFFFF8DBB);
        FILLS.put("blue", 0xFFA8B4F8);
        FILLS.put("coral", 0xFFFF9E82);
        FILLS.put("mint", 0xFF86D4B8);
        FILLS.put("yellow", 0xFFFFD54F);
        FILLS.put("red", 0xFFF45B5B);
        FILLS.put("purple", 0xFFC690F0);
        FILLS.put("sky", 0xFF7FD0F2);
    }

    private static final int INK = 0xFF17161A;
    private static final int PAPER = 0xFFFFFFFF;
    private static final int NIGHT = 0xFF1B1B1F;
    private static final int NIGHT_INK = 0xFFF1F1F3;

    private Widgets() {}

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, UnreadWidget.class))) manager.updateAppWidget(id, unread(context));
        for (int id : manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class))) manager.updateAppWidget(id, today(context));
        for (int id : manager.getAppWidgetIds(new ComponentName(context, CountWidget.class))) manager.updateAppWidget(id, count(context));
    }

    static boolean anyPlaced(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.getAppWidgetIds(new ComponentName(context, UnreadWidget.class)).length > 0
            || manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class)).length > 0
            || manager.getAppWidgetIds(new ComponentName(context, CountWidget.class)).length > 0;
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

    // Colours ---------------------------------------------------------------------------------

    private static int mix(int a, int b, float amountOfA) {
        float t = Math.max(0f, Math.min(1f, amountOfA));
        int r = Math.round(((a >> 16) & 0xFF) * t + ((b >> 16) & 0xFF) * (1 - t));
        int g = Math.round(((a >> 8) & 0xFF) * t + ((b >> 8) & 0xFF) * (1 - t));
        int bl = Math.round((a & 0xFF) * t + (b & 0xFF) * (1 - t));
        return 0xFF000000 | (r << 16) | (g << 8) | bl;
    }

    private static void tint(RemoteViews views, int id, String method, int light, int dark) {
        views.setColorStateList(id, method, ColorStateList.valueOf(light), ColorStateList.valueOf(dark));
    }

    /**
     * Paints a widget in one of Rayons' colours, light and dark. "phone" (or an older Android,
     * where this can't follow light and dark) keeps the layout's own colours.
     */
    private static void paint(RemoteViews views, String colour, int[] tinted, int[] texts, int[] muted, int[] accents) {
        Integer fill = FILLS.get(colour);
        if (fill == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        tint(views, android.R.id.background, "setBackgroundTintList", mix(fill, PAPER, 0.34f), mix(fill, NIGHT, 0.24f));
        for (int id : tinted) tint(views, id, "setImageTintList", fill, mix(fill, NIGHT, 0.6f));
        for (int id : texts) tint(views, id, "setTextColor", INK, NIGHT_INK);
        for (int id : muted) tint(views, id, "setTextColor", mix(INK, fill, 0.72f), mix(fill, NIGHT_INK, 0.55f));
        for (int id : accents) {
            boolean text = id == R.id.day;
            tint(views, id, text ? "setTextColor" : "setImageTintList", INK, mix(fill, NIGHT_INK, 0.4f));
        }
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
            title = "All read";
            subtitle = "Inbox";
        } else {
            title = count + " unread";
            subtitle = "Inbox";
        }
        views.setTextViewText(R.id.title, title);
        views.setTextViewText(R.id.subtitle, subtitle);
        views.setContentDescription(android.R.id.background, title + ", " + subtitle);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/inbox", 1));
        paint(views, prefs.getString(WidgetStore.UNREAD_COLOUR, "phone"), new int[] { R.id.shape }, new int[] { R.id.title }, new int[] { R.id.subtitle }, new int[] { R.id.mark });
        return views;
    }

    // Mail count -------------------------------------------------------------------------------

    /** The star: an envelope over the unread count, a sun when there's none, the envelope alone before the first answer. */
    static RemoteViews count(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_count);
        SharedPreferences prefs = WidgetStore.prefs(context);
        int count = prefs.getInt(WidgetStore.UNREAD, -1);
        boolean signedIn = WidgetStore.signedIn(context);
        boolean calm = signedIn && count == 0;
        boolean number = signedIn && count > 0;
        String description;
        if (!signedIn) description = "Rayons, open to sign in";
        else if (count < 0) description = "Unread mail, checking";
        else if (count == 0) description = "No unread mail";
        else description = count + " unread";
        views.setViewVisibility(R.id.mail, calm ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.calm, calm ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.count, number ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.count, count > 99 ? "99+" : String.valueOf(count));
        views.setTextViewTextSize(R.id.count, TypedValue.COMPLEX_UNIT_SP, count > 99 ? 16 : 20);
        views.setContentDescription(android.R.id.background, description);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/inbox", 5));

        Integer fill = FILLS.get(prefs.getString(WidgetStore.COUNT_COLOUR, "phone"));
        if (fill != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            tint(views, R.id.shape, "setImageTintList", fill, mix(fill, NIGHT, 0.5f));
            tint(views, R.id.mail, "setImageTintList", INK, NIGHT_INK);
            tint(views, R.id.calm, "setImageTintList", INK, NIGHT_INK);
            tint(views, R.id.count, "setTextColor", INK, NIGHT_INK);
        }
        return views;
    }

    // Today ---------------------------------------------------------------------------------------

    /** Today's events as the widget shows them (without all-day ones, if so chosen). */
    static JSONArray events(Context context) {
        SharedPreferences prefs = WidgetStore.prefs(context);
        if (!LocalDate.now().toString().equals(prefs.getString(WidgetStore.DAY, ""))) return new JSONArray();
        JSONArray all = parse(prefs.getString(WidgetStore.EVENTS, "[]"));
        if (prefs.getBoolean(WidgetStore.ALL_DAY, true)) return all;
        JSONArray timed = new JSONArray();
        for (int i = 0; i < all.length(); i++) {
            JSONObject event = all.optJSONObject(i);
            if (event != null && !event.optBoolean("allDay")) timed.put(event);
        }
        return timed;
    }

    static RemoteViews today(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_today);
        SharedPreferences prefs = WidgetStore.prefs(context);
        LocalDate today = LocalDate.now();
        String date = today.format(DateTimeFormatter.ofPattern("EEE, MMM d", Locale.getDefault()));
        views.setTextViewText(R.id.day, String.valueOf(today.getDayOfMonth()));
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/calendar", 2));

        boolean fresh = today.toString().equals(prefs.getString(WidgetStore.DAY, ""));
        JSONArray events = events(context);
        int count = events.length();
        String title;
        String subtitle;
        if (!WidgetStore.signedIn(context)) {
            title = "Rayons";
            subtitle = "Open to sign in";
        } else if (!fresh) {
            // A new day, not fetched yet: don't claim it's empty.
            title = date;
            subtitle = "Checking…";
        } else if (count == 0) {
            title = "No events today";
            subtitle = date;
        } else {
            int index = Math.max(0, Math.min(count - 1, prefs.getInt(WidgetStore.INDEX, 0)));
            JSONObject event = events.optJSONObject(index);
            title = event.optString("title", "(no title)");
            subtitle = when(event) + (count > 1 ? " · " + (index + 1) + " of " + count : "");
            views.setInt(R.id.previous, "setImageAlpha", index > 0 ? 255 : 70);
            views.setInt(R.id.next, "setImageAlpha", index < count - 1 ? 255 : 70);
        }
        boolean stepping = WidgetStore.signedIn(context) && count > 1;
        views.setViewVisibility(R.id.arrows, stepping ? View.VISIBLE : View.GONE);
        views.setOnClickPendingIntent(R.id.previous, step(context, PREVIOUS, 3));
        views.setOnClickPendingIntent(R.id.next, step(context, NEXT, 4));
        views.setTextViewText(R.id.title, title);
        views.setTextViewText(R.id.subtitle, subtitle);
        views.setContentDescription(R.id.content, title + ", " + subtitle);
        paint(
            views,
            prefs.getString(WidgetStore.TODAY_COLOUR, "phone"),
            new int[] { R.id.shape },
            new int[] { R.id.title },
            new int[] { R.id.subtitle },
            new int[] { R.id.day, R.id.previous, R.id.next }
        );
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

    /** Starts the arrows at the next event not over yet. */
    static void resetIndex(Context context) {
        WidgetStore.prefs(context).edit().putInt(WidgetStore.INDEX, firstUpcoming(events(context))).apply();
    }

    /** The first timed event not over yet; else the first all-day one; else the last. */
    static int firstUpcoming(JSONArray events) {
        OffsetDateTime now = OffsetDateTime.now();
        for (int i = 0; i < events.length(); i++) {
            JSONObject event = events.optJSONObject(i);
            if (event == null || event.optBoolean("allDay")) continue;
            try {
                if (OffsetDateTime.parse(event.getString("end")).isAfter(now)) return i;
            } catch (Exception ignored) {
                // Unreadable time: skip it.
            }
        }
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
