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

public class UpdateModule extends ReactContextBaseJavaModule {
  private final ReactApplicationContext context;
  UpdateModule(ReactApplicationContext context) { super(context); this.context = context; }
  @Override public String getName() { return "ChronoflowUpdater"; }
  @ReactMethod public void start(String url, String hash, double size, Promise promise) {
    try {
      Uri uri = Uri.parse(url);
      if (!"https".equals(uri.getScheme()) || !"chronocloud.top".equals(uri.getHost()) || !uri.getPath().startsWith("/downloads/") || !hash.matches("[0-9a-fA-F]{64}") || size <= 0 || size > 500_000_000) throw new IllegalArgumentException("无效的更新信息");
      Intent intent = new Intent(context, UpdateService.class).setAction(UpdateService.START).putExtra("url", url).putExtra("hash", hash.toLowerCase()).putExtra("size", (long) size);
      ContextCompat.startForegroundService(context, intent); promise.resolve(null);
    } catch (Exception e) { promise.reject("START_FAILED", e.getMessage(), e); }
  }
  @ReactMethod public void pause(Promise promise) { UpdateService.requestPause(context); promise.resolve(null); }
  @ReactMethod public void status(Promise promise) {
    android.content.SharedPreferences p = context.getSharedPreferences("chronoflow_update", 0);
    WritableMap result = Arguments.createMap();
    String state = p.getString("state", "idle");
    if ("downloading".equals(state) && !UpdateService.running) state = "paused";
    result.putString("state", state); result.putDouble("downloaded", new File(context.getFilesDir(), "updates/update.part").length());
    result.putDouble("total", p.getLong("size", 0)); result.putString("url", p.getString("url", "")); result.putString("hash", p.getString("hash", "")); result.putString("error", p.getString("error", ""));
    promise.resolve(result);
  }
  @ReactMethod public void install(Promise promise) {
    try {
      File file = new File(context.getFilesDir(), "updates/update.apk");
      String expected = context.getSharedPreferences("chronoflow_update", 0).getString("hash", "");
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      try (FileInputStream in = new FileInputStream(file)) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) != -1) md.update(b, 0, n); }
      StringBuilder digest = new StringBuilder(); for (byte b : md.digest()) digest.append(String.format("%02x", b & 255));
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
