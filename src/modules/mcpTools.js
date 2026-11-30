// MCP (Model Context Protocol) Kernmodul für Tischplan
// Verbindet KI-Agenten (wie Antigravity) mit:
// 1. Einkaufsliste (inkl. Rewe Lieferservice / Picnic Bestellvorbereitung & Abhaken)
// 2. Rezepte & Speiseplan mit Datum
// 3. Kalorien, Makros, Wasser & Streaks

import { getItemDetails, addDetailToItem, formatDetailsSummary } from './multiDetails.js';
import { calculateStreak, formatDateKey, getOffsetDayKey, isDayActive } from './streak.js';
import { gameDay } from './gamification.js';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const MCP_SERVER_INFO = {
  name: 'tischplan-mcp',
  version: '1.12.0',
};

const MEAL_TIME_LABELS = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
};

const COURSE_LABELS = {
  snack: 'Snack',
  main: 'Hauptspeise',
  dessert: 'Nachspeise',
};

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function emptyDayPlan() {
  return {
    breakfast: { snack: null, main: null, dessert: null },
    lunch: { snack: null, main: null, dessert: null },
    dinner: { snack: null, main: null, dessert: null },
  };
}

function mealTimeCounts(plan) {
  if (!plan) return { breakfast: 0, lunch: 0, dinner: 0 };
  const counts = {};
  for (const mt of ['breakfast', 'lunch', 'dinner']) {
    counts[mt] = ['snack', 'main', 'dessert'].filter(co => {
      const slot = plan[mt] && plan[mt][co];
      return Boolean(slot && slot.recipeId);
    }).length;
  }
  return counts;
}

/**
 * Extrahiert eine strukturierte Suchanfrage und Mengenangabe aus einem Einkaufslisten-Artikel
 * für Lieferservices wie Rewe Lieferservice oder Picnic.
 */
export function buildDeliveryOrderItem(item) {
  const details = getItemDetails(item);
  const quantityRegex = /^(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|stk|stück|packung|pck|bund|dose|becher|flasche|flaschen|netz|schale|kasten|glas|gläser|el|tl|x)?$/i;
  let quantityHint = null;
  const attributes = [];
  const recipeSources = [];

  for (const d of details) {
    const text = (typeof d === 'string' ? d : d?.text || '').trim();
    if (!text) continue;
    const lower = text.toLowerCase();
    if (lower === 'automatisch hinzugefügt') continue;
    if (lower.startsWith('aus ') || lower.startsWith('vom ')) {
      recipeSources.push(text);
    } else if (!quantityHint && quantityRegex.test(text)) {
      quantityHint = text;
    } else {
      attributes.push(text);
    }
  }

  const searchTerms = [item.name, ...attributes].filter(Boolean).join(' ').trim();

  return {
    id: item.id,
    name: item.name,
    category: item.category || 'Grundzutaten',
    details,
    detailSummary: formatDetailsSummary(details),
    quantityHint: quantityHint || '1x (Standardpackung)',
    attributes,
    recipeSources,
    searchQuery: searchTerms || item.name,
    completed: Boolean(item.completed),
  };
}

