use cozy_chess::{util::*, *};
use std::{cell::RefCell, fmt::Write};

#[link(wasm_import_module = "host")]
extern "C" {
    fn emit(p: *const u8, n: usize);
    fn now() -> f64;
}
fn output(s: &str) {
    unsafe { emit(s.as_ptr(), s.len()) }
}
static mut INPUT: [u8; 256] = [0; 256];
#[no_mangle]
pub extern "C" fn buffer() -> *mut u8 {
    std::ptr::addr_of_mut!(INPUT).cast()
}
fn input(n: usize) -> String {
    // The synchronous caller writes at most 256 bytes before handing control back.
    if n > 256 {
        return String::new();
    }
    unsafe { String::from_utf8_lossy(std::slice::from_raw_parts(buffer(), n)).into_owned() }
}
fn moves(b: &Board) -> Vec<Move> {
    let mut v = Vec::with_capacity(48);
    b.generate_moves(|set| {
        v.extend(set);
        false
    });
    v
}
fn dead(b: &Board) -> bool {
    let minors = b.pieces(Piece::Bishop) | b.pieces(Piece::Knight);
    (b.occupied() ^ b.pieces(Piece::King)) == minors
        && (minors.len() <= 1
            || (b.pieces(Piece::Knight).is_empty()
                && [0x55aa55aa55aa55aau64, 0xaa55aa55aa55aa55]
                    .iter()
                    .any(|m| minors.0 & m == 0)))
}
fn describe(b: &Board, san: &str) -> String {
    let status = match b.status() {
        GameStatus::Won => "Checkmate",
        GameStatus::Drawn => "Draw",
        _ if dead(b) => "Insufficient material",
        _ => "",
    };
    format!("{b}|{san}|{status}")
}
// Grid is a8 through h1. Replay a legal move whenever possible so castling,
// en passant and the move counters survive ordinary board updates.
#[no_mangle]
pub extern "C" fn resolve(n: usize) {
    let data = input(n);
    let mut parts = data.split('|');
    let g = parts.next().unwrap_or("").as_bytes();
    if g.len() != 64 || !g.iter().all(|c| b".PNBRQKpnbrqk".contains(c)) {
        return;
    }
    let side = parts.next().unwrap_or("?");
    let mut pos = String::new();
    for row in g.chunks(8) {
        if !pos.is_empty() {
            pos.push('/')
        }
        let mut empty = 0u8;
        for &c in row {
            if c == b'.' {
                empty += 1;
                continue;
            }
            if empty > 0 {
                pos.push((48 + empty) as char);
                empty = 0
            }
            pos.push(c as char)
        }
        if empty > 0 {
            pos.push((48 + empty) as char)
        }
    }
    if let Some(old) = parts.next().and_then(|s| s.parse::<Board>().ok()) {
        if old.to_string().split_whitespace().next() == Some(&pos) {
            return output(&describe(&old, ""));
        }
        for m in moves(&old) {
            let mut next = old.clone();
            next.play_unchecked(m);
            if next.to_string().split_whitespace().next() == Some(&pos) {
                return output(&describe(&next, &display_san_move(&old, m).to_string()));
            }
        }
    }
    let mut rights = String::new();
    for (k, r, king, rook, ch) in [
        (60, 63, b'K', b'R', 'K'),
        (60, 56, b'K', b'R', 'Q'),
        (4, 7, b'k', b'r', 'k'),
        (4, 0, b'k', b'r', 'q'),
    ] {
        if g[k] == king && g[r] == rook {
            rights.push(ch)
        }
    }
    if rights.is_empty() {
        rights.push('-')
    }
    for turn in if side == "b" { ["b", "w"] } else { ["w", "b"] } {
        if let Ok(b) = format!("{pos} {turn} {rights} - 0 1").parse::<Board>() {
            return output(&describe(&b, ""));
        }
    }
}

