package com.roberrini.rayons;

import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The web app's side of the widgets (src/lib/native.ts): hands over the device key, or takes it back. */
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
        WidgetStore.prefs(getContext())
            .edit()
            .clear()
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
        SharedPreferences prefs = WidgetStore.prefs(getContext());
        String token = prefs.getString(WidgetStore.TOKEN, null);
        prefs.edit().clear().apply();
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
}
