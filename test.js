const fs = require('node:fs');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const file = name => fs.readFileSync('ChessLite/' + name);
const hash = name => crypto.createHash('sha256').update(file(name)).digest('hex');
assert.equal(hash('stockfish.js'), 'f79e667c9d56ee768aca35e8343f91548ceef6a732f67cd82f267cf9eab7f665');
assert.equal(hash('stockfish.wasm'), 'd50136919dcd90e75eb8df78b255d47d618962b670028b38961343f6eb409174');
assert(WebAssembly.validate(file('stockfish.wasm')));
assert.deepEqual(JSON.parse(zlib.gunzipSync(file('openings.bin'))), JSON.parse(fs.readFileSync('eco.json')));
const moduleBytes = zlib.gunzipSync(file('engine.bin'));
let value;
const {exports: board} = new WebAssembly.Instance(new WebAssembly.Module(moduleBytes), {
  host: {now: () => performance.now(), emit: (p,n) => {value=Buffer.from(board.memory.buffer,p,n).toString();}}
});
const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const data = Buffer.from('rnbqkbnrpppppppp....................P...........PPPP.PPPRNBQKBNR|b|' + fen);
new Uint8Array(board.memory.buffer,board.buffer(),data.length).set(data);
board.resolve(data.length);
assert.match(value,/ b KQkq e3 0 1\|e4\|$/);
console.log('Stockfish checksums, opening book and Rust board tracking passed.');
