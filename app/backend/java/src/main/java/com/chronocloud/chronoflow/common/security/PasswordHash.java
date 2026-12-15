package com.chronocloud.chronoflow.common.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

public final class PasswordHash {
    private static final int ITERATIONS=600_000;
    private PasswordHash() {}
    public static String encode(String password) {
        if(password==null||password.length()<12) throw new IllegalArgumentException("管理员密码至少需要 12 个字符");
        try {
            byte[] salt=new byte[16]; new SecureRandom().nextBytes(salt);
            PBEKeySpec spec=new PBEKeySpec(password.toCharArray(),salt,ITERATIONS,256);
            byte[] digest=SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            return "pbkdf2_sha256$"+ITERATIONS+"$"+HexFormat.of().formatHex(salt)+"$"+HexFormat.of().formatHex(digest);
        } catch(Exception e) { throw new IllegalStateException("PBKDF2 unavailable",e); }
    }
    public static boolean verify(String password,String encoded) {
        try {
            String[] parts=encoded.split("\\$",-1); if(parts.length!=4||!"pbkdf2_sha256".equals(parts[0])) return false;
            int rounds=Integer.parseInt(parts[1]); if(rounds<1||rounds>2_000_000) return false;
            byte[] salt=HexFormat.of().parseHex(parts[2]), expected=HexFormat.of().parseHex(parts[3]);
            PBEKeySpec spec=new PBEKeySpec(password.toCharArray(),salt,rounds,expected.length*8);
            return MessageDigest.isEqual(expected,SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded());
        } catch(Exception e) { return false; }
    }
}
