package com.mirodove.dove;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Dove's ears on the phone.
 *
 * A NotificationListenerService is the only legitimate way an Android app can
 * see that something arrived while you were in another app. It needs the user
 * to grant it explicitly in Settings, which is the correct trade: Dove is
 * useless without it and creepy with it, so the grant is the consent screen.
 *
 * We deliberately DO NOT read notification actions, reply text, or history.
 * Title + text + app name, nothing else, and DoveContext drops them within
 * minutes.
 */
public class DoveNotificationListener extends NotificationListenerService {

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        try {
            // Do not replay the backlog — a companion that greets you with
            // notifications from an hour ago is immediately wrong.
            cancelAllNotifications();
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        Bundle ex = sbn.getNotification() != null ? sbn.getNotification().extras : null;
        CharSequence title = ex != null ? ex.getCharSequence(Notification.EXTRA_TITLE) : null;
        CharSequence text = ex != null ? ex.getCharSequence(Notification.EXTRA_TEXT) : null;

        DoveContext ctx = DoveContext.get(this);
        ctx.onNotification(sbn, title, text);

        // If the overlay is up, let the character decide whether to react.
        if (DoveOverlay.isShowing()) {
            DoveOverlay.get(this).reactTo(ctx.snapshotJson());
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        // Removal is not a thing worth reacting to.
    }
}
