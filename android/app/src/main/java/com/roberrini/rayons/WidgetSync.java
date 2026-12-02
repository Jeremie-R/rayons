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
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Asks the server (api/widget) for the unread count and today's events, keeps the answer and
 * redraws the widgets: as often as Settings → Widgets says (30 minutes unless changed), just after
 * midnight for the new day, and right away when the app hands over a key or goes to the
 * background.
 */
public class WidgetSync extends Worker {

    private static final String PERIODIC = "rayons-widgets";
    private static final String ONCE = "rayons-widgets-now";
    private static final String MIDNIGHT = "rayons-widgets-midnight";

    public WidgetSync(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    private static Constraints online() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    private static PeriodicWorkRequest periodic(Context context) {
        return new PeriodicWorkRequest.Builder(WidgetSync.class, WidgetStore.refreshMinutes(context), TimeUnit.MINUTES).setConstraints(online()).build();
    }

    static void schedule(Context context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, periodic(context));
        midnight(context);
    }

    /** After the refresh rate changed. */
    static void reschedule(Context context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.UPDATE, periodic(context));
    }

    static void now(Context context) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(WidgetSync.class).setConstraints(online()).build();
        WorkManager.getInstance(context).enqueueUniqueWork(ONCE, ExistingWorkPolicy.REPLACE, request);
    }

    /** One run a minute after midnight, so the new day's date and events show. */
    private static void midnight(Context context) {
        ZonedDateTime now = ZonedDateTime.now();
        ZonedDateTime next = now.toLocalDate().plusDays(1).atStartOfDay(now.getZone()).plusMinutes(1);
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(WidgetSync.class)
            .setInitialDelay(Duration.between(now, next).toMillis(), TimeUnit.MILLISECONDS)
            .build();
        WorkManager.getInstance(context).enqueueUniqueWork(MIDNIGHT, ExistingWorkPolicy.REPLACE, request);
    }

    static void cancel(Context context) {
        WorkManager manager = WorkManager.getInstance(context);
        manager.cancelUniqueWork(PERIODIC);
        manager.cancelUniqueWork(ONCE);
        manager.cancelUniqueWork(MIDNIGHT);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = WidgetStore.prefs(context);
        String token = prefs.getString(WidgetStore.TOKEN, null);
        String api = prefs.getString(WidgetStore.API, WidgetStore.WEBSITE);
        // The day changed (or is about to be shown): redraw the date even before the answer.
        Widgets.updateAll(context);
        if (token == null) return Result.success();
        midnight(context);
        HttpURLConnection connection = null;
        try {
            ZoneId zone = ZoneId.systemDefault();
            LocalDate today = LocalDate.now(zone);
            // Full RFC 3339 times, seconds included: Google Calendar refuses "…T00:00+01:00".
            DateTimeFormatter full = DateTimeFormatter.ISO_OFFSET_DATE_TIME;
            JSONObject body = new JSONObject()
                .put("action", "today")
                .put("from", today.atStartOfDay(zone).toOffsetDateTime().format(full))
                .put("to", today.plusDays(1).atStartOfDay(zone).toOffsetDateTime().format(full));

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
                .putLong(WidgetStore.UPDATED, System.currentTimeMillis())
                .putString(WidgetStore.STATE, "ok")
                .apply();
            Widgets.resetIndex(context);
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
