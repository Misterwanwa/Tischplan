// nutrition.js – Deterministische Bedarfsberechnung (Mifflin-St Jeor + D-A-CH),
// Nährstoffkatalog (Makros, Vitamine, Mineralstoffe) & Gewichtsverlauf-Helfer.

export const ACTIVITY_LEVELS = [
  { id: 'sedentary', label: 'Wenig aktiv (Büro / sitzend)', factor: 1.2 },
  { id: 'light', label: 'Leicht aktiv (1–3× Sport/Woche)', factor: 1.375 },
  { id: 'moderate', label: 'Moderat aktiv (3–5× Sport/Woche)', factor: 1.55 },
  { id: 'active', label: 'Sehr aktiv (6–7× Sport/Woche)', factor: 1.725 },
  { id: 'very_active', label: 'Extrem aktiv (körperliche Arbeit + Sport)', factor: 1.9 },
];

export const WEIGHT_GOALS = [
  { id: 'lose', label: 'Abnehmen (moderates Defizit)', delta: -500 },
  { id: 'maintain', label: 'Gewicht halten', delta: 0 },
  { id: 'gain', label: 'Zunehmen / Muskelaufbau', delta: 300 },
];

export const SEX_OPTIONS = [
  { id: 'female', label: 'Weiblich' },
  { id: 'male', label: 'Männlich' },
  { id: 'diverse', label: 'Divers / Neutral' },
];

export const NUTRIENT_GROUPS = [
  { id: 'macro', label: 'Makronährstoffe & Energie' },
  { id: 'vitamin', label: 'Vitamine' },
  { id: 'mineral', label: 'Mineralstoffe & Spurenelemente' },
];

