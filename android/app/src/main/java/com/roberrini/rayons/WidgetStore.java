package com.roberrini.rayons;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * What the widgets know, kept in the app's private storage: the device key the web app got from
 * api/widget, and the last answer (unread count, today's events).
 */
final class WidgetStore {

    static final String TOKEN = "token";
    static final String API = "api";
    static final String USER = "userId";
    static final String UNREAD = "unread";
    static final String EVENTS = "events";
    static final String DAY = "day";
    static final String INDEX = "index";
    /** "ok", "signedOut" (the key was refused) or "error" (couldn't reach the server). */
    static final String STATE = "state";

    static final String WEBSITE = "https://rayons.app.roberrini.com";

    private WidgetStore() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("rayons_widgets", Context.MODE_PRIVATE);
    }

    static boolean signedIn(Context context) {
        SharedPreferences prefs = prefs(context);
        return prefs.getString(TOKEN, null) != null && !"signedOut".equals(prefs.getString(STATE, ""));
    }
}
