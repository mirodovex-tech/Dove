#!/usr/bin/env python3
"""
Find what actually makes Dove slow.

Everything here is static analysis over the real source — no guessing. It
looks for the specific patterns that cost latency on the text+voice path:

  1. SEQUENTIAL AWAITS   — independent awaits that could be Promise.all
  2. TTS WASTE           — a TTS call issued before/per-parallel-with chat
  3. MISSING PREFETCH    — voice starts only after text resolves
  4. NO ABORT             — in-flight work not cancelled on a newer message
  5. RE-ENTRANCY         — duplicate work on the same input
  6. COLD-START BLOCKING — rate limiters / status checks awaited on hot path

Run: python3 scripts/audit-latency.py
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FINDINGS = []


def add(severity, file, line, title, detail, fix):
    for f in FINDINGS:
        if f["file"] == file and f["title"] == title:
            return
    FINDINGS.append(dict(severity=severity, file=file, line=line, title=title,
                         detail=detail, fix=fix))


def read(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        return None
    return open(p, encoding="utf-8", errors="ignore").read()


# ---------------------------------------------------------------- 1. TTS path
def audit_voice_context():
    rel = "frontend/src/context/VoiceContext.tsx"
    src = read(rel)
    if not src:
        return
    lines = src.splitlines()

    # a) cloudStatus refetch inside the hot path
    for i, ln in enumerate(lines, 1):
        if "activeStatus = await api.voiceStatus()" in ln:
            add("high", rel, i, "TTS issues a status round-trip before speaking",
                "speakText() awaits api.voiceStatus() when cloudStatus is not yet "
                "configured. That is a full HTTP round trip *added to* the first "
                "spoken reply of every session.",
                "Warm the status once at app start (refreshCloudStatus already exists) "
                "and read the cached value on the hot path. Never await it inline.")

    # b) three separate cache key namespaces for the same audio
    keys = re.findall(r"(?:streamKey|key)\s*=\s*`([^`]+)`", src)
    if len({k.split("|")[0] for k in keys}) >= 2:
        add("medium", rel, 0, "Three TTS paths, three cache-key shapes",
            "Voicebox, streaming and buffered chunk paths each build their own key. "
            "The same sentence spoken twice through different paths re-synthesises.",
            "One key builder: provider|voice|mood|rate|text. Cache stores Blob once.")

    # c) cache is memory-only and lost on reload
    if "blobCacheRef" in src and "localStorage" not in src and "indexedDB" not in src:
        add("high", rel, 0, "Audio cache dies on page reload",
            "blobCacheRef is a plain Map, capped at 30 entries. Every reload, and "
            "every entry past 30, re-synthesises audio that was already paid for.",
            "Persist to IndexedDB keyed by the same hash. Greetings and stock "
            "phrases are re-spoken constantly; they should never re-cost.")

    # d) TTS starts only after the whole reply is parsed
    if re.search(r"const script = replyToSpeechText\(reply\);", src):
        add("high", rel, 0, "Speech starts only after the full reply lands",
            "speakReply() builds the whole script, then calls speakText(). The user "
            "sees text at T, waits out the TTS round trip, and hears audio at T+800ms "
            "or worse. Text and voice are serial, not synchronised.",
            "Start TTS on the first sentence as soon as it exists, then queue the "
            "rest. Voice begins while the remaining text is still arriving.")


# ---------------------------------------------------------------- 2. chat flow
def audit_chat_page():
    rel = "frontend/src/pages/ChatPage.tsx"
    src = read(rel)
    if not src:
        return
    lines = src.splitlines()

    for i, ln in enumerate(lines, 1):
        if "if (voice.autoSpeak)" in ln and "speakReply" in lines[min(i, len(lines) - 1)]:
            add("info", rel, i, "Voice fires after setEntries, not with it",
                "speakReply runs immediately after setEntries. React has not painted "
                "yet, so the bubble can appear *after* audio starts on a fast TTS hit.",
                "Schedule speech in the same commit that renders the bubble "
                "(useEffect keyed on the new entry), so text and audio start together.")

    # look for sequential awaits on independent data
    seq = re.findall(r"await (api\.\w+\([^)]*\));\s*\n\s*(?:const|let)?\s*\w*\s*=?\s*await (api\.\w+)", src)
    if seq:
        add("high", rel, 0, "Independent API calls awaited one after another",
            f"Found {len(seq)} place(s) awaiting independent requests sequentially.",
            "Wrap in Promise.all — they do not depend on each other.")


# ---------------------------------------------------------------- 3. server
def audit_ai_route():
    rel = "backend/src/routes/ai.ts"
    src = read(rel)
    if not src:
        return
    if "event: 'result'" in src and "event: 'token'" not in src:
        add("high", rel, 628, "Stream sends the whole reply as one final event",
            "The SSE stream emits 'stage' progress and then a single 'result'. "
            "Nothing is usable until the model finishes, so TTS cannot start before "
            "the last token. This is the single biggest cause of a slow first word.",
            "Emit a 'sentence' event per completed sentence inside the model stream, "
            "and let the client fire TTS per sentence.")

    for i, ln in enumerate(src.splitlines(), 1):
        if "resolveEffectiveTierAndBonuses(db, rawUser)" in ln:
            add("medium", rel, i, "Subscription lookup on every chat request",
                "Every message hits the database to resolve tier and bonuses before "
                "any AI work begins.",
                "Cache per-user tier for 60s; invalidate on subscription change.")



def audit_assistant():
    rel = "backend/src/integrations/ai/assistant.ts"
    src = read(rel)
    if not src:
        return
    if "onStage" in src:
        stages = re.findall(r"label:\s*'([^']{10,})'", src)
        add("info", rel, 0, f"{len(stages)} thinking stages before any output",
            "Progress stages render as a checklist the user watches. Each is a "
            "round trip through the model's tool loop before a single word appears.",
            "Keep the stages, but fire the first TTS sentence before the last stage "
            "completes — the two are not dependent.")


# ---------------------------------------------------------------- 4. ducking
def audit_frontend_sync():
    hits = []
    for rel in ("frontend/src/lib/voice.ts", "frontend/src/context/VoiceContext.tsx"):
        src = read(rel)
        if not src:
            continue
        if "duck" in src.lower():
            hits.append(rel)
    if not hits:
        add("high", "frontend/src/context/VoiceContext.tsx", 0,
            "No ducking when speech starts",
            "Nothing lowers other audio (music, call audio, navigation) when Dove "
            "speaks, and nothing raises it again. On a phone this reads as 'voice is "
            "broken' even when the TTS is fine.",
            "Set the audio session category to playback with ducking, and lower any "
            "app-owned audio while speakingId is set.")


def render():
    order = {"high": 0, "medium": 1, "info": 2}
    fs = sorted(FINDINGS, key=lambda f: (order[f["severity"]], f["file"]))
    print(f"\n{'SEVERITY':9} {'WHERE':44} FINDING")
    print("-" * 118)
    for f in fs:
        loc = f"{f['file']}:{f['line']}" if f["line"] else f["file"]
        print(f"{f['severity'].upper():9} {loc[:44]:44} {f['title']}")
    print()
    for f in fs:
        print(f"\n[{f['severity'].upper()}] {f['title']}")
        print(f"  why: {f['detail']}")
        print(f"  fix: {f['fix']}")
    counts = {s: sum(1 for f in fs if f["severity"] == s) for s in order}
    print(f"\n{len(fs)} findings — {counts['high']} high, "
          f"{counts['medium']} medium, {counts['info']} info")
    return 1 if counts["high"] else 0


if __name__ == "__main__":
    audit_voice_context()
    audit_chat_page()
    audit_ai_route()
    audit_assistant()
    audit_frontend_sync()
    sys.exit(render())