export const NUTRIENT_CATALOG = [
  // Makros & Basis
  { key: 'kcal', label: 'Kalorien', shortLabel: 'Kcal', unit: 'kcal', group: 'macro', defaultEnabled: true, defaultTarget: 2000, decimals: 0 },
  { key: 'protein', label: 'Eiweiß', shortLabel: 'Eiweiß', unit: 'g', group: 'macro', defaultEnabled: true, defaultTarget: 80, decimals: 1 },
  { key: 'carbs', label: 'Kohlenhydrate', shortLabel: 'Kohlenh.', unit: 'g', group: 'macro', defaultEnabled: true, defaultTarget: 250, decimals: 1 },
  { key: 'fat', label: 'Fett', shortLabel: 'Fett', unit: 'g', group: 'macro', defaultEnabled: true, defaultTarget: 70, decimals: 1 },
  { key: 'fiber', label: 'Ballaststoffe', shortLabel: 'Ballastst.', unit: 'g', group: 'macro', defaultEnabled: false, defaultTarget: 30, decimals: 1 },
  { key: 'sugar', label: 'Zucker', shortLabel: 'Zucker', unit: 'g', group: 'macro', defaultEnabled: false, defaultTarget: 50, decimals: 1, isUpperLimit: true },
  { key: 'salt', label: 'Salz', shortLabel: 'Salz', unit: 'g', group: 'macro', defaultEnabled: false, defaultTarget: 6, decimals: 2, isUpperLimit: true },

  // Vitamine (D-A-CH Referenzwerte)
  { key: 'vitaminA', label: 'Vitamin A', shortLabel: 'Vit. A', unit: 'µg', group: 'vitamin', defaultEnabled: false, defaultTarget: 800, decimals: 0 },
  { key: 'vitaminB1', label: 'Vitamin B1 (Thiamin)', shortLabel: 'Vit. B1', unit: 'mg', group: 'vitamin', defaultEnabled: false, defaultTarget: 1.1, decimals: 2 },
  { key: 'vitaminB2', label: 'Vitamin B2 (Riboflavin)', shortLabel: 'Vit. B2', unit: 'mg', group: 'vitamin', defaultEnabled: false, defaultTarget: 1.2, decimals: 2 },
  { key: 'vitaminB6', label: 'Vitamin B6', shortLabel: 'Vit. B6', unit: 'mg', group: 'vitamin', defaultEnabled: false, defaultTarget: 1.5, decimals: 2 },
  { key: 'vitaminB12', label: 'Vitamin B12', shortLabel: 'Vit. B12', unit: 'µg', group: 'vitamin', defaultEnabled: false, defaultTarget: 4.0, decimals: 1 },
  { key: 'vitaminC', label: 'Vitamin C', shortLabel: 'Vit. C', unit: 'mg', group: 'vitamin', defaultEnabled: false, defaultTarget: 100, decimals: 1 },
  { key: 'vitaminD', label: 'Vitamin D', shortLabel: 'Vit. D', unit: 'µg', group: 'vitamin', defaultEnabled: false, defaultTarget: 20, decimals: 1 },
  { key: 'vitaminE', label: 'Vitamin E', shortLabel: 'Vit. E', unit: 'mg', group: 'vitamin', defaultEnabled: false, defaultTarget: 13, decimals: 1 },
  { key: 'vitaminK', label: 'Vitamin K', shortLabel: 'Vit. K', unit: 'µg', group: 'vitamin', defaultEnabled: false, defaultTarget: 70, decimals: 0 },
  { key: 'folate', label: 'Folsäure (Vit. B9)', shortLabel: 'Folsäure', unit: 'µg', group: 'vitamin', defaultEnabled: false, defaultTarget: 300, decimals: 0 },

  // Mineralstoffe (D-A-CH Referenzwerte)
  { key: 'calcium', label: 'Calcium', shortLabel: 'Calcium', unit: 'mg', group: 'mineral', defaultEnabled: false, defaultTarget: 1000, decimals: 0 },
  { key: 'iron', label: 'Eisen', shortLabel: 'Eisen', unit: 'mg', group: 'mineral', defaultEnabled: false, defaultTarget: 12, decimals: 1 },
  { key: 'magnesium', label: 'Magnesium', shortLabel: 'Magnesium', unit: 'mg', group: 'mineral', defaultEnabled: false, defaultTarget: 325, decimals: 0 },
  { key: 'potassium', label: 'Kalium', shortLabel: 'Kalium', unit: 'mg', group: 'mineral', defaultEnabled: false, defaultTarget: 4000, decimals: 0 },
  { key: 'zinc', label: 'Zink', shortLabel: 'Zink', unit: 'mg', group: 'mineral', defaultEnabled: false, defaultTarget: 10, decimals: 1 },
  { key: 'sodium', label: 'Natrium', shortLabel: 'Natrium', unit: 'mg', group: 'mineral', defaultEnabled: false, defaultTarget: 1500, decimals: 0, isUpperLimit: true },
  { key: 'iodine', label: 'Jod', shortLabel: 'Jod', unit: 'µg', group: 'mineral', defaultEnabled: false, defaultTarget: 200, decimals: 0 },
];

export const NUTRIENT_MAP = Object.fromEntries(NUTRIENT_CATALOG.map(n => [n.key, n]));
export const CORE_MACRO_KEYS = ['kcal', 'protein', 'carbs', 'fat'];
export const EXTRA_NUTRIENT_KEYS = NUTRIENT_CATALOG.filter(n => !CORE_MACRO_KEYS.includes(n.key)).map(n => n.key);

export function getDefaultEnabledNutrients() {
  const out = {};
  for (const n of NUTRIENT_CATALOG) out[n.key] = Boolean(n.defaultEnabled);
  return out;
}

export function isNutrientEnabled(person, key) {
  const def = NUTRIENT_MAP[key];
  if (!def) return false;
  if (person?.enabledNutrients && typeof person.enabledNutrients[key] === 'boolean') {
    return person.enabledNutrients[key];
  }
  return Boolean(def.defaultEnabled);
}

export function getEnabledNutrientsByGroup(person, group) {
  return NUTRIENT_CATALOG.filter(n => n.group === group && isNutrientEnabled(person, n.key));
}

