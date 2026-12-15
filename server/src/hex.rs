/// Axial hex grid helpers (pointy-top axial `(q, r)`).

pub const HEX_DIRS: [(i32, i32); 6] = [
    (1, 0),
    (1, -1),
    (0, -1),
    (-1, 0),
    (-1, 1),
    (0, 1),
];

/// Encodes `(q, r)` into a stable `u64` primary key.
pub fn encode_hex_id(q: i32, r: i32) -> u64 {
    let hi = (q as u32) as u64;
    let lo = (r as u32) as u64;
    (hi << 32) | lo
}

/// Axial hex distance between `(q1, r1)` and `(q2, r2)`.
pub fn hex_distance(q1: i32, r1: i32, q2: i32, r2: i32) -> i32 {
    let dq = q1 - q2;
    let dr = r1 - r2;
    let ds = -q1 - r1 - (-q2 - r2);
    dq.abs().max(dr.abs()).max(ds.abs())
}

/// Returns the 6 axial neighbor coordinates of `(q, r)`.
pub fn hex_neighbors(q: i32, r: i32) -> [(i32, i32); 6] {
    [
        (q + HEX_DIRS[0].0, r + HEX_DIRS[0].1),
        (q + HEX_DIRS[1].0, r + HEX_DIRS[1].1),
        (q + HEX_DIRS[2].0, r + HEX_DIRS[2].1),
        (q + HEX_DIRS[3].0, r + HEX_DIRS[3].1),
        (q + HEX_DIRS[4].0, r + HEX_DIRS[4].1),
        (q + HEX_DIRS[5].0, r + HEX_DIRS[5].1),
    ]
}

