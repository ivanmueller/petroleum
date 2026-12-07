# The new app's approved boards, frozen

Copies of the canvas boards the new app (`apps/console`) is built from, kept byte for byte as the canvas served them, so that a later change on a canvas never changes what was approved (F-456-2). Each file's name holds the canvas's version. Made-up records only; no picture of another product. They are design files, never served or bundled with an app.

| File | Canvas and board | Version | Approved | SHA-256 |
|---|---|---|---|---|
| `map-workspace-1796422605-a18d.dc.html` | https://claude.ai/artifact/2f9gjBYD8Fa7cHM4Hyxc8d, board "Side menu, new version (made-up records)" (`project/Rail.dc.html`) | 1796422605-a18d | The owner, 2026-12-04 (F-456) | `240b1e223487dec433b28e481d7a0cdb90161bf7df2213f47428c63cec6a0340` |
| `palette-neutral-tokens-1796407305-73a5.dc.html` | https://claude.ai/artifact/VBN4RQgHGZ2ysQmV5mwEGw, board "Neutral as tokens" (`project/Tokens.dc.html`) | 1796407305-73a5 | The owner, 2026-12-04 (F-455; `docs/DESIGN_REFERENCES.md`, "The palette") | `6568b73a0a5c541be7cda46851e1610013563a236aa87224644c7cf4e60a2e1b` |
| `well-statuses-1796435451-7dc5.dc.html` | https://claude.ai/artifact/2f9gjBYD8Fa7cHM4Hyxc8d, board "Well statuses, seven colours (made-up records)" (`project/WellStatuses.dc.html`) | 1796435451-7dc5 | The owner, 2026-12-05 (F-456) | `a5293a4807b477643c5e84839ae55d91c91d14b1ef40f48a1c574e6f198a5a0c` |
| `map-workspace-liquid-glass-1796497215-f2c1.dc.html` | https://claude.ai/artifact/2f9gjBYD8Fa7cHM4Hyxc8d, board "Amended, liquid glass variant (made-up records)" (`project/LiquidGlass.dc.html`) | 1796497215-f2c1 | The owner, 2026-12-05 (F-468, F-469) | `18b3929f0a0198584411d9d426c5ec619b1ce0a6b4a9354c3e32169a688b182c` |
| `map-wells-legs-1796510413-3e88.dc.html` | https://claude.ai/artifact/2f9gjBYD8Fa7cHM4Hyxc8d, board "Wells as dots or legs, shading, formations (made-up records)" (`project/WellsLegs.dc.html`) | 1796510413-3e88 | The owner, 2026-12-05 (F-475-2) | `a98330054dfce933c23c693ebd71f9130f6cb78cc961696f940ca2a94f661b40` |
| `map-menu-button-1796671571-45f5.dc.html` | https://claude.ai/artifact/2f9gjBYD8Fa7cHM4Hyxc8d, board "The menu behind a button, slides open (made-up records)" (`project/MenuButton.dc.html`) | 1796671571-45f5 | The owner, 2026-12-07 (F-490) | `5ff3199cde96570c5ea28ff8c7529bc8fe3ccdef9309b052e656c9f4f7e7f2a2` |
| `map-layers-column-1796676539-bdcd.dc.html` | https://claude.ai/artifact/2f9gjBYD8Fa7cHM4Hyxc8d, board "Layers as a column, legend behind a button, account in the top bar (made-up records)" (`project/LayersColumn.dc.html`) | 1796676539-bdcd | The owner, 2026-12-07 (F-491) | `9dfda1a112ea598f9bd4251f281033c870c304f66fbb9b89c70fe088be408488` |

**How they are used.** The build reads the board here, not the canvas. The files are written for the canvas's own runtime (`support.js`, `<x-dc>`, `{{ }}` bindings), which is not in the repository: read them as the design's source (layout, sizes, colours, states, wording, behaviour), not as a page to open. To see one live, open its canvas, and check the canvas still serves the same version; if it does not, the copy here holds.

**A change.** A new board, or a new version of one, is approved by the owner and added here as a new file with its version in its name, in its own pull request; a file here is never edited.
