# ♞ Chess Lite

I do not condone cheating. This is purely an educational program.

**Lightweight, open-source chess analysis for Chrome.** Explore a position on a Chess.com or Lichess analysis board, compare up to three Stockfish 18 lines, and export your board as PGN. The extension takes about **7.3 MB** unpacked. All evaluation runs locally.

[**Download Chess Lite for Chrome**](https://github.com/vibecoder859-stack/chess-lite/releases/latest/download/ChessLite-Stockfish.zip) · [Releases](https://github.com/vibecoder859-stack/chess-lite/releases) · [Report an issue](https://github.com/vibecoder859-stack/chess-lite/issues)

| Component | Role |
| --- | --- |
| Rust → WebAssembly | Reconstructs positions, tracks legal moves, and detects game endings |
| Stockfish 18 Lite → WebAssembly | Evaluates positions and calculates candidate moves |
| JavaScript · Manifest V3 | Reads the board, draws overlays, manages settings, and exports PGN |

## Install in Chrome

1. Download **ChessLite-Stockfish.zip** from the link above. Extract it somewhere permanent. Chrome needs the extracted folder to stay there.
2. Open `chrome://extensions` in Chrome 116 or later. If you have an older analyzer installed, disable it to prevent overlapping panels.
3. Turn on **Developer mode** in the upper right. Click **Load unpacked**.
4. Select the **ChessLite** folder containing `manifest.json`. If Chrome reports a missing manifest, open the next folder down.
5. Pin **Chess Lite · Stockfish 18** from the Extensions menu. Refresh any existing analysis tabs.

You can also use **Code → Download ZIP** on GitHub, extract the archive, and select the **ChessLite** subfolder. Both downloads include the compiled engine. You do not need Python, a Rust toolchain, a server, or an API key.

## Try your first position

Open the [Lichess analysis board](https://lichess.org/analysis) or [Chess.com analysis board](https://www.chess.com/analysis). Play **1. e4** and wait for the panel to say **Black to move**. Compare the candidate replies and follow a line by moving the pieces yourself.

- **Read the score.** Positive values favor White. A score of −0.50 favors Black by about half a pawn. M3 means a forced mate in three.
- **Follow the arrows.** The highlighted arrow shows the top move. Blue arrows show alternatives. Turn on **Show expected reply** to see the predicted response in red.
- **Move the panel.** Drag the header or press the minus button to collapse it.
- **Correct the turn.** Click the side-to-move label if you opened a position midgame and the turn is wrong. This starts a fresh move history.
- **Save a study.** Click **PGN ↓** to download the moves observed since the starting position. Skipping positions can restart the history.

**Fair play** — Use Chess Lite for analysis, post-game review, and practice where engine assistance is allowed. The extension can detect boards outside analysis pages. Turn it off before playing against other people.

## Tune performance

Open the pinned extension to adjust the settings. The default is **500 ms**, **depth 18**, and **3 lines**. Search stops at the time budget or depth limit, whichever comes first. Try one line for faster feedback or two seconds to explore a complex position. Select **Reset settings** to restore the defaults.

In a headless Chrome test, the bundled Stockfish worker returned three opening lines at depth 16 in a 500 ms search and found **Qg7#** in a separate mate-in-one position. Results vary by hardware. These tests used sample positions. Live site layouts can change.

## Troubleshooting and privacy

- **No panel?** Check that analysis is enabled, refresh the page, and try a standard chess analysis board. The extension watches the first supported board it finds.
- **Wrong position?** Replay from the starting position. A static board cannot always reveal castling rights, en passant, or the correct turn.
- **Engine error?** Confirm that the folder contains both Stockfish files, reload the extension, and refresh the board. Try a longer search time.
- **Updating?** Replace the extracted files, click **Reload** on the extension card, then refresh your tabs.

The extension reads board elements on Chess.com and Lichess, stores preferences locally, and runs Stockfish in an offscreen worker. The popup queries the active tab for status. The extension sends no positions to an analysis service. Loading the chess websites still requires their normal network access.

## Build from source

The ready-to-run extension is in [ChessLite](ChessLite). To rebuild the Rust module and compressed opening book, install Rust via rustup and Node.js 22 or newer. Run these commands at the repository root.

```sh
rustup target add wasm32-unknown-unknown
cargo build --locked --release --target wasm32-unknown-unknown
node pack.js
node test.js
```

Load the resulting **ChessLite** folder using the installation steps above. The Rust crate includes an earlier experimental search implementation. This version calls its board resolver only. Stockfish handles every displayed evaluation.

I do not condone cheating. This is purely an educational program.


## License and credits

Chess Lite is open source under [GPL-3.0-only](LICENSE). Contributions and reproducible bug reports are welcome. Include your Chrome version, the analysis page, and a sample FEN when possible.

- [Stockfish.js 18 Lite release](https://github.com/nmrugg/stockfish.js/releases/tag/v18.0.0) · [Corresponding source and build instructions](https://github.com/nmrugg/stockfish.js/tree/v18.0.0) · [Source archive](https://github.com/nmrugg/stockfish.js/archive/refs/tags/v18.0.0.zip). The two upstream Lite files are unchanged apart from their filenames.
- [cozy-chess](https://github.com/analog-hors/cozy-chess) supplies Rust move generation. [chess.js](https://github.com/jhlywa/chess.js) formats Stockfish variations.
- See [third-party notices](ChessLite/THIRD-PARTY.txt) for attribution and license details.
