package com.roberrini.rayons;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * What the widgets know, kept in the app's private storage: the device key the web app got from
 * api/widget, the last answer (unread count, today's events), and the widget settings chosen
 * under Settings → Widgets.
 */
final class WidgetStore {

    // The key, and the last answer.
    static final String TOKEN = "token";
    static final String API = "api";
    static final String USER = "userId";
    static final String UNREAD = "unread";
    static final String EVENTS = "events";
    static final String DAY = "day";
    static final String INDEX = "index";
    static final String UPDATED = "updatedAt";
    /** "ok", "signedOut" (the key was refused) or "error" (couldn't reach the server). */
    static final String STATE = "state";

    // Settings: kept when signing out or in again.
    /** "phone" (Material You) or one of Rayons' colours ("pink", "blue"…). */
    static final String UNREAD_COLOUR = "unreadColour";
    static final String TODAY_COLOUR = "todayColour";
    static final String COUNT_COLOUR = "countColour";
    /** Minutes between refreshes: 15, 30, 60 or 120. */
    static final String REFRESH = "refreshMinutes";
    static final String ALL_DAY = "showAllDay";

    static final String WEBSITE = "https://rayons.app.roberrini.com";

    private WidgetStore() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("rayons_widgets", Context.MODE_PRIVATE);
    }

    static boolean signedIn(Context context) {
        SharedPreferences prefs = prefs(context);
        return prefs.getString(TOKEN, null) != null && !"signedOut".equals(prefs.getString(STATE, ""));
    }

    static int refreshMinutes(Context context) {
        int minutes = prefs(context).getInt(REFRESH, 30);
        return minutes == 15 || minutes == 60 || minutes == 120 ? minutes : 30;
    }

    /** Forgets the key and what it fetched, keeping the settings. */
    static void forgetAccount(Context context) {
        prefs(context).edit().remove(TOKEN).remove(API).remove(USER).remove(UNREAD).remove(EVENTS).remove(DAY).remove(INDEX).remove(UPDATED).remove(STATE).apply();
    }
}
