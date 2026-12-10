package com.mirodove.dove;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import java.util.ArrayList;
import java.util.Locale;

/**
 * Foreground microphone service that keeps Dove responsive in the background
 * and listens for the "Dove" wake word to open the floating Dove bubble.
 */
public class DoveBackgroundService extends Service {
    public static final String CHANNEL_ID = "dove_wake_service";
    public static final int NOTIFICATION_ID = 7042;
    public static final String ACTION_WAKE_DETECTED = "com.mirodove.dove.WAKE_DETECTED";
    public static final String EXTRA_OPEN_DOVE_BUBBLE = "openDoveBubble";
    public static final String EXTRA_TRANSCRIPT = "transcript";

    public static volatile boolean isRunning = false;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer speechRecognizer;
    private PowerManager.WakeLock wakeLock;
    private boolean stopped = false;

    @Override
    public void onCreate() {
        super.onCreate();
        isRunning = true;
        createNotificationChannel();

        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Dove::WakeWordLock");
            wakeLock.acquire(60 * 60 * 1000L);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        stopped = false;
        isRunning = true;
        Notification notification = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (RuntimeException e) {
            isRunning = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        mainHandler.post(this::startListeningLoop);
        return START_STICKY;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Dove Background Wake-Word",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Allows Dove to listen in the background when you say 'Dove'.");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra(EXTRA_OPEN_DOVE_BUBBLE, true);

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, openIntent, pendingFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Dove is ready in the background")
            .setContentText("Say \"Dove\" anytime to open the assistant bubble")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setContentIntent(pendingIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private void startListeningLoop() {
        if (stopped || !SpeechRecognizer.isRecognitionAvailable(this)) return;
        destroyRecognizer();

        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
        speechRecognizer.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {}

            @Override
            public void onBeginningOfSpeech() {}

            @Override
            public void onRmsChanged(float rmsdB) {}

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {}

            @Override
            public void onError(int error) {
                if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                    stopped = true;
                    isRunning = false;
                    stopSelf();
                    return;
                }
                long delay = 900;
                if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) {
                    delay = 1600;
                } else if (error == SpeechRecognizer.ERROR_AUDIO
                    || error == SpeechRecognizer.ERROR_NETWORK
                    || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT
                    || error == SpeechRecognizer.ERROR_SERVER) {
                    delay = 3000;
                }
                scheduleRestart(delay);
            }

            @Override
            public void onResults(Bundle results) {
                inspectBundle(results, true);
                scheduleRestart(300);
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                inspectBundle(partialResults, false);
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        });

        Intent recognizerIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        recognizerIntent.putExtra(
            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
        );
        recognizerIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault());
        recognizerIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        recognizerIntent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        try {
            speechRecognizer.startListening(recognizerIntent);
        } catch (Exception ignored) {
            scheduleRestart(1500);
        }
    }

    private void inspectBundle(Bundle bundle, boolean isFinal) {
        if (bundle == null) return;
        ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null) return;
        for (String match : matches) {
            if (match == null) continue;
            String normalized = match.toLowerCase(Locale.US).trim();
            if (normalized.matches(".*\\b(dove|hey dove|ok dove|open dove)\\b.*")) {
                triggerWakeWord(match);
                return;
            }
        }
    }

    private long lastTriggerMs = 0L;

    private void triggerWakeWord(String transcript) {
        long now = System.currentTimeMillis();
        if (now - lastTriggerMs < 2500L) return;
        lastTriggerMs = now;

        // Notify in-app JS listener if running
        Intent broadcast = new Intent(ACTION_WAKE_DETECTED);
        broadcast.setPackage(getPackageName());
        broadcast.putExtra(EXTRA_TRANSCRIPT, transcript);
        sendBroadcast(broadcast);

        // The whole point: Dove answers ON TOP of whatever the user is already
        // doing. We used to startActivity() here, which yanked people out of
        // Chrome into the app just to hear one sentence. If the overlay
        // permission is granted, stay in the current app and float.
        if (DoveOverlay.canDraw(this)) {
            DoveOverlay overlay = DoveOverlay.get(this);
            overlay.show();
            overlay.ping();
            return;
        }

        // No overlay permission yet: fall back to the old behaviour so the
        // wake word is never silently dead. MainActivity asks for the grant.
        try {
            Intent launch = new Intent(this, MainActivity.class);
            launch.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            );
            launch.putExtra(EXTRA_OPEN_DOVE_BUBBLE, true);
            launch.putExtra(EXTRA_TRANSCRIPT, transcript);
            startActivity(launch);
        } catch (Exception ignored) {
            // Android 10+ may restrict background activity launch if overlay permission is off.
        }
    }

    private void scheduleRestart(long delayMs) {
        if (stopped) return;
        mainHandler.removeCallbacksAndMessages(null);
        mainHandler.postDelayed(this::startListeningLoop, delayMs);
    }

    private void destroyRecognizer() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
                speechRecognizer.destroy();
            } catch (Exception ignored) {
            }
            speechRecognizer = null;
        }
    }

    @Override
    public void onDestroy() {
        stopped = true;
        isRunning = false;
        mainHandler.removeCallbacksAndMessages(null);
        destroyRecognizer();
        // The overlay is owned by this service: it must not outlive it.
        if (DoveOverlay.isShowing()) DoveOverlay.get(this).hide();
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
