package com.mirodove.dove;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.PluginHandle;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends BridgeActivity {
    private int recoveryAttempts = 0;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DoveWakePlugin.class);
        super.onCreate(savedInstanceState);
        handleWakeIntent(getIntent());
    }

    @Override
    protected void load() {
        super.load();
        if (this.bridge != null) {
            this.bridge.setWebViewClient(new DoveBridgeWebViewClient(this.bridge));
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleWakeIntent(intent);
    }

    private void handleWakeIntent(Intent intent) {
        if (intent == null) return;
        try {
            boolean openBubble = intent.getBooleanExtra(
                DoveBackgroundService.EXTRA_OPEN_DOVE_BUBBLE,
                false
            );
            if (!openBubble) return;

            String transcript = intent.getStringExtra(DoveBackgroundService.EXTRA_TRANSCRIPT);
            DoveWakePlugin.markLaunchWake(transcript);
            if (this.bridge != null) {
                PluginHandle handle = this.bridge.getPlugin("DoveWake");
                if (handle != null && handle.getInstance() instanceof DoveWakePlugin) {
                    ((DoveWakePlugin) handle.getInstance()).emitWakeEvent(
                        transcript != null ? transcript : "dove"
                    );
                }
            }
        } catch (Exception ignored) {
            // Never allow malformed launch extras to crash startup
        }
    }

    private class DoveBridgeWebViewClient extends BridgeWebViewClient {
        DoveBridgeWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            WebResourceResponse response = null;
            try {
                response = super.shouldInterceptRequest(view, request);
            } catch (Exception ignored) {
                response = null;
            }
            if (response != null) {
                return response;
            }

            Uri url = request != null ? request.getUrl() : null;
            if (url == null) {
                return null;
            }

            String host = url.getHost();
            if ("localhost".equalsIgnoreCase(host)) {
                return serveLocalAssetFallback(url.getPath());
            }
            return null;
        }

        @Override
        public void onReceivedError(
            WebView view,
            WebResourceRequest request,
            WebResourceError error
        ) {
            if (request != null && request.isForMainFrame()) {
                Uri url = request.getUrl();
                if (url != null && "localhost".equalsIgnoreCase(url.getHost()) && recoveryAttempts < 2) {
                    recoveryAttempts++;
                    view.post(() -> view.loadUrl("https://localhost/index.html"));
                    return;
                }
            }
            super.onReceivedError(view, request, error);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url != null && url.contains("localhost")) {
                recoveryAttempts = 0;
            }
            super.onPageFinished(view, url);
        }

        private WebResourceResponse serveLocalAssetFallback(String rawPath) {
            String path = (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath))
                ? "/index.html"
                : rawPath;
            String cleanPath = path.startsWith("/") ? path.substring(1) : path;
            if (cleanPath.contains("..")) {
                cleanPath = "index.html";
            }

            InputStream stream = null;
            String resolvedAsset = cleanPath;
            try {
                stream = getAssets().open("public/" + resolvedAsset);
            } catch (IOException e) {
                if (!resolvedAsset.contains(".")) {
                    resolvedAsset = "index.html";
                    try {
                        stream = getAssets().open("public/index.html");
                    } catch (IOException ignored) {
                        stream = null;
                    }
                }
            }

            if (stream == null) {
                byte[] html = (
                    "<!doctype html><html><body style='font-family:sans-serif;padding:24px'>"
                        + "<h2>Dove</h2><p>Tap below to reload.</p>"
                        + "<button onclick=\"location.href='/'\">Reload Dove</button>"
                        + "</body></html>"
                ).getBytes(StandardCharsets.UTF_8);
                stream = new ByteArrayInputStream(html);
                resolvedAsset = "index.html";
            }

            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(
                guessMimeType(resolvedAsset),
                "UTF-8",
                200,
                "OK",
                headers,
                stream
            );
        }

        private String guessMimeType(String assetPath) {
            if (assetPath.endsWith(".html")) return "text/html";
            if (assetPath.endsWith(".js") || assetPath.endsWith(".mjs")) return "application/javascript";
            if (assetPath.endsWith(".css")) return "text/css";
            if (assetPath.endsWith(".json")) return "application/json";
            if (assetPath.endsWith(".svg")) return "image/svg+xml";
            if (assetPath.endsWith(".png")) return "image/png";
            if (assetPath.endsWith(".jpg") || assetPath.endsWith(".jpeg")) return "image/jpeg";
            if (assetPath.endsWith(".webp")) return "image/webp";
            if (assetPath.endsWith(".woff2")) return "font/woff2";
            return "application/octet-stream";
        }
    }
}