const VALUE: [i32; 6] = [100, 320, 334, 505, 935, 0];
const MATE: i32 = 30000;
fn eval(b: &Board) -> i32 {
    let mut result = 0;
    let end = b.occupied().len() < 13;
    for color in [Color::White, Color::Black] {
        let mut score = 0;
        for p in Piece::ALL {
            let set = b.colored_pieces(color, p);
            if p == Piece::Bishop && set.len() > 1 {
                score += 28
            }
            score += VALUE[p as usize] * set.len() as i32;
            for sq in set {
                let x = sq.file() as i32;
                let y = sq.rank().relative_to(color) as i32;
                let center = 14 - (2 * x - 7).abs() - (2 * y - 7).abs();
                score += match p {
                    Piece::Pawn => y * y * 2 + center * 2,
                    Piece::Knight => center * 5,
                    Piece::Bishop => center * 3,
                    Piece::Rook => {
                        if y == 6 {
                            18
                        } else {
                            0
                        }
                    }
                    Piece::Queen => center,
                    Piece::King => {
                        if end {
                            center * 4
                        } else {
                            -center * 3 + if y == 0 && (x == 6 || x == 2) { 30 } else { 0 }
                        }
                    }
                };
            }
        }
        result += if b.side_to_move() == color {
            score
        } else {
            -score
        };
    }
    result
}
#[derive(Clone, Copy, Default)]
struct Entry {
    key: u64,
    best: Option<Move>,
    score: i16,
    depth: i8,
    bound: u8,
}
struct Search {
    table: Vec<Entry>,
    nodes: u32,
    deadline: f64,
    path: [u64; 32],
}
thread_local! {static ENGINE:RefCell<Search>=RefCell::new(Search{table:vec![Entry::default();1<<16],nodes:0,deadline:0.,path:[0;32]});}
fn capture(b: &Board, m: Move) -> bool {
    m.promotion.is_some()
        || b.colors(!b.side_to_move()).has(m.to)
        || (b.piece_on(m.from) == Some(Piece::Pawn) && m.from.file() != m.to.file())
}
fn order(b: &Board, m: Move, first: Option<Move>) -> i32 {
    if Some(m) == first {
        return -50000;
    }
    if b.colors(b.side_to_move()).has(m.to) {
        return -90;
    }
    let victim = b.piece_on(m.to).map_or(0, |p| VALUE[p as usize]);
    -(victim * 10 + m.promotion.map_or(0, |p| VALUE[p as usize]))
        + VALUE[b.piece_on(m.from).unwrap() as usize]
}
impl Search {
    fn visit(&mut self, b: &Board, d: i8, ply: usize, mut alpha: i32, beta: i32) -> Option<i32> {
        self.nodes += 1;
        if self.nodes & 511 == 0 && unsafe { now() } >= self.deadline {
            return None;
        }
        let key = b.hash();
        if self.path[..ply].contains(&key) || dead(b) {
            return Some(0);
        }
        self.path[ply] = key;
        let idx = (key as usize) & (self.table.len() - 1);
        let e = self.table[idx];
        let hit = e.key == key && e.best.is_some();
        if hit && d > 0 && e.depth >= d && e.score.abs() < 29000 && b.halfmove_clock() < 85 {
            let v = e.score as i32;
            if e.bound == 0 || (e.bound == 1 && v >= beta) || (e.bound == 2 && v <= alpha) {
                return Some(v);
            }
        }
        let check = !b.checkers().is_empty();
        // Standard chess has at most 218 legal moves. Keep room for composed positions.
        let mut stack = [Move {
            from: Square::A1,
            to: Square::A1,
            promotion: None,
        }; 256];
        let mut count = 0;
        let mut any = false;
        let quiet = d <= 0 && !check;
        b.generate_moves(|set| {
            any = true;
            for mv in set {
                if quiet && !capture(b, mv) {
                    continue;
                }
                if count == stack.len() {
                    return true;
                }
                stack[count] = mv;
                count += 1;
            }
            false
        });
        let list = &mut stack[..count];
        if !any {
            return Some(if check { -MATE + ply as i32 } else { 0 });
        }
        if b.halfmove_clock() >= 100 {
            return Some(0);
        }
        if d <= -5 {
            return Some(eval(b));
        }
        let start = alpha;
        let mut best = -MATE;
        let mut choice = None;
        if d <= 0 && !check {
            best = eval(b);
            if best >= beta {
                return Some(best);
            }
            alpha = alpha.max(best);
        }
        let hint = if hit { e.best } else { None };
        list.sort_unstable_by_key(|&m| order(b, m, hint));
        for &m in list.iter() {
            let mut child = b.clone();
            child.play_unchecked(m);
            let value = -self.visit(&child, d - 1, ply + 1, -beta, -alpha)?;
            if value > best {
                best = value;
                choice = Some(m)
            }
            alpha = alpha.max(value);
            if alpha >= beta {
                break;
            }
        }
        if d > 0 {
            self.table[idx] = Entry {
                key,
                best: choice,
                depth: d,
                score: best as i16,
                bound: if best <= start {
                    2
                } else if best >= beta {
                    1
                } else {
                    0
                },
            }
        }
        Some(best)
    }
    fn root(&mut self, b: &Board, d: i8, k: usize) -> Option<String> {
        self.path[0] = b.hash();
        let mut top = Vec::new();
        let mut list = moves(b);
        let e = self.table[b.hash() as usize & 65535];
        list.sort_unstable_by_key(|&m| order(b, m, if e.key == b.hash() { e.best } else { None }));
        let mut floor = -MATE;
        for &m in list.iter() {
            let mut child = b.clone();
            child.play_unchecked(m);
            let v = -self.visit(&child, d - 1, 1, -MATE, -floor)?;
            if v > floor {
                let mut continuation = String::new();
                let mut next = b.clone();
                next.play_unchecked(m);
                for _ in 1..d.min(6) {
                    let entry = self.table[next.hash() as usize & 65535];
                    if entry.key != next.hash() {
                        break;
                    }
                    if let Some(reply) = entry.best.filter(|&r| next.is_legal(r)) {
                        let _ = write!(
                            continuation,
                            " {},{}",
                            display_san_move(&next, reply),
                            display_uci_move(&next, reply)
                        );
                        next.play_unchecked(reply)
                    } else {
                        break;
                    }
                }
                top.push((v, m, continuation));
                top.sort_by_key(|&(score, _, _)| -score);
                top.truncate(k);
                if top.len() == k {
                    floor = top[k - 1].0
                }
            }
        }
        let mut out = format!("{}", self.nodes);
        for (i, (v, m, continuation)) in top.into_iter().enumerate() {
            if i == 0 {
                self.table[b.hash() as usize & 65535] = Entry {
                    key: b.hash(),
                    best: Some(m),
                    score: v as i16,
                    depth: d,
                    bound: 0,
                }
            }
            let white = if b.side_to_move() == Color::White {
                v
            } else {
                -v
            };
            let _ = write!(
                out,
                "|{white},{},{}",
                display_uci_move(b, m),
                display_san_move(b, m)
            );
            out.push_str(&continuation);
        }
        Some(out)
    }
}
#[no_mangle]
pub extern "C" fn search(n: usize, depth: i8, k: usize, budget: f64) {
    if let Ok(b) = input(n).parse::<Board>() {
        ENGINE.with(|cell| {
            let mut s = cell.borrow_mut();
            s.nodes = 0;
            s.deadline = unsafe { now() } + budget.clamp(1., 250.);
            if let Some(result) = s.root(&b, depth.clamp(1, 12), k.clamp(1, 3)) {
                output(&result)
            }
        });
    }
}
