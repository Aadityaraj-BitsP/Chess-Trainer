# Trainer

A static chess trainer for playing against the computer and reviewing PGNs. Chess rules, audio and engine searches run locally in the browser. No build step, backend, CDN or API key is required.

## Run locally

Open the folder containing `index.html` in VS Code and choose **Open with Live Server**. Alternatively, run `python -m http.server 8000` in that folder and open [localhost](http://localhost:8000/). Use HTTP or HTTPS instead of opening the HTML file directly.

- **Play** lets you choose the computer's color and approximate strength. Undo removes your last move and the reply, if played. The computer keeps its first move when you play Black.
- **Analyze** accepts one PGN at a time. Use the arrow keys to step through the game, play alternative moves to create sidelines, and toggle the best-move arrow. Flip Board changes only the review orientation. Positive scores favor White.
- **Mute** silences the synthesized sounds. Audio requires a user interaction. Games and sidelines are held in memory. Copy PGN saves the played main line only.

## GitHub Pages

1. Put the contents of this folder in your repository root. Keep `index.html`, `style.css`, `app.js`, `engine-worker.js`, `pieces/` and `vendor/` together. Preserve filename case, this README and all license notices.
2. In **Settings → Pages**, choose **Deploy from a branch**, select the branch containing the files and choose **/(root)**. Save. See [GitHub's publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
3. Open the published URL with its trailing slash. In DevTools, check for `uciok` and `readyok`, no failed asset requests, and a WASM response with `Content-Type: application/wasm`. JavaScript files must be served as JavaScript. The single-threaded worker needs no COOP/COEP headers.

## Credits and source

- **Stockfish.js 18 Lite Single**, published as [stockfish 18.0.0](https://www.npmjs.com/package/stockfish/v/18.0.0), © 2026 Chess.com, LLC, based on [Stockfish](https://github.com/official-stockfish/Stockfish) by T. Romstad, M. Costalba, J. Kiiski, G. Linscott and contributors. Network by Linmiao Xu (linrock). The unmodified engine JS and WASM in `vendor/` are distributed under [GNU GPL version 3](vendor/stockfish-Copying.txt). [Corresponding source and build instructions at the package revision](https://github.com/nmrugg/stockfish.js/tree/3f5d4d17bee569cbec41d5f6abed23717eb17c01). Keep access to matching source alongside any binary distribution.
- [chess.js 1.4.0](https://github.com/jhlywa/chess.js) by Jeff Hlywa, [BSD-2-Clause](vendor/chess-LICENSE.txt). The local debug map includes its source files.
- [Chessnut SVG pieces](pieces/CREDITS.txt) by Alexis Luengas, [Apache 2.0](pieces/LICENSE.txt).
