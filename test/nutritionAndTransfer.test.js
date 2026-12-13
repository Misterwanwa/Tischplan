import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateDeterministicTargets,
  isNutrientEnabled,
  aggregateDayNutrients,
  scaleNutrients,
  upsertWeightEntry,
  deleteWeightEntry,
  getWeightStats,
} from '../src/modules/nutrition.js';
import { parseOpenFoodFactsProduct, parseUsdaFood } from '../src/modules/foodParsers.js';
import { searchBuiltinFoods, calculatePortion } from '../src/foodDatabase.js';
import {
  buildFullBackupPayload,
  validateBackupPayload,
  calorieLogsToCsv,
  csvToCalorieLogs,
  weightLogsToCsv,
  csvToWeightLogs,
  mergeCalorieLogs,
  mergeWeightLogs,
} from '../src/modules/dataTransfer.js';

test('deterministic Mifflin-St Jeor target calculation produces repeatable targets', () => {
  const maleMaintain = calculateDeterministicTargets({
    sex: 'male', age: 35, heightCm: 180, weightKg: 80, activityLevel: 'moderate', goal: 'maintain',
  });
  // BMR = 10*80 + 6.25*180 - 5*35 + 5 = 800 + 1125 - 175 + 5 = 1755
  assert.equal(maleMaintain.bmr, 1755);
  assert.equal(maleMaintain.maintenanceKcal, Math.round(1755 * 1.55));
  assert.equal(maleMaintain.targets.kcal, maleMaintain.maintenanceKcal);
  assert.equal(maleMaintain.targets.iron, 10);
  assert.equal(maleMaintain.waterTarget, 2.8);

  const femaleLose = calculateDeterministicTargets({
    sex: 'female', age: 30, heightCm: 165, weightKg: 65, activityLevel: 'light', goal: 'lose',
  });
  // BMR = 650 + 1031.25 - 150 - 161 = 1370
  assert.equal(femaleLose.bmr, 1370);
  assert.ok(femaleLose.targets.kcal < femaleLose.maintenanceKcal);
  assert.equal(femaleLose.targets.iron, 15);
});

test('per-user nutrient toggles and day aggregation include micronutrients', () => {
  const person = {
    enabledNutrients: { kcal: true, protein: false, vitaminC: true, iron: true },
  };
  assert.equal(isNutrientEnabled(person, 'kcal'), true);
  assert.equal(isNutrientEnabled(person, 'protein'), false);
  assert.equal(isNutrientEnabled(person, 'vitaminC'), true);
  assert.equal(isNutrientEnabled(person, 'vitaminD'), false);

  const totals = aggregateDayNutrients({
    meals: {
      breakfast: [{ kcal: 200, protein: 10, carbs: 30, fat: 5, micros: { vitaminC: 45, iron: 2.1 } }],
      lunch: [{ kcal: 400, protein: 25, carbs: 40, fat: 12, micros: { vitaminC: 15, iron: 1.4 } }],
    },
  });
  assert.equal(totals.kcal, 600);
  assert.equal(totals.vitaminC, 60);
  assert.equal(totals.iron, 3.5);
});

test('weight log upsert, delete and stats work deterministically', () => {
  let logs = [];
  logs = upsertWeightEntry(logs, { date: '2026-12-01', weightKg: 80.5, note: 'Start' });
  logs = upsertWeightEntry(logs, { date: '2026-12-10', weightKg: 79.2, note: '' });
  logs = upsertWeightEntry(logs, { date: '2026-12-05', weightKg: 80.0 });
  assert.deepEqual(logs.map(l => l.date), ['2026-12-01', '2026-12-05', '2026-12-10']);

  const stats = getWeightStats(logs, 75);
  assert.equal(stats.count, 3);
  assert.equal(stats.latest.weightKg, 79.2);
  assert.equal(stats.deltaTotal, -1.3);
  assert.equal(stats.toTarget, 4.2);

  logs = deleteWeightEntry(logs, '2026-12-05');
  assert.equal(logs.length, 2);
});