export const MCP_TOOLS = [
  {
    name: 'get_shopping_list',
    description:
      'Ruft die aktuelle Einkaufsliste aus Tischplan ab – ideal aufbereitet für automatische Bestellungen bei Rewe Lieferservice oder Picnic (inkl. Suchbegriff, Mengenhinweisen, Details und Kategorie).',
    inputSchema: {
      type: 'object',
      properties: {
        includeCompleted: {
          type: 'boolean',
          description: 'Wenn true, werden auch bereits abgehakte ("Zuletzt verwendet") Artikel zurückgegeben. Standard: false (nur offene Artikel).',
        },
        category: {
          type: 'string',
          description: 'Optionaler Filter nach Kategorie (z. B. "Obst & Gemüse", "Milchprodukte & Eier").',
        },
      },
    },
  },
  {
    name: 'add_shopping_items',
    description:
      'Fügt einen oder mehrere Artikel zur Tischplan-Einkaufsliste hinzu oder reaktiviert vorhandene Artikel und ergänzt deren Details (z. B. Menge, Bio, Sorte).',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'Liste der hinzuzufügenden Produkte.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Produktname (z. B. "Hafermilch", "Äpfel").' },
              category: { type: 'string', description: 'Optionale Kategorie (Standard: "Grundzutaten").' },
              details: {
                type: 'array',
                items: { type: 'string' },
                description: 'Optionale Details/Mengen wie ["1kg", "Bio", "Gala"].',
              },
            },
            required: ['name'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'check_shopping_items',
    description:
      'Hakt Artikel auf der Einkaufsliste als erledigt/gekauft ab (oder setzt sie wieder auf aktiv). Perfekt, nachdem Artikel bei Rewe Lieferservice oder Picnic in den Warenkorb gelegt wurden.',
    inputSchema: {
      type: 'object',
      properties: {
        namesOrIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Liste von Produktnamen (z. B. ["Milch", "Äpfel"]) oder Artikel-IDs, die abgehakt werden sollen.',
        },
        checkAllActive: {
          type: 'boolean',
          description: 'Wenn true, werden alle aktuell offenen Artikel auf der Einkaufsliste abgehakt.',
        },
        completed: {
          type: 'boolean',
          description: 'Zielstatus: true = abgehakt/gekauft (Standard), false = wieder auf die aktive Einkaufsliste setzen.',
        },
      },
    },
  },
  {
    name: 'update_shopping_item_details',
    description:
      'Aktualisiert oder ersetzt die Details (z. B. Menge, Sorte, Notiz) eines Artikels auf der Einkaufsliste.',
    inputSchema: {
      type: 'object',
      properties: {
        nameOrId: {
          type: 'string',
          description: 'Produktname oder ID des Artikels.',
        },
        details: {
          type: 'array',
          items: { type: 'string' },
          description: 'Neue Liste der Details (z. B. ["500g", "Bio"]).',
        },
        append: {
          type: 'boolean',
          description: 'Wenn true, werden die Details zu bestehenden hinzugefügt statt sie zu ersetzen. Standard: false.',
        },
      },
      required: ['nameOrId', 'details'],
    },
  },
  {
    name: 'remove_shopping_items',
    description:
      'Löscht Artikel vollständig von der Einkaufsliste (auch aus "Zuletzt verwendet").',
    inputSchema: {
      type: 'object',
      properties: {
        namesOrIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Liste von Produktnamen oder Artikel-IDs, die gelöscht werden sollen.',
        },
      },
      required: ['namesOrIds'],
    },
  },
  {
    name: 'get_mealplan_with_recipes',
    description:
      'Ruft den Speiseplan (geplante Rezepte mit Datum, Tageszeit, Gang, Zutaten und Nährwerten) für einen Zeitraum ab.',
    inputSchema: {
      type: 'object',
      properties: {
        startDate: {
          type: 'string',
          description: 'Startdatum im Format YYYY-MM-DD (Standard: heute).',
        },
        endDate: {
          type: 'string',
          description: 'Enddatum im Format YYYY-MM-DD (Standard: 7 Tage ab Startdatum).',
        },
        days: {
          type: 'number',
          description: 'Anzahl der Tage ab startDate, falls endDate nicht angegeben ist (Standard: 7, max. 60).',
        },
      },
    },
  },
  {
    name: 'get_recipes',
    description:
      'Durchsucht die Rezeptdatenbank (inkl. geplanter Daten, an denen jedes Rezept eingeplant ist, Zutaten, Zubereitungsschritten, Quelle und Nährwerten).',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Optionaler Suchbegriff im Titel oder in den Zutaten.',
        },
        recipeId: {
          type: 'string',
          description: 'Optionale Rezept-ID für ein einzelnes Rezept.',
        },
        onlyScheduled: {
          type: 'boolean',
          description: 'Wenn true, werden nur Rezepte zurückgegeben, die an mindestens einem Datum im Kalender eingeplant sind.',
        },
        limit: {
          type: 'number',
          description: 'Maximale Anzahl zurückzugebender Rezepte (Standard: 50).',
        },
      },
    },
  },
  {
    name: 'schedule_meal',
    description:
      'Plant ein Rezept (per ID oder Titel) an einem bestimmten Datum im Speiseplan ein oder entfernt einen Eintrag.',
    inputSchema: {
      type: 'object',
      properties: {
        date: {
          type: 'string',
          description: 'Datum im Format YYYY-MM-DD.',
        },
        mealTime: {
          type: 'string',
          enum: ['breakfast', 'lunch', 'dinner'],
          description: 'Tageszeit: breakfast (Frühstück), lunch (Mittagessen) oder dinner (Abendessen). Standard: dinner.',
        },
        course: {
          type: 'string',
          enum: ['snack', 'main', 'dessert'],
          description: 'Gang: snack, main (Hauptspeise) oder dessert. Standard: main.',
        },
        recipeIdOrTitle: {
          type: 'string',
          description: 'Rezept-ID oder Titel des Rezepts. Wenn leer/null und clear=true, wird der Slot geleert.',
        },
        multiplier: {
          type: 'number',
          description: 'Portions-Multiplikator (Standard: 1).',
        },
        clear: {
          type: 'boolean',
          description: 'Wenn true, wird der angegebene Mahlzeiten-Slot an diesem Datum geleert.',
        },
      },
      required: ['date'],
    },
  },
  {
    name: 'get_calories_summary',
    description:
      'Ruft die Kalorien-, Makro- (Eiweiß, Kohlenhydrate, Fett), Wasser- und Streak-Daten für eine oder alle Personen über einen Datumsbereich ab.',
    inputSchema: {
      type: 'object',
      properties: {
        person: {
          type: 'string',
          description: 'Optional: Name der Person oder Index ("0", "1"). Ohne Angabe werden alle Personen ausgegeben.',
        },
        startDate: {
          type: 'string',
          description: 'Startdatum im Format YYYY-MM-DD (Standard: heute).',
        },
        endDate: {
          type: 'string',
          description: 'Enddatum im Format YYYY-MM-DD (Standard: startDate).',
        },
        days: {
          type: 'number',
          description: 'Optional: Anzahl vergangener Tage inklusive startDate (z. B. 7 für die letzten 7 Tage).',
        },
      },
    },
  },
  {
    name: 'log_calorie_entry',
    description:
      'Trägt eine Mahlzeit, Wasser oder verbrannte Kalorien im Kalorien-Tracker einer Person für ein Datum ein.',
    inputSchema: {
      type: 'object',
      properties: {
        person: {
          type: 'string',
          description: 'Name der Person oder Index ("0" oder "1"). Standard: "0".',
        },
        date: {
          type: 'string',
          description: 'Datum im Format YYYY-MM-DD (Standard: heute).',
        },
        mealTime: {
          type: 'string',
          enum: ['breakfast', 'lunch', 'dinner', 'snack'],
          description: 'Mahlzeit-Kategorie (Standard: lunch).',
        },
        name: {
          type: 'string',
          description: 'Name des Lebensmittels oder Gerichts (z. B. "Skyr mit Beeren").',
        },
        kcal: { type: 'number', description: 'Kalorien (kcal).' },
        protein: { type: 'number', description: 'Eiweiß in Gramm (optional).' },
        carbs: { type: 'number', description: 'Kohlenhydrate in Gramm (optional).' },
        fat: { type: 'number', description: 'Fett in Gramm (optional).' },
        isVegetable: { type: 'boolean', description: 'Ob es sich um eine Gemüseportion handelt (für Challenges).' },
        addWaterLiters: { type: 'number', description: 'Optional: Zusätzliche Wassermenge in Litern (z. B. 0.5).' },
        burnedKcal: { type: 'number', description: 'Optional: Verbrannte Kalorien durch Sport für diesen Tag setzen.' },
      },
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'tischplan://shopping-list',
    name: 'Aktuelle Einkaufsliste (Rewe / Picnic Bestellformat)',
    description: 'Alle offenen Artikel der Tischplan-Einkaufsliste inklusive Suchbegriffen und Mengenhinweisen.',
    mimeType: 'application/json',
  },
  {
    uri: 'tischplan://mealplan/upcoming',
    name: 'Kommender 7-Tage Speiseplan mit Rezepten',
    description: 'Alle geplanten Mahlzeiten und Rezepte der nächsten 7 Tage mit Datum.',
    mimeType: 'application/json',
  },
  {
    uri: 'tischplan://calories/today',
    name: 'Heutige Kalorien & Makros',
    description: 'Heutiger Kalorien-, Makro-, Wasser- und Streak-Status aller Personen.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS = [
  {
    name: 'order_groceries_rewe_picnic',
    description: 'Erstellt einen strukturierten Bestellauftrag für Rewe Lieferservice oder Picnic aus der aktuellen Einkaufsliste.',
    arguments: [
      {
        name: 'service',
        description: 'Name des Lieferdienstes, z. B. "Rewe Lieferservice" oder "Picnic" (Standard: Rewe Lieferservice).',
        required: false,
      },
    ],
  },
];

/**
 * Hilfsfunktion: Erstellt ein Storage-Adapter-Objekt aus einem Cloudflare KV-Binding.
 */
export function createKvStorageAdapter(kv) {
  return {
    async get(key, fallback = null) {
      const raw = await kv.get(key);
      if (raw === null || raw === undefined) return fallback;
      try {
        return JSON.parse(raw);
      } catch (_) {
        return fallback;
      }
    },
    async set(key, value) {
      const now = Date.now();
      await kv.put(key, JSON.stringify(value), {
        metadata: { updatedAt: now, version: 1 },
      });
      return { success: true, updatedAt: now };
    },
  };
}

function resolveDateRange(startDateArg, endDateArg, daysArg = 7) {
  const today = gameDay();
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startDateArg || '') ? startDateArg : today;
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDateArg || '')) {
    return buildDateList(start, endDateArg);
  }
  const count = Math.min(Math.max(parseInt(daysArg || 7, 10), 1), 60);
  const dates = [];
  for (let i = 0; i < count; i++) {
    dates.push(getOffsetDayKey(start, i));
  }
  return dates;
}

