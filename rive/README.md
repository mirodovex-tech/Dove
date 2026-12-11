# Dove × Rive — how to work on this

Two commands. That is the whole loop.

```bash
python3 generate-scene.py          # mappings JSON -> project/scene.rml
cd project && rive . --verify      # compile, 0 errors or tell you why
```

Then look at it:

```bash
cd project && rive . --screenshot=../dove-shell.png --advance=2
```

Or, if you have a browser/desktop and want the live preview window:

```bash
cd project && rive .
```

## Install the CLI (once, per machine)

```bash
curl -fsSL https://releases.rive.app/cli/install.sh | sh
export PATH="$HOME/.rive/bin:$PATH"
```

Linux x86_64, macOS Apple Silicon, Windows. No account needed for any of the
above — authoring, verifying, inspecting and rendering are all free and offline.

## Turning it into a loadable .riv

```bash
rive login                    # approve a code at rive.app/device, any device
cd project && rive . --publish=local
cp build/dove_raccoon.riv ../../frontend/public/rive/dove_raccoon.riv
```

`--publish` is the only step that needs a session, because that is where Rive
signs the file. Free accounts publish with the Rive splash watermark; the
Cadet plan is $9/month for clean exports.

## Read FINDINGS.md before animating anything

It has the analysis that decides the scope: the 500 movements are **154
distinct visuals**, the 7 inputs **cannot address a specific movement**, and
`faceAndEyes` is a pure function of intensity while `posture` and `earsAndTail`
are not functions of anything. Section 3 has the fix.
