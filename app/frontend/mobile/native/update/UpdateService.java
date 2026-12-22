package com.chronocloud.chronoflow.update;

import android.app.*;
import android.content.*;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;
import android.net.Uri;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * APK 下载前台服务。
 *
 * 生命周期约定（第 21 项修复）：
 *  - 只用一个 `stopSelf()`（无 startId），不再用首次下载拿到的旧 startId 停止服务，
 *    因此后续 start 请求不会让服务变得"停不掉"。
 *  - 每次下载有代次 generation；旧线程收尾时若已不是当前代次，不改状态、不停止服务。
 *  - 重复启动：同参数直接忽略；不同参数或"暂停后立即继续"排队到当前线程退出后再启动，
 *    绝不允许两个线程同时写同一个 .part 文件。
 *  - 结束路径统一：
 *      完成 → 保留"下载完成，点击安装"通知（脱离前台）后 stopSelf()；
 *      暂停 / 失败 / 参数错误 → 移除前台通知后 stopSelf()。
 */
public class UpdateService extends Service {
  static final String START = "com.chronocloud.chronoflow.update.START";
  static volatile boolean running = false;
  private static volatile boolean paused = false;
  private static final String CHANNEL = "chronoflow_update";
  private static final int NOTIFICATION = 4107;
  private android.content.SharedPreferences prefs;
  private NotificationManager notifications;

  /** 同一个 .part 只允许一个下载线程；所有启动 / 结束决策都在该锁内完成。 */
  private static final Object LOCK = new Object();
  /** 当前（或最近一次）下载请求，用于判断重复启动。 */
  private static volatile DownloadRequest active = null;
  /** 等待当前线程退出后执行的请求（暂停后继续 / 不同参数的重复启动）。 */
  private static volatile DownloadRequest pending = null;
  /** 下载代次：旧代次线程收尾时不得停止服务或覆盖状态。 */
  private static volatile int generation = 0;

  static final class DownloadRequest {
    final String url;
    final String hash;
    final long size;
    final String deltaUrl, deltaHash, baseHash;
    final long deltaSize;
    DownloadRequest(String url, String hash, long size, String deltaUrl, String deltaHash, long deltaSize, String baseHash) {
      this.url = url; this.hash = hash; this.size = size; this.deltaUrl = deltaUrl; this.deltaHash = deltaHash; this.deltaSize = deltaSize; this.baseHash = baseHash;
    }
    boolean sameAs(DownloadRequest other) {
      return other != null && url.equals(other.url) && hash.equals(other.hash) && size == other.size && java.util.Objects.equals(deltaHash, other.deltaHash) && java.util.Objects.equals(baseHash, other.baseHash) && java.util.Objects.equals(deltaUrl, other.deltaUrl) && deltaSize == other.deltaSize;
    }
  }

  static void requestPause(Context context) {
    paused = true;
    if (!running) context.getSharedPreferences("chronoflow_update", 0).edit().putString("state", "paused").apply();
  }

