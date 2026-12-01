package com.roberrini.rayons;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Asks the server (api/widget) for the unread count and today's events, keeps the answer and
 * redraws the widgets. Every 30 minutes while there are widgets, and right away when the app
 * hands over a key or goes to the background.
 */
public class WidgetSync extends Worker {

    private static final String PERIODIC = "rayons-widgets";
    private static final String ONCE = "rayons-widgets-now";

    public WidgetSync(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    private static Constraints online() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    static void schedule(Context context) {
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(WidgetSync.class, 30, TimeUnit.MINUTES).setConstraints(online()).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request);
    }

    static void now(Context context) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(WidgetSync.class).setConstraints(online()).build();
        WorkManager.getInstance(context).enqueueUniqueWork(ONCE, ExistingWorkPolicy.REPLACE, request);
    }

    static void cancel(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC);
        WorkManager.getInstance(context).cancelUniqueWork(ONCE);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = WidgetStore.prefs(context);
        String token = prefs.getString(WidgetStore.TOKEN, null);
        String api = prefs.getString(WidgetStore.API, WidgetStore.WEBSITE);
        if (token == null) {
            Widgets.updateAll(context);
            return Result.success();
        }
        HttpURLConnection connection = null;
        try {
            ZoneId zone = ZoneId.systemDefault();
            LocalDate today = LocalDate.now(zone);
            JSONObject body = new JSONObject()
                .put("action", "today")
                .put("from", today.atStartOfDay(zone).toOffsetDateTime().toString())
                .put("to", today.plusDays(1).atStartOfDay(zone).toOffsetDateTime().toString());

            connection = (HttpURLConnection) new URL(api + "/api/widget").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(25_000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Authorization", "Device " + token);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status == 401) {
                prefs.edit().putString(WidgetStore.STATE, "signedOut").apply();
                Widgets.updateAll(context);
                return Result.success();
            }
            if (status >= 400) {
                prefs.edit().putString(WidgetStore.STATE, "error").apply();
                Widgets.updateAll(context);
                return Result.retry();
            }
            JSONObject answer = new JSONObject(read(connection.getInputStream()));
            JSONArray events = answer.optJSONArray("events");
            if (events == null) events = new JSONArray();
            prefs
                .edit()
                .putInt(WidgetStore.UNREAD, answer.optInt("unread", 0))
                .putString(WidgetStore.EVENTS, events.toString())
                .putString(WidgetStore.DAY, today.toString())
                .putInt(WidgetStore.INDEX, Widgets.firstUpcoming(events))
                .putString(WidgetStore.STATE, "ok")
                .apply();
            Widgets.updateAll(context);
            return Result.success();
        } catch (Exception error) {
            prefs.edit().putString(WidgetStore.STATE, "error").apply();
            Widgets.updateAll(context);
            return Result.retry();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String read(InputStream in) throws Exception {
        try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int n;
            while ((n = stream.read(buffer)) != -1) out.write(buffer, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }
}