function buildDateList(start, end) {
  const [from, to] = start <= end ? [start, end] : [end, start];
  const dates = [];
  let cur = from;
  for (let i = 0; i < 60; i++) {
    dates.push(cur);
    if (cur === to) break;
    cur = getOffsetDayKey(cur, 1);
  }
  return dates;
}

function resolvePersonIndices(settings, personQuery) {
  const people = Array.isArray(settings?.people) && settings.people.length > 0
    ? settings.people
    : [
        { name: 'Person 1', targets: { kcal: 2000, protein: 80, carbs: 250, fat: 70 }, waterTarget: 2.2 },
        { name: 'Person 2', targets: { kcal: 2000, protein: 80, carbs: 250, fat: 70 }, waterTarget: 2.2 },
      ];
  if (personQuery === undefined || personQuery === null || String(personQuery).trim() === '') {
    return people.map((p, index) => ({ index, person: p }));
  }
  const q = String(personQuery).trim().toLowerCase();
  if (q === '0' || q === '1') {
    const idx = Number(q);
    return people[idx] ? [{ index: idx, person: people[idx] }] : [{ index: 0, person: people[0] }];
  }
  const matched = people
    .map((p, index) => ({ index, person: p }))
    .filter(({ person }) => (person.name || '').toLowerCase().includes(q));
  return matched.length > 0 ? matched : [{ index: 0, person: people[0] }];
}