  @Override public void onCreate() {
    super.onCreate();
    prefs = getSharedPreferences("chronoflow_update", 0);
    notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "软件下载", NotificationManager.IMPORTANCE_LOW));
  }

  private Intent installIntent() {
    File apk = new File(getFilesDir(), "updates/update.apk");
    Uri content = FileProvider.getUriForFile(this, getPackageName() + ".updater.fileprovider", apk);
    return new Intent(Intent.ACTION_VIEW).setDataAndType(content, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
  }

  /**
   * @param progress >= 0 时显示进度；-1 表示不确定进度。
   * @param installOnTap 点击通知直接进入 APK 安装。
   * @param ongoing 是否作为不可清除的进行中通知。
   */
  private android.app.Notification notification(String title, int progress, boolean installOnTap, boolean ongoing) {
    Intent open = installOnTap ? installIntent() : getPackageManager().getLaunchIntentForPackage(getPackageName());
    // 某些定制系统可能没有 launch intent；退回到安装页，避免 PendingIntent 收到 null。
    if (open == null) open = installIntent();
    PendingIntent tap = PendingIntent.getActivity(this, installOnTap ? 1 : 0, open,
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(installOnTap ? android.R.drawable.stat_sys_download_done : android.R.drawable.stat_sys_download)
        .setContentTitle("时纪流软件更新")
        .setContentText(title)
        .setContentIntent(tap)
        .setOnlyAlertOnce(true)
        .setOngoing(ongoing);
    if (progress >= 0) builder.setProgress(100, progress, false);
    return builder.build();
  }

  private void releaseForeground(boolean detach) {
    if (Build.VERSION.SDK_INT >= 24) stopForeground(detach ? STOP_FOREGROUND_DETACH : STOP_FOREGROUND_REMOVE);
    else stopForeground(detach);
  }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    final boolean startRequest = intent != null && START.equals(intent.getAction());
    // 前台服务必须在收到启动后立即 startForeground；重复启动也走这里，避免 ANR / 启动失败。
    startForeground(NOTIFICATION, notification(startRequest ? "正在准备下载" : "更新下载", -1, false, true));

    if (!startRequest) {
      // 非下载请求（例如系统重投）：不留在前台。
      releaseForeground(false);
      stopSelf();
      return START_NOT_STICKY;
    }

    final String url = intent.getStringExtra("url");
    final String hash = intent.getStringExtra("hash");
    final long size = intent.getLongExtra("size", 0);
    if (url == null || hash == null || !hash.matches("[0-9a-f]{64}") || size <= 0) {
      releaseForeground(false);
      stopSelf();
      return START_NOT_STICKY;
    }

    final DownloadRequest request = new DownloadRequest(url, hash, size, intent.getStringExtra("deltaUrl"), intent.getStringExtra("deltaHash"), intent.getLongExtra("deltaSize", 0), intent.getStringExtra("baseHash"));
    synchronized (LOCK) {
      if (running) {
        // 已有下载线程：
        //  - 同参数且未请求暂停：重复启动，直接忽略（不产生第二个线程）。
        //  - 正在暂停：记录为待启动请求，线程退出后立刻续传（保留已下载的部分）。
        //  - 不同参数：也排到线程退出后执行，避免两个线程写同一个文件。
        if (!request.sameAs(active) || paused) pending = request;
      } else {
        startDownload(request);
      }
    }
    return START_NOT_STICKY;
  }

  /** 调用方必须持有 LOCK（或确保没有并发启动）。 */
  private void startDownload(DownloadRequest request) {
    active = request;
    pending = null;
    running = true;
    paused = false;
    final int mine = ++generation;
    new Thread(() -> download(request, mine), "chronoflow-update").start();
  }

  private void download(DownloadRequest request, int mine) {
    final String url = request.url;
    final String hash = request.hash;
    final long size = request.size;
    File dir = new File(getFilesDir(), "updates"); dir.mkdirs();
    File part = new File(dir, "update.part"), apk = new File(dir, "update.apk");
    HttpURLConnection connection = null;
    try {
      if (!hash.equals(prefs.getString("hash", "")) || !url.equals(prefs.getString("url", "")) || size != prefs.getLong("size", 0)) {
        part.delete(); apk.delete(); new File(dir, "update.delta").delete(); new File(dir, "update.rebuilt").delete();
      }
      prefs.edit().putString("url", url).putString("hash", hash).putLong("size", size).putString("state", "downloading").putString("error", "").commit();
      if (request.deltaUrl != null && tryDelta(request, dir, apk, mine)) return;
      if (paused) { prefs.edit().putString("state", "paused").apply(); return; }
      prefs.edit().putBoolean("delta", false).putLong("transfer_size", size).apply();
      long offset = part.length();
      if (offset > size) { part.delete(); offset = 0; }
      connection = (HttpURLConnection) new URL(url).openConnection();
      connection.setConnectTimeout(15000); connection.setReadTimeout(30000);
      connection.setInstanceFollowRedirects(false); connection.setRequestProperty("Accept-Encoding", "identity");
      if (offset > 0) connection.setRequestProperty("Range", "bytes=" + offset + "-");
      int code = connection.getResponseCode();
      if (offset == size && offset > 0) {
        connection.disconnect(); connection = null;
      } else {
        if (offset > 0 && code == 200) { offset = 0; part.delete(); }
        else if (offset > 0 && (code != 206 || !String.valueOf(connection.getHeaderField("Content-Range")).startsWith("bytes " + offset + "-"))) throw new IOException("服务器不支持继续下载");
        else if (offset == 0 && code != 200) throw new IOException("下载服务返回错误 " + code);
        try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(part, offset > 0)) {
          byte[] buffer = new byte[65536]; int n; long done = offset, last = 0;
          while (!paused && (n = in.read(buffer)) != -1) {
            done += n;
            if (done > size) throw new IOException("安装包大小异常");
            out.write(buffer, 0, n);
            if (System.currentTimeMillis() - last > 1000 && mine == generation) {
              int percent = (int) (done * 100 / size);
              notifications.notify(NOTIFICATION, notification("正在下载 " + percent + "%", percent, false, true));
              last = System.currentTimeMillis();
            }
          }
        }
      }
      if (paused) { prefs.edit().putString("state", "paused").apply(); return; }
      if (part.length() != size) throw new IOException("下载未完成，请继续下载");
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      try (InputStream in = new FileInputStream(part)) {
        byte[] b = new byte[65536]; int n;
        while ((n = in.read(b)) != -1) md.update(b, 0, n);
      }
      StringBuilder actual = new StringBuilder();
      for (byte b : md.digest()) actual.append(String.format(Locale.ROOT, "%02x", b & 255));
      if (!hash.equals(actual.toString())) { part.delete(); throw new IOException("安装包校验失败，请重新下载"); }
      if (apk.exists() && !apk.delete()) throw new IOException("无法替换安装包");
      if (!part.renameTo(apk)) throw new IOException("无法保存安装包");
      prefs.edit().putString("state", "complete").apply();
    } catch (Exception e) {
      prefs.edit().putString("state", paused ? "paused" : "failed")
          .putString("error", e.getMessage() == null ? "下载失败" : e.getMessage()).apply();
    } finally {
      if (connection != null) connection.disconnect();
      synchronized (LOCK) {
        // 只有当前代次的线程才能结束服务；被取代的旧线程直接退出。
        if (mine == generation) {
          running = false;
          DownloadRequest next = pending;
          pending = null;
          if (next != null) {
            // 暂停后继续 / 排队的新请求：保持前台服务，直接开始下一次下载。
            startDownload(next);
          } else {
            if ("complete".equals(prefs.getString("state", ""))) {
              // 保留可点击安装的完成通知，但不再占用前台。
              releaseForeground(true);
              notifications.notify(NOTIFICATION, notification("下载完成，点击安装", -1, true, false));
            } else {
              releaseForeground(false);
            }
            stopSelf();
          }
        }
      }
    }
  }

  /** Try the delta against the installed base APK. Any failure falls back to the full APK. */
  private boolean tryDelta(DownloadRequest r, File dir, File apk, int mine) {
    File patch = new File(dir, "update.delta"), output = new File(dir, "update.rebuilt");
    HttpURLConnection conn = null;
    try {
      if (r.deltaHash == null || r.baseHash == null || !r.deltaHash.matches("[0-9a-f]{64}") ||
          !r.baseHash.matches("[0-9a-f]{64}") || r.deltaSize <= 0 || r.deltaSize >= r.size) return false;
      File base = new File(getApplicationInfo().sourceDir);
      if (!r.baseHash.equals(DeltaPatch.digest(base))) { patch.delete(); output.delete(); return false; }
      if (!r.deltaHash.equals(prefs.getString("delta_hash", ""))) patch.delete();
      prefs.edit().putBoolean("delta", true).putString("delta_hash", r.deltaHash).putLong("transfer_size", r.deltaSize).commit();
      long offset = patch.length();
      if (offset > r.deltaSize) { patch.delete(); offset = 0; }
      if (offset < r.deltaSize) {
        conn = (HttpURLConnection) new URL(r.deltaUrl).openConnection();
        conn.setConnectTimeout(15000); conn.setReadTimeout(30000); conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("Accept-Encoding", "identity");
        if (offset > 0) conn.setRequestProperty("Range", "bytes=" + offset + "-");
        int code = conn.getResponseCode();
        if (offset > 0 && code == 200) { offset = 0; patch.delete(); }
        else if (offset > 0 && (code != 206 || !String.valueOf(conn.getHeaderField("Content-Range")).startsWith("bytes " + offset + "-"))) throw new IOException("差量包续传失败");
        else if (offset == 0 && code != 200) throw new IOException("差量包下载失败");
        try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(patch, offset > 0)) {
          byte[] buf = new byte[65536]; int n; long done = offset, last = 0;
          while (!paused && (n = in.read(buf)) != -1) {
            done += n; if (done > r.deltaSize) throw new IOException("差量包大小异常");
            out.write(buf, 0, n);
            if (System.currentTimeMillis() - last > 1000 && mine == generation) {
              int percent = (int)(done * 100 / r.deltaSize);
              notifications.notify(NOTIFICATION, notification("正在下载 " + percent + "%", percent, false, true)); last = System.currentTimeMillis();
            }
          }
        }
      }
      if (paused) { prefs.edit().putString("state", "paused").apply(); return true; }
      if (patch.length() != r.deltaSize || !r.deltaHash.equals(DeltaPatch.digest(patch))) throw new IOException("差量包校验失败");
      notifications.notify(NOTIFICATION, notification("正在准备安装包", -1, false, true));
      DeltaPatch.apply(base, patch, output, r.size);
      if (paused) { output.delete(); prefs.edit().putString("state", "paused").apply(); return true; }
      if (output.length() != r.size || !r.hash.equals(DeltaPatch.digest(output))) throw new IOException("安装包校验失败");
      if (apk.exists() && !apk.delete()) throw new IOException("无法替换安装包");
      if (!output.renameTo(apk)) throw new IOException("无法保存安装包");
      patch.delete(); new File(dir, "update.part").delete();
      prefs.edit().putBoolean("delta", false).putLong("transfer_size", r.size).putString("state", "complete").apply();
      return true;
    } catch (Exception ignored) {
      patch.delete(); output.delete();
      return false;
    } finally { if (conn != null) conn.disconnect(); }
  }

  /**
   * API 35 的 Service.onTimeout 回调：前台服务超时（例如长时间无进展）时暂停，
   * 让线程走统一的收尾路径。不加 @Override，以便在较低 compileSdk 下同样编译通过。
   */
  public void onTimeout(int startId, int type) {
    paused = true;
    prefs.edit().putString("state", "paused").apply();
    if (!running) { releaseForeground(false); stopSelf(); }
  }

  @Override public void onDestroy() {
    // 服务被销毁时保证下载线程尽快退出；不再依赖旧的 startId。
    paused = true;
    running = false;
    super.onDestroy();
  }

  @Override public IBinder onBind(Intent intent) { return null; }
}
