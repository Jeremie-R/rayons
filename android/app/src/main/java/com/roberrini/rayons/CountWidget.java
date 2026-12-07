package com.roberrini.rayons;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** The mail count widget (1×1): the unread count in a small star. Tapping it opens the inbox. */
public class CountWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, Widgets.count(context));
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
