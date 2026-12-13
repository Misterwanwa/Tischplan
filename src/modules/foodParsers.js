// foodParsers.js – Gemeinsame Normalisierung für Open Food Facts & USDA FoodData Central
// (Makros + Mikronährstoffe pro 100g in Tischplan-Standardeinheiten).

import { NUTRIENT_MAP, roundNutrient } from './nutrition.js';

/**
 * Konvertiert einen Open-Food-Facts-Nährwert in die Zieleinheit.
 * Open Food Facts liefert Vitamine & Mineralstoffe in *_100g typischerweise in Gramm (g),
 * gelegentlich mit expliziter *_unit ('mg', 'µg', 'ug', 'g').
 */
function parseOffMicro(nutriments, offKey, targetUnit) {
  const raw = nutriments?.[`${offKey}_100g`];
  if (raw === undefined || raw === null || raw === '') return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;

  const unit = String(nutriments?.[`${offKey}_unit`] || 'g').toLowerCase().trim();
  let grams = num;
  if (unit === 'mg') grams = num / 1000;
  else if (unit === 'µg' || unit === 'ug' || unit === 'mcg') grams = num / 1_000_000;

  if (targetUnit === 'g') return grams;
  if (targetUnit === 'mg') return grams * 1000;
  if (targetUnit === 'µg') return grams * 1_000_000;
  return num;
}

const OFF_MICRO_FIELDS = [
  ['fiber', 'fiber', 'g'],
  ['sugar', 'sugars', 'g'],
  ['salt', 'salt', 'g'],
  ['vitaminA', 'vitamin-a', 'µg'],
  ['vitaminB1', 'vitamin-b1', 'mg'],
  ['vitaminB2', 'vitamin-b2', 'mg'],
  ['vitaminB6', 'vitamin-b6', 'mg'],
  ['vitaminB12', 'vitamin-b12', 'µg'],
  ['vitaminC', 'vitamin-c', 'mg'],
  ['vitaminD', 'vitamin-d', 'µg'],
  ['vitaminE', 'vitamin-e', 'mg'],
  ['vitaminK', 'vitamin-k', 'µg'],
  ['folate', 'vitamin-b9', 'µg'],
  ['calcium', 'calcium', 'mg'],
  ['iron', 'iron', 'mg'],
  ['magnesium', 'magnesium', 'mg'],
  ['potassium', 'potassium', 'mg'],
  ['zinc', 'zinc', 'mg'],
  ['sodium', 'sodium', 'mg'],
  ['iodine', 'iodine', 'µg'],
];

/**
 * Normalisiert ein Open-Food-Facts-Produktobjekt in das Tischplan-Lebensmittelformat.
 */
