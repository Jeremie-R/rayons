package com.roberrini.rayons;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The web app's side of the widgets (src/lib/native.ts): hands over the device key or takes it
 * back, and reads and changes the widget settings (Settings → Widgets).
 */
@CapacitorPlugin(name = "RayonsWidgets")
public class WidgetsPlugin extends Plugin {

    @PluginMethod
    public void hasDevice(PluginCall call) {
        SharedPreferences prefs = WidgetStore.prefs(getContext());
        String userId = call.getString("userId");
        JSObject result = new JSObject();
        result.put("value", prefs.getString(WidgetStore.TOKEN, null) != null && userId != null && userId.equals(prefs.getString(WidgetStore.USER, null)));
        call.resolve(result);
    }

    @PluginMethod
    public void setDevice(PluginCall call) {
        String token = call.getString("token");
        if (token == null) {
            call.reject("No key");
            return;
        }
        WidgetStore.forgetAccount(getContext());
        WidgetStore.prefs(getContext())
            .edit()
            .putString(WidgetStore.TOKEN, token)
            .putString(WidgetStore.API, call.getString("api", WidgetStore.WEBSITE))
            .putString(WidgetStore.USER, call.getString("userId"))
            .apply();
        WidgetSync.schedule(getContext());
        WidgetSync.now(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        String token = WidgetStore.prefs(getContext()).getString(WidgetStore.TOKEN, null);
        WidgetStore.forgetAccount(getContext());
        WidgetSync.cancel(getContext());
        Widgets.updateAll(getContext());
        JSObject result = new JSObject();
        result.put("token", token);
        call.resolve(result);
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        if (WidgetStore.prefs(getContext()).getString(WidgetStore.TOKEN, null) != null) WidgetSync.now(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getSettings(PluginCall call) {
        SharedPreferences prefs = WidgetStore.prefs(getContext());
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        JSObject result = new JSObject();
        result.put("unreadColour", prefs.getString(WidgetStore.UNREAD_COLOUR, "phone"));
        result.put("todayColour", prefs.getString(WidgetStore.TODAY_COLOUR, "phone"));
        result.put("countColour", prefs.getString(WidgetStore.COUNT_COLOUR, "phone"));
        result.put("refreshMinutes", WidgetStore.refreshMinutes(getContext()));
        result.put("showAllDay", prefs.getBoolean(WidgetStore.ALL_DAY, true));
        result.put("signedIn", WidgetStore.signedIn(getContext()));
        result.put("state", prefs.getString(WidgetStore.STATE, ""));
        result.put("updatedAt", prefs.getLong(WidgetStore.UPDATED, 0));
        result.put("unreadPlaced", manager.getAppWidgetIds(new ComponentName(getContext(), UnreadWidget.class)).length);
        result.put("todayPlaced", manager.getAppWidgetIds(new ComponentName(getContext(), TodayWidget.class)).length);
        result.put("countPlaced", manager.getAppWidgetIds(new ComponentName(getContext(), CountWidget.class)).length);
        call.resolve(result);
    }

    @PluginMethod
    public void setSettings(PluginCall call) {
        SharedPreferences.Editor edit = WidgetStore.prefs(getContext()).edit();
        boolean refreshChanged = false;
        if (call.getData().has("unreadColour")) edit.putString(WidgetStore.UNREAD_COLOUR, call.getString("unreadColour", "phone"));
        if (call.getData().has("todayColour")) edit.putString(WidgetStore.TODAY_COLOUR, call.getString("todayColour", "phone"));
        if (call.getData().has("countColour")) edit.putString(WidgetStore.COUNT_COLOUR, call.getString("countColour", "phone"));
        if (call.getData().has("showAllDay")) edit.putBoolean(WidgetStore.ALL_DAY, Boolean.TRUE.equals(call.getBoolean("showAllDay", true)));
        if (call.getData().has("refreshMinutes")) {
            edit.putInt(WidgetStore.REFRESH, call.getInt("refreshMinutes", 30));
            refreshChanged = true;
        }
        edit.apply();
        if (call.getData().has("showAllDay")) Widgets.resetIndex(getContext());
        if (refreshChanged && WidgetStore.signedIn(getContext())) WidgetSync.reschedule(getContext());
        Widgets.updateAll(getContext());
        call.resolve();
    }
}
