package com.mirodove.dove;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;

/**
 * Knows which app is in front, so Dove can be in the right place at the right
 * time — and so it can shut up when you are somewhere it should not talk.
 *
 * Scope is the whole point here. This service reports the PACKAGE NAME of the
 * foreground app and a coarse window title. It does not read text from
 * screens, does not inspect node trees, does not take screenshots, and does not
 * send anything off the device. That is enough for "you've been in Instagram
 * for forty minutes" and "you just opened your bank", and nothing more.
 *
 * Android forbids an app from reading the foreground package without either
 * accessibility or the QUERY_ALL_PACKAGES dance, so this is the honest route.
 */
public class DoveAccessibility extends AccessibilityService {

    /** Packages Dove never comments on, even if it could. */
    private static final String[] HUSHED = {
            "com.android.systemui",              // notification shade itself
            "com.android.settings",
            "com.mirodove.dove",
    };

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null) return;
        int type = event.getEventType();
        if (type != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                && type != AccessibilityEvent.TYPE_WINDOWS_CHANGED) {
            return;
        }
        CharSequence pkg = event.getPackageName();
        if (pkg == null) return;

        String p = pkg.toString();
        for (String h : HUSHED) {
            if (h.equals(p)) return;
        }

        DoveContext.get(this).setForeground(p);

        if (DoveOverlay.isShowing()) {
            DoveOverlay.get(this).updateContext(DoveContext.get(this).snapshotJson());
        }
    }

    @Override
    public void onInterrupt() {
        // nothing to interrupt; we only observe window changes
    }
}
