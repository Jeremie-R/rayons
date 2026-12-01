package com.roberrini.rayons;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** The unread-mail widget: "12 unread". Tapping it opens the inbox. */
public class UnreadWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, Widgets.unread(context));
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
}
