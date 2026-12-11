# Reinstalling the Rive CLI

Deleted during a workspace cleanup on 2026-12-11 to save 144 MB. It is not
project data — one command brings it back.

```bash
curl -fsSL https://releases.rive.app/cli/install.sh | sh
export PATH="$HOME/.rive/bin:$PATH"
```

Then, from `dove/rive/`:

```bash
python3 build-animated.py                    # JSON -> project/scene.rml
cd project && rive . --verify                # 0 errors expected
rive . --screenshot=out.png --advance=40     # look at it
```

Nothing else is needed. `art/dove_art.json`, `scene.rml` and all the verifiers
are in git, so the build works the moment the binary is back.

## Also deleted (regenerable)

| Removed | Size | How to get it back |
|---|---|---|
| `~/.rive` | 144 MB | the command above |
| `dove-decisions/chipmunk/` | 52 MB | prototype art for the **rejected** direction — gone on purpose |
| `dove/frontend/dist`, `.vercel` | 9 MB | `npm run build` |
| `.android/cache` | 6 MB | rebuilt by Capacitor |
| image-search, Unselected files | 3.6 MB | throwaway search results |

`dove-decisions/chipmunk/*.png` — four 3 KB `alvin-*.png` sprites — were kept.
They are the only visuals left of the rejected chipmunk, and they cost nothing.