/**
 * Führt ein MCP-Tool auf dem übergebenen Storage-Adapter (get/set) aus.
 */
export async function executeMcpTool(name, args = {}, storage) {
  switch (name) {
    case 'get_shopping_list': {
      const rawItems = (await storage.get('shopping_items_v2', [])) || [];
      const includeCompleted = Boolean(args?.includeCompleted);
      const categoryFilter = (args?.category || '').trim().toLowerCase();

      const filtered = rawItems.filter(item => {
        if (!includeCompleted && item.completed) return false;
        if (categoryFilter && (item.category || '').toLowerCase() !== categoryFilter) return false;
        return true;
      });

      const orderItems = filtered.map(buildDeliveryOrderItem);
      const activeItems = orderItems.filter(i => !i.completed);

      return {
        totalActiveCount: rawItems.filter(i => !i.completed).length,
        returnedCount: orderItems.length,
        readyForDeliveryText: activeItems
          .map(i => `- ${i.name}${i.detailSummary ? ` (${i.detailSummary})` : ''} [Suche: "${i.searchQuery}", Menge: ${i.quantityHint}]`)
          .join('\n'),
        items: orderItems,
      };
    }

    case 'add_shopping_items': {
      const inputItems = Array.isArray(args?.items) ? args.items : [];
      if (inputItems.length === 0) {
        throw new Error('Es muss mindestens ein Artikel in "items" übergeben werden.');
      }
      const currentItems = [...((await storage.get('shopping_items_v2', [])) || [])];
      const addedOrUpdated = [];

      for (const entry of inputItems) {
        const rawName = (entry?.name || '').trim();
        if (!rawName) continue;
        const incomingDetails = Array.isArray(entry.details)
          ? entry.details.map(d => String(d || '').trim()).filter(Boolean)
          : [];

        const existingIdx = currentItems.findIndex(
          i => (i.name || '').trim().toLowerCase() === rawName.toLowerCase()
        );

        if (existingIdx >= 0) {
          const existing = currentItems[existingIdx];
          let mergedDetails = existing.completed ? [] : getItemDetails(existing);
          for (const d of incomingDetails) {
            mergedDetails = addDetailToItem(mergedDetails, d);
          }
          const updated = {
            ...existing,
            category: entry.category || existing.category || 'Grundzutaten',
            completed: false,
            details: mergedDetails,
            detail: formatDetailsSummary(mergedDetails),
            addedAt: Date.now(),
            lastUsedAt: Date.now(),
          };
          currentItems[existingIdx] = updated;
          addedOrUpdated.push(buildDeliveryOrderItem(updated));
        } else {
          let detailsList = [];
          for (const d of incomingDetails) {
            detailsList = addDetailToItem(detailsList, d);
          }
          const newItem = {
            id: uid(),
            productId: rawName.toLowerCase(),
            name: rawName,
            category: entry.category || 'Grundzutaten',
            icon: 'Package',
            details: detailsList,
            detail: formatDetailsSummary(detailsList),
            addedAt: Date.now(),
            completed: false,
            lastUsedAt: Date.now(),
          };
          currentItems.unshift(newItem);
          addedOrUpdated.push(buildDeliveryOrderItem(newItem));
        }
      }

      await storage.set('shopping_items_v2', currentItems);
      return {
        success: true,
        modifiedCount: addedOrUpdated.length,
        items: addedOrUpdated,
      };
    }

    case 'check_shopping_items': {
      const currentItems = [...((await storage.get('shopping_items_v2', [])) || [])];
      const targetCompleted = args?.completed !== undefined ? Boolean(args.completed) : true;
      const checkAllActive = Boolean(args?.checkAllActive);
      const targets = Array.isArray(args?.namesOrIds)
        ? args.namesOrIds.map(s => String(s || '').trim().toLowerCase()).filter(Boolean)
        : [];

      if (!checkAllActive && targets.length === 0) {
        throw new Error('Gib entweder "namesOrIds" oder "checkAllActive: true" an.');
      }

      const changed = [];
      const nextItems = currentItems.map(item => {
        const idMatch = targets.includes(String(item.id || '').toLowerCase());
        const nameMatch = targets.includes(String(item.name || '').trim().toLowerCase());
        const shouldUpdate = (checkAllActive && !item.completed) || idMatch || nameMatch;
        if (!shouldUpdate) return item;
        const updated = {
          ...item,
          completed: targetCompleted,
          lastUsedAt: Date.now(),
        };
        changed.push({ id: updated.id, name: updated.name, completed: updated.completed });
        return updated;
      });

      await storage.set('shopping_items_v2', nextItems);
      return {
        success: true,
        updatedCount: changed.length,
        updatedItems: changed,
        remainingActiveCount: nextItems.filter(i => !i.completed).length,
      };
    }

    case 'update_shopping_item_details': {
      const key = String(args?.nameOrId || '').trim().toLowerCase();
      if (!key) throw new Error('"nameOrId" ist erforderlich.');
      const incoming = Array.isArray(args?.details)
        ? args.details.map(d => String(d || '').trim()).filter(Boolean)
        : [];
      const append = Boolean(args?.append);

      const currentItems = [...((await storage.get('shopping_items_v2', [])) || [])];
      const idx = currentItems.findIndex(
        i => String(i.id || '').toLowerCase() === key || String(i.name || '').trim().toLowerCase() === key
      );
      if (idx < 0) {
        throw new Error(`Artikel "${args.nameOrId}" wurde auf der Einkaufsliste nicht gefunden.`);
      }

      const existing = currentItems[idx];
      let nextDetails = append ? getItemDetails(existing) : [];
      for (const d of incoming) {
        nextDetails = addDetailToItem(nextDetails, d);
      }

      const updated = {
        ...existing,
        details: nextDetails,
        detail: formatDetailsSummary(nextDetails),
      };
      currentItems[idx] = updated;
      await storage.set('shopping_items_v2', currentItems);
      return {
        success: true,
        item: buildDeliveryOrderItem(updated),
      };
    }

    case 'remove_shopping_items': {
      const targets = Array.isArray(args?.namesOrIds)
        ? args.namesOrIds.map(s => String(s || '').trim().toLowerCase()).filter(Boolean)
        : [];
      if (targets.length === 0) {
        throw new Error('"namesOrIds" darf nicht leer sein.');
      }
      const currentItems = (await storage.get('shopping_items_v2', [])) || [];
      const removed = [];
      const kept = currentItems.filter(item => {
        const match =
          targets.includes(String(item.id || '').toLowerCase()) ||
          targets.includes(String(item.name || '').trim().toLowerCase());
        if (match) removed.push({ id: item.id, name: item.name });
        return !match;
      });
      await storage.set('shopping_items_v2', kept);
      return {
        success: true,
        removedCount: removed.length,
        removedItems: removed,
      };
    }

    case 'get_mealplan_with_recipes': {
      const dates = resolveDateRange(args?.startDate, args?.endDate, args?.days ?? 7);
      const recipes = (await storage.get('recipes', [])) || [];
      const recipeMap = new Map(recipes.map(r => [r.id, r]));

      const daysResult = [];
      for (const date of dates) {
        const plan = await storage.get(`mealplan:${date}`, null);
        const meals = [];
        const dayTotals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

        if (plan && typeof plan === 'object') {
          for (const mt of ['breakfast', 'lunch', 'dinner']) {
            for (const co of ['snack', 'main', 'dessert']) {
              const slot = plan[mt] && plan[mt][co];
              if (!slot || !slot.recipeId) continue;
              const recipe = recipeMap.get(slot.recipeId);
              const multiplier = Number(slot.multiplier) || 1;
              if (recipe?.nutrition) {
                dayTotals.kcal += Math.round((recipe.nutrition.kcal || 0) * multiplier);
                dayTotals.protein += Math.round((recipe.nutrition.protein || 0) * multiplier);
                dayTotals.carbs += Math.round((recipe.nutrition.carbs || 0) * multiplier);
                dayTotals.fat += Math.round((recipe.nutrition.fat || 0) * multiplier);
              }
              meals.push({
                date,
                mealTime: mt,
                mealTimeLabel: MEAL_TIME_LABELS[mt] || mt,
                course: co,
                courseLabel: COURSE_LABELS[co] || co,
                multiplier,
                recipeId: slot.recipeId,
                title: recipe ? recipe.title : 'Unbekanntes Rezept',
                servings: recipe?.servings || 1,
                nutritionPerServing: recipe?.nutrition || null,
                ingredients: (recipe?.ingredients || []).map(
                  ing => ing.raw || [ing.amount, ing.unit, ing.name].filter(Boolean).join(' ')
                ),
                steps: recipe?.steps || [],
                source: recipe?.source || null,
              });
            }
          }
        }

        daysResult.push({
          date,
          note: plan?.note || '',
          plannedMealsCount: meals.length,
          plannedNutritionTotal: dayTotals,
          meals,
        });
      }

      return {
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        totalPlannedMeals: daysResult.reduce((sum, d) => sum + d.plannedMealsCount, 0),
        days: daysResult,
      };
    }

    case 'get_recipes': {
      const recipes = (await storage.get('recipes', [])) || [];
      const mealplanIndex = (await storage.get('mealplan_index', {})) || {};
      const query = (args?.query || '').trim().toLowerCase();
      const recipeId = (args?.recipeId || '').trim();
      const onlyScheduled = Boolean(args?.onlyScheduled);
      const limit = Math.min(Math.max(parseInt(args?.limit || 50, 10), 1), 200);

      // Ermittle geplante Daten für Rezepte anhand der aktiven Tage im mealplan_index
      const activeDates = Object.keys(mealplanIndex).sort();
      const scheduleByRecipeId = new Map();

      for (const dk of activeDates) {
        const plan = await storage.get(`mealplan:${dk}`, null);
        if (!plan) continue;
        for (const mt of ['breakfast', 'lunch', 'dinner']) {
          for (const co of ['snack', 'main', 'dessert']) {
            const slot = plan[mt] && plan[mt][co];
            if (slot?.recipeId) {
              if (!scheduleByRecipeId.has(slot.recipeId)) {
                scheduleByRecipeId.set(slot.recipeId, []);
              }
              scheduleByRecipeId.get(slot.recipeId).push({
                date: dk,
                mealTime: mt,
                mealTimeLabel: MEAL_TIME_LABELS[mt] || mt,
                course: co,
                courseLabel: COURSE_LABELS[co] || co,
                multiplier: slot.multiplier || 1,
              });
            }
          }
        }
      }

      const matched = [];
      for (const r of recipes) {
        if (recipeId && r.id !== recipeId) continue;
        const scheduledDates = scheduleByRecipeId.get(r.id) || [];
        if (onlyScheduled && scheduledDates.length === 0) continue;

        if (query) {
          const titleMatch = (r.title || '').toLowerCase().includes(query);
          const ingMatch = (r.ingredients || []).some(i =>
            (i.raw || i.name || '').toLowerCase().includes(query)
          );
          if (!titleMatch && !ingMatch) continue;
        }

        matched.push({
          id: r.id,
          title: r.title,
          servings: r.servings || 1,
          rating: r.rating ?? null,
          createdAt: r.createdAt || null,
          nutrition: r.nutrition || null,
          source: r.source || null,
          ingredients: (r.ingredients || []).map(
            ing => ing.raw || [ing.amount, ing.unit, ing.name].filter(Boolean).join(' ')
          ),
          steps: r.steps || [],
          scheduledDates,
        });
        if (matched.length >= limit) break;
      }

      return {
        totalRecipesInDb: recipes.length,
        returnedCount: matched.length,
        recipes: matched,
      };
    }

    case 'schedule_meal': {
      const date = (args?.date || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error('Ungültiges Datum. Erwartetes Format: YYYY-MM-DD.');
      }
      const mealTime = ['breakfast', 'lunch', 'dinner'].includes(args?.mealTime) ? args.mealTime : 'dinner';
      const course = ['snack', 'main', 'dessert'].includes(args?.course) ? args.course : 'main';
      const multiplier = Number(args?.multiplier) > 0 ? Number(args.multiplier) : 1;
      const clear = Boolean(args?.clear);

      const plan = (await storage.get(`mealplan:${date}`, null)) || emptyDayPlan();
      if (!plan[mealTime]) plan[mealTime] = { snack: null, main: null, dessert: null };

      let scheduledRecipe = null;
      if (clear || !args?.recipeIdOrTitle) {
        plan[mealTime][course] = null;
      } else {
        const q = String(args.recipeIdOrTitle).trim();
        const recipes = (await storage.get('recipes', [])) || [];
        let found = recipes.find(r => r.id === q || (r.title || '').trim().toLowerCase() === q.toLowerCase());
        if (!found) {
          found = recipes.find(r => (r.title || '').toLowerCase().includes(q.toLowerCase()));
        }
        if (!found) {
          // Neues Platzhalter-Rezept anlegen, falls der Titel noch nicht existiert
          found = {
            id: uid(),
            title: q,
            servings: 2,
            ingredients: [],
            steps: [],
            nutrition: null,
            rating: null,
            placeholder: true,
            createdAt: new Date().toISOString(),
          };
          await storage.set('recipes', [...recipes, found]);
        }
        plan[mealTime][course] = { recipeId: found.id, multiplier };
        scheduledRecipe = { id: found.id, title: found.title, multiplier };
      }

      await storage.set(`mealplan:${date}`, plan);
      const mealplanIndex = { ...((await storage.get('mealplan_index', {})) || {}) };
      const counts = mealTimeCounts(plan);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      if (total > 0) mealplanIndex[date] = counts;
      else delete mealplanIndex[date];
      await storage.set('mealplan_index', mealplanIndex);

      return {
        success: true,
        date,
        mealTime,
        course,
        cleared: clear || !scheduledRecipe,
        scheduledRecipe,
      };
    }

    case 'get_calories_summary': {
      const settings = (await storage.get('settings', {})) || {};
      const selectedPeople = resolvePersonIndices(settings, args?.person);
      const today = gameDay();

      let dates;
      if (args?.days && !args?.endDate) {
        const count = Math.min(Math.max(parseInt(args.days, 10), 1), 60);
        const anchor = /^\d{4}-\d{2}-\d{2}$/.test(args?.startDate || '') ? args.startDate : today;
        dates = [];
        for (let i = count - 1; i >= 0; i--) {
          dates.push(getOffsetDayKey(anchor, -i));
        }
      } else {
        const start = /^\d{4}-\d{2}-\d{2}$/.test(args?.startDate || '') ? args.startDate : today;
        const end = /^\d{4}-\d{2}-\d{2}$/.test(args?.endDate || '') ? args.endDate : start;
        dates = buildDateList(start, end);
      }

      const profilesResult = [];
      for (const { index, person } of selectedPeople) {
        const dayLogs = (await storage.get(`calorie_logs_${index}`, {})) || {};
        const streak = calculateStreak(dayLogs, { today });
        const targets = person.targets || { kcal: 2000, protein: 80, carbs: 250, fat: 70 };
        const waterTarget = Number(person.waterTarget) || 2.2;

        const daysData = dates.map(dk => {
          const entry = dayLogs[dk] || {
            water: 0,
            burnedKcal: 0,
            meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
          };
          const meals = entry.meals || {};
          let kcal = 0, protein = 0, carbs = 0, fat = 0;
          const allEntries = [];

          for (const mk of ['breakfast', 'lunch', 'dinner', 'snack']) {
            for (const item of meals[mk] || []) {
              kcal += Number(item.kcal) || 0;
              protein += Number(item.protein) || 0;
              carbs += Number(item.carbs) || 0;
              fat += Number(item.fat) || 0;
              allEntries.push({
                id: item.id,
                mealTime: mk,
                name: item.name,
                kcal: Number(item.kcal) || 0,
                protein: Number(item.protein) || 0,
                carbs: Number(item.carbs) || 0,
                fat: Number(item.fat) || 0,
                time: item.time || null,
                isVegetable: Boolean(item.isVegetable),
              });
            }
          }

          const burnedKcal = Number(entry.burnedKcal) || 0;
          const roundedKcal = Math.round(kcal);
          return {
            date: dk,
            totals: {
              kcal: roundedKcal,
              protein: Math.round(protein * 10) / 10,
              carbs: Math.round(carbs * 10) / 10,
              fat: Math.round(fat * 10) / 10,
            },
            burnedKcal,
            remainingKcal: Math.max(0, (targets.kcal || 2000) - roundedKcal + burnedKcal),
            waterLiters: Number(entry.water) || 0,
            waterTargetLiters: waterTarget,
            trackingComplete: Boolean(entry.trackingComplete),
            entries: allEntries,
          };
        });

        profilesResult.push({
          personIndex: index,
          personName: person.name || `Person ${index + 1}`,
          targets,
          waterTargetLiters: waterTarget,
          streak: {
            currentStreak: streak.currentStreak,
            longestStreak: streak.longestStreak,
            status: streak.status,
            isActiveToday: streak.isActiveToday,
            totalActiveDays: streak.totalActiveDays,
          },
          days: daysData,
        });
      }

      return {
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        profiles: profilesResult,
      };
    }

    case 'log_calorie_entry': {
      const settings = (await storage.get('settings', {})) || {};
      const matched = resolvePersonIndices(settings, args?.person ?? '0')[0];
      const personIndex = matched.index;
      const today = gameDay();
      const date = /^\d{4}-\d{2}-\d{2}$/.test(args?.date || '') ? args.date : today;
      const mealTime = ['breakfast', 'lunch', 'dinner', 'snack'].includes(args?.mealTime) ? args.mealTime : 'lunch';

      const storageKey = `calorie_logs_${personIndex}`;
      const dayLogs = { ...((await storage.get(storageKey, {})) || {}) };
      const prevDay = dayLogs[date] || {
        water: 0,
        burnedKcal: 0,
        meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
      };

      const nextMeals = {
        breakfast: [...(prevDay.meals?.breakfast || [])],
        lunch: [...(prevDay.meals?.lunch || [])],
        dinner: [...(prevDay.meals?.dinner || [])],
        snack: [...(prevDay.meals?.snack || [])],
      };

      let addedFood = null;
      if (args?.name && String(args.name).trim()) {
        addedFood = {
          id: uid(),
          name: String(args.name).trim(),
          kcal: Math.round(Number(args.kcal) || 0),
          protein: Math.round((Number(args.protein) || 0) * 10) / 10,
          carbs: Math.round((Number(args.carbs) || 0) * 10) / 10,
          fat: Math.round((Number(args.fat) || 0) * 10) / 10,
          isVegetable: Boolean(args.isVegetable),
          time: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
        };
        nextMeals[mealTime].push(addedFood);
      }

      const nextWater = args?.addWaterLiters !== undefined
        ? Math.max(0, Math.round(((Number(prevDay.water) || 0) + Number(args.addWaterLiters)) * 100) / 100)
        : (Number(prevDay.water) || 0);

      const nextBurned = args?.burnedKcal !== undefined
        ? Math.max(0, Math.round(Number(args.burnedKcal) || 0))
        : (Number(prevDay.burnedKcal) || 0);

      const updatedDay = {
        ...prevDay,
        water: nextWater,
        burnedKcal: nextBurned,
        meals: nextMeals,
      };
      updatedDay.firstTrackedOn =
        prevDay.firstTrackedOn ||
        (isDayActive(prevDay) ? 'legacy' : isDayActive(updatedDay) ? today : undefined);

      dayLogs[date] = updatedDay;
      await storage.set(storageKey, dayLogs);

      return {
        success: true,
        personIndex,
        personName: matched.person.name || `Person ${personIndex + 1}`,
        date,
        addedFood,
        waterLiters: nextWater,
        burnedKcal: nextBurned,
      };
    }

    default:
      throw new Error(`Unbekanntes MCP-Tool: ${name}`);
  }
}

