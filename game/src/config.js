// Buttonlight Curling — sheet geometry and tuning constants.
// World units are metres on a stylised club sheet: the hack is on the left,
// the house on the right, and the whole sheet fits one desktop screen so a
// player can read guards, the house and the score at a glance.

export const SHEET = {
  length: 24,          // x: 0 .. 24
  halfWidth: 3.4,      // y: -3.4 .. 3.4 (side lines)
  hackX: 2.0,          // delivery point
  hogX: 14.6,          // a delivered stone must cross this line to stay
  teeX: 19.8,          // centre of the house
  backX: 22.9,         // stones stopping fully past this are removed
  houseR: 2.35,        // outer ring radius
  stoneR: 0.34,
};

export const MATCH = {
  ends: 4,
  stonesPerTeam: 6,
};

export const PHYSICS = {
  friction: 0.62,        // m/s^2 of ice drag on a sliding stone
  sweepFriction: 0.52,   // drag while the brooms are working hard
  curlAccel: 0.16,       // peak sideways acceleration from rotation
  restitution: 0.93,     // stone-on-stone bounce
  stopSpeed: 0.045,      // below this a stone is at rest
  maxPowerSpeed: 7.6,    // release speed at 100% weight
  minPowerSpeed: 2.6,    // release speed at 0% weight (a soft guard)
};

export const TEAMS = {
  ember: {
    id: 'ember', name: 'EMBER', who: 'You',
    handle: '#e4572e', handleDark: '#b23a17', glow: 'rgba(228,87,46,.55)',
  },
  glacier: {
    id: 'glacier', name: 'GLACIER', who: 'CPU skip',
    handle: '#1d7fa8', handleDark: '#125a78', glow: 'rgba(29,127,168,.55)',
  },
};

export const DIFFICULTY = {
  rookie: { label: 'Rookie', aimNoise: 0.020, weightNoise: 0.070, candidates: 16 },
  club: { label: 'Club', aimNoise: 0.010, weightNoise: 0.035, candidates: 26 },
  pro: { label: 'Pro', aimNoise: 0.004, weightNoise: 0.016, candidates: 44 },
};
