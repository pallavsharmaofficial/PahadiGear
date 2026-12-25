package in.vickysolutions.pahadigear;

import android.app.Activity;
import android.app.AlertDialog;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.util.Collections;
import java.util.Locale;

/** The game and one map ship inside the APK, served to the WebView from a private https origin. Other maps are downloaded once and kept. */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private PermissionRequest ask; // the page waits for the microphone while Android asks the player

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        if (!oldWebView()) open();
    }

    /** The game needs a WebView from 2021 or later. On an older one the page fails silently and the screen stays blank, so say what to do. */
    private boolean oldWebView() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        if (p == null || p.versionName == null) return false;
        try {
            if (Integer.parseInt(p.versionName.split("\\.")[0]) >= 94) return false;
        } catch (NumberFormatException e) { return false; }
        new AlertDialog.Builder(this)
                .setTitle("One update needed")
                .setMessage("PahadiGear needs a newer Android System WebView, the part of Android that draws the game. Update it in your app store, then open PahadiGear again.")
                .setCancelable(false)
                .setPositiveButton("Update", (d, w) -> {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + p.packageName))); } catch (Exception ignored) {}
                    finish();
                })
                .setNegativeButton("Close", (d, w) -> finish())
                .show();
        return true;
    }

    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(0xFF14181A);
        setContentView(web);
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "PahadiAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath() == null || u.getPath().equals("/") ? "/play.html" : u.getPath();
                try {
                    return new WebResourceResponse(mime(p), null, 200, "OK", Collections.singletonMap("Cache-Control", "no-cache"), getAssets().open("game" + p));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.<String, String>emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) {}
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // low memory: start again instead of crashing
                v.destroy();
                open();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest r) { // only our own page, only the microphone
                runOnUiThread(() -> {
                    boolean mic = false;
                    for (String s : r.getResources()) mic |= PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(s);
                    if (!mic || !HOST.equals(r.getOrigin().getHost())) { r.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); return; }
                    if (ask != null) ask.deny();
                    ask = r;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 7);
                });
            }
        });
        web.loadUrl("https://" + HOST + "/play.html");
    }

    private static String mime(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (e) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "json": case "webmanifest": return "application/json";
            case "jpg": return "image/jpeg";
            case "png": return "image/png";
            case "woff2": return "font/woff2";
            default: return "application/octet-stream";
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (!focus) return;
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] result) {
        super.onRequestPermissionsResult(code, names, result);
        if (code != 7 || ask == null) return;
        if (result.length > 0 && result[0] == PackageManager.PERMISSION_GRANTED) ask.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else ask.deny();
        ask = null;
    }

    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }

    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }

    @Override
    public void onBackPressed() { back(); } // Android 12 and older; newer ones call back() directly

    private void back() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("window.__back?window.__back():false", handled -> { if (!"true".equals(handled)) finish(); });
    }

    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }

    private class Bridge {
        /** True in the Play Store build, where the store brings updates. */
        @JavascriptInterface
        public boolean store() { return getResources().getBoolean(R.bool.store); }

        /** Puts a photo from the game into the gallery. False when the phone is too old for doing that without a storage permission. */
        @JavascriptInterface
        public boolean photo(String base64, String name) {
            if (Build.VERSION.SDK_INT < 29) return false;
            android.content.ContentValues v = new android.content.ContentValues();
            v.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, name.replaceAll("[^A-Za-z0-9._-]", ""));
            v.put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            v.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, "Pictures/PahadiGear");
            Uri u = null;
            try {
                u = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (u == null) return false;
                try (java.io.OutputStream o = getContentResolver().openOutputStream(u)) { o.write(android.util.Base64.decode(base64, android.util.Base64.DEFAULT)); }
                return true;
            } catch (Exception e) {
                if (u != null) getContentResolver().delete(u, null, null);
                return false;
            }
        }

        @JavascriptInterface
        public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
        }
    }
}