test('BLS enrichment, Open Food Facts & USDA parsers map macros and micronutrients', () => {
  const blsHits = searchBuiltinFoods('Brokkoli');
  assert.ok(blsHits.length > 0);
  assert.equal(blsHits[0].source, 'BLS');
  assert.ok(blsHits[0].per100g.micros.vitaminC > 50);

  const scaled = calculatePortion(blsHits[0].per100g, 200);
  assert.equal(scaled.micros.vitaminC, blsHits[0].per100g.micros.vitaminC * 2);

  const offItem = parseOpenFoodFactsProduct({
    code: '4000000000001',
    product_name_de: 'Bio Haferflocken',
    brands: 'Alnatura',
    nutriments: {
      'energy-kcal_100g': 370,
      'proteins_100g': 13.5,
      'carbohydrates_100g': 58.7,
      'fat_100g': 7.0,
      'fiber_100g': 10.0,
      'iron_100g': 0.0046, // 4.6 mg in g
      'magnesium_100g': 134,
      'magnesium_unit': 'mg',
    },
  });
  assert.equal(offItem.source, 'OFF');
  assert.equal(offItem.per100g.micros.iron, 4.6);
  assert.equal(offItem.per100g.micros.magnesium, 134);

  const usdaItem = parseUsdaFood({
    fdcId: 12345,
    description: 'Broccoli, raw',
    foodNutrients: [
      { nutrientId: 1008, value: 34 },
      { nutrientId: 1003, value: 2.8 },
      { nutrientId: 1005, value: 6.6 },
      { nutrientId: 1004, value: 0.4 },
      { nutrientId: 1162, value: 89.2 },
      { nutrientId: 1087, value: 47 },
      { nutrientId: 1093, value: 33 },
    ],
  });
  assert.equal(usdaItem.source, 'USDA');
  assert.equal(usdaItem.per100g.kcal, 34);
  assert.equal(usdaItem.per100g.micros.vitaminC, 89.2);
  assert.equal(usdaItem.per100g.micros.calcium, 47);
  assert.ok(usdaItem.per100g.micros.salt > 0);
});

test('JSON backup & CSV export/import round-trip cleanly', () => {
  const dayLogs = {
    '2026-12-12': {
      water: 2.25,
      burnedKcal: 300,
      meals: {
        breakfast: [{ id: 'a1', name: 'Haferflocken; "Bio"', portionGrams: '50', kcal: 185, protein: 6.8, carbs: 29.4, fat: 3.5, micros: { fiber: 5, iron: 2.3 } }],
        lunch: [],
        dinner: [],
        snack: [],
      },
    },
  };
  const csv = calorieLogsToCsv(dayLogs);
  const parsedLogs = csvToCalorieLogs(csv);
  assert.equal(parsedLogs['2026-12-12'].water, 2.25);
  assert.equal(parsedLogs['2026-12-12'].burnedKcal, 300);
  assert.equal(parsedLogs['2026-12-12'].meals.breakfast[0].name, 'Haferflocken; "Bio"');
  assert.equal(parsedLogs['2026-12-12'].meals.breakfast[0].micros.iron, 2.3);

  const wLogs = [{ date: '2026-12-10', weightKg: 78.4, note: 'Morgens' }];
  const wCsv = weightLogsToCsv(wLogs);
  const parsedW = csvToWeightLogs(wCsv);
  assert.equal(parsedW.length, 1);
  assert.equal(parsedW[0].weightKg, 78.4);
  assert.equal(parsedW[0].note, 'Morgens');

  const backup = buildFullBackupPayload({
    version: '1.13.0',
    recipes: [{ id: 'r1', title: 'Test' }],
    calorieLogsByPerson: { 0: dayLogs },
    weightLogsByPerson: { 0: wLogs },
  });
  const check = validateBackupPayload(JSON.stringify(backup));
  assert.equal(check.valid, true);
  assert.equal(check.summary.recipesCount, 1);
  assert.equal(check.summary.calorieDaysCount, 1);
  assert.equal(check.summary.weightEntriesCount, 1);

  const mergedLogs = mergeCalorieLogs(dayLogs, {
    '2026-12-12': { water: 2.5, burnedKcal: 100, meals: { breakfast: [{ id: 'a2', name: 'Apfel', kcal: 78 }] } },
  });
  assert.equal(mergedLogs['2026-12-12'].meals.breakfast.length, 2);
  assert.equal(mergedLogs['2026-12-12'].water, 2.5);

  const mergedW = mergeWeightLogs(wLogs, [{ date: '2026-12-11', weightKg: 78.1, note: '' }]);
  assert.equal(mergedW.length, 2);
});
