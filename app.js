import { Chess } from "./vendor/chess-esm-1.4.0.js";

const $ = id => document.getElementById(id);
const play = new Chess();
let game = play;
let reviewing = false, review, ply = 0, batch = null;
const values = { p:1, n:3, b:3, r:5, q:9, k:0 };
const board = document.querySelector("#board");
const status = document.querySelector("#status");
const elo = $("elo");
function showLevel() {
  const preset = elo.value === "1320" || elo.value === "1700";
  $("levelHint").textContent = preset
    ? "Rough bot comparison · Engine setting " + elo.value + "."
    : "Engine setting only. Chess.com ratings may differ.";
}
showLevel();
elo.onchange = () => {
  showLevel();
  $("notice").textContent = "New level applies to the next search. Book moves are unchanged.";
};
let player = "w";
let announced = false;
$("side").onchange = () => {
  if (play.history().length && !confirm("Changing sides starts a new game. Continue?")) {
    $("side").value = player === "w" ? "b" : "w";
    return;
  }
  player = $("side").value === "w" ? "b" : "w";
  reset();
};
$("result").onclose = () => {
  if ($("result").returnValue === "review") openPlay();
};
const moves = document.querySelector("#moves");
const promotion = document.querySelector("#promotion");
// Local Chessnut SVGs by Alexis Luengas (Apache 2.0).
function pieceSVG(piece) {
  const file = piece.color + piece.type.toUpperCase();
  return `<svg aria-hidden="true" viewBox="0 0 100 100">
    <image href="./pieces/${file}.svg" width="100" height="100"/>
  </svg>`;
}

// Audio starts only after a user gesture. Unsupported browsers stay silent.
let audio;
function enableAudio() {
  if ($("mute").checked || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume().catch(() => {});
  } catch { /* Audio is optional. */ }
}
document.addEventListener("pointerdown", enableAudio);
document.addEventListener("keydown", enableAudio);
$("mute").onchange = () => {
  if ($("mute").checked) audio?.suspend().catch(() => {});
  else enableAudio();
};
function playSound(move) {
  if (!audio || $("mute").checked || audio.state !== "running") return;
  const notes = game.isGameOver() ? [523, 659, 784] : game.inCheck() ? [660, 880]
    : move.captured ? [245, 145] : [375];
  notes.forEach((hz, i) => {
    const start = audio.currentTime + i * 0.085;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.setValueAtTime(hz, start);
    tone.frequency.exponentialRampToValueAtTime(hz * 0.9, start + 0.09);
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.07, start + 0.006);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.14);
  });
}

// The overlay uses board units, so resizing never requires a pixel calculation.
const arrow = $("arrow");
let recommendation = "";
function drawArrow() {
  arrow.style.display = "none";
  if (!reviewing || !$("showArrow").checked || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(recommendation)) return;
  function point(square) {
    const x = square.charCodeAt(0) - 97 + 0.5;
    const y = 8.5 - Number(square[1]);
    return review.flipped ? [8-x, 8-y] : [x,y];
  }
  const [x,y] = point(recommendation);
  const [u,v] = point(recommendation.slice(2));
  const length = Math.hypot(u-x,v-y);
  const neck = length - 0.39;
  const shape = arrow.firstElementChild;
  shape.setAttribute("transform", `translate(${x} ${y}) rotate(${Math.atan2(v-y,u-x)*180/Math.PI})`);
  shape.setAttribute("d", `M.15 -.075 H${neck} V-.21 L${length} 0 L${neck} .21 V.075 H.15 Z`);
  arrow.setAttribute("aria-label", "Best move " + recommendation);
  arrow.style.display = "block";
}
$("showArrow").onchange = drawArrow;
$("flip").onclick = () => {
  review.flipped = !review.flipped;
  render();
};