export function getNutrientTarget(person, key) {
  const raw = person?.targets?.[key];
  if (raw !== undefined && raw !== null && Number.isFinite(Number(raw)) && Number(raw) > 0) {
    return Number(raw);
  }
  return NUTRIENT_MAP[key]?.defaultTarget ?? 0;
}

export function roundNutrient(value, decimals = 1) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

/**
 * Deterministische Berechnung von Grundumsatz (Mifflin-St Jeor), Gesamtumsatz (TDEE),
 * Kalorienziel, Makronährstoffen, Wasserziel sowie D-A-CH-Referenzwerten für Vitamine & Mineralstoffe.
 */
export function calculateDeterministicTargets(bodyProfile = {}) {
  const sex = ['male', 'female', 'diverse'].includes(bodyProfile.sex) ? bodyProfile.sex : 'diverse';
  const age = Math.min(120, Math.max(10, Number(bodyProfile.age) || 30));
  const heightCm = Math.min(250, Math.max(100, Number(bodyProfile.heightCm) || 175));
  const weightKg = Math.min(300, Math.max(30, Number(bodyProfile.weightKg) || 70));
  const actObj = ACTIVITY_LEVELS.find(a => a.id === bodyProfile.activityLevel) || ACTIVITY_LEVELS[1];
  const goalId = ['lose', 'maintain', 'gain'].includes(bodyProfile.goal) ? bodyProfile.goal : 'maintain';

  // Mifflin-St Jeor Grundumsatz (BMR)
  const sexOffset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset);
  const maintenanceKcal = Math.max(1200, Math.round(bmr * actObj.factor));

  let kcal = maintenanceKcal;
  if (goalId === 'lose') {
    const deficit = Math.min(500, Math.round(maintenanceKcal * 0.18));
    kcal = Math.max(1200, maintenanceKcal - deficit);
  } else if (goalId === 'gain') {
    kcal = maintenanceKcal + 300;
  }

  // Makronährstoffe (deterministisch)
  const proteinPerKg = goalId === 'lose' ? 1.8 : 1.6;
  const protein = Math.max(45, Math.min(Math.round((kcal * 0.35) / 4), Math.round(weightKg * proteinPerKg)));
  const fat = Math.max(Math.round(weightKg * 0.7), Math.round((kcal * 0.28) / 9));
  const carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));

  const fiber = 30;
  const sugar = Math.round((kcal * 0.1) / 4); // WHO < 10 % der Gesamtenergie
  const salt = 6; // DGE Richtwert

  const waterTarget = Math.max(1.5, Math.min(5.0, Math.round(weightKg * 0.035 * 10) / 10));

  // D-A-CH-Referenzwerte nach Geschlecht & Alter
  const isMale = sex === 'male';
  const isFemale = sex === 'female';
  const targets = {
    kcal,
    protein,
    carbs,
    fat,
    fiber,
    sugar,
    salt,
    vitaminA: isMale ? 850 : isFemale ? 700 : 775,
    vitaminB1: isMale ? 1.2 : isFemale ? 1.0 : 1.1,
    vitaminB2: isMale ? 1.4 : isFemale ? 1.1 : 1.25,
    vitaminB6: isMale ? 1.6 : isFemale ? 1.4 : 1.5,
    vitaminB12: 4.0,
    vitaminC: isMale ? 110 : isFemale ? 95 : 100,
    vitaminD: 20,
    vitaminE: isMale ? 14 : isFemale ? 12 : 13,
    vitaminK: isMale ? (age >= 51 ? 80 : 70) : isFemale ? (age >= 51 ? 65 : 60) : 70,
    folate: 300,
    calcium: 1000,
    iron: isFemale && age < 51 ? 15 : 10,
    magnesium: isMale ? 350 : isFemale ? 300 : 325,
    potassium: 4000,
    zinc: isMale ? 11 : isFemale ? 8 : 9.5,
    sodium: 1500,
    iodine: age >= 51 ? 180 : 200,
  };

  return {
    bmr,
    maintenanceKcal,
    waterTarget,
    targets,
  };
}

