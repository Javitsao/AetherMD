#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
DIST_DIR="$ROOT_DIR/dist"
APP_BUNDLE="$DIST_DIR/AetherMD.app"
BUILD_TMP="$ROOT_DIR/.build_tmp"
ICONSET_DIR="$BUILD_TMP/AppIcon.iconset"

echo "▸ Building AetherMD.app..."
rm -rf "$APP_BUNDLE" "$BUILD_TMP"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources"
mkdir -p "$ROOT_DIR/bin"
mkdir -p "$BUILD_TMP"

# 1. Generate AppIcon.icns
MOD_CACHE="/tmp/aethermd_modcache"
mkdir -p "$MOD_CACHE/swift" "$MOD_CACHE/clang"
export CLANG_MODULE_CACHE_PATH="$MOD_CACHE/clang"

swiftc -swift-version 5 -O \
  -module-cache-path "$MOD_CACHE/swift" \
  -Xcc -fmodules-cache-path="$MOD_CACHE/clang" \
  -framework AppKit -framework CoreGraphics \
  "$ROOT_DIR/native/make_icon.swift" -o "$BUILD_TMP/make_icon"
"$BUILD_TMP/make_icon" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"

# 2. Compile Native macOS Binary
swiftc -swift-version 5 -O \
  -module-cache-path "$MOD_CACHE/swift" \
  -Xcc -fmodules-cache-path="$MOD_CACHE/clang" \
  -framework AppKit \
  -framework WebKit \
  -framework UniformTypeIdentifiers \
  -framework CoreGraphics \
  "$ROOT_DIR/native/FileBridge.swift" \
  "$ROOT_DIR/native/WindowController.swift" \
  "$ROOT_DIR/native/main.swift" \
  -o "$APP_BUNDLE/Contents/MacOS/AetherMD"

# 3. Copy Info.plist & Offline Assets
cp "$ROOT_DIR/native/Info.plist" "$APP_BUNDLE/Contents/Info.plist"
cp -R "$ROOT_DIR/app" "$APP_BUNDLE/Contents/Resources/app"
cp -R "$ROOT_DIR/samples" "$APP_BUNDLE/Contents/Resources/samples"

# 4. Ad-hoc sign so Apple Silicon macOS executes cleanly without Gatekeeper quarantine issues
codesign --force --deep --sign - "$APP_BUNDLE"

# 5. Create CLI Launcher (bin/aether)
cat > "$ROOT_DIR/bin/aether" <<EOF
#!/usr/bin/env bash
set -euo pipefail
APP_PATH="$APP_BUNDLE"
if [ "\$#" -eq 0 ]; then
  open -a "\$APP_PATH"
else
  ARGS=()
  for p in "\$@"; do
    if [ -e "\$p" ]; then
      ARGS+=("\$(cd "\$(dirname "\$p")" && pwd)/\$(basename "\$p")")
    else
      ARGS+=("\$p")
    fi
  done
  open -a "\$APP_PATH" "\${ARGS[@]}"
fi
EOF
chmod +x "$ROOT_DIR/bin/aether"

rm -rf "$BUILD_TMP"
echo "✓ Built successfully: $APP_BUNDLE"
echo "✓ CLI launcher ready: $ROOT_DIR/bin/aether"