$("undo").onclick = () => {
  if (reviewing || !play.history({verbose:true}).some(m => m.color === player)) return;
  cancel();
  // Remove the reply if it arrived, then the player's move.
  if (play.turn() === player) play.undo();
  play.undo();
  play.setHeader("Result", "*");
  if (review?.linked) review.dirty = true;
  selected = motion = null;
  announced = false;
  $("notice").textContent = "";
  $("manual").hidden = true;
  render();
};

let motion;
function slide(from, to) {
  const piece = document.getElementById(to).querySelector("svg");
  const start = document.getElementById(from).getBoundingClientRect();
  const end = piece.parentElement.getBoundingClientRect();
  return piece.animate([
    { transform: `translate(${start.x - end.x}px, ${start.y - end.y}px)` },
    { transform: "translate(0, 0)" }
  ], { duration: 250, easing: "ease-in-out" });
}
const names = { k:"king", q:"queen", r:"rook", b:"bishop", n:"knight", p:"pawn" };
let engine, timer, selected;
let phase = "loading";

function render(move) {
  const history = reviewing ? route() : play.history({ verbose: true });
  const cursor = reviewing ? ply : history.length;
  const last = history[cursor - 1];
  const targets = selected ? game.moves({ square: selected, verbose: true }) : [];
  board.replaceChildren();
  const flipped = reviewing ? review.flipped : player === "b";
  $("bar").classList.toggle("flipped", flipped);
  board.setAttribute("aria-label", "Chessboard, " + (flipped ? "Black" : "White") + " at bottom");
  const trays = document.querySelectorAll(".tray");
  const imported = reviewing && !review.linked;
  const bottom = flipped ? "b" : "w";
  trays[0].firstElementChild.textContent = imported ? (flipped ? "White" : "Black")
    : bottom === player ? "Computer" : "You";
  trays[1].firstElementChild.textContent = imported ? (flipped ? "Black" : "White")
    : bottom === player ? "You" : "Computer";
  trays[0].lastElementChild.id = flipped ? "white" : "black";
  trays[1].lastElementChild.id = flipped ? "black" : "white";
  const rows = game.board();
  if (flipped) rows.reverse().forEach(row => row.reverse());
  for (const row of rows) {
    for (const piece of row) {
      const i = board.childElementCount;
      const file = (flipped ? "hgfedcba" : "abcdefgh")[i % 8];
      const rank = flipped ? 1 + Math.floor(i / 8) : 8 - Math.floor(i / 8);
      const square = file + rank;
      const button = document.createElement("button");
      button.className = "square";
      button.id = square;
      button.dataset.label = (i % 8 === 0 ? rank : "") + (i >= 56 ? file : "");
      if ((i % 8 + Math.floor(i / 8)) % 2) button.classList.add("dark");
      if (piece) button.innerHTML = pieceSVG(piece);
      const description = piece ? (piece.color === "w" ? "White " : "Black ") + names[piece.type] : "empty";
      button.setAttribute("aria-label", square + " " + description);
      if (square === selected) button.classList.add("selected");
      if (last && [last.from, last.to].includes(square)) button.classList.add("last");
      if (targets.some(move => move.to === square)) {
        button.classList.add("target");
        if (piece) button.classList.add("capture");
      }
      button.onclick = () => clickSquare(square);
      board.append(button);
    }
  }
  if (reviewing) board.append(arrow);
  drawArrow();
  if (move) playSound(move);
  if (move && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    motion = slide(move.from, move.to);
    const rank = move.to[1];
    if (move.flags.includes("k")) slide("h" + rank, "f" + rank);
    if (move.flags.includes("q")) slide("a" + rank, "d" + rank);
  }
  showCaptures(history.slice(0, cursor));
  if (reviewing) {
    showMoves(review.line, cursor <= shared(history, review.line) ? cursor : -1);
    showBranches();
  } else showMoves(history, cursor);
  if (reviewing) {
    $("start").disabled = $("prev").disabled = !ply;
    $("end").disabled = $("next").disabled = ply === history.length;
    $("position").textContent = ply ? last.san + " · " + ply + " / " + history.length : "Starting position";
    $("full").disabled = !review.line.length || phase === "error";
    return;
  }
  $("undo").disabled = !history.some(m => m.color === player);
  if (phase === "loading") status.textContent = "Loading engine…";
  else if (phase === "error") status.textContent = "Engine error. Check Console, then Reset.";
  else if (game.isCheckmate()) {
    const winner = game.turn() === player ? "Computer wins!" : "You win!";
    status.textContent = "Checkmate · " + winner;
    if (!announced) {
      announced = true;
      $("winner").textContent = winner;
      $("result").returnValue = "close";
      $("result").showModal();
    }
  }
  else if (game.isDraw()) status.textContent = game.isStalemate() ? "Stalemate" : "Draw";
  else if (phase === "thinking") status.textContent = "Computer is thinking…";
  else status.textContent = game.inCheck() ? "Your move · Check!" : "Your move";
}

