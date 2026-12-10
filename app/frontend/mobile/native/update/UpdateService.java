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

public class UpdateService extends Service {
  static final String START = "com.chronocloud.chronoflow.update.START";
  static volatile boolean running = false;
  private static volatile boolean paused = false;
  private static final String CHANNEL = "chronoflow_update";
  private static final int NOTIFICATION = 4107;
  private android.content.SharedPreferences prefs;
  private NotificationManager notifications;

  static void requestPause(Context context) { paused = true; if (!running) context.getSharedPreferences("chronoflow_update", 0).edit().putString("state", "paused").apply(); }
  @Override public void onCreate() {
    super.onCreate(); prefs = getSharedPreferences("chronoflow_update", 0); notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "软件下载", NotificationManager.IMPORTANCE_LOW));
  }
  private android.app.Notification notification(String title, int progress) {
    Intent open;
    if (progress < 0) {
      File apk = new File(getFilesDir(), "updates/update.apk");
      Uri content = FileProvider.getUriForFile(this, getPackageName() + ".updater.fileprovider", apk);
      open = new Intent(Intent.ACTION_VIEW).setDataAndType(content, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
    } else {
      open = getPackageManager().getLaunchIntentForPackage(getPackageName());
    }
    PendingIntent tap = PendingIntent.getActivity(this, progress < 0 ? 1 : 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(progress < 0 ? android.R.drawable.stat_sys_download_done : android.R.drawable.stat_sys_download).setContentTitle("时纪流软件更新").setContentText(title).setContentIntent(tap).setOnlyAlertOnce(true).setOngoing(progress >= 0);
    if (progress >= 0) b.setProgress(100, progress, false);
    return b.build();
  }
  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    startForeground(NOTIFICATION, notification("正在准备下载", 0));
    if (intent == null || !START.equals(intent.getAction()) || running) return START_NOT_STICKY;
    final String url = intent.getStringExtra("url"), hash = intent.getStringExtra("hash");
    final long size = intent.getLongExtra("size", 0);
    running = true; paused = false;
    new Thread(() -> download(url, hash, size, startId), "chronoflow-update").start();
    return START_NOT_STICKY;
  }
  private void download(String url, String hash, long size, int startId) {
    File dir = new File(getFilesDir(), "updates"); dir.mkdirs(); File part = new File(dir, "update.part"), apk = new File(dir, "update.apk");
    HttpURLConnection connection = null;
    try {
      if (!hash.equals(prefs.getString("hash", "")) || !url.equals(prefs.getString("url", "")) || size != prefs.getLong("size", 0)) { part.delete(); apk.delete(); }
      prefs.edit().putString("url", url).putString("hash", hash).putLong("size", size).putString("state", "downloading").putString("error", "").commit();
      long offset = part.length(); if (offset > size) { part.delete(); offset = 0; }
      connection = (HttpURLConnection) new URL(url).openConnection(); connection.setConnectTimeout(15000); connection.setReadTimeout(30000); connection.setInstanceFollowRedirects(false); connection.setRequestProperty("Accept-Encoding", "identity");
      if (offset > 0) connection.setRequestProperty("Range", "bytes=" + offset + "-");
      int code = connection.getResponseCode();
      if (offset == size && offset > 0) { connection.disconnect(); connection = null; }
      else {
        if (offset > 0 && code == 200) { offset = 0; part.delete(); }
        else if (offset > 0 && (code != 206 || !String.valueOf(connection.getHeaderField("Content-Range")).startsWith("bytes " + offset + "-"))) throw new IOException("服务器不支持继续下载");
        else if (offset == 0 && code != 200) throw new IOException("下载服务返回错误 " + code);
        try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(part, offset > 0)) {
          byte[] buffer = new byte[65536]; int n; long done = offset, last = 0;
          while (!paused && (n = in.read(buffer)) != -1) { done += n; if (done > size) throw new IOException("安装包大小异常"); out.write(buffer, 0, n); if (System.currentTimeMillis() - last > 1000) { notifications.notify(NOTIFICATION, notification("正在下载 " + (done * 100 / size) + "%", (int)(done * 100 / size))); last = System.currentTimeMillis(); } }
        }
      }
      if (paused) { prefs.edit().putString("state", "paused").apply(); return; }
      if (part.length() != size) throw new IOException("下载未完成，请继续下载");
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      try (InputStream in = new FileInputStream(part)) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) != -1) md.update(b, 0, n); }
      StringBuilder actual = new StringBuilder(); for (byte b : md.digest()) actual.append(String.format("%02x", b & 255));
      if (!hash.equals(actual.toString())) { part.delete(); throw new IOException("安装包校验失败，请重新下载"); }
      if (apk.exists() && !apk.delete()) throw new IOException("无法替换安装包");
      if (!part.renameTo(apk)) throw new IOException("无法保存安装包");
      prefs.edit().putString("state", "complete").apply();
      stopForeground(true); notifications.notify(NOTIFICATION, notification("下载完成，点击安装", -1));
    } catch (Exception e) { prefs.edit().putString("state", paused ? "paused" : "failed").putString("error", e.getMessage() == null ? "下载失败" : e.getMessage()).apply(); }
    finally { if (connection != null) connection.disconnect(); running = false; if (!"complete".equals(prefs.getString("state", ""))) stopForeground(true); stopSelf(startId); }
  }
  @Override public void onTimeout(int startId, int type) { paused = true; prefs.edit().putString("state", "paused").apply(); stopSelf(startId); }
  @Override public IBinder onBind(Intent intent) { return null; }
}