/**
 * Liest eine MCP-Resource über den Storage-Adapter.
 */
export async function readMcpResource(uri, storage) {
  if (uri === 'tischplan://shopping-list') {
    const data = await executeMcpTool('get_shopping_list', { includeCompleted: false }, storage);
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(data, null, 2),
        },
      ],
    };
  }
  if (uri === 'tischplan://mealplan/upcoming') {
    const data = await executeMcpTool('get_mealplan_with_recipes', { days: 7 }, storage);
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(data, null, 2),
        },
      ],
    };
  }
  if (uri === 'tischplan://calories/today') {
    const data = await executeMcpTool('get_calories_summary', {}, storage);
    return {
      contents: [
        {
          uri,
          mimeType: 'application/json',
          text: JSON.stringify(data, null, 2),
        },
      ],
    };
  }
  throw new Error(`Unbekannte Resource-URI: ${uri}`);
}

/**
 * Erstellt einen MCP-Prompt (z. B. für die Rewe-/Picnic-Bestellung).
 */
export async function getMcpPrompt(name, args = {}, storage) {
  if (name === 'order_groceries_rewe_picnic') {
    const service = args?.service || 'Rewe Lieferservice';
    const list = await executeMcpTool('get_shopping_list', { includeCompleted: false }, storage);
    const lines = list.items.map(
      i => `- ${i.name} | Menge/Hinweis: ${i.quantityHint} | Suchbegriff: "${i.searchQuery}"${i.attributes.length ? ` | Details: ${i.attributes.join(', ')}` : ''}`
    );

    const promptText = list.items.length > 0
      ? `Bitte bestelle die folgenden ${list.items.length} Artikel von meiner Tischplan-Einkaufsliste bei ${service} (lege sie in den Warenkorb) und hake jeden erfolgreich hinzugefügten Artikel anschließend mit dem MCP-Tool "check_shopping_items" ab:\n\n${lines.join('\n')}`
      : `Die Tischplan-Einkaufsliste ist aktuell leer.`;

    return {
      description: `Bestellauftrag für ${service}`,
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: promptText,
          },
        },
      ],
    };
  }
  throw new Error(`Unbekannter Prompt: ${name}`);
}