function clickSquare(square) {
  if (motion?.playState === "running") return;
  if (game.isGameOver() || (!reviewing && (phase !== "ready" || game.turn() !== player))) return;
  const target = selected && game.moves({ square: selected, verbose: true })
    .find(move => move.to === square);
  if (!target) {
    selected = game.get(square)?.color === game.turn() && selected !== square ? square : null;
    render();
    document.getElementById(square).focus();
    return;
  }
  if (target.promotion) {
    promotion.returnValue = "";
    promotion.onclose = () => {
      if (promotion.returnValue) playHuman(square, promotion.returnValue);
    };
    promotion.showModal();
  } else playHuman(square);
}

function playHuman(to, promoteTo) {
  if (reviewing) {
    const move = game.moves({ square: selected, verbose: true })
      .find(m => m.to === to && m.promotion === promoteTo);
    if (move) tryMove(move);
    return;
  }
  const last = game.move({ from: selected, to, promotion: promoteTo });
  selected = null;
  $("notice").textContent = "";
  $("manual").hidden = true;
  if (!game.isGameOver()) computerMove();
  render(last);
}

function showCaptures(history) {
  let balance = 0;
  for (const p of game.board().flat()) {
    if (p) balance += values[p.type] * (p.color === "w" ? 1 : -1);
  }
  for (const color of ["b", "w"]) {
    const tray = $(color === "w" ? "white" : "black");
    const taken = history.filter(m => m.color === color && m.captured)
      .map(m => m.captured).sort((a,b) => "pnbrq".indexOf(a) - "pnbrq".indexOf(b));
    const lead = color === "w" ? balance : -balance;
    tray.innerHTML = taken.map(type => pieceSVG({ type, color: color === "w" ? "b" : "w" })).join("");
    if (lead > 0) tray.insertAdjacentHTML("beforeend", `<b>+${lead}</b>`);
    tray.setAttribute("aria-label", "Captured: " + (taken.map(t => names[t]).join(", ") || "none")
      + (lead > 0 ? "; ahead by " + lead : ""));
  }
}

function showMoves(line, cursor) {
  moves.replaceChildren();
  let row;
  line.forEach((m, index) => {
    if (!row || m.color === "w") {
      row = document.createElement("li");
      row.value = Number(m.before.split(" ")[5]);
      if (m.color === "b") row.innerHTML = '<button disabled>…</button>';
      moves.append(row);
    }
    const cell = document.createElement("button");
    cell.textContent = m.san;
    cell.dataset.ply = index + 1;
    cell.setAttribute("aria-current", index + 1 === cursor);
    cell.onclick = () => reviewing ? jump(index + 1, review.line) : openPlay(index + 1);
    row.append(cell);
    if (reviewing) mark(index + 1);
  });
  const active = moves.querySelector('[aria-current="true"]');
  moves.scrollTop = active ? active.offsetTop - moves.offsetTop - moves.clientHeight / 2 : 0;
}

