# 实验：通知记录（一次性原型，不是正式代码）

要回答的问题：TNG、Maybank 的进出账通知，手机上的 App 能不能稳定读到，会不会漏？

- 只读通知，存在手机里；没有网络权限，不改记账 App 的账本。
- 认不出的 TNG、Maybank 通知也保留原文，用来补规则。
- 同时记下监听「接上」和「断开」的时间，用来判断是不是被手机省电关掉。
- `./build.sh` 编译。测试要用 JDK 8，并把 android-all-8.1.0-robolectric-4611349.jar 放在 ~/apk/deps/：`mvn -f test/pom.xml test`。工具来自 Ubuntu（aapt、apksigner、zipalign、dalvik-exchange）和 Maven Central。
- 签名密钥不在仓库里，要用同一把才能覆盖更新：`KEYSTORE=路径 KEYPASS=密码 ./build.sh`

结论：等试用结果。