/**
 * Verarbeitet eine JSON-RPC 2.0 MCP-Nachricht (Einzelnachricht oder Array-Batch).
 */
export async function handleMcpJsonRpc(payload, storage) {
  if (Array.isArray(payload)) {
    const responses = await Promise.all(payload.map(msg => processSingleRpc(msg, storage)));
    return responses.filter(Boolean);
  }
  return processSingleRpc(payload, storage);
}

async function processSingleRpc(msg, storage) {
  if (!msg || typeof msg !== 'object') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const { id, method, params } = msg;
  const isNotification = id === undefined;

  try {
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return isNotification ? null : { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: MCP_SERVER_INFO,
          instructions:
            'Tischplan MCP-Server: Nutze get_shopping_list und check_shopping_items für Einkäufe (z. B. Rewe Lieferservice oder Picnic), get_mealplan_with_recipes / get_recipes für Rezepte mit Datum und get_calories_summary / log_calorie_entry für den Kalorien-Tracker.',
        },
      };
    }

    if (method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      };
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      if (!toolName) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Tool name is required' },
        };
      }
      try {
        const data = await executeMcpTool(toolName, toolArgs, storage);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(data, null, 2),
              },
            ],
            structuredContent: data,
            isError: false,
          },
        };
      } catch (toolErr) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: `Fehler bei ${toolName}: ${toolErr.message}`,
              },
            ],
            isError: true,
          },
        };
      }
    }

    if (method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { resources: MCP_RESOURCES },
      };
    }

    if (method === 'resources/read') {
      const uri = params?.uri;
      if (!uri) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Resource URI is required' },
        };
      }
      const result = await readMcpResource(uri, storage);
      return { jsonrpc: '2.0', id, result };
    }

    if (method === 'prompts/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { prompts: MCP_PROMPTS },
      };
    }

    if (method === 'prompts/get') {
      const promptName = params?.name;
      if (!promptName) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Prompt name is required' },
        };
      }
      const result = await getMcpPrompt(promptName, params?.arguments || {}, storage);
      return { jsonrpc: '2.0', id, result };
    }

    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err.message || 'Internal error' },
    };
  }
}