export function parseOpenFoodFactsProduct(p, fallbackCode = '') {
  if (!p || typeof p !== 'object') return null;
  const nutriments = p.nutriments || {};

  let kcal = nutriments['energy-kcal_100g'];
  if (kcal === undefined || kcal === null || kcal === '') {
    const kj = nutriments['energy_100g'];
    if (kj !== undefined && kj !== null && kj !== '') {
      kcal = Math.round(Number(kj) / 4.184);
    }
  }
  kcal = Number.isFinite(Number(kcal)) ? Math.max(0, Math.round(Number(kcal))) : 0;

  const protein = roundNutrient(nutriments['proteins_100g'] ?? 0, 1);
  const carbs = roundNutrient(nutriments['carbohydrates_100g'] ?? 0, 1);
  const fat = roundNutrient(nutriments['fat_100g'] ?? 0, 1);

  const micros = {};
  for (const [targetKey, offKey, targetUnit] of OFF_MICRO_FIELDS) {
    const val = parseOffMicro(nutriments, offKey, targetUnit);
    const dec = NUTRIENT_MAP[targetKey]?.decimals ?? 1;
    const rounded = roundNutrient(val, dec);
    if (rounded > 0) micros[targetKey] = rounded;
  }

  const code = String(p.code || fallbackCode || '').trim();
  const rawName = p.product_name_de || p.product_name || p.generic_name_de || p.generic_name || (code ? `Produkt #${code}` : '');
  if (!rawName) return null;

  const brand = p.brands ? String(p.brands).split(',')[0].trim() : '';
  const name = brand && !rawName.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${rawName}` : rawName;

  return {
    id: `off_${code || name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32)}`,
    barcode: code || null,
    source: 'OFF',
    name: name.trim(),
    brand,
    serving: p.serving_size || '100g',
    defaultGrams: 100,
    per100g: { kcal, protein, carbs, fat, micros },
    imageUrl: p.image_front_small_url || p.image_url || null,
  };
}

// USDA FoodData Central Nutrient IDs -> Tischplan keys
const USDA_NUTRIENT_ID_MAP = {
  1008: { key: 'kcal', unit: 'kcal' },
  1003: { key: 'protein', unit: 'g' },
  1005: { key: 'carbs', unit: 'g' },
  1004: { key: 'fat', unit: 'g' },
  1079: { key: 'fiber', unit: 'g' },
  2000: { key: 'sugar', unit: 'g' },
  1093: { key: 'sodium', unit: 'mg' },
  1106: { key: 'vitaminA', unit: 'µg' }, // Vitamin A, RAE
  1165: { key: 'vitaminB1', unit: 'mg' },
  1166: { key: 'vitaminB2', unit: 'mg' },
  1175: { key: 'vitaminB6', unit: 'mg' },
  1178: { key: 'vitaminB12', unit: 'µg' },
  1162: { key: 'vitaminC', unit: 'mg' },
  1114: { key: 'vitaminD', unit: 'µg' }, // D2 + D3
  1109: { key: 'vitaminE', unit: 'mg' },
  1185: { key: 'vitaminK', unit: 'µg' },
  1177: { key: 'folate', unit: 'µg' },
  1087: { key: 'calcium', unit: 'mg' },
  1089: { key: 'iron', unit: 'mg' },
  1090: { key: 'magnesium', unit: 'mg' },
  1092: { key: 'potassium', unit: 'mg' },
  1095: { key: 'zinc', unit: 'mg' },
  1100: { key: 'iodine', unit: 'µg' },
};

/**
 * Normalisiert ein USDA FoodData Central Suchergebnis in das Tischplan-Lebensmittelformat.
 */
export function parseUsdaFood(food) {
  if (!food || typeof food !== 'object') return null;
  const description = String(food.description || '').trim();
  if (!description) return null;

  const nutrients = Array.isArray(food.foodNutrients) ? food.foodNutrients : [];
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  const micros = {};

  for (const n of nutrients) {
    const id = Number(n.nutrientId);
    const val = Number(n.value);
    if (!Number.isFinite(val) || val < 0) continue;

    const mapping = USDA_NUTRIENT_ID_MAP[id];
    if (!mapping) continue;

    if (mapping.key === 'kcal') kcal = Math.round(val);
    else if (mapping.key === 'protein') protein = roundNutrient(val, 1);
    else if (mapping.key === 'carbs') carbs = roundNutrient(val, 1);
    else if (mapping.key === 'fat') fat = roundNutrient(val, 1);
    else {
      const dec = NUTRIENT_MAP[mapping.key]?.decimals ?? 1;
      const rounded = roundNutrient(val, dec);
      if (rounded > 0) micros[mapping.key] = rounded;
    }
  }

  // Salz aus Natrium ableiten (Salz ≈ Natrium * 2.5 / 1000)
  if (micros.sodium > 0 && !micros.salt) {
    const derivedSalt = roundNutrient((micros.sodium * 2.5) / 1000, 2);
    if (derivedSalt > 0) micros.salt = derivedSalt;
  }

  const brand = food.brandOwner || food.brandName || '';
  const name = brand && !description.toLowerCase().includes(brand.toLowerCase())
    ? `${description} (${brand})`
    : description;

  return {
    id: `usda_${food.fdcId || description.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32)}`,
    fdcId: food.fdcId || null,
    source: 'USDA',
    dataType: food.dataType || '',
    name,
    brand,
    serving: '100g',
    defaultGrams: 100,
    per100g: { kcal, protein, carbs, fat, micros },
    imageUrl: null,
  };
}
