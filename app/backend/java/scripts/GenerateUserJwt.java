import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Mint a user-shaped HS256 token with the same claims Java's Spring
 * {@code JwtEncoder} issues for /auth/verify.
 *
 * <p>This is a dependency-free single-file Java 21 program so the Python
 * interoperability test can obtain a token produced by Java code without
 * starting Spring or a database:
 *
 * <pre>
 * java app/backend/java/scripts/GenerateUserJwt.java SECRET USER_ID [TYPE] [IAT_OFFSET] [TTL]
 * </pre>
 *
 * <p>TYPE defaults to {@code user}; IAT_OFFSET and TTL are seconds. The output
 * is a JWT on stdout. The same secret must be configured as JWT_SECRET in both
 * services.
 */
public final class GenerateUserJwt {
    private GenerateUserJwt() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("usage: GenerateUserJwt SECRET USER_ID [TYPE] [IAT_OFFSET_SECONDS] [TTL_SECONDS]");
            System.exit(2);
        }
        String secret = args[0];
        long userId = Long.parseLong(args[1]);
        String type = args.length > 2 ? args[2] : "user";
        long issuedAtOffset = args.length > 3 ? Long.parseLong(args[3]) : 0;
        long ttl = args.length > 4 ? Long.parseLong(args[4]) : 3600;
        long issuedAt = Instant.now().getEpochSecond() + issuedAtOffset;
        String header = "{\"alg\":\"HS256\",\"typ\":\"JWT\"}";
        String payload = String.format(
            "{\"sub\":\"%d\",\"jti\":\"%s\",\"type\":\"%s\",\"iat\":%d,\"exp\":%d}",
            userId, UUID.randomUUID(), type, issuedAt, issuedAt + ttl
        );
        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
        String signingInput = encoder.encodeToString(header.getBytes(StandardCharsets.UTF_8))
            + "." + encoder.encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String token = signingInput + "." + encoder.encodeToString(mac.doFinal(signingInput.getBytes(StandardCharsets.UTF_8)));
        System.out.println(token);
    }
}
