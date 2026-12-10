package com.mirodove.dove;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.service.notification.StatusBarNotification;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;

/**
 * What Dove is allowed to know about the phone right now.
 *
 * Kept deliberately small and in-memory. It is a *context* object, not a log:
 * anything older than a few minutes is gone, because a companion that
 * remembers everything you were doing today is surveillance, not company.
 *
 * Everything here arrives from Android itself — the notification listener and
 * the app watcher. Nothing is scraped from screen pixels.
 */
public final class DoveContext {

    private static final int MAX_NOTES = 12;
    private static DoveContext I;

    public static DoveContext get(Context ctx) {
        if (I == null) I = new DoveContext(ctx.getApplicationContext());
        return I;
    }

    /** One notification, reduced to what a companion would actually notice. */
    public static final class Note {
        public final String pkg;          // com.whatsapp
        public final String app;          // WhatsApp
        public final String title;        // "Mum"
        public final String text;         // "Did you eat?"
        public final long at;             // wall clock
        public final boolean ongoing;     // music player, timer, etc.
        public boolean spoken;            // already reacted to

        Note(String pkg, String app, String title, String text, long at, boolean ongoing) {
            this.pkg = pkg; this.app = app; this.title = title;
            this.text = text; this.at = at; this.ongoing = ongoing;
        }
    }

    private final Context ctx;
    private final Deque<Note> notes = new ArrayDeque<>();

    private String foregroundPkg = "";
    private long foregroundSince = 0L;
    private long lastUnlock = 0L;
    private long lastInteraction = 0L;
    private int shushed = 0;

    private DoveContext(Context c) { this.ctx = c; }

    // ------------------------------------------------------------- foreground

    public void setForeground(String pkg) {
        if (pkg == null || pkg.equals(foregroundPkg)) return;
        foregroundPkg = pkg;
        foregroundSince = System.currentTimeMillis();
    }

    public String foreground() { return foregroundPkg; }

    /** Seconds in the current app. Long dwell is Dove's cue to pipe up. */
    public long secondsInApp() {
        if (foregroundSince == 0) return 0;
        return (System.currentTimeMillis() - foregroundSince) / 1000L;
    }

    /** Is the phone actually unlocked and in someone's hand? */
    public boolean isUnlocked() {
        KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && !km.isKeyguardLocked();
    }

    public void markUnlock() { lastUnlock = System.currentTimeMillis(); }

    public void markInteraction() { lastInteraction = System.currentTimeMillis(); }

    public long msSinceInteraction() {
        return System.currentTimeMillis() - Math.max(lastInteraction, lastUnlock);
    }

    public void shush() { shushed++; }

    public int shushedCount() { return shushed; }

    // ---------------------------------------------------------- notifications

    public void onNotification(StatusBarNotification sbn, CharSequence title, CharSequence text) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        // Do not react to our own notifications.
        if (pkg.equals(ctx.getPackageName())) return;

        boolean ongoing = (sbn.getNotification().flags
                & android.app.Notification.FLAG_ONGOING_EVENT) != 0;

        Note n = new Note(pkg, appLabel(pkg),
                title == null ? "" : title.toString().trim(),
                text == null ? "" : text.toString().trim(),
                System.currentTimeMillis(), ongoing);

        synchronized (notes) {
            notes.addFirst(n);
            while (notes.size() > MAX_NOTES) notes.removeLast();
        }
    }

    public void onNotificationRemoved(StatusBarNotification sbn) {
        // nothing: removal is not a signal a companion should chase
    }

    public List<Note> unspoken(long withinMs) {
        long cut = System.currentTimeMillis() - withinMs;
        List<Note> out = new ArrayList<>();
        synchronized (notes) {
            for (Note n : notes) {
                if (!n.spoken && n.at >= cut && !n.ongoing) out.add(n);
            }
        }
        return out;
    }

    public void markSpoken(Note n) { if (n != null) n.spoken = true; }

    public List<Note> recent(int n) {
        List<Note> out = new ArrayList<>();
        synchronized (notes) {
            for (Note x : notes) {
                out.add(x);
                if (out.size() >= n) break;
            }
        }
        return out;
    }

    /** Human name for a package, falling back to the package's last segment. */
    public String appLabel(String pkg) {
        try {
            android.content.pm.PackageManager pm = ctx.getPackageManager();
            android.content.pm.ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            return pm.getApplicationLabel(ai).toString();
        } catch (Exception e) {
            int dot = pkg.lastIndexOf('.');
            String s = dot >= 0 ? pkg.substring(dot + 1) : pkg;
            return s.substring(0, 1).toUpperCase(Locale.ROOT) + s.substring(1);
        }
    }

    /** Compact snapshot for the character page, so the JS can pick a mood. */
    public String snapshotJson() {
        StringBuilder b = new StringBuilder("{");
        b.append("\"app\":\"").append(esc(foregroundPkg)).append("\",");
        b.append("\"appName\":\"").append(esc(appLabel(foregroundPkg))).append("\",");
        b.append("\"seconds\":").append(secondsInApp()).append(",");
        b.append("\"quiet\":").append(msSinceInteraction() / 1000L).append(",");
        b.append("\"shushed\":").append(shushed).append(",");
        b.append("\"unlocked\":").append(isUnlocked()).append(",");
        b.append("\"notes\":[");
        List<Note> r = recent(4);
        for (int i = 0; i < r.size(); i++) {
            Note n = r.get(i);
            if (i > 0) b.append(',');
            b.append("{\"app\":\"").append(esc(n.app))
             .append("\",\"title\":\"").append(esc(n.title))
             .append("\",\"text\":\"").append(esc(n.text)).append("\"}");
        }
        return b.append("]}").toString();
    }

    private static String esc(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ");
    }
}
