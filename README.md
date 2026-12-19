# AetherMD — 高美感 × 科技感 × 極致實用 Markdown 閱讀器

**AetherMD** 是專為 macOS 打造的原生輕量級 Markdown 閱讀器（`Swift AppKit + WKWebView`），同時隨附零依賴 Python 3.14 瀏覽器備用伺服器。所有核心渲染引擎 100% 離線內嵌，無需 Node.js 或 Electron。

---

## 核心特色

- **雙科技風格自由切換（Visual Styles）**
  - **Precision Minimal**：致敬 Linear / Raycast / VisionOS 的玻璃擬態、1px 髮絲邊框、滑鼠微光追蹤與精準排版。
  - **CyberHUD**：幾何直角框、四角瞄準線（Corner Reticles）、戰術微網格、極細掃描線與 `[SYS::LIVE]` 遙測前綴。
- **四套高訂色彩主題（Color Themes）**
  - `Obsidian Glass`（深空曜石）、`Alabaster Paper`（暖白紙張）、`OLED Pure Ink`（純黑極客）、`Night City Cyber`（賽博夜城），可與任一視覺風格自由混搭。
- **極致閱讀與技術圖表艙**
  - YAML Frontmatter 自動轉化為科技感 Metadata 標頭卡片。
  - GitHub Alerts（`NOTE` / `TIP` / `IMPORTANT` / `WARNING` / `CAUTION`）、雜誌級表格、任務清單、腳註。
  - **KaTeX 數學公式**與 **Highlight.js 程式碼艙**（複製、行號、自動換行、長區塊摺疊）。
  - **Mermaid 互動畫布**：滾輪縮放、拖曳平移、一鍵全螢幕檢視、匯出 SVG；本機相對圖片支援 Lightbox 燈箱檢視。
  - **Reading Telemetry HUD + 右側光軌大綱雷達 + Live Pulse 熱重載**（外部編輯儲存立即零閃爍更新並鎖定原捲動位置）。
- **可選開關的分割即時編輯器（Split Live Editor）**
  - 預設為純淨 Read-First 模式，不出現編輯雜訊；需要時可在設定（`⌘,`）開啟，隨即解鎖 `⌘E` 左右分割即時預覽編輯與 `⌘S` 儲存。

---

## 快速建置與啟動

### 1. 建置原生 macOS App（`dist/AetherMD.app`）

```bash
chmod +x build.sh
./build.sh
```

建置完成後即可直接雙擊開啟 `dist/AetherMD.app`，或透過專案內的 CLI 啟動：

```bash
# 開啟展示文件
./bin/aether samples/welcome.md

# 開啟整個資料夾作為文件庫
./bin/aether ./samples
```

> 若想全域使用 `aether` 指令，可將其連結至 `/usr/local/bin`：
> `ln -sf "$(pwd)/bin/aether" /usr/local/bin/aether`

### 2. 瀏覽器模式備用啟動（Python 3.14）

```bash
python3 serve.py samples/welcome.md --port 8765
```

---

## 快捷鍵總表

| 快捷鍵 | 功能 |
| :--- | :--- |
| `⌘K` | 開啟 Command Palette 指令中樞 |
| `⌘F` | 文內即時高亮搜尋 |
| `⌘B` | 收合 / 展開左側檔案樹側邊欄 |
| `⌘\` | 切換 Zen 沉浸閱讀模式 |
| `⌘,` | 開啟偏好設定面板 |
| `⌘E` | 切換左右分割即時編輯器（需先於設定開啟） |
| `⌘S` | 儲存分割編輯器內容 |
| `⌘O` / `⇧⌘O` | 開啟檔案 / 開啟資料夾 |
| `⌘W` | 關閉目前分頁 |
| `⌘P` | 列印 / 匯出精緻 PDF |
| `⌘+` / `⌘-` / `⌘0` | 放大 / 縮小 / 重置閱讀字級 |
| `⌘1` – `⌘9` | 切換第 1–9 個分頁 |
