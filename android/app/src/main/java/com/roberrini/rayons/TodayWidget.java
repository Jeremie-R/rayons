package com.roberrini.rayons;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONArray;

/** The today widget: the date, and today's events one at a time (arrows step through them). */
public class TodayWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, Widgets.today(context));
        if (WidgetStore.signedIn(context)) WidgetSync.schedule(context);
    }

    @Override
    public void onEnabled(Context context) {
        if (WidgetStore.signedIn(context)) WidgetSync.now(context);
    }

    @Override
    public void onDisabled(Context context) {
        if (!Widgets.anyPlaced(context)) WidgetSync.cancel(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (!Widgets.PREVIOUS.equals(action) && !Widgets.NEXT.equals(action)) return;
        SharedPreferences prefs = WidgetStore.prefs(context);
        int count;
        try {
            count = new JSONArray(prefs.getString(WidgetStore.EVENTS, "[]")).length();
        } catch (Exception error) {
            count = 0;
        }
        int index = prefs.getInt(WidgetStore.INDEX, 0) + (Widgets.NEXT.equals(action) ? 1 : -1);
        prefs.edit().putInt(WidgetStore.INDEX, Math.max(0, Math.min(Math.max(0, count - 1), index))).apply();
        Widgets.updateAll(context);
    }
}
