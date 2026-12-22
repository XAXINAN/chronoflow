package com.chronocloud.chronoflow.update;

import java.io.*;
import java.security.MessageDigest;
import java.util.Locale;

/** Streaming patch format: CFDIFF01 followed by copy/literal records and an end marker. */
public final class DeltaPatch {
  private DeltaPatch() {}
  public static String digest(File file) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    try (InputStream in = new FileInputStream(file)) {
      byte[] buf = new byte[65536]; int n;
      while ((n = in.read(buf)) != -1) digest.update(buf, 0, n);
    }
    StringBuilder out = new StringBuilder();
    for (byte b : digest.digest()) out.append(String.format(Locale.ROOT, "%02x", b & 255));
    return out.toString();
  }
  public static void apply(File base, File patch, File output, long expectedSize) throws IOException {
    try (RandomAccessFile old = new RandomAccessFile(base, "r");
         DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(patch)));
         OutputStream out = new BufferedOutputStream(new FileOutputStream(output))) {
      byte[] magic = new byte[8]; in.readFully(magic);
      if (!java.util.Arrays.equals(magic, new byte[]{'C','F','D','I','F','F','0','1'})) throw new IOException("差量包格式无效");
      byte[] buffer = new byte[65536]; long written = 0;
      while (true) {
        int type = in.readUnsignedByte();
        if (type == 255) {
          if (written != expectedSize || in.read() != -1) throw new IOException("差量包长度无效");
          break;
        }
        long offset = type == 0 ? in.readLong() : 0;
        long length = Integer.toUnsignedLong(in.readInt());
        if ((type != 0 && type != 1) || length == 0 || length > expectedSize - written ||
            (type == 0 && (offset < 0 || offset > old.length() || length > old.length() - offset))) throw new IOException("差量包内容无效");
        if (type == 0) old.seek(offset);
        long left = length;
        while (left > 0) {
          int count = (int)Math.min(buffer.length, left);
          if (type == 0) old.readFully(buffer, 0, count); else in.readFully(buffer, 0, count);
          out.write(buffer, 0, count); left -= count;
        }
        written += length;
      }
    }
  }
}
