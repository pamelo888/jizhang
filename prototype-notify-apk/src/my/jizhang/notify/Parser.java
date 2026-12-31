package my.jizhang.notify;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class Parser {
    private static final Pattern AMOUNT = Pattern.compile("RM\\s*([\\d,]*\\d\\.\\d{2})(?!\\d)");

    /** 只认真的见过样本的三种 TNG 通知，其他有金额的标成待确认，不猜方向。 */
    static String describe(String pkg, String title, String text) {
        Matcher m = AMOUNT.matcher(title + "\n" + text);
        if (!m.find()) return "没有金额，应该不是账";
        String amount = "RM " + m.group(1);
        if (pkg.contains("tngdigital")) {
            if (text.contains("您已支付了") || text.contains("您已经支付了")) return "支出 " + amount;
            if (text.contains("已成功汇款到")) return "汇款出去 " + amount;
        }
        return "有金额 " + amount + "，还认不出是进还是出";
    }

    static boolean watched(String pkg) {
        return pkg.contains("tngdigital") || pkg.contains("maybank");
    }
}