function exportPGN() {
  const result = play.isCheckmate() ? (play.turn() === "w" ? "0-1" : "1-0")
    : play.isDraw() ? "1/2-1/2" : "*";
  play.setHeader("Result", result);
  return play.pgn();
}

$("copy").onclick = async () => {
  const text = exportPGN();
  try {
    await navigator.clipboard.writeText(text);
    $("notice").textContent = "PGN copied.";
  } catch {
    $("manual").hidden = false;
    $("manual").value = text;
    $("manual").select();
    $("notice").textContent = "Clipboard unavailable. Copy the selected PGN manually.";
  }
};

function setMode(analyze) {
  cancel();
  stopBatch();
  selected = null;
  reviewing = analyze;
  $("playPanel").hidden = analyze;
  for (const id of ["reviewPanel","controls","bar","lineTools"]) $(id).hidden = !analyze;
  $("play").setAttribute("aria-pressed", !analyze);
  $("analyze").setAttribute("aria-pressed", analyze);
  motion = null;
}

function load(source, index = 0) {
  const line = source.history({ verbose: true });
  const initial = line[0]?.before || source.fen();
  setMode(true);
  const prior = source === play && review?.linked ? review : null;
  const branches = (prior?.branches ?? []).filter(b => shared(b, line) < b.length);
  review = { linked: source === play, line, initial, tags: [], scores: [], position: new Chess(initial),
    flipped: prior?.flipped ?? (source === play && player === "b"),
    branches, active: null, labels: prior?.labels ?? new WeakMap() };
  ply = 0;
  $("error").textContent = $("report").textContent = "";
  jump(index);
}

function openPlay(index) {
  $("pgn").value = exportPGN();
  load(play, index ?? play.history().length);
}
$("current").onclick = () => openPlay();
$("load").onclick = () => {
  const parsed = new Chess();
  try {
    const text = $("pgn").value.trim().replace(/^\uFEFF/, "");
    if (!text) throw Error("Paste a game first.");
    parsed.loadPgn(text);
    if (!parsed.history().length && !parsed.getHeaders().FEN && !text.includes('[Result "*"]'))
      throw Error("No moves found.");
  } catch (err) {
    const at = err.location?.start;
    $("error").textContent = at
      ? `Invalid PGN at line ${at.line}, column ${at.column}. Check the notation and paste one game.`
      : "Invalid PGN. " + err.message.slice(0, 120);
    return;
  }
  load(parsed);
};

$("analyze").onclick = () => {
  if (reviewing) return;
  if (!review || (review.linked && (review.dirty || review.line.length !== play.history().length))) return openPlay();
  setMode(true);
  jump(ply);
};
$("play").onclick = () => {
  if (!reviewing) return;
  setMode(false);
  game = play;
  if (phase === "ready" && play.turn() !== player && !play.isGameOver()) computerMove();
  render();
};

// Each sideline stores the complete route, including the shared opening.
// The original game stays in review.line for full-game analysis.
function route() {
  return review.active ?? review.line;
}

function shared(a, b) {
  let n = 0;
  while (n < a.length && n < b.length && a[n].lan === b[n].lan) n++;
  return n;
}

function tryMove(move) {
  const current = route();
  const path = [...current.slice(0, ply), move];
  // Following a move already in the game or a saved line revisits it.
  let next = [review.line, current, ...review.branches].find(line =>
    shared(path, line) === path.length);
  if (!next) {
    if (review.active && ply === current.length) {
      current.push(move);
      next = current;
    } else {
      review.branches.push(path);
      next = path;
    }
  }
  jump(ply + 1, next);
}

