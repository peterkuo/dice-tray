# 交接紀錄：`dice-tray`（多面骰盤）

## 1. 目前版本與狀態
- **版本**：`v001`
- **發布狀態**：**待 GH 發布員**（已通過全套機械硬防線與獨立評審團 2.1 初審 **95 / 100**，並已完成全部 3 項 P2 精進修繕與複驗，完成本機乾淨 `git commit`、Local `catalog.mjs` 登記、`R223` `knowledge-links` 宣告與 `audit.mjs` 建檔，依單線解耦規範不自行執行 `gh repo create`）。
- **公開清單 1 行介紹草稿**：支援 D4–D100 多面骰、優勢／去低（`kh/kl/dl`）複合算式與順序統計量精確達標率分佈圖的離線擲骰工具。

## 2. 品質閘門與評審團 2.1 驗收實證
- **R219 測試範圍矩陣**：[tools/test-profile.json](../tools/test-profile.json)（`general` 雙端主力，21 項全確認）
- **產品故事與公開證據**：[docs/PRODUCT-STORY.md](PRODUCT-STORY.md)、[docs/KNOWLEDGE.md](KNOWLEDGE.md)
- **自動化硬防線**：
  - `node --test tools/verify.mjs tools/dice.test.mjs`：**24 / 24 PASS**
  - `node tools/state-test.mjs`：**PASS**（順序統計量 PMF 機率守恆 $\sum P = 1$ 與 320 次多面骰邊界不變量全綠）
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict`：**0 error, 0 warning**
  - `node ../webapp-kit/tools/stability-smoke.mjs .`：**8 / 8 gates PASS**
  - 隔離 Chromium 實測（`1280×800`、`390×844`、`844×390`、`740×360`、`file://` `offline.html`、`?lang=de`、`?lang=ar` RTL、`R257` 切語系保留自訂算式）：**全數通過**
- **獨立評審團 2.1（Jury 2.1 `9db11593`）初審結果**：**95 / 100（0 P0 / 0 P1 / 3 P2）**
  - 已順手吸收並修復全部 3 項 P2 細節：
    - `DICE-01`：`.pmf-svg` 補 `direction: ltr;` 消除 RTL 語系下 SVG `text-anchor="end"` 最大值座標裁切。
    - `DICE-02`：負向減骰項（`d.sign < 0`，如 `1d20 - 1d4`）於骰磚、明細、純文字與 CSV 均完整標示負號，且僅正向骰觸發大滿貫色框。
    - `DICE-03`：`normalizeFormulaText` 支援全形英文字母 `[Ａ-Ｚａ-ｚ]` 正規化（如 `２ｄ２０ｋｈ１`），且算式無效或大骰池近似態下收合空 `#pmfSvg` 並停用 DC 步進器。

## 3. 下一步（交由常駐 GH 發布員）
1. 建立遠端儲存庫 `dice-tray` 並推送 `main`、啟用 GitHub Pages。
2. 執行線上 `pages-smoke` 並投遞 `directory-queue` 上架公開清單。
