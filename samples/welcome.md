---
title: AetherMD — 精密儀器級 Markdown 閱讀器
subtitle: 當頂級出版品中英排版美學，遇見極致流暢的科技感閱讀體驗
author: AetherMD Design Lab
date: 2026-12-19
version: v1.0.0
tags:
  - Markdown
  - macOS Native
  - Typography
  - CyberHUD
  - Precision Minimal
---

# 歡迎來到 AetherMD

這份文件不只是歡迎頁面，更是一份完整的**渲染與互動能力展示艙**。無論你平時閱讀的是 AI 研究論文、系統架構規格、開發筆記還是日常技術文件，AetherMD 都致力於讓每一頁純文字都像高訂出版品一樣賞心悅目。

> [!TIP]
> **立即體驗雙重科技美學！**
> 點擊右上角工具列的風格膠囊，即可在 **Precision Minimal（精密極簡）** 與 **CyberHUD（賽博龐克儀表板）** 之間瞬時切換；也可按下 `⌘K` 開啟指令中樞，或按下 `⌘,` 在設定中切換 4 套高訂色彩主題與開啟「可選分割即時編輯器」。

---

## 1. 核心能力矩陣與實用工作流

| 維度 | 核心亮點 | 快速操作 |
| :--- | :--- | :--- |
| **美感工藝** | 中英混排黃金行距、4 套高訂主題、Metadata 標頭卡片、環境微光追蹤 | `⌘K` 切換主題與字體 |
| **雙重風格** | **Precision Minimal**（Linear/VisionOS 質感）× **CyberHUD**（戰術網格與角標儀表板） | 頂部風格切換鍵 |
| **科技互動** | 右側光軌大綱雷達、Telemetry 即時遙測儀、Mermaid 縮放畫布、KaTeX 公式 | 右側滑過展開目錄 |
| **即時重載** | 外部編輯器儲存後自動零閃爍更新並鎖定原捲動位置，`LIVE` 燈號脈動 | 外部編輯並儲存 `.md` |
| **可選編輯** | 預設純淨閱讀模式；於設定開啟後可用 `⌘E` 叫出左右分割即時編輯器 | `⌘,` → 啟用分割編輯 |
| **輸出分享** | 原生 `⌘P` 精緻 PDF 排版、匯出單檔獨立 HTML、一鍵複製 Rich Text | `⌘P` / `⌘K` |

欲查看完整快捷鍵一覽、CLI 指令與編輯器說明，請直接點擊這份相對路徑文件連結：👉 [架構與快速鍵完全指南](./guide.md)。

---

## 2. 語意提示卡片（GitHub Alerts）

> [!NOTE]
> **精密排版系統**：中文字元與西文數字之間保持舒適呼吸感，段落最大寬度支援 **專注 (`68ch`)**、**舒適 (`84ch`)** 與 **全幅 (`100%`)** 三段切換。

> [!IMPORTANT]
> **100% 本機離線運行**：所有解析引擎（Marked、Highlight.js、KaTeX 字型、Mermaid、DOMPurify）皆已完整內嵌於套件中，不依賴外部網路也能流暢顯示複雜架構圖與數學公式。

> [!WARNING]
> **相對路徑資源安全保護**：點擊文章內的相對路徑圖片（見下方架構圖）支援懸浮 Lightbox 燈箱檢視；點擊外部網頁連結則會安全交由系統預設瀏覽器開啟。

> [!CAUTION]
> **外部修改衝突保護**：若你啟用了內建分割編輯器且有尚未儲存的修改，當外部程式同時更動同一個檔案時，AetherMD 會主動跳出提示避免直接覆蓋你的心血。

---

## 3. 本機圖片與 Lightbox 燈箱測試

下面這張系統架構圖是透過相對路徑 `./assets/aether-diagram.svg` 載入的本機向量圖。**試著點擊圖片**，即可開啟全螢幕 Lightbox 燈箱放大檢視細節：

![AetherMD Dual-Layer Reading Engine](./assets/aether-diagram.svg)

---

## 4. 數學公式排版（KaTeX 毫秒級渲染）

行內公式支援如質能方程式 $E = mc^2$、Euler 恆等式 $e^{i\pi} + 1 = 0$，以及複雜的注意力機制縮放點積公式（Scaled Dot-Product Attention）：

$$
\text{Attention}(Q, K, V) = \text{softmax}\left(\frac{QK^T}{\sqrt{d_k}}\right)V
$$

同時也完整支援多行對齊矩陣與傅立葉變換：

$$
\hat{f}(\xi) = \int_{-\infty}^{\infty} f(x)\, e^{-2\pi i x \xi}\, dx \quad \Longleftrightarrow \quad f(x) = \int_{-\infty}^{\infty} \hat{f}(\xi)\, e^{2\pi i x \xi}\, d\xi
$$

請注意一般金額寫法如 \$100 或 \$250 也不會誤判為數學公式，確保商務與技術文件雙重準確。

---

## 5. 互動式技術架構圖（Mermaid 可縮放畫布）

