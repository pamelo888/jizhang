package my.jizhang.notify;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private TextView status;
    private TextView list;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad, pad, pad);
        box.setFitsSystemWindows(true);

        status = text(box, 20);
        button(box, "1. 打开「通知使用权」", new View.OnClickListener() {
            @Override public void onClick(View v) {
                startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
            }
        });
        button(box, "2. 打开这个 App 的「应用信息」", new View.OnClickListener() {
            @Override public void onClick(View v) {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null)));
            }
        });
        button(box, "3. 分享记录", new View.OnClickListener() {
            @Override public void onClick(View v) {
                startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_TEXT, report()), "分享记录"));
            }
        });
        button(box, "刷新", new View.OnClickListener() {
            @Override public void onClick(View v) { show(); }
        });
        list = text(box, 16);
        list.setTextIsSelectable(true);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(box);
        setContentView(scroll);
    }

    @Override protected void onResume() {
        super.onResume();
        if (allowed() && !Listener.connected) {
            NotificationListenerService.requestRebind(new ComponentName(this, Listener.class));
        }
        show();
    }

    private void show() {
        status.setText(!allowed() ? "✗ 还没允许读取通知，请按 1"
                : Listener.connected ? "✓ 正在记录 TNG 和 Maybank 的通知"
                : "… 已允许，正在接上，请过几秒按「刷新」");
        list.setText(report());
    }

    private boolean allowed() {
        String on = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        if (on == null) return false;
        for (String name : on.split(":")) {
            if (new ComponentName(this, Listener.class).equals(ComponentName.unflattenFromString(name))) return true;
        }
        return false;
    }

    private String report() {
        List<JSONObject> rows = Log.read(this);
        Collections.reverse(rows);
        SimpleDateFormat time = new SimpleDateFormat("MM-dd HH:mm:ss", Locale.US);
        time.setTimeZone(TimeZone.getTimeZone("Asia/Kuala_Lumpur"));
        StringBuilder out = new StringBuilder();
        int count = 0;
        for (JSONObject r : rows) {
            String saved = time.format(new Date(r.optLong("saved")));
            if (r.has("event")) {
                out.append("—— ").append(saved).append(" 监听").append(r.optString("event")).append(" ——\n\n");
                continue;
            }
            count++;
            String pkg = r.optString("pkg");
            out.append(Parser.describe(pkg, r.optString("title"), r.optString("text"))).append('\n')
                    .append(pkg.contains("tngdigital") ? "TNG" : "Maybank")
                    .append(" 通知时间 ").append(time.format(new Date(r.optLong("posted"))))
                    .append("，存下时间 ").append(saved).append('\n')
                    .append(r.optString("title")).append('\n').append(r.optString("text")).append("\n\n");
        }
        return "共 " + count + " 条通知，最新的在上面\n\n" + out;
    }

    private TextView text(LinearLayout box, int size) {
        TextView v = new TextView(this);
        v.setTextSize(size);
        v.setPadding(0, 16, 0, 16);
        box.addView(v);
        return v;
    }

    private void button(LinearLayout box, String label, View.OnClickListener action) {
        Button b = new Button(this);
        b.setText(label);
        b.setOnClickListener(action);
        box.addView(b);
    }
}
