package my.jizhang.notify;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/** 每行一条 JSON，只往后加，不删。 */
final class Log {
    static final String FILE = "notifications.jsonl";

    static synchronized List<JSONObject> read(Context c) {
        List<JSONObject> rows = new ArrayList<JSONObject>();
        File f = new File(c.getFilesDir(), FILE);
        if (!f.exists()) return rows;
        try {
            for (String line : new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8).split("\n")) {
                try {
                    rows.add(new JSONObject(line));
                } catch (JSONException e) {
                    // 写到一半被关掉的那行读不了，跳过它，保住其他行
                }
            }
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
        return rows;
    }

    static void event(Context c, String name) {
        try {
            append(c, new JSONObject().put("event", name).put("saved", System.currentTimeMillis()));
        } catch (JSONException e) {
            throw new RuntimeException(e);
        }
    }

    /** 重新接上时会再读一次还在通知栏的通知，同一条不重复存。 */
    static synchronized void notification(Context c, String id, String pkg, long posted, String title, String text) {
        for (JSONObject r : read(c)) {
            if (id.equals(r.optString("id")) && posted == r.optLong("posted")
                    && title.equals(r.optString("title")) && text.equals(r.optString("text"))) return;
        }
        try {
            append(c, new JSONObject().put("id", id).put("pkg", pkg).put("posted", posted)
                    .put("saved", System.currentTimeMillis()).put("title", title).put("text", text));
        } catch (JSONException e) {
            throw new RuntimeException(e);
        }
    }

    private static synchronized void append(Context c, JSONObject row) {
        // 先换行：上一行若没写完，不会连累这一行
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), FILE), true)) {
            out.write(("\n" + row + "\n").getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }
}
