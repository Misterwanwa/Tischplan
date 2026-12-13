// dataTransfer.js – Vollständiger JSON- & CSV-Export und -Import für Tischplan
// (Einstellungen, Rezepte, Speiseplan, Einkaufsliste, Kalorientagebuch & Gewichtsverlauf).

import { EXTRA_NUTRIENT_KEYS, NUTRIENT_MAP, sortWeightLogs } from './nutrition.js';

export const BACKUP_FORMAT = 'tischplan-backup-v1';

export function buildFullBackupPayload({
  version = '1.13.0',
  settings = null,
  recipes = [],
  mealplanIndex = {},
  mealplans = {},
  shoppingItems = [],
  calorieLogsByPerson = {},
  weightLogsByPerson = {},
}) {
  return {
    format: BACKUP_FORMAT,
    version,
    exportedAt: new Date().toISOString(),
    data: {
      settings,
      recipes: Array.isArray(recipes) ? recipes : [],
      mealplanIndex: mealplanIndex && typeof mealplanIndex === 'object' ? mealplanIndex : {},
      mealplans: mealplans && typeof mealplans === 'object' ? mealplans : {},
      shoppingItems: Array.isArray(shoppingItems) ? shoppingItems : [],
      calorieLogsByPerson: calorieLogsByPerson && typeof calorieLogsByPerson === 'object' ? calorieLogsByPerson : {},
      weightLogsByPerson: weightLogsByPerson && typeof weightLogsByPerson === 'object' ? weightLogsByPerson : {},
    },
  };
}

export function validateBackupPayload(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch (_) {
      return { valid: false, error: 'Die Datei enthält kein gültiges JSON.' };
    }
  }
  if (!obj || typeof obj !== 'object' || !obj.data || typeof obj.data !== 'object') {
    return { valid: false, error: 'Unbekanntes Backup-Format (erwartet Tischplan-JSON-Backup).' };
  }

  const d = obj.data;
  const recipesCount = Array.isArray(d.recipes) ? d.recipes.length : 0;
  const mealplanDaysCount = d.mealplans && typeof d.mealplans === 'object' ? Object.keys(d.mealplans).length : 0;
  const shoppingItemsCount = Array.isArray(d.shoppingItems) ? d.shoppingItems.length : 0;

  let calorieDaysCount = 0;
  if (d.calorieLogsByPerson && typeof d.calorieLogsByPerson === 'object') {
    for (const logs of Object.values(d.calorieLogsByPerson)) {
      if (logs && typeof logs === 'object') calorieDaysCount += Object.keys(logs).length;
    }
  }

  let weightEntriesCount = 0;
  if (d.weightLogsByPerson && typeof d.weightLogsByPerson === 'object') {
    for (const list of Object.values(d.weightLogsByPerson)) {
      if (Array.isArray(list)) weightEntriesCount += list.length;
    }
  }

  return {
    valid: true,
    payload: obj,
    summary: {
      version: obj.version || 'unbekannt',
      exportedAt: obj.exportedAt || null,
      hasSettings: Boolean(d.settings && typeof d.settings === 'object'),
      recipesCount,
      mealplanDaysCount,
      shoppingItemsCount,
      calorieDaysCount,
      weightEntriesCount,
    },
  };
}

export function mergeCalorieLogs(existing = {}, incoming = {}) {
  const merged = { ...(existing || {}) };
  for (const [date, incDay] of Object.entries(incoming || {})) {
    if (!incDay || typeof incDay !== 'object') continue;
    const prevDay = merged[date];
    if (!prevDay) {
      merged[date] = incDay;
      continue;
    }
    const nextMeals = { ...(prevDay.meals || {}) };
    for (const mealKey of ['breakfast', 'lunch', 'dinner', 'snack']) {
      const prevItems = Array.isArray(prevDay.meals?.[mealKey]) ? prevDay.meals[mealKey] : [];
      const incItems = Array.isArray(incDay.meals?.[mealKey]) ? incDay.meals[mealKey] : [];
      const seenIds = new Set(prevItems.map(i => i?.id).filter(Boolean));
      const added = incItems.filter(i => i && (!i.id || !seenIds.has(i.id)));
      nextMeals[mealKey] = [...prevItems, ...added];
    }
    merged[date] = {
      ...prevDay,
      water: Math.max(Number(prevDay.water) || 0, Number(incDay.water) || 0),
      burnedKcal: Math.max(Number(prevDay.burnedKcal) || 0, Number(incDay.burnedKcal) || 0),
      meals: nextMeals,
    };
  }
  return merged;
}

