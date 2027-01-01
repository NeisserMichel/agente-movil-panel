package pe.agentemovil.panel;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.concurrent.atomic.AtomicInteger;

public class MainActivity extends AppCompatActivity {
    private static final String APP_URL = "https://neissermichel.github.io/agente-movil-panel/";
    private static final String CHANNEL_TONE = "agente_movil_pedidos_v1";
    private static final String CHANNEL_VOICE = "agente_movil_voz_v1";
    private static final String PREFS_NAME = "agente_movil_prefs";
    private static final String KEY_FIRST_SETUP_DONE = "first_setup_completed";
    private final AtomicInteger notifId = new AtomicInteger(100);

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private MediaPlayer activePlayer;
    private AlertDialog firstSetupDialog;
    private boolean notifAskedOnce = false;

    private final ActivityResultLauncher<String> notifPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), isGranted -> {
                notifAskedOnce = true;
                checkFirstInstallPermissions();
            });

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) return;
                Uri[] results = null;
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Uri dataUri = result.getData().getData();
                    if (dataUri != null) {
                        results = new Uri[]{dataUri};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            });

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) return;

            Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            AudioAttributes audioAttrs = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build();

            NotificationChannel toneChannel = new NotificationChannel(
                    CHANNEL_TONE,
                    "Alertas con tono del teléfono",
                    NotificationManager.IMPORTANCE_HIGH
            );
            toneChannel.setDescription("Notificaciones con sonido del teléfono.");
            toneChannel.enableVibration(true);
            toneChannel.setVibrationPattern(new long[]{0, 250, 150, 250});
            toneChannel.setSound(soundUri, audioAttrs);
            nm.createNotificationChannel(toneChannel);

            NotificationChannel voiceChannel = new NotificationChannel(
                    CHANNEL_VOICE,
                    "Alertas con voz (Agente Móvil)",
                    NotificationManager.IMPORTANCE_HIGH
            );
            voiceChannel.setDescription("Notificaciones con voz hablada de Varón o Mujer.");
            voiceChannel.enableVibration(true);
            voiceChannel.setVibrationPattern(new long[]{0, 250, 150, 250});
            voiceChannel.setSound(null, null);
            nm.createNotificationChannel(voiceChannel);
        }
    }

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isBatteryUnrestricted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        return pm == null || pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    private void openNotificationSettings() {
        try {
            Intent intent = new Intent();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            } else {
                intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + getPackageName()));
            }
            startActivity(intent);
        } catch (Exception ignored) {}
    }

    @SuppressLint("BatteryLife")
    private void requestUnrestrictedBattery() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception ex) {
                try {
                    Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    details.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(details);
                } catch (Exception ignored) {}
            }
        }
    }

    private void checkFirstInstallPermissions() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_FIRST_SETUP_DONE, false)) {
            if (firstSetupDialog != null && firstSetupDialog.isShowing()) {
                firstSetupDialog.dismiss();
            }
            return;
        }

        boolean notifOk = hasNotificationPermission();
        boolean batteryOk = isBatteryUnrestricted();

        if (notifOk && batteryOk) {
            prefs.edit().putBoolean(KEY_FIRST_SETUP_DONE, true).apply();
            if (firstSetupDialog != null && firstSetupDialog.isShowing()) {
                firstSetupDialog.dismiss();
            }
            return;
        }

        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) return;
            if (firstSetupDialog != null && firstSetupDialog.isShowing()) {
                firstSetupDialog.dismiss();
            }

            String step1 = notifOk
                    ? "1. Notificaciones: ✅ Activadas"
                    : "1. Notificaciones: ❌ Pendiente";
            String step2 = batteryOk
                    ? "2. Batería sin restricciones: ✅ Activada"
                    : "2. Batería sin restricciones: ❌ Pendiente";

            String msg = "Para que AgenteMóvil no se duerma y siempre recibas las alertas de pedidos, activa estos 2 permisos obligatorios (solo se pide la primera vez que instalas la app):\n\n"
                    + step1 + "\n" + step2;

            String btnText = !notifOk
                    ? "Activar notificaciones"
                    : "Quitar restricción de batería";

            firstSetupDialog = new AlertDialog.Builder(MainActivity.this)
                    .setTitle("🔔 Configuración inicial obligatoria")
                    .setMessage(msg)
                    .setCancelable(false)
                    .setPositiveButton(btnText, (dialog, which) -> {
                        if (!notifOk) {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !notifAskedOnce) {
                                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
                            } else {
                                openNotificationSettings();
                            }
                        } else {
                            requestUnrestrictedBattery();
                        }
                    })
                    .create();
            firstSetupDialog.show();
        });
    }

    private void playRawVoice(int rawResId) {
        runOnUiThread(() -> {
            try {
                if (activePlayer != null) {
                    activePlayer.release();
                    activePlayer = null;
                }
                activePlayer = MediaPlayer.create(MainActivity.this, rawResId);
                if (activePlayer != null) {
                    activePlayer.setOnCompletionListener(mp -> {
                        mp.release();
                        if (activePlayer == mp) activePlayer = null;
                    });
                    activePlayer.start();
                }
            } catch (Exception ignored) {}
        });
    }

    private void playDefaultTone() {
        runOnUiThread(() -> {
            try {
                Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                Ringtone r = RingtoneManager.getRingtone(MainActivity.this, soundUri);
                if (r != null) r.play();
            } catch (Exception ignored) {}
        });
    }

    public class AndroidBridge {
        @JavascriptInterface
        public void copyText(String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("AgenteMovil", text));
            }
        }

        @JavascriptInterface
        public int getVersionCode() {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    return (int) getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode();
                }
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            } catch (Exception e) {
                return 0;
            }
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (url == null || url.isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void playSoundMode(String mode) {
            String m = mode != null ? mode : "varon";
            if ("varon".equals(m)) {
                playRawVoice(R.raw.notif_varon);
            } else if ("mujer".equals(m)) {
                playRawVoice(R.raw.notif_mujer);
            } else if ("tono".equals(m)) {
                playDefaultTone();
            }
        }

        @JavascriptInterface
        public void notifyOrder(String title, String body) {
            notifyOrderWithMode(title, body, "varon");
        }

        @JavascriptInterface
        public void notifyOrderWithMode(String title, String body, String mode) {
            String m = mode != null ? mode : "varon";
            boolean useToneChannel = "tono".equals(m);
            String channelId = useToneChannel ? CHANNEL_TONE : CHANNEL_VOICE;

            Intent openIntent = new Intent(MainActivity.this, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getActivity(MainActivity.this, 0, openIntent, flags);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, channelId)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(title != null ? title : "Notificación de Agente Móvil")
                    .setContentText(body != null ? body : "Tienes una actualización")
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body != null ? body : ""))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setAutoCancel(true)
                    .setVibrate(new long[]{0, 250, 150, 250})
                    .setContentIntent(pi);

            if (useToneChannel) {
                builder.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
            } else {
                builder.setSilent(true);
            }

            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(notifId.incrementAndGet(), builder.build());
            }

            if ("varon".equals(m)) {
                playRawVoice(R.raw.notif_varon);
            } else if ("mujer".equals(m)) {
                playRawVoice(R.raw.notif_mujer);
            }
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannels();
        checkFirstInstallPermissions();

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " AgenteMovilAPK/1.4");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith("https://neissermichel.github.io/agente-movil-panel")
                        || url.contains("supabase.co")) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    String offlineHtml = "<!DOCTYPE html><html><body style='font-family:sans-serif;text-align:center;padding:48px 20px;background:#FFC800;color:#0f172a;'>"
                            + "<h2>Sin conexión a internet</h2>"
                            + "<p>Verifica tus datos o Wi-Fi para abrir AgenteMóvil Perú.</p>"
                            + "<button onclick=\"location.href='" + APP_URL + "'\" style='padding:12px 24px;border:none;border-radius:12px;background:#009B4D;color:#fff;font-weight:bold;font-size:15px;'>Reintentar</button>"
                            + "</body></html>";
                    view.loadDataWithBaseURL(null, offlineHtml, "text/html", "UTF-8", null);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "application/pdf"});
                fileChooserLauncher.launch(Intent.createChooser(intent, "Seleccionar voucher"));
                return true;
            }
        });

        webView.loadUrl(APP_URL);
    }

    @Override
    protected void onResume() {
        super.onResume();
        checkFirstInstallPermissions();
    }

    @Override
    protected void onDestroy() {
        if (firstSetupDialog != null && firstSetupDialog.isShowing()) {
            firstSetupDialog.dismiss();
            firstSetupDialog = null;
        }
        if (activePlayer != null) {
            activePlayer.release();
            activePlayer = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
