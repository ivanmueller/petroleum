# The new app's approved boards, frozen

Copies of the canvas boards the new app (`apps/console`) is built from, kept byte for byte as the canvas served them, so that a later change on a canvas never changes what was approved (F-456-2). Each file's name holds the canvas's version. Made-up records only; no picture of another product. They are design files, never served or bundled with an app.

| File | Canvas and board | Version | Approved | SHA-256 |
|---|---|---|---|---|
| `map-workspace-1796422605-a18d.dc.html` | https://claude.ai/artifact/2f9gjBYD8Fa7cHM4Hyxc8d, board "Side menu, new version (made-up records)" (`project/Rail.dc.html`) | 1796422605-a18d | The owner, 2026-12-04 (F-456) | `240b1e223487dec433b28e481d7a0cdb90161bf7df2213f47428c63cec6a0340` |
| `palette-neutral-tokens-1796407305-73a5.dc.html` | https://claude.ai/artifact/VBN4RQgHGZ2ysQmV5mwEGw, board "Neutral as tokens" (`project/Tokens.dc.html`) | 1796407305-73a5 | The owner, 2026-12-04 (F-455; `docs/DESIGN_REFERENCES.md`, "The palette") | `6568b73a0a5c541be7cda46851e1610013563a236aa87224644c7cf4e60a2e1b` |

**How they are used.** The build reads the board here, not the canvas. The files are written for the canvas's own runtime (`support.js`, `<x-dc>`, `{{ }}` bindings), which is not in the repository: read them as the design's source (layout, sizes, colours, states, wording, behaviour), not as a page to open. To see one live, open its canvas, and check the canvas still serves the same version; if it does not, the copy here holds.

**A change.** A new board, or a new version of one, is approved by the owner and added here as a new file with its version in its name, in its own pull request; a file here is never edited.