export function mergeWeightLogs(existing = [], incoming = []) {
  const byDate = new Map();
  for (const e of Array.isArray(existing) ? existing : []) {
    if (e?.date) byDate.set(e.date, e);
  }
  for (const e of Array.isArray(incoming) ? incoming : []) {
    if (e?.date && Number.isFinite(Number(e.weightKg)) && Number(e.weightKg) > 0) {
      byDate.set(e.date, e);
    }
  }
  return sortWeightLogs(Array.from(byDate.values()));
}

/* ---------------------------------- CSV Helpers ---------------------------------- */

function csvEscape(val) {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[;"\r\n,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvLine(line, delimiter = ';') {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function detectDelimiter(headerLine) {
  const semis = (headerLine.match(/;/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  return semis >= commas ? ';' : ',';
}

export function calorieLogsToCsv(dayLogs = {}) {
  const headers = [
    'Datum',
    'Mahlzeit',
    'Name',
    'Portion',
    'kcal',
    'protein_g',
    'carbs_g',
    'fat_g',
    ...EXTRA_NUTRIENT_KEYS,
    'Wasser_L',
    'Verbrannt_kcal',
  ];

  const rows = [headers.join(';')];
  const dates = Object.keys(dayLogs || {}).sort();

  for (const date of dates) {
    const day = dayLogs[date];
    if (!day || typeof day !== 'object') continue;
    const water = Number(day.water) || 0;
    const burned = Number(day.burnedKcal) || 0;
    let wroteRow = false;

    for (const mealKey of ['breakfast', 'lunch', 'dinner', 'snack']) {
      const items = Array.isArray(day.meals?.[mealKey]) ? day.meals[mealKey] : [];
      for (const item of items) {
        const micros = item.micros || {};
        const row = [
          date,
          mealKey,
          item.name || '',
          item.portionGrams || '',
          Number(item.kcal) || 0,
          Number(item.protein) || 0,
          Number(item.carbs) || 0,
          Number(item.fat) || 0,
          ...EXTRA_NUTRIENT_KEYS.map(k => Number(micros[k] ?? item[k]) || 0),
          wroteRow ? '' : water,
          wroteRow ? '' : burned,
        ];
        rows.push(row.map(csvEscape).join(';'));
        wroteRow = true;
      }
    }

    if (!wroteRow && (water > 0 || burned > 0)) {
      const row = [
        date,
        '',
        '',
        '',
        0,
        0,
        0,
        0,
        ...EXTRA_NUTRIENT_KEYS.map(() => 0),
        water,
        burned,
      ];
      rows.push(row.map(csvEscape).join(';'));
    }
  }

  return '\uFEFF' + rows.join('\r\n');
}

export function csvToCalorieLogs(csvText) {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) throw new Error('CSV enthält keine Datenzeilen.');

  const delim = detectDelimiter(lines[0]);
  const headers = parseCsvLine(lines[0], delim).map(h => h.trim());
  const col = name => headers.findIndex(h => h.toLowerCase() === name.toLowerCase());

  const idxDate = col('Datum');
  const idxMeal = col('Mahlzeit');
  const idxName = col('Name');
  const idxPortion = col('Portion');
  const idxKcal = col('kcal');
  const idxProtein = col('protein_g');
  const idxCarbs = col('carbs_g');
  const idxFat = col('fat_g');
  const idxWater = col('Wasser_L');
  const idxBurned = col('Verbrannt_kcal');

  if (idxDate === -1 || idxKcal === -1) {
    throw new Error('Ungültige Kalorien-CSV (Spalten "Datum" und "kcal" fehlen).');
  }

  const microIdx = {};
  for (const k of EXTRA_NUTRIENT_KEYS) {
    const i = col(k);
    if (i !== -1) microIdx[k] = i;
  }

  const logs = {};
  const parseNum = v => {
    const n = Number(String(v || '').replace(',', '.').trim());
    return Number.isFinite(n) ? n : 0;
  };

  for (let r = 1; r < lines.length; r++) {
    const cells = parseCsvLine(lines[r], delim);
    const date = (cells[idxDate] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

    if (!logs[date]) {
      logs[date] = {
        water: 0,
        burnedKcal: 0,
        meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
      };
    }

    if (idxWater !== -1 && cells[idxWater]?.trim()) {
      logs[date].water = Math.max(logs[date].water, parseNum(cells[idxWater]));
    }
    if (idxBurned !== -1 && cells[idxBurned]?.trim()) {
      logs[date].burnedKcal = Math.max(logs[date].burnedKcal, Math.round(parseNum(cells[idxBurned])));
    }

    const name = idxName !== -1 ? (cells[idxName] || '').trim() : '';
    const mealRaw = idxMeal !== -1 ? (cells[idxMeal] || '').trim().toLowerCase() : 'lunch';
    const mealKey = ['breakfast', 'lunch', 'dinner', 'snack'].includes(mealRaw) ? mealRaw : 'lunch';

    if (name) {
      const micros = {};
      for (const [k, i] of Object.entries(microIdx)) {
        const val = parseNum(cells[i]);
        if (val > 0) {
          const dec = NUTRIENT_MAP[k]?.decimals ?? 1;
          micros[k] = Math.round(val * 10 ** dec) / 10 ** dec;
        }
      }
      logs[date].meals[mealKey].push({
        id: `csv_${date}_${r}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        portionGrams: idxPortion !== -1 && cells[idxPortion] ? cells[idxPortion].trim() : null,
        kcal: Math.round(parseNum(cells[idxKcal])),
        protein: idxProtein !== -1 ? parseNum(cells[idxProtein]) : 0,
        carbs: idxCarbs !== -1 ? parseNum(cells[idxCarbs]) : 0,
        fat: idxFat !== -1 ? parseNum(cells[idxFat]) : 0,
        ...(Object.keys(micros).length > 0 ? { micros } : {}),
      });
    }
  }

  return logs;
}

export function weightLogsToCsv(weightLogs = []) {
  const rows = ['Datum;Gewicht_kg;Notiz'];
  for (const e of sortWeightLogs(weightLogs)) {
    rows.push([e.date, e.weightKg, e.note || ''].map(csvEscape).join(';'));
  }
  return '\uFEFF' + rows.join('\r\n');
}

export function csvToWeightLogs(csvText) {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) throw new Error('Gewichts-CSV enthält keine Datenzeilen.');

  const delim = detectDelimiter(lines[0]);
  const headers = parseCsvLine(lines[0], delim).map(h => h.trim().toLowerCase());
  const idxDate = headers.findIndex(h => h === 'datum' || h === 'date');
  const idxWeight = headers.findIndex(h => h === 'gewicht_kg' || h === 'gewicht' || h === 'weight' || h === 'weight_kg');
  const idxNote = headers.findIndex(h => h === 'notiz' || h === 'note');

  if (idxDate === -1 || idxWeight === -1) {
    throw new Error('Ungültige Gewichts-CSV (Spalten "Datum" und "Gewicht_kg" fehlen).');
  }

  const out = [];
  for (let r = 1; r < lines.length; r++) {
    const cells = parseCsvLine(lines[r], delim);
    const date = (cells[idxDate] || '').trim();
    const weightKg = Number(String(cells[idxWeight] || '').replace(',', '.').trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(weightKg) || weightKg <= 0) continue;
    out.push({
      date,
      weightKg: Math.round(weightKg * 10) / 10,
      note: idxNote !== -1 ? (cells[idxNote] || '').trim() : '',
    });
  }
  return sortWeightLogs(out);
}

export function triggerFileDownload(filename, content, mimeType = 'application/octet-stream') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
