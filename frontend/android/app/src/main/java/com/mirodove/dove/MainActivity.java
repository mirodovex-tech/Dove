package com.mirodove.dove;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DoveWakePlugin.class);
        super.onCreate(savedInstanceState);
        handleWakeIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleWakeIntent(intent);
    }

    private void handleWakeIntent(Intent intent) {
        if (intent == null) return;
        boolean openBubble = intent.getBooleanExtra(
            DoveBackgroundService.EXTRA_OPEN_DOVE_BUBBLE,
            false
        );
        if (!openBubble) return;

        String transcript = intent.getStringExtra(DoveBackgroundService.EXTRA_TRANSCRIPT);
        DoveWakePlugin.markLaunchWake(transcript);
        if (this.bridge != null) {
            PluginHandle handle = this.bridge.getPlugin("DoveWake");
            if (handle != null && handle.getInstance() instanceof DoveWakePlugin) {
                ((DoveWakePlugin) handle.getInstance()).emitWakeEvent(
                    transcript != null ? transcript : "dove"
                );
            }
        }
    }
}
