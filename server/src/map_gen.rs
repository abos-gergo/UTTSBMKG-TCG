use std::collections::{HashMap, HashSet, VecDeque};

use crate::hex::{encode_hex_id, hex_distance, hex_neighbors};
use crate::{HexTile, TerrainType};

/// Deterministic SplitMix64 PRNG for procedural island generation.
pub struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    pub fn new(seed: u64) -> Self {
        Self {
            state: if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed },
        }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    pub fn next_f64(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64) / ((1u64 << 53) as f64)
    }
}

/// Converts axial `(q, r)` to 2D Euclidean point for angular region assignment.
fn axial_to_xy(q: i32, r: i32) -> (f64, f64) {
    let qf = q as f64;
    let rf = r as f64;
    let x = 3.0_f64.sqrt() * (qf + rf / 2.0);
    let y = 1.5 * rf;
    (x, y)
}

/// Assigns one of 5 regions (`0..=4`) based on angle around `(0, 0)`.
fn assign_region(q: i32, r: i32, angle_offset: f64) -> u8 {
    if q == 0 && r == 0 {
        return 0;
    }
    let (x, y) = axial_to_xy(q, r);
    let mut angle = y.atan2(x) + angle_offset;
    let tau = std::f64::consts::TAU;
    angle = ((angle % tau) + tau) % tau;
    let slice = ((angle / tau) * 5.0).floor() as u8;
    slice.min(4)
}

/// Verifies all `Land` tiles form a single connected component via BFS.
fn is_land_connected(tiles: &HashMap<(i32, i32), TerrainType>) -> bool {
    let land_coords: Vec<(i32, i32)> = tiles
        .iter()
        .filter_map(|(coord, t)| if *t == TerrainType::Land { Some(*coord) } else { None })
        .collect();
    if land_coords.is_empty() {
        return false;
    }

    let mut visited = HashSet::new();
    let mut queue = VecDeque::new();
    visited.insert(land_coords[0]);
    queue.push_back(land_coords[0]);

    while let Some((q, r)) = queue.pop_front() {
        for (nq, nr) in hex_neighbors(q, r) {
            if !visited.contains(&(nq, nr)) && tiles.get(&(nq, nr)) == Some(&TerrainType::Land) {
                visited.insert((nq, nr));
                queue.push_back((nq, nr));
            }
        }
    }

    visited.len() == land_coords.len()
}

/// Generates a connected hexagonal island map with 5 regions, lakes, mountains, and 5 spawn candidates.
pub fn generate_island_map(seed: u64, radius: i32) -> Vec<HexTile> {
    let mut rng = SplitMix64::new(seed);
    let angle_offset = rng.next_f64() * std::f64::consts::TAU;

    let mut terrain_map: HashMap<(i32, i32), TerrainType> = HashMap::new();
    let mut coords = Vec::new();

    for q in -radius..=radius {
        let r1 = (-radius).max(-q - radius);
        let r2 = radius.min(-q + radius);
        for r in r1..=r2 {
            coords.push((q, r));
            let d = hex_distance(0, 0, q, r);
            let terrain = if d == radius {
                TerrainType::OffIsland
            } else if d == radius - 1 && rng.next_f64() < 0.30 {
                TerrainType::OffIsland
            } else {
                TerrainType::Land
            };
            terrain_map.insert((q, r), terrain);
        }
    }

    // Ensure coastal cutouts did not fragment the island.
    if !is_land_connected(&terrain_map) {
        for &(q, r) in &coords {
            let d = hex_distance(0, 0, q, r);
            if d < radius {
                terrain_map.insert((q, r), TerrainType::Land);
            }
        }
    }

    // Carve extra-big mountains and internal lakes while keeping all Land connected.
    for &(q, r) in &coords {
        let d = hex_distance(0, 0, q, r);
        if d == 0 || d >= radius - 1 {
            continue;
        }
        if terrain_map.get(&(q, r)) != Some(&TerrainType::Land) {
            continue;
        }
        let roll = rng.next_f64();
        let candidate = if roll < 0.09 {
            Some(TerrainType::Mountain)
        } else if roll < 0.16 {
            Some(TerrainType::Lake)
        } else {
            None
        };
        if let Some(obstacle) = candidate {
            terrain_map.insert((q, r), obstacle);
            if !is_land_connected(&terrain_map) {
                terrain_map.insert((q, r), TerrainType::Land);
            }
        }
    }

    // Pick 1 spawn candidate per region, preferring mid-ring hexes (`3 <= d <= radius - 2`).
    let mut spawn_coords: HashSet<(i32, i32)> = HashSet::new();
    for region_idx in 0..5u8 {
        let mut best: Option<(i32, i32)> = None;
        let mut best_score = i32::MIN;
        for &(q, r) in &coords {
            if terrain_map.get(&(q, r)) != Some(&TerrainType::Land) {
                continue;
            }
            if assign_region(q, r, angle_offset) != region_idx {
                continue;
            }
            let d = hex_distance(0, 0, q, r);
            let ring_score = if (3..=radius - 2).contains(&d) { 20 } else { 0 };
            let min_spawn_dist = spawn_coords
                .iter()
                .map(|&(sq, sr)| hex_distance(q, r, sq, sr))
                .min()
                .unwrap_or(10);
            let score = ring_score + min_spawn_dist * 3;
            if score > best_score {
                best_score = score;
                best = Some((q, r));
            }
        }
        if let Some(chosen) = best {
            spawn_coords.insert(chosen);
        }
    }

    // Fallback if any region lacked a spawn candidate.
    while spawn_coords.len() < 5 {
        let fallback = coords.iter().find(|&&(q, r)| {
            terrain_map.get(&(q, r)) == Some(&TerrainType::Land) && !spawn_coords.contains(&(q, r))
        });
        match fallback {
            Some(&coord) => {
                spawn_coords.insert(coord);
            }
            None => break,
        }
    }

    coords
        .into_iter()
        .map(|(q, r)| {
            let terrain = terrain_map[&(q, r)];
            let region = if terrain == TerrainType::OffIsland {
                255
            } else {
                assign_region(q, r, angle_offset)
            };
            HexTile {
                id: encode_hex_id(q, r),
                q,
                r,
                terrain,
                region,
                is_spawn_candidate: spawn_coords.contains(&(q, r)),
                city_owner_seat: None,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_island_has_5_spawns_and_connected_land() {
        for seed in [1u64, 42, 9999, 1234567] {
            let tiles = generate_island_map(seed, 7);
            assert_eq!(tiles.len(), 169);

            let spawns: Vec<&HexTile> = tiles.iter().filter(|t| t.is_spawn_candidate).collect();
            assert_eq!(spawns.len(), 5, "seed {seed} should yield 5 spawn candidates");
            for s in &spawns {
                assert_eq!(s.terrain, TerrainType::Land);
            }

            let mut map = HashMap::new();
            for t in &tiles {
                map.insert((t.q, t.r), t.terrain);
            }
            assert!(is_land_connected(&map), "seed {seed} land must stay connected");

            let regions: HashSet<u8> = tiles
                .iter()
                .filter(|t| t.terrain != TerrainType::OffIsland)
                .map(|t| t.region)
                .collect();
            assert_eq!(regions.len(), 5, "seed {seed} should cover all 5 regions");
        }
    }
}

