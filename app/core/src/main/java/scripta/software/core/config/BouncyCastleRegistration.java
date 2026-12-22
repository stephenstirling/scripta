package scripta.software.core.config;

import java.security.Security;

import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Registers the BouncyCastle provider once. Building it loads several hundred classes, so it is
 * done on a background thread once the app is ready, and every signing or validation path calls
 * {@link #ensure()} first in case it runs sooner.
 */
@Component
public class BouncyCastleRegistration {

    private static volatile boolean registered;

    public static void ensure() {
        if (registered) {
            return;
        }
        synchronized (BouncyCastleRegistration.class) {
            if (!registered) {
                if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
                    Security.addProvider(new BouncyCastleProvider());
                }
                registered = true;
            }
        }
    }

    @EventListener(ApplicationReadyEvent.class)
    public void registerInBackground() {
        Thread.ofVirtual().name("bouncycastle-registration").start(BouncyCastleRegistration::ensure);
    }
}