function showBranches() {
  const panel = $("branches");
  panel.replaceChildren();
  const line = route();
  const fork = shared(line, review.line);
  $("backMain").hidden = !review.active;
  $("backMain").onclick = () => jump(Math.min(ply, fork), review.line);
  $("lineName").textContent = review.active
    ? "Sideline " + (review.branches.indexOf(line) + 1)
    : "Main line";
  $("hint").textContent = game.isGameOver() ? "Game over. Step back to try another move."
    : (game.turn() === "w" ? "White" : "Black") + " to move. Try an alternative on the board.";
  review.branches.forEach((branch, i) => {
    const row = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = "Sideline " + (i + 1);
    row.append(title);
    const start = shared(branch, review.line);
    for (let j = start; j < branch.length; j++) {
      const move = branch[j];
      const cell = document.createElement("button");
      const num = move.before.split(" ")[5];
      cell.textContent = (move.color === "w" ? num + "." : j === start ? num + "…" : "") + move.san;
      cell.setAttribute("aria-current", line === branch && ply === j + 1);
      cell.onclick = () => jump(j + 1, branch);
      const score = document.createElement("span");
      score.textContent = review.labels.get(move) || "";
      cell.append(score);
      row.append(cell);
    }
    panel.append(row);
  });
  const focus = panel.querySelector('[aria-current="true"]');
  if (focus) panel.scrollTop = focus.offsetTop - panel.clientHeight / 2;
}

function showEvaluation(score) {
  display(score);
  if (!score || !review.active || ply <= shared(route(), review.line)) return;
  review.labels.set(route()[ply - 1], score.label);
  const label = $("branches").querySelector('[aria-current="true"] span');
  if (label) label.textContent = score.label;
}

function jump(index, line = route()) {
  if (!reviewing || index < 0 || index > line.length) return;
  cancel();
  stopBatch();
  selected = null;
  const common = line === route() ? ply : shared(route(), line);
  const animate = index === ply + 1 && game === review.position && common >= ply;
  review.active = line === review.line ? null : line;
  // Keep repetition history even when stepping back across a draw.
  game = review.position;
  while (ply > Math.min(index, common)) { game.undo(); ply--; }
  while (ply < index) { game.move(line[ply]); ply++; }
  const m = line[ply - 1];
  recommendation = "";
  render(animate ? m : null);
  display(null);
  if (phase === "ready") evaluatePosition();
  else if (phase === "error") $("error").textContent = "Engine unavailable. Return to Play and reset.";
}
$("start").onclick = () => jump(0);
$("prev").onclick = () => jump(ply - 1);
$("next").onclick = () => jump(ply + 1);
$("end").onclick = () => jump(route().length);
document.addEventListener("keydown", e => {
  if (!reviewing || e.target.matches("textarea,input,select") || promotion.open || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    jump(ply + (e.key === "ArrowLeft" ? -1 : 1));
  }
});

// All scores are from White's perspective, in pawns. Mate has a separate label.
// Use the same nonlinear scale for the numbered ticks and the live score.
function evaluationPercent(value) {
  return 50 + 50 * Math.tanh(value / 5);
}
for (const value of [-5, -3, -1, 0, 1, 3, 5]) {
  const tick = document.createElement("span");
  tick.style.setProperty("--level", evaluationPercent(value) + "%");
  tick.textContent = value > 0 ? "+" + value : String(value);
  $("scale").append(tick);
}
function display(score) {
  $("score").textContent = $("barScore").textContent = score?.label ?? "…";
  $("bar").style.setProperty("--level", evaluationPercent(score?.value ?? 0) + "%");
}
function readScore(line, sign) {
  const match = line.match(/\bscore (cp|mate) (-?\d+)/);
  if (!match || /upperbound|lowerbound/.test(line)) return;
  const n = Number(match[2]) * sign;
  if (match[1] === "mate") return { value: Math.sign(n) * 100, label: (n < 0 ? "−" : "") + "M" + Math.abs(n) };
  const value = n / 100;
  return { value, label: (value >= .05 ? "+" : "") + (Math.abs(value) < .05 ? 0 : value).toFixed(1) };
}
function terminal(position) {
  if (position.isCheckmate()) return { value: position.turn() === "w" ? -100 : 100,
    label: position.turn() === "w" ? "0–1" : "1–0" };
  if (position.isDraw()) return { value: 0, label: "½–½" };
}
function command(line, end, initial) {
  const moves = line.slice(0, end).map(m => m.from + m.to + (m.promotion || ""));
  return "position fen " + initial + (end ? " moves " + moves.join(" ") : "");
}
function evaluatePosition() {
  const result = terminal(game);
  if (result) return showEvaluation(result);
  search(command(route(), ply, review.initial), "depth 12", game.turn(),
    (best, score) => {
      recommendation = best;
      drawArrow();
      showEvaluation(score);
    }, showEvaluation);
}

