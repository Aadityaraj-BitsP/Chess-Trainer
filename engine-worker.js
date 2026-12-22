// Classic worker. Stockfish installs its own message listener and sends UCI
// lines back with postMessage. app.js supplies the WASM URL in location.hash.
importScripts("./vendor/stockfish-18-lite-single.js");
