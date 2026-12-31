package my.jizhang.notify;

import static org.junit.Assert.*;

import android.app.Notification;
import android.content.Context;
import android.os.Process;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import android.view.View;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 27, manifest = Config.NONE)
public class ListenerTest {
    static final String TNG = "my.com.tngdigital.ewallet";
    final Context app = RuntimeEnvironment.application;

    StatusBarNotification posted(String pkg, int id, long time, String title, String text) {
        Notification n = new Notification.Builder(app, "c").setContentTitle(title).setContentText(text).build();
        return new StatusBarNotification(pkg, pkg, id, null, 1, 1, 0, n, Process.myUserHandle(), time);
    }

    List<JSONObject> rows() {
        List<JSONObject> out = new ArrayList<>();
        for (JSONObject r : Log.read(app)) if (!r.has("event")) out.add(r);
        return out;
    }

    @Test public void readsTheKnownFormats() {
        assertEquals("汇款出去 RM 22.00", Parser.describe(TNG, "汇款成功", "RM 22.00已成功汇款到 TAN AH KAU。"));
        assertEquals("支出 RM 5.29", Parser.describe(TNG, "付款", "您已支付了RM5.29给KEDAI CONTOH SDN BHD。"));
        assertEquals("支出 RM 18.00", Parser.describe(TNG, "DuitNow付款", "您已经支付了 RM18.00 至 KEDAI CONTOH。"));
        assertEquals("支出 RM 1,234.50", Parser.describe(TNG, "付款", "您已支付了RM1,234.50给KEDAI。"));
        assertEquals("没有金额，应该不是账", Parser.describe(TNG, "You've just earned 5 points!", "You've received 5 points from your transaction!"));
        assertTrue(Parser.describe(TNG, "Reload", "RM50.00 reloaded").contains("还认不出"));
        assertTrue(Parser.describe("com.maybank2u.life", "付款", "您已支付了RM5.29给X").contains("还认不出"));
    }

    @Test public void savesOnceAndIgnoresOtherApps() {
        Listener s = Robolectric.setupService(Listener.class);
        s.onNotificationPosted(posted(TNG, 1, 1000, "付款", "您已支付了RM5.29给KEDAI。"));
        s.onNotificationPosted(posted(TNG, 1, 1000, "付款", "您已支付了RM5.29给KEDAI。"));
        s.onNotificationPosted(posted(TNG, 1, 9000, "付款", "您已支付了RM5.29给KEDAI。"));
        s.onNotificationPosted(posted("com.maybank2u.life", 2, 1000, "x", "RM1.00"));
        s.onNotificationPosted(posted("com.whatsapp", 3, 1000, "朋友", "还你 RM5.00"));
        assertEquals(3, rows().size());
    }

    @Test public void aHalfWrittenLineLosesOnlyItself() throws Exception {
        Log.notification(app, "a", TNG, 1, "一", "x");
        try (FileOutputStream f = new FileOutputStream(new File(app.getFilesDir(), Log.FILE), true)) {
            f.write("{\"id\":\"b\",\"ti".getBytes());
        }
        Log.notification(app, "c", TNG, 2, "二", "y");
        assertEquals(2, rows().size());
    }

    @Test public void screenShowsStatusAndRecords() {
        Listener.connected = false;
        assertTrue(screen().contains("还没允许"));
        Settings.Secure.putString(app.getContentResolver(), "enabled_notification_listeners",
                "a.b/a.b.C:" + app.getPackageName() + "/my.jizhang.notify.Listener");
        Listener.connected = true;
        Log.event(app, "接上了");
        Log.notification(app, "a", TNG, 0, "付款", "您已支付了RM5.29给KEDAI。");
        String s = screen();
        assertTrue(s, s.contains("✓ 正在记录") && s.contains("共 1 条") && s.contains("支出 RM 5.29")
                && s.contains("01-01 07:30:00") && s.contains("监听接上了"));
    }

    String screen() {
        MainActivity a = Robolectric.setupActivity(MainActivity.class);
        StringBuilder out = new StringBuilder();
        collect(a.getWindow().getDecorView(), out);
        return out.toString();
    }

    static void collect(View v, StringBuilder out) {
        if (v instanceof TextView) out.append(((TextView) v).getText()).append('\n');
        if (v instanceof android.view.ViewGroup) {
            android.view.ViewGroup g = (android.view.ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) collect(g.getChildAt(i), out);
        }
    }
}