function mark(i) {
  const cell = moves.querySelector('[data-ply="' + i + '"]');
  cell.querySelector("em")?.remove();
  const tag = review.tags[i];
  if (!tag) return;
  const badge = document.createElement("em");
  badge.className = tag.toLowerCase();
  badge.textContent = tag;
  cell.append(badge);
}
function stopBatch() {
  if (batch) $("report").textContent = "Analysis stopped. Completed labels kept.";
  batch = null;
  $("progress").hidden = true;
  $("full").textContent = "Analyze Full Game";
}
$("full").onclick = () => {
  cancel();
  if (batch) {
    stopBatch();
    evaluatePosition();
    return;
  }
  if (review.active) {
    $("backMain").click();
    cancel();
  }
  review.tags = [];
  review.scores = [];
  showMoves(review.line, ply);
  batch = { position: new Chess(review.initial), i: 0 };
  $("full").textContent = "Stop Analysis";
  $("progress").hidden = false;
  $("progress").max = review.line.length + 1;
  if (phase === "ready") analyzeNext();
};

function analyzeNext() {
  const { i, position } = batch;
  const total = review.line.length;
  $("progress").value = i;
  $("report").textContent = `Analyzing position ${i + 1} of ${total + 1}…`;
  function done(best, score) {
    if (!score) {
      stopBatch();
      $("report").textContent = "No engine score. Please retry.";
      return;
    }
    review.scores[i] = score;
    if (i === ply) {
      recommendation = best || "";
      drawArrow();
      display(score);
    }
    if (i) {
      const sign = review.line[i - 1].color === "w" ? 1 : -1;
      const loss = sign * (review.scores[i - 1].value - score.value);
      review.tags[i] = loss > 2 ? "Blunder" : loss >= 1 ? "Mistake" : loss >= .5 ? "Inaccuracy" : "";
      mark(i);
    }
    if (i === total) {
      stopBatch();
      $("report").textContent = `Complete · ${total} half-moves · ${review.tags.filter(Boolean).length} flagged`;
      return;
    }
    position.move(review.line[i]);
    batch.i++;
    analyzeNext();
  }
  const result = terminal(position);
  if (result) done(null, result);
  else search(command(review.line, i, review.initial), "depth 11", position.turn(), done);
}

