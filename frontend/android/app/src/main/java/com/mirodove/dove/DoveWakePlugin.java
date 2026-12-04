package com.mirodove.dove;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.List;

/**
 * Native bridge exposing storage, microphone, background service, and "Dove" wake-word events
 * to the web UI.
 */
@CapacitorPlugin(
    name = "DoveWake",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone"),
        @Permission(
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            },
            alias = "location"
        ),
        @Permission(
            strings = {
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_AUDIO,
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            },
            alias = "storage"
        ),
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
    }
)
public class DoveWakePlugin extends Plugin {
    private static volatile boolean pendingBubbleLaunch = false;
    private static volatile String pendingTranscript = "";

    private BroadcastReceiver wakeReceiver;

    public static void markLaunchWake(String transcript) {
        pendingBubbleLaunch = true;
        pendingTranscript = transcript != null ? transcript : "dove";
    }

    @Override
    public void load() {
        wakeReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String transcript = intent.getStringExtra(DoveBackgroundService.EXTRA_TRANSCRIPT);
                emitWakeEvent(transcript != null ? transcript : "dove");
            }
        };
        IntentFilter filter = new IntentFilter(DoveBackgroundService.ACTION_WAKE_DETECTED);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getContext().registerReceiver(wakeReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                getContext().registerReceiver(wakeReceiver, filter);
            }
        } catch (Exception ignored) {
            // Do not crash plugin startup if receiver registration fails
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (wakeReceiver != null) {
            try {
                getContext().unregisterReceiver(wakeReceiver);
            } catch (Exception ignored) {
            }
            wakeReceiver = null;
        }
        super.handleOnDestroy();
    }

    public void emitWakeEvent(String transcript) {
        JSObject payload = new JSObject();
        payload.put("transcript", transcript);
        payload.put("timestamp", System.currentTimeMillis());
        notifyListeners("doveWakeDetected", payload, true);
    }

    private String checkMicState() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED
            ? "granted"
            : "prompt";
    }

    private String checkStorageState() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            boolean images =
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_MEDIA_IMAGES)
                    == PackageManager.PERMISSION_GRANTED;
            boolean audio =
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_MEDIA_AUDIO)
                    == PackageManager.PERMISSION_GRANTED;
            return (images || audio) ? "granted" : "prompt";
        }
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_EXTERNAL_STORAGE)
            == PackageManager.PERMISSION_GRANTED
            ? "granted"
            : "prompt";
    }

    private String checkNotificationState() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
                ? "granted"
                : "prompt";
        }
        return "granted";
    }

    private String checkLocationState() {
        Context ctx = getContext();
        boolean fine =
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean coarse =
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        return (fine || coarse) ? "granted" : "prompt";
    }

    private boolean isOverlayGranted() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return Settings.canDrawOverlays(getContext());
        }
        return true;
    }

    private boolean isBatteryUnrestricted() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            return pm == null || pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        return true;
    }

    private JSObject buildStatusObject() {
        JSObject res = new JSObject();
        res.put("microphone", checkMicState());
        res.put("storage", checkStorageState());
        res.put("location", checkLocationState());
        res.put("notifications", checkNotificationState());
        res.put("overlay", isOverlayGranted() ? "granted" : "prompt");
        res.put("batteryUnrestricted", isBatteryUnrestricted());
        res.put("serviceRunning", DoveBackgroundService.isRunning);
        return res;
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        call.resolve(buildStatusObject());
    }

    @PluginMethod
    public void requestAllPermissions(PluginCall call) {
        List<String> aliases = new ArrayList<>();
        if (!"granted".equals(checkMicState())) aliases.add("microphone");
        if (!"granted".equals(checkStorageState())) aliases.add("storage");
        if (!"granted".equals(checkLocationState())) aliases.add("location");
        if (!"granted".equals(checkNotificationState())) aliases.add("notifications");

        if (aliases.isEmpty()) {
            call.resolve(buildStatusObject());
            return;
        }
        requestPermissionForAliases(
            aliases.toArray(new String[0]),
            call,
            "onAllPermissionsResult"
        );
    }

    @PermissionCallback
    private void onAllPermissionsResult(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            // Keep status updated
        }
        call.resolve(buildStatusObject());
    }

    @PluginMethod
    public void startBackgroundWakeWord(PluginCall call) {
        if (!"granted".equals(checkMicState())) {
            call.reject("Microphone permission is required before starting background wake-word.");
            return;
        }
        Intent serviceIntent = new Intent(getContext(), DoveBackgroundService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(serviceIntent);
        } else {
            getContext().startService(serviceIntent);
        }
        JSObject res = buildStatusObject();
        res.put("serviceRunning", true);
        call.resolve(res);
    }

    @PluginMethod
    public void stopBackgroundWakeWord(PluginCall call) {
        Intent serviceIntent = new Intent(getContext(), DoveBackgroundService.class);
        getContext().stopService(serviceIntent);
        JSObject res = buildStatusObject();
        res.put("serviceRunning", false);
        call.resolve(res);
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(
                Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void checkLaunchWakeIntent(PluginCall call) {
        JSObject res = new JSObject();
        res.put("shouldOpenBubble", pendingBubbleLaunch);
        res.put("transcript", pendingTranscript);
        pendingBubbleLaunch = false;
        pendingTranscript = "";
        call.resolve(res);
    }
}