/**
 * Summiert alle Makro- und Mikronährstoffe eines Tages aus currentDay.meals.
 */
export function aggregateDayNutrients(day) {
  const totals = {};
  for (const n of NUTRIENT_CATALOG) totals[n.key] = 0;

  const meals = day?.meals || {};
  for (const list of Object.values(meals)) {
    for (const item of list || []) {
      totals.kcal += Number(item.kcal) || 0;
      totals.protein += Number(item.protein) || 0;
      totals.carbs += Number(item.carbs) || 0;
      totals.fat += Number(item.fat) || 0;

      const micros = item.micros || {};
      for (const key of EXTRA_NUTRIENT_KEYS) {
        const val = micros[key] ?? item[key];
        if (val !== undefined && val !== null) {
          totals[key] += Number(val) || 0;
        }
      }
    }
  }

  for (const n of NUTRIENT_CATALOG) {
    totals[n.key] = roundNutrient(totals[n.key], n.decimals);
  }
  return totals;
}

/**
 * Skaliert ein per100g-Objekt (Makros + optionale micros) auf eine gegebene Grammzahl.
 */
export function scaleNutrients(per100g, grams) {
  const factor = Math.max(0, Number(grams) || 0) / 100;
  const out = {
    kcal: Math.round((Number(per100g?.kcal) || 0) * factor),
    protein: roundNutrient((Number(per100g?.protein) || 0) * factor, 1),
    carbs: roundNutrient((Number(per100g?.carbs) || 0) * factor, 1),
    fat: roundNutrient((Number(per100g?.fat) || 0) * factor, 1),
    micros: {},
  };

  const srcMicros = per100g?.micros || per100g || {};
  for (const key of EXTRA_NUTRIENT_KEYS) {
    const base = Number(srcMicros[key]);
    if (Number.isFinite(base) && base > 0) {
      const dec = NUTRIENT_MAP[key]?.decimals ?? 1;
      const scaled = roundNutrient(base * factor, dec);
      if (scaled > 0) out.micros[key] = scaled;
    }
  }
  return out;
}

/* ---------------------------------- Gewichtsverlauf ---------------------------------- */

export function sortWeightLogs(entries) {
  return [...(Array.isArray(entries) ? entries : [])]
    .filter(e => e && typeof e.date === 'string' && Number.isFinite(Number(e.weightKg)) && Number(e.weightKg) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function upsertWeightEntry(entries, { date, weightKg, note = '' }) {
  const num = Math.round(Number(weightKg) * 10) / 10;
  if (!date || !Number.isFinite(num) || num <= 0) return sortWeightLogs(entries);
  const filtered = (Array.isArray(entries) ? entries : []).filter(e => e?.date !== date);
  return sortWeightLogs([
    ...filtered,
    { date, weightKg: num, note: String(note || '').trim(), updatedAt: Date.now() },
  ]);
}

export function deleteWeightEntry(entries, date) {
  return sortWeightLogs((Array.isArray(entries) ? entries : []).filter(e => e?.date !== date));
}

export function getWeightStats(entries, targetWeightKg = null) {
  const sorted = sortWeightLogs(entries);
  if (sorted.length === 0) {
    return { count: 0, latest: null, first: null, deltaTotal: null, deltaLast: null, min: null, max: null, toTarget: null };
  }
  const first = sorted[0];
  const latest = sorted[sorted.length - 1];
  const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
  const weights = sorted.map(e => e.weightKg);
  const target = Number(targetWeightKg);

  return {
    count: sorted.length,
    first,
    latest,
    deltaTotal: sorted.length >= 2 ? Math.round((latest.weightKg - first.weightKg) * 10) / 10 : 0,
    deltaLast: prev ? Math.round((latest.weightKg - prev.weightKg) * 10) / 10 : null,
    min: Math.min(...weights),
    max: Math.max(...weights),
    toTarget: Number.isFinite(target) && target > 0 ? Math.round((latest.weightKg - target) * 10) / 10 : null,
  };
}