// Only one UCI search at a time. Drain the old bestmove before starting the latest request.
let active, pending;
function cancel() {
  clearTimeout(bookTimer);
  pending = null;
  if (active && !active.cancelled) {
    active.cancelled = true;
    engine.postMessage("stop");
  }
  if (phase === "thinking") phase = "ready";
}
function search(position, limit, color, done, update) {
  pending = { position, limit, sign: color === "w" ? 1 : -1, done, update };
  pump();
}
function pump() {
  if (active || !pending) return;
  active = pending;
  pending = null;
  // Fixed depth and a fresh search history keep review independent of play.
  engine.postMessage("setoption name UCI_LimitStrength value " + !reviewing);
  if (reviewing) engine.postMessage("ucinewgame");
  else engine.postMessage("setoption name UCI_Elo value " + elo.value);
  engine.postMessage(active.position);
  engine.postMessage("go " + active.limit);
}
// Both sides follow this shared book for up to eight full moves.
const openings = [
  "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O",
  "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7",
  "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 Re1 Bf5",
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7",
  "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 Be3 Bg7 Nc3 Nf6 Bc4 O-O Bb3 d6",
  "e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3 cxd4 Nxd4 Bc5",
  "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7",
  "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6 Nd5 Qd8",
  "e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6 Nc3 O-O",
  "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5",
  "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O",
  "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7",
  "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6 a3 Bxc3",
  "d4 f5 c4 Nf6 g3 g6 Bg2 Bg7 Nf3 O-O O-O d6 Nc3 Qe8 d5 Na6",
  "c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O",
  "c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 Nf6 O-O O-O d3 d6 a3 a6",
  "Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5 e4 Nc6 Re1 b5",
  "Nf3 Nf6 c4 g6 Nc3 Bg7 e4 d6 d4 O-O Be2 e5 O-O Nc6 d5 Na5",
  "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4 Ne5 Be2 d5",
  "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3 Nxc3 bxc3 c5",
  "e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4 d5 exd5 Bd6 d4 O-O",
  "e4 e5 Bc4 Nf6 d3 Bc5 Nf3 Nc6 O-O d6 c3 O-O Bb3 a6 Re1 Ba7",
  "e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7 Be2 O-O O-O Re8 Bf4 Bf8",
  "e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Be2 Nc6 O-O Be7 Be3 O-O",
  "e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 f4 e6 Nf3 Nge7 O-O O-O",
  "e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6 Qd2 Nf6 O-O-O Bb4",
  "e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nc6 c3 Nf6 Re1 e6 d4 cxd4",
  "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6 b4 cxd4 cxd4 Nf5",
  "e4 e6 d4 d5 Nd2 c5 exd5 exd5 Ngf3 Nc6 Bb5 Bd6 O-O Ne7 dxc5 Bxc5",
  "e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 O-O Bd3 Nbc6",
  "e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6 Be3 cxd4 Nxd4 Nxd4",
  "e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Bb4 cxd5 Nxd5 Bd2 Nc6",
  "e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6 O-O c5 d5 Rb8",
  "e4 g6 d4 Bg7 Nc3 d6 Be3 a6 Qd2 b5 f3 Nd7 O-O-O Bb7 h4 h5",
  "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Qe2 b5 Bb3 Bb7",
  "d4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 Bf5 Ngf3 e6 Be2 Bd6 Bg3 O-O",
  "d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O",
  "d4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 g6 Nc3 Bxa6 e4 Bxf1 Kxf1 d6",
  "d4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O Nc3 Ne4 Qc2 Nxc3",
  "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be3 Qa5",
  "d4 Nf6 Bg5 Ne4 Bf4 d5 e3 c5 Bd3 Nc6 Bxe4 dxe4 d5 Nb4 Nc3 Bf5",
  "d4 e6 c4 Nf6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5",
  "c4 Nf6 Nc3 e6 Nf3 Bb4 Qc2 O-O a3 Bxc3 Qxc3 b6 b4 Bb7 Bb2 d6",
  "c4 e6 Nc3 d5 d4 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3 c6 Nge2 Nbd7",
  "Nf3 c5 c4 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e6 g3 Qb6 Nb3 Bb4 Bg2 O-O",
  "g3 d5 Bg2 e5 d3 Nc6 Nf3 Nf6 O-O Be7 e4 O-O Nbd2 Re8 c3 a5",
  "b3 e5 Bb2 Nc6 e3 Nf6 Bb5 Bd6 Nf3 Qe7 O-O O-O d4 e4 Nfd2 a6",
  "f4 d5 Nf3 g6 e3 Bg7 Be2 Nf6 O-O O-O d3 c5 Qe1 Nc6 Nc3 d4",
  "Nc3 d5 e4 d4 Nce2 e5 Ng3 Nf6 Nf3 Nc6 Bb5 Bd6 O-O O-O d3 a6",
  "b4 e5 Bb2 Bxb4 Bxe5 Nf6 c4 O-O Nf3 d5 e3 Nc6 Bb2 Re8 Be2 dxc4"
].map(line => line.split(" "));