將滑鼠移至下方圖表右上角，可進行 **放大 / 縮小 / 重置視角 / 全螢幕展開 / 匯出 SVG**；按住 `⌘`（或 `Ctrl`）滾動滑鼠滾輪亦可縮放，並可用滑鼠拖曳平移畫布。

```mermaid
flowchart LR
    User["外部編輯器 / Finder 拖放"] -->|儲存或開啟| Shell["macOS Swift 原生外殼"]
    Shell -->|DispatchSource 即時監控| Bridge["統一 Bridge 通訊層"]
    Shell -->|aether:// 協定串流| Assets["本機相對圖片與資源"]
    Bridge --> Parser["Markdown + YAML + KaTeX 解析"]
    Parser --> Capsule["互動程式碼艙 & Mermaid 畫布"]
    Capsule --> Theme["Precision Minimal / CyberHUD 渲染"]
```

時序圖同樣能自動適應目前的深淺主題與 Cyber 霓虹配色：

```mermaid
sequenceDiagram
    autonumber
    participant Editor as VS Code / 外部編輯器
    participant Watcher as Swift FileWatcher
    participant Core as AetherMD Core
    participant HUD as Telemetry HUD

    Editor->>Watcher: 寫入並原子置換 README.md
    Watcher->>Core: 推送 onExternalFileChanged(path, content)
    Core->>Core: 記錄目前捲動位置 & 增量重繪 DOM
    Core->>HUD: 觸發 LIVE 脈衝燈號與章節進度更新
```

---

## 6. 高質感程式碼艙（Code Capsule）

每個程式碼區塊皆配備：**語言標籤、行數統計、一鍵複製、行號開關、自動換行切換**；超過 35 行的長區塊還會貼心提供**智慧摺疊展開**：

```swift
import Foundation

/// 示範 AetherMD 原生 Swift 橋接檔案監控概念
struct LivePulseMonitor {
    let targetURL: URL
    private(set) var lastModified: Date?

    mutating func pollChange() -> String? {
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: targetURL.path),
              let modified = attrs[.modificationDate] as? Date else {
            return nil
        }
        guard lastModified != modified else { return nil }
        lastModified = modified
        return try? String(contentsOf: targetURL, encoding: .utf8)
    }
}
```

下面是一個超過 35 行的 TypeScript 範例，用來展示**長程式碼自動摺疊功能**（點擊底部按鈕即可展開完整原始碼）：

```typescript
interface TelemetrySnapshot {
  readonly filePath: string;
  readonly activeHeadingId: string | null;
  readonly activeHeadingText: string;
  readonly progressPercent: number;
  readonly words: number;
  readonly cjkChars: number;
  readonly remainingMinutes: number;
}

class ReadingTelemetryEngine {
  private lastPulseAt = 0;
  private readonly wordsPerMinute = 260;

  public compute(
    scrollTop: number,
    scrollHeight: number,
    clientHeight: number,
    totalUnits: number,
    headings: Array<{ id: string; text: string; offsetTop: number }>,
    filePath: string
  ): TelemetrySnapshot {
    const maxScroll = Math.max(1, scrollHeight - clientHeight);
    const ratio = Math.min(1, Math.max(0, scrollTop / maxScroll));
    const progressPercent = Math.round(ratio * 100);

    let activeHeading: { id: string; text: string } | null = null;
    for (const h of headings) {
      if (h.offsetTop <= scrollTop + 96) {
        activeHeading = h;
      } else {
        break;
      }
    }

    const totalMinutes = Math.max(1, Math.ceil(totalUnits / this.wordsPerMinute));
    const remainingMinutes = Math.max(0, Math.ceil(totalMinutes * (1 - ratio)));

    return {
      filePath,
      activeHeadingId: activeHeading?.id ?? null,
      activeHeadingText: activeHeading?.text ?? "文件頂部",
      progressPercent,
      words: totalUnits,
      cjkChars: totalUnits,
      remainingMinutes
    };
  }

  public triggerLivePulse(element: HTMLElement): void {
    const now = performance.now();
    if (now - this.lastPulseAt < 250) return;
    this.lastPulseAt = now;
    element.classList.remove("is-pulsing");
    void element.offsetWidth;
    element.classList.add("is-pulsing");
  }
}
```

---

## 7. 待辦任務清單與腳註支援

- [x] 建立原生 macOS `AetherMD.app` 毛玻璃視窗與 `.md` 雙擊開檔關聯
- [x] 實作 `Precision Minimal` 與 `CyberHUD` 雙風格系統及 4 套高訂主題
- [x] 支援右側光軌大綱雷達、`⌘K` 指令中樞與 `⌘F` 文內高亮搜尋
- [x] 支援可選開關的分割即時編輯器（設定中開啟後以 `⌘E` 切換）
- [ ] 拖入你自己的筆記資料夾或設計文件，開始享受閱讀[^1]

[^1]: 你隨時可以透過左上角「開啟資料夾」或直接將任何資料夾 / `.md` 檔案拖進視窗，建立屬於你的本機文件庫檢視環境。
