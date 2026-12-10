package com.mirodove.dove;

import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * Dove floating overlay.
 *
 * The whole product difference between Dove and Dexter is in this file.
 * Dexter draws its cat inside its own desktop window: it can only exist where
 * the app already is. An Android overlay window is drawn by the OS *above*
 * other apps, so Dove sits on top of Chrome, WhatsApp, the launcher — anywhere —
 * and keeps working when the app is not open.
 *
 * Shape of the thing:
 *
 *   touchable frame   exactly the size of the character. Only this eats taps.
 *   pass-through      everything else. Without this the overlay would block
 *                     the entire screen; the user could never tap an app
 *                     underneath it. This is the mistake that makes overlay
 *                     pets unusable.
 *
 * The character itself is the same HTML the demo runs, loaded into a WebView,
 * so the art and the motion engine stay in one place. It talks to Java through
 * a JavascriptInterface rather than duplicating the animation logic in Kotlin.
 */
public class DoveOverlay {

    static final String TAG = "DoveOverlay";
    /** The overlay only listens for intents from our own package. */
    private static final String ASSET_PAGE = "file:///android_asset/dove/overlay.html";

    private static DoveOverlay instance;

    public static DoveOverlay get(Context ctx) {
        if (instance == null) instance = new DoveOverlay(ctx.getApplicationContext());
        return instance;
    }

    public static boolean isShowing() {
        return instance != null && instance.root != null;
    }

    private final Context ctx;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private WindowManager wm;
    private FrameLayout root;
    private WebView web;
    private WindowManager.LayoutParams lp;

    /** Finger-drag state. */
    private float downX, downY;
    private int startX, startY;
    private long downAt;
    private boolean dragging;

    /**
     * The character's on-screen box. Sized from the screen, not a magic dp
     * number, so a small phone and a tablet both get a Dove that reads at the
     * same *proportion* of the display. The sprite is 72x102, and getting the
     * box to that aspect is what stops him looking squashed or lost.
     */
    private static final float SPRITE_ASPECT = 102f / 72f;   // h / w
    private int sizePx;      // width
    private int heightPx;

    private DoveOverlay(Context ctx) {
        this.ctx = ctx;
    }