let bookTimer;
const previousReply = new Map();
function bookReply(line) {
  if (line.length >= 16) return;
  const replies = new Set();
  for (const variation of openings) {
    if (line.every((m, i) => variation[i] === m.san)) replies.add(variation[line.length]);
  }
  if (!replies.size) return;
  const choices = play.moves().filter(san => replies.has(san));
  const key = line[0]?.san ?? "start";
  if (line.length <= 1 && choices.length > 1) {
    const i = choices.indexOf(previousReply.get(key));
    if (i >= 0) choices.splice(i, 1);
  }
  return choices[Math.floor(Math.random() * choices.length)];
}

function computerMove() {
  phase = "thinking";
  const line = play.history({ verbose: true });
  const reply = bookReply(line);
  if (reply) {
    // Allow the player's 250 ms animation to finish first.
    bookTimer = setTimeout(() => {
      const move = play.move(reply);
      if (line.length <= 1) previousReply.set(line[0]?.san ?? "start", reply);
      phase = "ready";
      render(move);
    }, 300);
    return;
  }
  search(command(line, line.length, line[0].before), "movetime 750", play.turn(), move => {
    const last = play.move({ from: move.slice(0,2), to: move.slice(2,4), promotion: move[4] });
    phase = "ready";
    render(last);
  });
}
function receive(line) {
  if (line === "uciok") {
    console.log("Stockfish → uciok");
    engine.postMessage("ucinewgame");
    engine.postMessage("isready");
  } else if (line === "readyok") {
    console.log("Stockfish → readyok");
    clearTimeout(timer);
    phase = "ready";
    if (reviewing) {
      if (batch) analyzeNext();
      else evaluatePosition();
    } else {
      if (play.turn() !== player && !play.isGameOver()) computerMove();
      render();
    }
  } else if (active && !active.cancelled && line.startsWith("info ")) {
    const score = readScore(line, active.sign);
    if (score) {
      active.score = score;
      active.update?.(score);
    }
  } else if (active && line.startsWith("bestmove ")) {
    const job = active;
    active = null;
    if (!job.cancelled) job.done(line.split(" ")[1], job.score);
    pump();
  }
}
function fail(error) {
  clearTimeout(bookTimer);
  console.error("Stockfish error", error);
  clearTimeout(timer);
  engine?.terminate();
  active = pending = null;
  phase = "error";
  stopBatch();
  if (reviewing) $("error").textContent = "Engine unavailable. Return to Play and reset.";
  render();
}

function reset() {
  clearTimeout(bookTimer);
  clearTimeout(timer);
  engine?.terminate(); // Cancel any search from the previous game.
  motion = null;
  active = pending = null;
  $("manual").hidden = true;
  $("notice").textContent = "";
  if (review?.linked) review = null;
  announced = false;
  game.reset();
  selected = null;
  phase = "loading";
  render();
  try {
    // This build reads its WASM address from the worker URL fragment.
    const wasm = new URL("./vendor/stockfish-18-lite-single.wasm", import.meta.url);
    const url = new URL("./engine-worker.js", import.meta.url);
    url.hash = encodeURIComponent(wasm.href);
    const worker = new Worker(url);
    engine = worker;
    worker.onerror = event => { if (worker === engine) fail(event); };
    worker.onmessage = async event => {
      // A fast engine reply must not interrupt White's animation.
      if (!reviewing && String(event.data).startsWith("bestmove") && motion) {
        await motion.finished.catch(() => {});
      }
      if (worker !== engine || phase === "error") return;
      try { for (const line of String(event.data).split("\n")) receive(line.trim()); }
      catch (error) { fail(error); }
    };
    timer = setTimeout(() => fail("Startup timed out"), 30000);
    console.log("App → uci");
    worker.postMessage("uci");
  } catch (error) { fail(error); }
}

document.querySelector("#reset").onclick = reset;
reset();
