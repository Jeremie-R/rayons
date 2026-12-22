package com.roberrini.rayons;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;
import android.webkit.MimeTypeMap;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Locale;
import java.util.UUID;

/**
 * Hands an attachment to another app on the phone (src/files/FileViewer.tsx). The file is written
 * to the app's own cache and only the app picked may read it, through the FileProvider. Copies go
 * after an hour, the next time a file is opened.
 */
@CapacitorPlugin(name = "RayonsFiles")
public class FilesPlugin extends Plugin {

    private static final String FOLDER = "opened";
    private static final long KEEP_MS = 60 * 60 * 1000;

    @PluginMethod
    public void open(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("No file");
            return;
        }
        String name = safeName(call.getString("name", "file"));
        String type = type(name, call.getString("mimeType", ""));
        Uri uri;
        try {
            File root = new File(getContext().getCacheDir(), FOLDER);
            sweep(root);
            // A folder of its own, so the file keeps its name in the other app.
            File folder = new File(root, UUID.randomUUID().toString());
            if (!folder.mkdirs()) throw new java.io.IOException("No folder");
            File file = new File(folder, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(data, Base64.DEFAULT));
            }
            uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        } catch (Exception error) {
            Log.w("RayonsFiles", "Could not keep the file", error);
            call.reject("This file could not be opened.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().startActivity(view);
                call.resolve();
            } catch (ActivityNotFoundException none) {
                // No app shows this type: the share sheet can still save or send it.
                Intent send = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().startActivity(Intent.createChooser(send, name));
                call.resolve();
            } catch (Exception error) {
                Log.w("RayonsFiles", "Could not open the file", error);
                call.reject("This file could not be opened.");
            }
        });
    }

    /** The sender chose the name: no folders, no hidden files, not too long. */
    private static String safeName(String name) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^\\.+", "").trim();
        if (safe.length() > 100) safe = safe.substring(safe.length() - 100);
        return safe.isEmpty() ? "file" : safe;
    }

    /** What the mail says it is, or what its name says when the mail doesn't know. */
    private static String type(String name, String given) {
        if (given != null && !given.isEmpty() && !given.startsWith("application/octet-stream")) return given.split(";")[0].trim();
        int dot = name.lastIndexOf('.');
        String known = dot < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(dot + 1).toLowerCase(Locale.ROOT));
        return known == null ? "application/octet-stream" : known;
    }

    private static void sweep(File root) {
        File[] folders = root.listFiles();
        if (folders == null) return;
        for (File folder : folders) {
            if (System.currentTimeMillis() - folder.lastModified() < KEEP_MS) continue;
            File[] files = folder.listFiles();
            if (files != null) for (File file : files) file.delete();
            folder.delete();
        }
    }
}
