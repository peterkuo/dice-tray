# Dice Tray

Offline polyhedral (`D4`–`D100`) tabletop dice roller and exact probability distribution analyzer powered by the browser's Web Crypto API (`crypto.getRandomValues`).

## Key Features
- **Polyhedral Rack & Tabletop Formula Parser**: Roll `D4`, `D6`, `D8`, `D10`, `D12`, `D20`, `D100`, or custom `NdS` expressions with `kh` (keep highest), `kl` (keep lowest), `dl` (drop lowest), `dh` (drop highest), and `+/−` modifiers.
- **Exact Discrete Probability Distribution**: Computes 100% exact PMFs (including order-statistics DP for advantage/disadvantage and `4d6dl1`), displaying range, expected mean, an SVG distribution chart, and exact `P(Total ≥ Target)` percentage.
- **Transparent Per-Die Breakdown**: Geometric polyhedral SVG tiles clearly distinguish kept dice, dropped dice, natural maxes, and natural 1s.
- **18 Languages & Portable Offline HTML**: Complete localization (including RTL Arabic), plain-text & UTF-8 BOM CSV log export, and zero-network single-file HTML download.

## Verification
```bash
node tools/prepare-preview.mjs
node --test tools/verify.mjs tools/dice.test.mjs
node tools/state-test.mjs
```

## License
MIT © 2026 TaiOne
