package com.chronocloud.chronoflow.update;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.facebook.react.bridge.*;
import java.io.File;
import java.security.MessageDigest;
import java.io.FileInputStream;
import java.util.Locale;

public class UpdateModule extends ReactContextBaseJavaModule {
  private final ReactApplicationContext context;
  UpdateModule(ReactApplicationContext context) { super(context); this.context = context; }
  @Override public String getName() { return "ChronoflowUpdater"; }

  @ReactMethod public void start(String url, String hash, double size, Promise promise) {
    try {
      Uri uri = Uri.parse(url);
      if (!"https".equals(uri.getScheme()) || !"chronocloud.top".equals(uri.getHost()) || !uri.getPath().startsWith("/downloads/") || !hash.matches("[0-9a-fA-F]{64}") || size <= 0 || size > 500_000_000) throw new IllegalArgumentException("无效的更新信息");
      Intent intent = new Intent(context, UpdateService.class).setAction(UpdateService.START).putExtra("url", url).putExtra("hash", hash.toLowerCase(Locale.ROOT)).putExtra("size", (long) size);
      ContextCompat.startForegroundService(context, intent); promise.resolve(null);
    } catch (Exception e) { promise.reject("START_FAILED", e.getMessage(), e); }
  }

  @ReactMethod public void startDelta(String url, String hash, double size, String deltaUrl, String deltaHash,
                                      double deltaSize, String baseHash, Promise promise) {
    try {
      Uri uri = Uri.parse(url), delta = Uri.parse(deltaUrl);
      if (!validDownload(uri, ".apk") || !validDownload(delta, ".cfdelta") ||
          !hash.matches("[0-9a-f]{64}") || !deltaHash.matches("[0-9a-f]{64}") ||
          !baseHash.matches("[0-9a-f]{64}") || size <= 0 || size > 500_000_000 ||
          deltaSize <= 0 || deltaSize >= size) throw new IllegalArgumentException("无效的更新信息");
      Intent intent = new Intent(context, UpdateService.class).setAction(UpdateService.START)
          .putExtra("url", url).putExtra("hash", hash).putExtra("size", (long)size)
          .putExtra("deltaUrl", deltaUrl).putExtra("deltaHash", deltaHash)
          .putExtra("deltaSize", (long)deltaSize).putExtra("baseHash", baseHash);
      ContextCompat.startForegroundService(context, intent); promise.resolve(null);
    } catch (Exception e) { promise.reject("START_FAILED", e.getMessage(), e); }
  }

  /** 桥接本机已安装 APK 的 SHA-256，供 JS 在下载前判定差量包是否命中。 */
  @ReactMethod public void installedApkSha256(Promise promise) {
    try {
      promise.resolve(DeltaPatch.digest(new File(context.getApplicationInfo().sourceDir)));
    } catch (Exception e) { promise.reject("APK_DIGEST_FAILED", e.getMessage(), e); }
  }

  private static boolean validDownload(Uri uri, String suffix) {
    return "https".equals(uri.getScheme()) && "chronocloud.top".equals(uri.getHost()) &&
        uri.getPort() == -1 && uri.getUserInfo() == null && uri.getQuery() == null && uri.getFragment() == null &&
        uri.getPath() != null && uri.getPath().startsWith("/downloads/") && uri.getPath().endsWith(suffix);
  }

  @ReactMethod public void pause(Promise promise) { UpdateService.requestPause(context); promise.resolve(null); }

  @ReactMethod public void status(Promise promise) {
    android.content.SharedPreferences p = context.getSharedPreferences("chronoflow_update", 0);
    WritableMap result = Arguments.createMap();
    String state = p.getString("state", "idle");
    if ("downloading".equals(state) && !UpdateService.running) state = "paused";
    result.putString("state", state);
    boolean delta = p.getBoolean("delta", false);
    result.putDouble("downloaded", new File(context.getFilesDir(), delta ? "updates/update.delta" : "updates/update.part").length());
    result.putDouble("transferTotal", p.getLong("transfer_size", p.getLong("size", 0)));
    result.putDouble("total", p.getLong("size", 0));
    result.putString("url", p.getString("url", ""));
    result.putString("hash", p.getString("hash", ""));
    result.putString("error", p.getString("error", ""));
    promise.resolve(result);
  }

  /**
   * 安装已下载的安装包。
   *
   * 第 51 项：JS 侧会把"当前要安装的版本"的哈希与大小传进来，原生必须同时满足：
   *  1) 与本地记录的下载元数据一致（不是别的版本留下的包）；
   *  2) 文件实际大小一致；
   *  3) 文件实际 SHA-256 与期望哈希一致。
   * 只校验旧的本地哈希不足以阻止"旧包配新版本号"。
   */
  @ReactMethod public void install(String expectedHash, double expectedSize, Promise promise) {
    try {
      String expected = expectedHash == null ? "" : expectedHash.toLowerCase(Locale.ROOT);
      long size = (long) expectedSize;
      if (!expected.matches("[0-9a-f]{64}") || size <= 0) throw new IllegalArgumentException("无效的安装信息");
      android.content.SharedPreferences p = context.getSharedPreferences("chronoflow_update", 0);
      String stored = p.getString("hash", "");
      if (!expected.equals(stored)) throw new IllegalStateException("安装包与当前版本不一致，请重新下载");
      if (p.getLong("size", 0) != size) throw new IllegalStateException("安装包大小与当前版本不一致，请重新下载");
      File file = new File(context.getFilesDir(), "updates/update.apk");
      if (!file.isFile() || file.length() != size) throw new IllegalStateException("安装包不完整，请重新下载");
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      try (FileInputStream in = new FileInputStream(file)) {
        byte[] b = new byte[65536]; int n;
        while ((n = in.read(b)) != -1) md.update(b, 0, n);
      }
      StringBuilder digest = new StringBuilder();
      for (byte b : md.digest()) digest.append(String.format(Locale.ROOT, "%02x", b & 255));
      if (!digest.toString().equals(expected)) throw new IllegalStateException("安装包校验失败，请重新下载");
      if (Build.VERSION.SDK_INT >= 26 && !context.getPackageManager().canRequestPackageInstalls()) {
        Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(settings); promise.resolve("permission"); return;
      }
      Uri content = FileProvider.getUriForFile(context, context.getPackageName() + ".updater.fileprovider", file);
      Intent install = new Intent(Intent.ACTION_VIEW).setDataAndType(content, "application/vnd.android.package-archive").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
      context.startActivity(install); promise.resolve("opened");
    } catch (Exception e) { promise.reject("INSTALL_FAILED", e.getMessage(), e); }
  }
}
