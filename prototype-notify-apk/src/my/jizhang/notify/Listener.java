package my.jizhang.notify;

import android.app.Notification;
import android.content.ComponentName;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

public class Listener extends NotificationListenerService {
    static volatile boolean connected;

    @Override public void onListenerConnected() {
        connected = true;
        Log.event(this, "接上了");
        StatusBarNotification[] active = getActiveNotifications();
        if (active != null) for (StatusBarNotification n : active) save(n);
    }

    @Override public void onListenerDisconnected() {
        connected = false;
        Log.event(this, "断开了");
        requestRebind(new ComponentName(this, Listener.class));
    }

    @Override public void onNotificationPosted(StatusBarNotification n) {
        save(n);
    }

    private void save(StatusBarNotification n) {
        if (!Parser.watched(n.getPackageName())) return;
        Bundle extras = n.getNotification().extras;
        String title = string(extras, Notification.EXTRA_TITLE);
        String text = string(extras, Notification.EXTRA_BIG_TEXT);
        if (text.isEmpty()) text = string(extras, Notification.EXTRA_TEXT);
        if (title.isEmpty() && text.isEmpty()) return;
        Log.notification(this, n.getKey(), n.getPackageName(), n.getPostTime(), title, text);
    }

    private static String string(Bundle extras, String key) {
        CharSequence s = extras.getCharSequence(key);
        return s == null ? "" : s.toString();
    }
}