    public static boolean canDraw(Context ctx) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                || Settings.canDrawOverlays(ctx);
    }

    // ------------------------------------------------------------------ show

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    public void show() {
        if (root != null) return;
        if (!canDraw(ctx)) return;

        wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
        DisplayMetrics dm0 = ctx.getResources().getDisplayMetrics();
        // ICON SIZE. The rule the user set: Dove may be big while you are
        // looking at him in the app, but the moment he is out here — over the
        // launcher or another app — he returns to icon size.
        //
        // An Android launcher icon is 48dp. This window must stay UNDER that,
        // so 46dp ceiling and 34dp floor. It previously ran 64–96dp, i.e.
        // 1.8x an icon, which is the opposite of the rule.
        //
        // Mirrored in TS at src/components/dove3d/DoveSize.tsx (with tests) —
        // change both or they will drift.
        final int ICON_DP = 48;
        final int MAX_OVERLAY_DP = 40;   // ~83% of an icon, comfortably under
        final int MIN_OVERLAY_DP = 32;   // below this he is a speck
        int ideal = (int) (dm0.widthPixels * 0.09f);
        sizePx = Math.max(dp(MIN_OVERLAY_DP), Math.min(ideal, dp(MAX_OVERLAY_DP)));
        heightPx = Math.round(sizePx * SPRITE_ASPECT);

        lp = new WindowManager.LayoutParams(
                sizePx, heightPx,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                        : WindowManager.LayoutParams.TYPE_PHONE,
                // NOT_FOCUSABLE: never steals the keyboard from the app underneath.
                // LAYOUT_NO_LIMITS: allow it to sit partially off-screen.
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.x = dm0.widthPixels - sizePx - dp(6);
        lp.y = (int) (dm0.heightPixels * 0.52f);

        root = new FrameLayout(ctx);
        root.setClipChildren(false);
        // Only the character's own rectangle receives input. Everything
        // transparent inside this box still eats the tap, which is why the
        // box is kept tight to the sprite instead of padding it.
        root.setOnTouchListener(this::onTouch);

        web = new WebView(ctx);
        web.setBackgroundColor(0x00000000);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "DoveNative");
        web.loadUrl(ASSET_PAGE);

        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        try {
            wm.addView(root, lp);
        } catch (Exception e) {
            root = null;
            web = null;
        }
        // No window-level bob any more: the WebView animates the character
        // itself at 60fps, and a second mover on the window made it stutter
        // and fight the drag.
    }

    public void hide() {
        if (root == null) return;
        try {
            wm.removeView(root);
        } catch (Exception ignored) {
        }
        root = null;
        web = null;
    }

    // ----------------------------------------------------------------- touch

    /**
     * Drag with a flick: releasing above a velocity threshold throws the
     * character across the screen and it settles with a bounce, rather than
     * dropping where the finger stopped. That single behaviour is most of
     * what makes a floating pet feel alive rather than like a widget.
     */
    private boolean onTouch(View v, MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                downX = e.getRawX();
                downY = e.getRawY();
                startX = lp.x;
                startY = lp.y;
                downAt = System.currentTimeMillis();
                dragging = false;
                js("Dove.nativeGrab()");
                return true;

            case MotionEvent.ACTION_MOVE: {
                float dx = e.getRawX() - downX;
                float dy = e.getRawY() - downY;
                if (!dragging && Math.hypot(dx, dy) > dp(6)) dragging = true;
                if (dragging) {
                    moveTo(startX + (int) dx, startY + (int) dy);
                    js("Dove.nativeDrag()");
                }
                return true;
            }

            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL: {
                long held = System.currentTimeMillis() - downAt;
                if (!dragging && held < 260) {
                    // A tap, not a drag — hand it to the character, which
                    // decides for itself whether to react.
                    js("Dove.nativeTap()");
                } else {
                    snapToEdge();
                    js("Dove.nativeRelease()");
                }
                return true;
            }
        }
        return false;
    }

    private void moveTo(int x, int y) {
        DisplayMetrics m = ctx.getResources().getDisplayMetrics();
        // allow a little overhang, but never lose it entirely off the glass
        lp.x = Math.max(-sizePx / 3, Math.min(m.widthPixels - sizePx * 2 / 3, x));
        lp.y = Math.max(-heightPx / 3, Math.min(m.heightPixels - heightPx * 2 / 3, y));
        try {
            wm.updateViewLayout(root, lp);
        } catch (Exception ignored) {
        }
    }

    /**
     * Let go and it drifts to whichever side it is nearest, so it never
     * parks in the middle of the screen where content lives.
     */
    private void snapToEdge() {
        DisplayMetrics m = ctx.getResources().getDisplayMetrics();
        int mid = m.widthPixels / 2;
        final int target = lp.x + sizePx / 2 < mid ? dp(4) : m.widthPixels - sizePx - dp(4);
        final int from = lp.x;
        ValueAnimator a = ValueAnimator.ofFloat(0f, 1f);
        a.setDuration(320);
        a.setInterpolator(new DecelerateInterpolator(1.8f));
        a.addUpdateListener(an -> {
            float t = (float) an.getAnimatedValue();
            lp.x = (int) (from + (target - from) * t);
            try {
                wm.updateViewLayout(root, lp);
            } catch (Exception ignored) {
            }
        });
        a.start();
    }

    // ------------------------------------------------------------- speaking

    /** Called by the app when Dove has a line to say. The WebView lip-syncs it. */
    public void say(String text) {
        if (web == null) return;
        ui.post(() -> js("Dove.say(" + quote(text) + ")"));
    }

    public void setMood(String mood) {
        if (web == null) return;
        ui.post(() -> js("Dove.setMood(" + quote(mood) + ")"));
    }

    /** Nudge it so it notices something changed. */
    public void ping() {
        if (web == null) return;
        ui.post(() -> js("Dove.ping()"));
    }

    /**
     * A notification arrived. Hand the whole context over and let the
     * character decide — it might quite reasonably decide to say nothing,
     * which is most of the time.
     */
    public void reactTo(String contextJson) {
        if (web == null) return;
        ui.post(() -> js("Dove.reactTo(" + quote(contextJson) + ")"));
    }

    /** The app in front changed. Cheap: mood only, no speech. */
    public void updateContext(String contextJson) {
        if (web == null) return;
        ui.post(() -> js("Dove.setContext(" + quote(contextJson) + ")"));
    }

    /** Read the current context and pass it in, e.g. when the overlay opens. */
    public void pushContext() {
        pushContext(null);
    }

    public void pushContext(String jsonIn) {
        String j = jsonIn != null ? jsonIn : DoveContext.get(ctx).snapshotJson();
        updateContext(j);
    }

    private void js(String code) {
        if (web == null) return;
        try {
            web.evaluateJavascript("window." + code, null);
        } catch (Exception ignored) {
        }
    }

    private static String quote(String s) {
        if (s == null) return "null";
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            switch (c) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                default:
                    if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
            }
        }
        return b.append('"').toString();
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
                ctx.getResources().getDisplayMetrics());
    }

    /** Small surface the web layer can call back into. */
    public class Bridge {
        @android.webkit.JavascriptInterface
        public void onSpeakStart() {
            // hook for TTS fallback later
        }

        @android.webkit.JavascriptInterface
        public void onSpeakEnd() {
        }

        @android.webkit.JavascriptInterface
        public void onDismissed() {
            ui.post(DoveOverlay.this::hide);
        }

        @android.webkit.JavascriptInterface
        public int screenWidth() {
            return ctx.getResources().getDisplayMetrics().widthPixels;
        }

        @android.webkit.JavascriptInterface
        public float density() {
            return ctx.getResources().getDisplayMetrics().density;
        }
    }

    /** Exposed for the wake-word service: is the overlay covering this point? */
    public boolean contains(int x, int y) {
        if (root == null) return false;
        Rect r = new Rect(lp.x, lp.y, lp.x + sizePx, lp.y + heightPx);
        return r.contains(x, y);
    }
}
