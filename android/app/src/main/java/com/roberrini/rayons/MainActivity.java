package com.roberrini.rayons;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/** The Rayons web app, plus the bridge its home-screen widgets are set up through. */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetsPlugin.class);
        registerPlugin(BriefPlugin.class);
        registerPlugin(FilesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /**
     * The app icon tapped while Rayons runs in the background (the activity is singleTask, so the
     * launcher's intent lands here): the web app goes home. Coming back from Recents brings no
     * intent, and a widget's intent is a VIEW with its own page, so both stay where they are.
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && Intent.ACTION_MAIN.equals(intent.getAction()) && intent.hasCategory(Intent.CATEGORY_LAUNCHER) && getBridge() != null) {
            getBridge().triggerWindowJSEvent("rayonslaunch");
        }
    }
}
