export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// Uniform angular sampling over a sphere, with seeded depth and appearance.
// Category is intentionally never read here.
export function createStarLayout(catalogue, seed) {
  const random = seededRandom(seed);
  const accepted = [];
  const heartCenter = [0, 0.25, -19.5];
  const positionOverrides = new Map([["looks-016", [5, 13, -24]]]);
  for (const { id } of catalogue) {
    let candidate;
    for (let attempt = 0; attempt < 128; attempt += 1) {
      const vertical = random() * 2 - 1;
      const azimuth = random() * Math.PI * 2;
      const radial = Math.sqrt(1 - vertical * vertical);
      const sampledDistance = 23 + random() * 34;
      const position = positionOverrides.get(id) ?? [Math.cos(azimuth) * radial * sampledDistance, vertical * sampledDistance, Math.sin(azimuth) * radial * sampledDistance];
      const distance = positionOverrides.has(id) ? Math.hypot(...position) : sampledDistance;
      const scale = 0.75 + random() * 0.7;
      const hitRadius = 1.18 + scale * 0.2;
      const heartDistance = Math.hypot(position[0] - heartCenter[0], position[1] - heartCenter[1], position[2] - heartCenter[2]);
      const clearOfHeart = heartDistance > 3.25 + hitRadius + 0.15;
      const clearOfStars = accepted.every((other) => {
        const spacing = Math.hypot(position[0] - other.position[0], position[1] - other.position[1], position[2] - other.position[2]);
        return spacing > hitRadius + other.hitRadius + 0.15;
      });
      if (clearOfHeart && clearOfStars) {
        candidate = {
          id,
          position: Object.freeze(position),
          distance,
          hitRadius,
          tone: Math.floor(random() * 3),
          scale,
          phase: random() * Math.PI * 2,
          brightness: 0.58 + random() * 0.22,
        };
        break;
      }
    }
    if (!candidate) throw new Error(`Could not place star ${id} without overlapping another selection area`);
    accepted.push(Object.freeze(candidate));
  }
  return accepted;
}
