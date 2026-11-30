// Persistance locale (prototype). En phase 3 ces données migrent vers le serveur.
const KEY_S = 'shadowstrike.settings.v1';
const KEY_P = 'shadowstrike.profile.v1';

export const defaultSettings = {
  quality: 'medium',
  adaptive: true,
  fpsCap: 0,
  volume: 0.7,
  sens: 1,
  sensTouch: 1,
  fov: 75,
  brightness: 1,
  touch: 'auto'
};

export const defaultProfile = {
  name: 'Opérateur',
  xp: 0,
  missionsDone: 0,
  stats: { played: 0, rescued: 0, timePlayed: 0 },
  history: []
};

function read(key, def) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(def);
    return { ...structuredClone(def), ...JSON.parse(raw) };
  } catch {
    return structuredClone(def);
  }
}
function write(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* stockage indisponible */ }
}

export const loadSettings = () => read(KEY_S, defaultSettings);
export const saveSettings = s => write(KEY_S, s);
export const loadProfile = () => read(KEY_P, defaultProfile);
export const saveProfile = p => write(KEY_P, p);

export const levelFromXp = xp => Math.floor(Math.sqrt(Math.max(0, xp) / 150)) + 1;
export const xpForLevel = l => (l - 1) * (l - 1) * 150;

export function recordMission(profile, r) {
  const before = levelFromXp(profile.xp);
  profile.xp += r.xp;
  profile.stats.played += 1;
  profile.stats.rescued += r.rescued;
  profile.stats.timePlayed += Math.round(r.time);
  if (r.success) profile.missionsDone += 1;
  profile.history.unshift({
    missionId: r.missionId, difficulty: r.difficulty, success: r.success,
    rescued: r.rescued, total: r.total, time: Math.round(r.time),
    score: r.score, date: Date.now()
  });
  profile.history = profile.history.slice(0, 30);
  saveProfile(profile);
  return { levelBefore: before, levelAfter: levelFromXp(profile.xp) };
}
