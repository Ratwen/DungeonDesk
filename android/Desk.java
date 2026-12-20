package io.dungeondesk.app;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.*;

import java.io.*;
import java.util.ArrayList;
import java.util.concurrent.*;

public final class Desk extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int OPEN = 1, SAVE = 2;
    private WebView web;
    private ValueCallback<Uri[]> input;
    private WebMessagePort port;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private OutputStream output; // owned by io
    private boolean choosing;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets edges = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return insets;
            });
        }
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (port != null) { port.close(); port = null; }
                ((android.view.ViewGroup)view.getParent()).removeView(view);
                web = null;
                view.destroy();
                if (!isFinishing() && !isDestroyed()) {
                    new AlertDialog.Builder(Desk.this)
                        .setMessage("Android остановил экран. Открыть последнюю сохранённую сессию?")
                        .setCancelable(false)
                        .setPositiveButton("Открыть", (d, i) -> recreate())
                        .setNegativeButton("Закрыть", (d, i) -> finish()).show();
                }
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri u = r.getUrl();
                String path = u.getPath();
                if (ORIGIN.equals(u.getScheme() + "://" + u.getAuthority()) && path != null
                        && path.matches("/(assets/)?[a-zA-Z0-9_-]+([.][a-zA-Z0-9_-]+)*[.][a-zA-Z0-9]+")) {
                    String mime = path.endsWith(".otf") ? "font/otf" :
                        path.endsWith(".js") ? "application/javascript" :
                        path.endsWith(".css") ? "text/css" : path.endsWith(".html") ? "text/html" :
                        path.endsWith(".png") ? "image/png" : path.endsWith(".svg") ? "image/svg+xml" :
                        "application/json";
                    try {
                        return new WebResourceResponse(mime, "UTF-8", getAssets().open(path.substring(1)));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null, null);
            }
            @Override public void onPageFinished(WebView w, String url) {
                if (!url.equals(ORIGIN + "/index.html")) return;
                if (port != null) port.close();
                WebMessagePort[] pair = w.createWebMessageChannel();
                port = pair[0];
                port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                    @Override public void onMessage(WebMessagePort p, WebMessage message) {
                        if (p == port) receive(message.getData());
                    }
                });
                w.postWebMessage(new WebMessage("DungeonDesk:files", new WebMessagePort[]{pair[1]}), Uri.parse(ORIGIN));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (input != null) input.onReceiveValue(null);
                input = result;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, OPEN); }
                catch (ActivityNotFoundException e) { input = null; result.onReceiveValue(null); }
                return true;
            }
        });
        web.loadUrl(ORIGIN + "/index.html");
    }

    private void reply(String data) {
        runOnUiThread(() -> { if (port != null) port.postMessage(new WebMessage(data)); });
    }

    private void closeFile() throws IOException {
        OutputStream last = output;
        output = null;
        if (last != null) last.close();
    }

    private void receive(String data) {
        if (choosing || data == null) return;
        if (data.startsWith("open:")) {
            String name = data.substring(5).replace('/', '_');
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, name);
            try { startActivityForResult(intent, SAVE); choosing = true; }
            catch (ActivityNotFoundException e) { reply("error"); }
            return;
        }
        io.execute(() -> {
            try {
                if ("abort".equals(data)) { closeFile(); return; }
                if (output == null) throw new IOException();
                if ("close".equals(data)) closeFile();
                else if (data.startsWith("data:") && data.length() <= 131077)
                    output.write(Base64.decode(data.substring(5), Base64.NO_WRAP));
                else throw new IOException();
                reply("ok");
            } catch (IOException | RuntimeException e) {
                if (!"abort".equals(data)) reply("error");
            }
        });
    }

    @Override protected void onActivityResult(int request, int code, Intent data) {
        super.onActivityResult(request, code, data);
        Uri uri = code == RESULT_OK && data != null ? data.getData() : null;
        if (request == OPEN && input != null) {
            ArrayList<Uri> files = new ArrayList<>();
            ClipData clip = code == RESULT_OK && data != null ? data.getClipData() : null;
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) files.add(clip.getItemAt(i).getUri());
            } else if (uri != null) files.add(uri);
            files.removeIf(u -> u == null || !"content".equals(u.getScheme()));
            input.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
            input = null;
        } else if (request == SAVE && choosing) {
            choosing = false;
            if (uri == null || !"content".equals(uri.getScheme())) { reply("cancel"); return; }
            io.execute(() -> {
                try {
                    closeFile();
                    output = getContentResolver().openOutputStream(uri, "wt");
                    reply(output == null ? "error" : "ok");
                } catch (IOException | RuntimeException e) { reply("error"); }
            });
        }
    }

    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("!!document.querySelector('[role=dialog]')", open -> {
            if ("true".equals(open))
                web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))", null);
            else new AlertDialog.Builder(this).setMessage("Закрыть DungeonDesk?")
                .setNegativeButton("Остаться", null).setPositiveButton("Закрыть", (d,i) -> finish()).show();
        });
    }
    @Override protected void onPause() {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('desk-pause'))", null);
        if (web != null) web.onPause();
        super.onPause();
    }
    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (web != null && !isDestroyed() && level >= TRIM_MEMORY_RUNNING_LOW)
            web.evaluateJavascript("window.dispatchEvent(new Event('desk-trim'))", null);
    }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() {
        if (port != null) { port.close(); port = null; }
        io.execute(() -> { try { closeFile(); } catch (IOException ignored) {} });
        io.shutdown();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}

