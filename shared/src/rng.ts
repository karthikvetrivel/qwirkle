/**
 * Seeded pseudo-random number generator (xoshiro128**)
 * Deterministic: same seed always produces same sequence.
 */
export class SeededRNG {
  private s: Uint32Array;

  constructor(seed: number) {
    // Initialize state using splitmix32
    this.s = new Uint32Array(4);
    let s = seed >>> 0;
    for (let i = 0; i < 4; i++) {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = (z ^ (z >>> 16)) >>> 0;
      z = Math.imul(z, 0x85ebca6b) >>> 0;
      z = (z ^ (z >>> 13)) >>> 0;
      z = Math.imul(z, 0xc2b2ae35) >>> 0;
      z = (z ^ (z >>> 16)) >>> 0;
      this.s[i] = z;
    }
    // If all zeros, fix it
    if (this.s[0] === 0 && this.s[1] === 0 && this.s[2] === 0 && this.s[3] === 0) {
      this.s[0] = 1;
    }
  }

  /** Clone the current RNG state */
  clone(): SeededRNG {
    const rng = Object.create(SeededRNG.prototype) as SeededRNG;
    rng.s = new Uint32Array(this.s);
    return rng;
  }

  /** Returns a random uint32 */
  nextU32(): number {
    const s = this.s;
    const result = Math.imul(s[1] * 5, 1) >>> 0;
    const rotated = (((result << 7) | (result >>> 25)) * 9) >>> 0;

    const t = (s[1] << 9) >>> 0;

    s[2] = (s[2] ^ s[0]) >>> 0;
    s[3] = (s[3] ^ s[1]) >>> 0;
    s[1] = (s[1] ^ s[2]) >>> 0;
    s[0] = (s[0] ^ s[3]) >>> 0;
    s[2] = (s[2] ^ t) >>> 0;
    s[3] = ((s[3] << 11) | (s[3] >>> 21)) >>> 0;

    return rotated;
  }

  /** Returns a float in [0, 1) */
  next(): number {
    return this.nextU32() / 0x100000000;
  }

  /** Returns integer in [min, max) */
  nextInt(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min));
  }

  /** Fisher-Yates shuffle (in place) */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}
