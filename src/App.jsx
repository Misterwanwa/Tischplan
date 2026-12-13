import React, { useState, useEffect, useMemo, useContext, createContext, useRef, useCallback } from 'react';
import {
  Calendar, ChevronLeft, ChevronRight, Plus, X, Search, ShoppingCart, BookOpen,
  Settings as SettingsIcon, Camera, Upload, Sparkles, Trash2, Edit2, Check,
  AlertTriangle, Utensils, Coffee, Cookie, Cake, Sun, Moon, Loader2, ExternalLink,
  Copy, Printer, User, Users, Star, Save, Download, Bell,
  Apple, Carrot, Fish, Milk, Egg, Wheat, Wine, Flame, Package, Droplets, Heart,
  Shield, Tag, ArrowUpDown, ChevronDown, ChevronUp, MoreVertical, PlusCircle,
  CheckCircle2, Clock, Grid, ListFilter, RotateCcw, HelpCircle, Layers,
  MessageSquare, Shuffle, Globe, RotateCw, BookmarkPlus, Cpu,
} from 'lucide-react';
import {
  SHOPPING_CATEGORIES,
  SUPERMARKET_ORDER,
  DEFAULT_PRESET_DETAILS,
  BUILTIN_PRODUCTS,
  ProductPictogram,
} from './productDatabase';
import CaloriesTab from './CaloriesTab';
import { setSyncStatus, subscribeSyncStatus, SYNC_STATES, SYNC_LABELS } from './modules/syncStatus';
import { getItemDetails, addDetailToItem, updateDetailInItem, removeDetailFromItem, formatDetailsSummary, getDetailsPreviewInfo } from './modules/multiDetails';
import { analyzeWeekIngredients, findProductMatch, parseIngredientTextLine } from './modules/ingredientMatcher';
import { STATS_STORAGE_KEY, EVENT_TYPES, createStatEvent, appendStatEvent, generateRewindReport } from './modules/statistics';
import { AI_PROVIDERS, DEFAULT_OPENROUTER_MODEL, OPENROUTER_MODEL_PRESETS, isValidOpenRouterModel, readAiConfigFromStorage, resolveAiConfig } from './modules/aiConfig';
import { storageGetDetailed } from './modules/storageSafety';
import {
  ACTIVITY_LEVELS, WEIGHT_GOALS, SEX_OPTIONS, NUTRIENT_GROUPS, NUTRIENT_CATALOG,
  isNutrientEnabled, getNutrientTarget, calculateDeterministicTargets,
} from './modules/nutrition';
import {
  buildFullBackupPayload, validateBackupPayload, mergeCalorieLogs, mergeWeightLogs,
  calorieLogsToCsv, csvToCalorieLogs, weightLogsToCsv, csvToWeightLogs, triggerFileDownload,
} from './modules/dataTransfer';

/* ---------------------------------- Design tokens ---------------------------------- */
const inputCls = "w-full px-3 py-2 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-1 focus:ring-stone-900 bg-white";
const labelCls = "font-mono uppercase tracking-wide text-xs text-stone-400";
const primaryBtnCls = "w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-stone-900 text-white font-mono uppercase tracking-wide text-xs font-semibold disabled:opacity-40 active:scale-[0.99]";
const secondaryBtnCls = "w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-stone-300 text-stone-700 text-sm font-medium active:scale-[0.99]";
const cardCls = "bg-white rounded-xl border border-stone-200 p-4";

/* ---------------------------------- Constants ---------------------------------- */
const MEAL_TIMES = [
  { key: 'breakfast', label: 'Frühstück', icon: Coffee, color: 'bg-amber-600', dot: 'bg-amber-500' },
  { key: 'lunch', label: 'Mittagessen', icon: Sun, color: 'bg-emerald-700', dot: 'bg-emerald-600' },
  { key: 'dinner', label: 'Abendessen', icon: Moon, color: 'bg-indigo-700', dot: 'bg-indigo-600' },
];
const COURSES = [
  { key: 'snack', label: 'Snack', icon: Cookie },
  { key: 'main', label: 'Hauptspeise', icon: Utensils },
  { key: 'dessert', label: 'Nachspeise', icon: Cake },
];
const COURSE_KEYS = COURSES.map(c => c.key);
const MEAL_KEYS = MEAL_TIMES.map(m => m.key);
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const LONG_WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const KNOWN_UNITS = ['g', 'kg', 'ml', 'l', 'el', 'tl', 'stück', 'stk', 'prise', 'tasse', 'becher', 'dose', 'packung', 'pck', 'bund', 'zehe', 'zehen', 'scheibe', 'scheiben', 'msp', 'handvoll'];
const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'fat'];
const NUTRIENT_LABELS = { kcal: 'kcal', protein: 'Eiweiß', carbs: 'Kohlenh.', fat: 'Fett' };

const DEFAULT_SETTINGS = {
  people: [
    { name: 'Person 1', showNutrition: true, caloriesEnabled: true, caloriesPin: '', waterTarget: 2.2, targets: { kcal: 2000, protein: 80, carbs: 250, fat: 70 } },
    { name: 'Person 2', showNutrition: true, caloriesEnabled: true, caloriesPin: '', waterTarget: 2.2, targets: { kcal: 2000, protein: 80, carbs: 250, fat: 70 } },
  ],
  cookbooks: [],
  coverTitle: 'Unser Kochbuch',
  cookbookVolumes: [],
  defaultCalendarView: 'week',
  showNextMonday: false,
  showDayNotes: true,
  aiProvider: 'gemini',
  openrouterModel: DEFAULT_OPENROUTER_MODEL,
  notificationEnabled: false,
  notificationDay: 1, // 1 = Montag
  notificationTime: '18:00',
  calorieReminderEnabled: false,
  calorieReminderTimes: ['09:00', '13:00', '19:00', '20:30'],
  snoozedUntil: null,
  lastNotifiedAt: null,
  cookbookSort: 'date-desc',
  recurringMealEnabled: false,
  recurringMealDays: [1],
  recurringMealTime: 'dinner',
  recurringMealCourse: 'main',
  recurringMealDish: '',
  recurringMealSaveAsRecipe: true,
  alwaysShowBottomNav: true,
  mcpEnabled: true,
  mcpApiKey: '',
};

/* ---------------------------------- Helpers ---------------------------------- */
function pad(n) { return String(n).padStart(2, '0'); }
function dateKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function todayKey() { return dateKey(new Date()); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function normalizeGerman(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u');
}

function formatLongDate(dk) {
  const [y, m, d] = dk.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${LONG_WEEKDAYS[date.getDay()]}, ${d}. ${MONTHS[m - 1]} ${y}`;
}

function emptyDayPlan() {
  const p = {};
  for (const mt of MEAL_KEYS) p[mt] = { snack: null, main: null, dessert: null };
  return p;
}

function mealTimeCounts(plan) {
  if (!plan) return { breakfast: 0, lunch: 0, dinner: 0 };
  const counts = {};
  for (const mt of MEAL_KEYS) {
    counts[mt] = COURSE_KEYS.filter(co => {
      const slot = plan[mt] && plan[mt][co];
      return Boolean(slot && slot.recipeId);
    }).length;
  }
  return counts;
}

function dayHasMeals(key, mealplanIndex, settings) {
  const entry = mealplanIndex && mealplanIndex[key];
  if (entry) {
    if (typeof entry === 'number' && entry > 0) return true;
    if (typeof entry === 'object') {
      const total = Object.values(entry).reduce((sum, val) => sum + (typeof val === 'number' ? val : (val ? 1 : 0)), 0);
      if (total > 0) return true;
    }
  }
  if (settings && settings.recurringMealEnabled && settings.recurringMealDish && settings.recurringMealDish.trim()) {
    const nextMon = getNextWeekMonday();
    const nextMonKey = dateKey(nextMon);
    if (key >= nextMonKey) {
      const [y, m, dVal] = key.split('-').map(Number);
      const dayDate = new Date(y, m - 1, dVal);
      const dayOfWeek = dayDate.getDay();
      const targetDays = Array.isArray(settings.recurringMealDays) ? settings.recurringMealDays : [1];
      if (targetDays.includes(dayOfWeek)) {
        return true;
      }
    }
  }
  return false;
}

function parseIngredientLine(line) {
  return parseIngredientTextLine(line);
}
function parseIngredientsText(text) {
  return text.split('\n').map(parseIngredientLine).filter(Boolean);
}
function ingredientsToText(ings) {
  return (ings || []).map(i => i.raw || [i.amount, i.unit, i.name].filter(x => x !== null && x !== '' && x !== undefined).join(' ')).join('\n');
}

async function resizeImage(file, maxDim = 1600, quality = 0.88) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) { height = Math.round(height * maxDim / width); width = maxDim; }
        else if (height > maxDim) { width = Math.round(width * maxDim / height); height = maxDim; }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getDomainFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    return u.hostname.replace(/^www\./i, '');
  } catch (_) {
    return 'Web-Import';
  }
}

function titleFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const pathname = u.pathname;
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) return u.hostname.replace(/^www\./i, '');
    const last = segments[segments.length - 1];
    let slug = last.replace(/\.(html?|php|asp|aspx)$/i, '');
    slug = slug.replace(/^\d+[-_]?/, '');
    slug = slug.replace(/[-_]\d+$/, '');
    slug = slug.replace(/[-_]+/g, ' ').trim();
    if (slug.length >= 3) {
      return slug.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }
    return u.hostname.replace(/^www\./i, '');
  } catch (_) {
    return 'Online-Rezept';
  }
}

function cleanRecipeTitle(raw, urlStr = '') {
  if (!raw) return titleFromUrl(urlStr);
  let t = (raw || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/\s*[\-\|•]\s*(Chefkoch|LECKER|EatSmarter|EATSmarter|Essen & Trinken|Kitchen Stories|DasKochrezept|Rezept|von .*|BR Fernsehen|ZDF).*$/i, '');
  t = t.trim();
  if (!t || t.toLowerCase() === 'rezept' || t.toLowerCase().includes('404')) {
    return titleFromUrl(urlStr);
  }
  return t;
}

function extractCleanRecipeTextFromDoc(doc) {
  if (!doc || !doc.body) return '';
  try {
    const clone = doc.body.cloneNode(true);
    const removeSelectors = [
      'script', 'style', 'noscript', 'nav', 'header', 'footer', 'aside', 'svg',
      'iframe', 'form', 'button', '[role="navigation"]', '[role="banner"]',
      '[role="complementary"]', '.ad', '.advertisement', '.cookie-banner',
      '.consent-banner', '.newsletter-signup', '.comments', '#comments'
    ];
    for (const sel of removeSelectors) {
      clone.querySelectorAll(sel).forEach(el => el.remove());
    }

    const mainTarget = clone.querySelector(
      'article, [itemtype*="Recipe"], .recipe, .rezept, .wprm-recipe-container, main, #main, #content'
    );
    const raw = (mainTarget && (mainTarget.innerText || mainTarget.textContent)?.length > 80)
      ? (mainTarget.innerText || mainTarget.textContent)
      : (clone.innerText || clone.textContent || '');

    return raw
      .replace(/\r\n/g, '\n')
      .replace(/\t/g, ' ')
      .replace(/[ \u00a0]+/g, ' ')
      .replace(/\n\s*\n\s*\n+/g, '\n\n')
      .trim();
  } catch (_) {
    return '';
  }
}

function extractRecipeFromHtml(html, url) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    let title = '';
    let servings = 4;
    let ingredients = [];
    let steps = [];
    let nutrition = null;
    let photo = null;

    const cleanText = (t) => t ? t.replace(/\s+/g, ' ').trim() : '';

    // --- STAGE 1: JSON-LD Schema.org ---
    const jsonLdScripts = doc.querySelectorAll('script[type="application/ld+json"]');
    for (const script of jsonLdScripts) {
      try {
        const json = JSON.parse(script.textContent);
        
        const findRecipe = (obj) => {
          if (!obj) return null;
          if (Array.isArray(obj)) {
            for (const item of obj) {
              const found = findRecipe(item);
              if (found) return found;
            }
          } else if (typeof obj === 'object') {
            const type = obj['@type'];
            const isRecipe = type === 'Recipe' || 
              (Array.isArray(type) && type.includes('Recipe')) ||
              (typeof type === 'string' && type.toLowerCase().includes('recipe'));
            if (isRecipe) {
              return obj;
            }
            if (obj['@graph']) {
              return findRecipe(obj['@graph']);
            }
            if (obj.mainEntity) {
              return findRecipe(obj.mainEntity);
            }
            if (obj.hasPart) {
              return findRecipe(obj.hasPart);
            }
          }
          return null;
        };

        const recipeObj = findRecipe(json);
        if (recipeObj) {
          title = cleanRecipeTitle(recipeObj.name || recipeObj.headline, url);
          
          if (recipeObj.recipeYield) {
            const yieldStr = Array.isArray(recipeObj.recipeYield) ? recipeObj.recipeYield[0] : String(recipeObj.recipeYield);
            const num = parseInt(yieldStr.match(/\d+/)?.[0] || '4');
            servings = num || 4;
          }

          const rawIngs = recipeObj.recipeIngredient || recipeObj.ingredients || recipeObj.recipeIngredients;
          if (rawIngs) {
            const arr = Array.isArray(rawIngs) ? rawIngs : [rawIngs];
            ingredients = arr.map(cleanText).filter(Boolean);
          }

          if (recipeObj.recipeInstructions) {
            const parseInstructions = (instructions) => {
              if (Array.isArray(instructions)) {
                return instructions.map(inst => {
                  if (typeof inst === 'string') return cleanText(inst);
                  if (inst.text) return cleanText(inst.text);
                  if (inst.name && !inst.text) return cleanText(inst.name);
                  if (inst.itemListElement) return parseInstructions(inst.itemListElement);
                  return '';
                }).flat().filter(Boolean);
              } else if (typeof instructions === 'string') {
                return instructions.split(/\r?\n+/).map(cleanText).filter(Boolean);
              } else if (typeof instructions === 'object') {
                if (instructions.text) return [cleanText(instructions.text)];
                if (instructions.name) return [cleanText(instructions.name)];
                if (instructions.itemListElement) return parseInstructions(instructions.itemListElement);
              }
              return [];
            };
            steps = parseInstructions(recipeObj.recipeInstructions);
          }

          if (recipeObj.image) {
            if (typeof recipeObj.image === 'string') photo = recipeObj.image;
            else if (Array.isArray(recipeObj.image) && recipeObj.image.length > 0) {
              photo = typeof recipeObj.image[0] === 'string' ? recipeObj.image[0] : recipeObj.image[0]?.url;
            } else if (typeof recipeObj.image === 'object' && recipeObj.image.url) {
              photo = recipeObj.image.url;
            }
          }

          if (recipeObj.nutrition) {
            const nut = recipeObj.nutrition;
            nutrition = {
              kcal: parseInt(nut.calories || nut.caloriesContent || '0') || 0,
              protein: parseInt(nut.proteinContent || '0') || 0,
              carbs: parseInt(nut.carbohydrateContent || '0') || 0,
              fat: parseInt(nut.fatContent || '0') || 0
            };
          }

          if (ingredients.length >= 1 || steps.length >= 1) {
            return {
              title: title || cleanRecipeTitle(doc.title, url),
              servings,
              ingredients,
              steps,
              nutrition,
              photo: photo || null,
              sourceUrl: url
            };
          }
        }
      } catch (e) {
        console.warn('Error parsing JSON-LD script', e);
      }
    }

    // --- STAGE 2: OpenGraph + Microdata + Known Recipe Selectors ---
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    if (ogTitle) title = cleanRecipeTitle(ogTitle.getAttribute('content'), url);
    if (!title) {
      const h1 = doc.querySelector('h1');
      if (h1) title = cleanRecipeTitle(h1.textContent, url);
    }
    if (!title) {
      title = cleanRecipeTitle(doc.title, url);
    }

    const ogImage = doc.querySelector('meta[property="og:image"]');
    if (ogImage && ogImage.getAttribute('content')) {
      photo = ogImage.getAttribute('content');
    }

    const ingElements = doc.querySelectorAll(
      '[itemprop="recipeIngredient"], [itemprop="ingredients"], .wprm-recipe-ingredient, .recipe-ingredient, .recipe-ingredients li, ul.ingredients li, table.ingredients tr, table.ds-table tr, .tasty-recipes-ingredients li, .mv-create-ingredients li'
    );
    if (ingElements.length > 0) {
      ingredients = Array.from(ingElements).map(el => cleanText(el.textContent)).filter(Boolean);
    }

    const stepElements = doc.querySelectorAll(
      '[itemprop="recipeInstructions"], .wprm-recipe-instruction, .recipe-instruction, .recipe-instructions li, ol.instructions li, .instructions-item, .tasty-recipes-instructions li, .mv-create-instructions li, .instructions p'
    );
    if (stepElements.length > 0) {
      steps = Array.from(stepElements).map(el => cleanText(el.textContent)).filter(Boolean);
    }

    if (ingredients.length >= 1 || steps.length >= 1) {
      return { title: title || titleFromUrl(url), servings, ingredients, steps, nutrition, photo: photo || null, sourceUrl: url };
    }

    // --- STAGE 3: Heuristic Scraping ---
    const keywordsIng = ['zutaten', 'ingredients', 'einkaufszettel', 'was du brauchst'];
    const keywordsStep = ['zubereitung', 'instructions', 'schritte', 'zubereiten', 'anleitung', 'directions'];

    const allHeaders = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6, p, div'));
    
    const findListsNearKeywords = (keywords) => {
      let longestList = [];
      for (const el of allHeaders) {
        const text = el.textContent.toLowerCase();
        if (keywords.some(kw => text.includes(kw))) {
          let current = el.nextElementSibling;
          let searchCount = 0;
          while (current && searchCount < 4) {
            const uls = current.tagName === 'UL' || current.tagName === 'OL' ? [current] : Array.from(current.querySelectorAll('ul, ol'));
            for (const ul of uls) {
              const items = Array.from(ul.querySelectorAll('li')).map(li => cleanText(li.textContent)).filter(Boolean);
              if (items.length > longestList.length) {
                longestList = items;
              }
            }
            if (longestList.length === 0) {
              const paragraphs = Array.from(current.querySelectorAll('p, div.step, div.ingredient')).map(p => cleanText(p.textContent)).filter(p => p.length > 5);
              if (paragraphs.length > longestList.length) {
                longestList = paragraphs;
              }
            }
            current = current.nextElementSibling;
            searchCount++;
          }
        }
      }
      return longestList;
    };

    if (ingredients.length === 0) ingredients = findListsNearKeywords(keywordsIng);
    if (steps.length === 0) steps = findListsNearKeywords(keywordsStep);

    if (ingredients.length > 0 || steps.length > 0) {
      return {
        title: title || titleFromUrl(url),
        servings,
        ingredients,
        steps,
        nutrition,
        photo: photo || null,
        sourceUrl: url
      };
    }

    // Falls ein Titel vorliegt, aber keine strukturierten Zutaten/Schritte:
    return {
      title: title || titleFromUrl(url),
      servings: 4,
      ingredients: [],
      steps: [],
      nutrition: null,
      photo: photo || null,
      sourceUrl: url,
      isLinkRecipe: true
    };
  } catch (e) {
    console.error('Error in extractRecipeFromHtml:', e);
    return null;
  }
}

async function callAI(prompt, useSearch = false, provider = 'gemini', image = null, maxTokens = null) {
  // Anbieter + Modell kommen aus den gespeicherten Einstellungen (Default: Gemini)
  const { provider: activeProvider, model: activeModel } = readAiConfigFromStorage();

  const LOG_GROUP = `[AI-Call] ${new Date().toISOString()}`;
  console.group(LOG_GROUP);
  console.log('Provider:', activeProvider, activeModel ? `(${activeModel})` : '');
  console.log('Prompt (erste 200 Zeichen):', prompt ? prompt.slice(0, 200) : '');
  console.log('Web Search aktiv:', useSearch);
  if (image) console.log('Bildanalyse aktiv');
  
  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: activeProvider,
        model: activeModel,
        prompt,
        useSearch,
        image,
        maxTokens: maxTokens || (image ? 2048 : 4096),
      }),
    });
    
    if (!res.ok) {
      const errBody = await res.text().catch(() => 'Kein Error-Body');
      console.error('HTTP-Fehler:', res.status, res.statusText, errBody);
      let errMsg = `AI-Worker HTTP ${res.status}`;
      try {
        const parsedErr = JSON.parse(errBody);
        if (parsedErr.error) errMsg += `: ${parsedErr.error}`;
      } catch (_) {
        errMsg += `: ${errBody.slice(0, 200)}`;
      }
      throw new Error(errMsg);
    }
    
    const { text, error } = await res.json();
    
    if (error) {
      console.error('Worker-Fehler:', error);
      throw new Error(error);
    }
    
    console.log('Antwort (erste 300 Zeichen):', text?.slice(0, 300));
    
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      const first = text.indexOf('{');
      const last = text.lastIndexOf('}');
      if (first !== -1 && last !== -1 && last > first) {
        parsed = JSON.parse(text.slice(first, last + 1));
      }
    }
    if (!parsed) {
      console.error('Kein JSON in Antwort gefunden. Vollständiger Text:', text);
      throw new Error('Keine JSON-Antwort erhalten');
    }
    
    console.log('Geparste Felder:', Object.keys(parsed));
    console.groupEnd();
    return parsed;
    
  } catch (e) {
    console.error('callAI fehlgeschlagen:', e.name, e.message);
    console.groupEnd();
    throw e;
  }
}

const RECIPE_JSON_SCHEMA = '{"title": "...", "servings": Zahl, "ingredients": ["Menge Einheit Zutat", ...], "steps": ["Schritt 1", "Schritt 2", ...], "sourceUrl": "...", "nutrition": {"kcal": Zahl, "protein": Zahl, "carbs": Zahl, "fat": Zahl}}';

async function estimateNutrition(ingredientsText, servings) {
  const prompt = `Schätze die Nährwerte PRO PORTION für ein Rezept mit ${servings} Portionen. 
Zutaten:\n${ingredientsText}\n\nAntworte NUR mit JSON, ohne weiteren Text, im Format: {"kcal": Zahl, "protein": Zahl, "carbs": Zahl, "fat": Zahl}`;
  return callAI(prompt, false);
}

async function searchRecipeOnline(query) {
  const prompt = `Erstelle ein vollständiges, leckeres Rezept für "${query}". Antworte NUR mit JSON, ohne weiteren Text, im Format: ${RECIPE_JSON_SCHEMA}. Halte "steps" kurz und knapp (max. 8 Schritte). "nutrition" = Schätzung pro Portion.`;
  return callAI(prompt, false);
}

async function fetchHtmlWithFallback(url) {
  const cleanUrl = (url || '').trim();
  const endpoints = [
    `/api/proxy?url=${encodeURIComponent(cleanUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(cleanUrl)}`,
    `https://corsproxy.io/?url=${encodeURIComponent(cleanUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(cleanUrl)}`
  ];

  for (const ep of endpoints) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(ep, {
        signal: controller.signal,
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
        }
      });
      clearTimeout(timeout);
      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 250 && !text.startsWith('{"error"') && !text.includes('502 Bad Gateway') && !text.includes('403 Forbidden')) {
          return text;
        }
      }
    } catch (_) {}
  }
  return '';
}

async function extractRecipeFromUrl(url) {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) return null;

  let html = '';
  try {
    html = await fetchHtmlWithFallback(cleanUrl);
  } catch (e) {
    console.warn('Proxy-Abruf fehlgeschlagen:', e);
  }

  if (html && html.length > 200) {
    const scraped = extractRecipeFromHtml(html, cleanUrl);
    if (scraped && (scraped.ingredients?.length >= 1 || scraped.steps?.length >= 1)) {
      return scraped;
    }

    // Fallback 1: Text-basierte KI-Extraktion aus dem bereinigten HTML-Text
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const cleanText = extractCleanRecipeTextFromDoc(doc);
      if (cleanText && cleanText.length > 80) {
        const prompt = `Du bist ein präziser Daten-Extraktor für Kochrezepte. Extrahiere das Rezept AUSSCHLIESSLICH aus dem folgenden Originaltext der Webseite (${cleanUrl}).
STRIKTE REGELN:
1. Erfinde KEINE Zutaten oder Schritte. Verwende ausschließlich die im Text genannten Zutaten und Arbeitsschritte.
2. Wenn keine Zutaten im Text stehen, setze "ingredients": [].
3. Wenn keine Zubereitungsschritte im Text stehen, setze "steps": [].
4. Nimm keinesfalls Rezepte aus deinem Allgemeinwissen an!

Originaltext der Webseite:
${cleanText.slice(0, 18000)}

Antworte AUSSCHLIESSLICH mit JSON im Format: ${RECIPE_JSON_SCHEMA}. Halte "steps" kurz (max. 8 Schritte). "nutrition" = Schätzung pro Portion falls angegeben.`;

        const aiResult = await callAI(prompt, false);
        if (aiResult && (aiResult.ingredients?.length > 0 || aiResult.steps?.length > 0)) {
          aiResult.sourceUrl = cleanUrl;
          if (scraped?.photo && !aiResult.photo) aiResult.photo = scraped.photo;
          return aiResult;
        }
      }
    } catch (parseErr) {
      console.warn('Fehler bei Text-basierter Extraktion:', parseErr);
    }

    // Falls HTML vorlag und ein sinnvoller Titel ermittelt wurde:
    if (scraped) {
      return scraped;
    }
  }

  // Fallback 2: Gezielte KI-Suche nach dieser spezifischen URL
  try {
    const searchPrompt = `Ermittle das Kochrezept für diese konkrete Webseite: ${cleanUrl}.
WICHTIG: Suche nach der Webseite oder dem Gericht auf dieser URL.
Falls ein Rezept existiert, nenne den genauen Titel, Zutaten und Zubereitungsschritte.
Falls kein Rezept gefunden wird, antworte mit: {"title": "${titleFromUrl(cleanUrl)}", "servings": 4, "ingredients": [], "steps": []}.
Antworte AUSSCHLIESSLICH mit JSON im Format: ${RECIPE_JSON_SCHEMA}.`;

    const aiSearchResult = await callAI(searchPrompt, true);
    if (aiSearchResult && (aiSearchResult.ingredients?.length > 0 || aiSearchResult.steps?.length > 0)) {
      aiSearchResult.sourceUrl = cleanUrl;
      return aiSearchResult;
    }
  } catch (searchErr) {
    console.warn('KI-Websuche fehlgeschlagen:', searchErr);
  }

  // Fallback 3: Link-Rezept (kann immer als Link gespeichert werden)
  return {
    title: titleFromUrl(cleanUrl) || 'Online-Rezept',
    servings: 4,
    ingredients: [],
    steps: [],
    nutrition: null,
    photo: `https://image.thum.io/get/width/600/crop/800/${cleanUrl}`,
    sourceUrl: cleanUrl,
    isLinkRecipe: true
  };
}

async function ocrRecipeFromImage(base64Data, mimeType = 'image/jpeg') {
  const prompt = `Du bist ein präzises OCR-System für Kochrezepte.
Lies den Text auf diesem Screenshot / Foto exakt und wortwörtlich ab.
STRIKTE REGELN:
1. Erfasse den Titel des Rezepts.
2. Schreibe alle sichtbaren Zutaten exakt ab (inklusive Mengenangaben wie g, ml, EL, TL, Stück, Bruchzahlen wie 1/2 etc.).
3. Schreibe alle sichtbaren Zubereitungsschritte der Reihe nach ab.
4. Erfinde KEINE Zutaten oder Schritte, die nicht im Bild zu sehen sind.
5. Schätze die Nährwerte (kcal, protein, carbs, fat) pro Portion grob ab, falls nicht im Bild angegeben.

Antworte AUSSCHLIESSLICH als JSON im Format: ${RECIPE_JSON_SCHEMA}.`;

  const imageObj = {
    mimeType: mimeType || 'image/jpeg',
    data: base64Data
  };
  return callAI(prompt, false, 'gemini', imageObj, 2048);
}

async function analyzeCookbookShelfImage(base64Data, mimeType = 'image/jpeg') {
  const prompt = `Du bist ein präzises Bilderkennungs- und OCR-System für Bücherregale.
Analysiere dieses Foto eines Bücherregals oder Buchstapels und erkenne alle sichtbaren (Koch-)Bücher anhand der Buchrücken oder Cover.
STRIKTE REGELN:
1. Lies für jedes erkennbare Buch den Titel ("title") und, soweit sichtbar oder eindeutig zuordenbar, den Autor bzw. Herausgeber ("author") ab.
2. Wenn der Autor auf dem Buchrücken nicht lesbar und nicht sicher bekannt ist, lasse "author" als leeren String "".
3. Erfinde KEINE Bücher, die nicht im Bild zu sehen sind.
4. Antworte AUSSCHLIESSLICH mit gültigem JSON ohne weiteren Text im Format:
{"books": [{"title": "Buchtitel", "author": "Autor Name"}, ...]}`;

  const imageObj = {
    mimeType: mimeType || 'image/jpeg',
    data: base64Data
  };
  return callAI(prompt, false, 'gemini', imageObj, 2048);
}
async function searchRecipeOnSite(domain, query) {
  const prompt = `Suche auf der Website ${domain} (site:${domain}) nach einem passenden Rezept: ${query}. Antworte NUR mit JSON, ohne weiteren Text, im Format: ${RECIPE_JSON_SCHEMA}. Halte "steps" kurz (max. 8 Schritte). "nutrition" = Schätzung pro Portion.`;
  return callAI(prompt, true);
}
function buildRecipeFromExtraction(result, source) {
  if (!result) return { title: 'Unbekanntes Rezept', servings: 1, ingredients: [], steps: [], nutrition: null, photo: null, source };
  return {
    title: result.title || 'Rezept',
    servings: result.servings || 1,
    ingredients: parseIngredientsText((result.ingredients || []).join('\n')),
    steps: result.steps || [],
    nutrition: result.nutrition ? {
      kcal: Math.round(result.nutrition.kcal) || 0, protein: Math.round(result.nutrition.protein) || 0,
      carbs: Math.round(result.nutrition.carbs) || 0, fat: Math.round(result.nutrition.fat) || 0,
    } : null,
    photo: null,
    source,
  };
}

function getRecipePreview(recipe, disableExternal = false) {
  if (!recipe) return null;
  if (recipe.photo) return recipe.photo;
  if (!disableExternal && recipe.source && typeof recipe.source.url === 'string' && recipe.source.url.trim() !== '') {
    if (typeof window !== 'undefined' && window.__tischplan_disable_external_screenshots) return null;
    return `https://image.thum.io/get/width/400/crop/800/${recipe.source.url.trim()}`;
  }
  return null;
}


async function recordStatEvent(type, payload = {}) {
  try {
    const rawStats = await storageGet(STATS_STORAGE_KEY, true, { events: [], enabled: true });
    const statsState = Array.isArray(rawStats)
      ? { events: rawStats, enabled: true }
      : (rawStats && typeof rawStats === 'object' ? rawStats : { events: [], enabled: true });
    const ev = createStatEvent(type, payload);
    const nextState = appendStatEvent(statsState, ev);
    if (nextState !== statsState) {
      await storageSet(STATS_STORAGE_KEY, nextState, true);
    }
  } catch (e) {
    console.error('Statistik-Event konnte nicht gespeichert werden:', e);
  }
}

async function storageGet(key, shared, fallback) {
  const res = await storageGetDetailed(key, shared, fallback);
  return res.value;
}
async function storageSet(key, value, shared) {
  try {
    if (window.storage && typeof window.storage.set === 'function') {
      await window.storage.set(key, JSON.stringify(value), shared);
      return;
    }
    if (shared) {
      try {
        localStorage.setItem(`shared_${key}`, JSON.stringify(value));
      } catch (lsError) {
        console.warn(`localStorage quota exceeded for shared_${key}, continuing with cloud sync:`, lsError);
      }
      setSyncStatus(SYNC_STATES.SAVING);
      try {
        const res = await fetch('/api/storage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, value })
        });
        if (res.ok) {
          setSyncStatus(SYNC_STATES.SYNCED);
          return;
        } else {
          let errMsg = `HTTP ${res.status}`;
          try {
            const errData = await res.json();
            if (errData && errData.error) errMsg = `${errMsg} (${errData.error})`;
          } catch (_) {}
          setSyncStatus(SYNC_STATES.ERROR, errMsg);
          return;
        }
      } catch (apiError) {
        console.warn('KV storage set failed, stored locally in cache:', apiError);
        setSyncStatus(SYNC_STATES.OFFLINE, apiError.message);
      }
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (lsError) {
      console.warn(`localStorage quota exceeded for ${key}:`, lsError);
    }
  }
  catch (e) {
    console.error('storage set failed', key, e);
    setSyncStatus(SYNC_STATES.ERROR, e.message);
  }
}

function aggregateIngredients(usageList) {
  const map = new Map();
  for (const { recipe, multiplier } of usageList) {
    for (const ing of recipe.ingredients || []) {
      const nameKey = (ing.name || ing.raw || '').toLowerCase().trim();
      const unitKey = (ing.unit || '').toLowerCase().trim();
      const key = nameKey + '|' + unitKey;
      const amt = ing.amount != null ? ing.amount * multiplier : null;
      if (map.has(key)) {
        const ex = map.get(key);
        if (amt != null) ex.amount = (ex.amount || 0) + amt;
      } else {
        map.set(key, { name: ing.name || ing.raw, unit: ing.unit, amount: amt });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

function computeDayNutrition(plan, recipes) {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const mt of MEAL_KEYS) for (const co of COURSE_KEYS) {
    const slot = plan[mt] && plan[mt][co];
    if (!slot) continue;
    const recipe = recipes.find(r => r.id === slot.recipeId);
    if (!recipe || !recipe.nutrition) continue;
    for (const k of NUTRIENT_KEYS) totals[k] += (recipe.nutrition[k] || 0) * slot.multiplier;
  }
  return totals;
}

function getMonday(d) {
  const dow = (d.getDay() + 6) % 7;
  const m = new Date(d); m.setDate(d.getDate() - dow); m.setHours(0, 0, 0, 0);
  return m;
}
function getNextWeekMonday() {
  const m = getMonday(new Date()); m.setDate(m.getDate() + 7);
  return m;
}
function weekDatesFrom(monday, showNextMonday) {
  const arr = [];
  const count = showNextMonday ? 8 : 7;
  for (let i = 0; i < count; i++) { const d = new Date(monday); d.setDate(monday.getDate() + i); arr.push(d); }
  return arr;
}
function hostnameOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return null; }
}
function looksLikeRecipePage(link) {
  const t = (link.title + ' ' + link.url).toLowerCase();
  let pathDepth = 0;
  try { pathDepth = new URL(link.url).pathname.split('/').filter(Boolean).length; } catch (e) { }
  return /rezept|recipe/.test(t) || pathDepth >= 2;
}
function pickSiteDomains(bookmarks, n) {
  n = n || 2;
  const counts = new Map();
  for (const b of bookmarks) {
    const h = hostnameOf(b.url);
    if (!h) continue;
    counts.set(h, (counts.get(h) || 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([h]) => h).slice(0, n);
}
function averageTargets(people) {
  const sum = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const p of people) for (const k of NUTRIENT_KEYS) sum[k] += (p.targets[k] || 0);
  const n = people.length || 1;
  const avg = {}; for (const k of NUTRIENT_KEYS) avg[k] = sum[k] / n;
  return avg;
}
function currentOpenVolume(settings) {
  const vols = settings.cookbookVolumes || [];
  return vols.find(v => !v.closedAt) || vols[0];
}
async function parseBookmarksFile(file) {
  const text = await file.text();
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const anchors = Array.from(doc.querySelectorAll('a'));
  return anchors.map(a => ({ title: a.textContent.trim() || a.getAttribute('href'), url: a.getAttribute('href') })).filter(l => l.url && l.url.startsWith('http'));
}

/* ---------------------------------- Long Press Hook ---------------------------------- */
function useLongPress(onLongPress, onClick, delay = 500) {
  const timeoutRef = useRef(null);
  const isLongPressRef = useRef(false);
  const startCoordsRef = useRef({ x: 0, y: 0 });
  const isMovedRef = useRef(false);

  const start = (e) => {
    isLongPressRef.current = false;
    isMovedRef.current = false;
    const touch = e.touches ? e.touches[0] : e;
    startCoordsRef.current = { x: touch.clientX, y: touch.clientY };

    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      onLongPress(e);
      isLongPressRef.current = true;
    }, delay);
  };

  const move = (e) => {
    const touch = e.touches ? e.touches[0] : e;
    const dx = touch.clientX - startCoordsRef.current.x;
    const dy = touch.clientY - startCoordsRef.current.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 10) {
      isMovedRef.current = true;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    }
  };

  const cancel = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  const handleClick = (e) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (isMovedRef.current) {
      isMovedRef.current = false;
      return;
    }
    if (isLongPressRef.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressRef.current = false;
      return;
    }
    if (onClick) {
      onClick(e);
    }
  };

  return {
    onMouseDown: start,
    onMouseMove: move,
    onMouseUp: cancel,
    onMouseLeave: cancel,
    onTouchStart: start,
    onTouchMove: move,
    onTouchEnd: cancel,
    onTouchCancel: cancel,
    onClick: handleClick,
  };
}

/* ---------------------------------- Context ---------------------------------- */
const AppCtx = createContext(null);
function useApp() { return useContext(AppCtx); }

/* ---------------------------------- Small shared components ---------------------------------- */
function LoadingScreen() {
  return <div className="min-h-screen bg-stone-100 flex items-center justify-center"><Loader2 className="animate-spin text-stone-400" size={26} /></div>;
}
function Toast({ toast }) {
  return (
    <div className={`fixed bottom-20 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg text-sm text-white z-50 shadow-lg ${toast.type === 'error' ? 'bg-rose-600' : 'bg-stone-900'}`}>
      {toast.msg}
    </div>
  );
}
function NutritionInput({ label, value, onChange }) {
  return (
    <div>
      <input type="number" value={value} onChange={e => onChange(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm text-center focus:outline-none focus:ring-1 focus:ring-stone-900" />
      <div className="text-xs text-stone-400 text-center mt-0.5 font-mono">{label}</div>
    </div>
  );
}
function NutrientBar({ label, value, target, unit }) {
  const pct = target > 0 ? (value / target) * 100 : 0;
  const off = pct < 80 || pct > 120;
  const barColor = pct < 80 ? 'bg-sky-400' : pct > 120 ? 'bg-rose-400' : 'bg-emerald-500';
  return (
    <div className="mb-2 last:mb-0">
      <div className="flex justify-between text-xs text-stone-500 mb-0.5">
        <span className="flex items-center gap-1">{label}{off && <AlertTriangle size={11} className="text-rose-500" />}</span>
        <span className="font-mono">{Math.round(value)} / {Math.round(target)} {unit}</span>
      </div>
      <div className="h-1.5 bg-stone-100 rounded-full overflow-hidden">
        <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}
function NutritionSummary({ totals, people }) {
  const visiblePeople = (people || []).filter(p => p.showNutrition !== false);
  if (visiblePeople.length === 0) return null;
  return (
    <div className={`grid grid-cols-1 ${visiblePeople.length > 1 ? 'sm:grid-cols-2' : ''} gap-3`}>
      {visiblePeople.map((p, i) => (
        <div key={i} className={cardCls}>
          <div className="text-sm font-semibold text-stone-700 mb-2 font-mono">{p.name}</div>
          <NutrientBar label="Kalorien" value={totals.kcal} target={p.targets.kcal} unit="kcal" />
          <NutrientBar label="Eiweiß" value={totals.protein} target={p.targets.protein} unit="g" />
          <NutrientBar label="Kohlenhydrate" value={totals.carbs} target={p.targets.carbs} unit="g" />
          <NutrientBar label="Fett" value={totals.fat} target={p.targets.fat} unit="g" />
        </div>
      ))}
    </div>
  );
}
function StarRating({ value, onChange, size }) {
  const s = size || 16;
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" onClick={(e) => { e.stopPropagation(); onChange(value === n ? null : n); }} className="p-0">
          <Star size={s} className={(value || 0) >= n ? 'fill-amber-500 text-amber-500' : 'text-stone-300'} />
        </button>
      ))}
    </div>
  );
}
function RemoveButton({ onConfirm, size }) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { if (confirming) { const t = setTimeout(() => setConfirming(false), 3000); return () => clearTimeout(t); } }, [confirming]);
  return confirming ? (
    <button type="button" onClick={(e) => { e.stopPropagation(); onConfirm(); }} className="p-1.5 text-rose-600 flex-shrink-0"><Trash2 size={size || 16} /></button>
  ) : (
    <button type="button" onClick={(e) => { e.stopPropagation(); setConfirming(true); }} className="p-1.5 text-stone-300 hover:text-stone-500 flex-shrink-0"><Trash2 size={size || 16} /></button>
  );
}

/* ---------------------------------- Chrome ---------------------------------- */
function TopBar() {
  const { settings, profile, setProfile } = useApp();
  const [sync, setSync] = useState({ status: SYNC_STATES.SYNCED });

  useEffect(() => {
    return subscribeSyncStatus(setSync);
  }, []);

  return (
    <div className="bg-white border-b border-stone-200 no-print sticky top-0 z-30">
      <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-base font-bold tracking-tight text-stone-900">TISCHPLAN</span>
          {/* Speicher-/Synchronisationsstatus */}
          <span
            className={`text-[10px] font-mono px-2 py-0.5 rounded-full flex items-center gap-1 border transition-colors ${
              sync.status === SYNC_STATES.SYNCED ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
              sync.status === SYNC_STATES.SAVING ? 'bg-amber-50 text-amber-700 border-amber-200 animate-pulse' :
              sync.status === SYNC_STATES.OFFLINE ? 'bg-orange-50 text-orange-700 border-orange-200' :
              'bg-rose-50 text-rose-700 border-rose-200'
            }`}
            title={sync.lastError ? `Fehler: ${sync.lastError}` : `Status: ${SYNC_LABELS[sync.status]}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${
              sync.status === SYNC_STATES.SYNCED ? 'bg-emerald-500' :
              sync.status === SYNC_STATES.SAVING ? 'bg-amber-500' :
              sync.status === SYNC_STATES.OFFLINE ? 'bg-orange-500' :
              'bg-rose-500'
            }`} />
            <span>{SYNC_LABELS[sync.status] || 'Synchronisiert'}</span>
          </span>
        </div>
        <button
          onClick={() => setProfile(null)}
          className="text-xs px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-600 hover:text-stone-900 rounded-full flex items-center gap-1 font-mono transition-colors active:scale-95"
          title="Benutzer wechseln"
        >
          <User size={11} /> {settings.people[profile?.personIndex ?? 0]?.name || 'Profil'}
        </button>
      </div>
    </div>
  );
}
function BottomNav({ tab, setTab, isCaloriesEnabled = true, alwaysShow = true, onTabClick }) {
  const items = [
    { key: 'calendar', label: 'Plan', icon: Calendar },
    ...(isCaloriesEnabled ? [{ key: 'calories', label: 'Kalorien', icon: Flame }] : []),
    { key: 'recipes', label: 'Rezepte', icon: Utensils },
    { key: 'shopping', label: 'Einkaufsliste', icon: ShoppingCart },
    { key: 'cookbook', label: 'Buch', icon: BookOpen },
    { key: 'settings', label: 'Einstellungen', icon: SettingsIcon },
  ];
  return (
    <div className={`fixed bottom-0 left-0 right-0 bg-white border-t border-stone-200 no-print ${alwaysShow ? 'z-[60]' : 'z-30'}`}>
      <div className={`max-w-2xl mx-auto grid ${isCaloriesEnabled ? 'grid-cols-6' : 'grid-cols-5'}`}>
        {items.map(it => (
          <button
            key={it.key}
            onClick={() => {
              setTab(it.key);
              onTabClick?.();
            }}
            className={`flex flex-col items-center gap-0.5 py-2 text-[9px] sm:text-xs font-mono truncate px-0.5 ${tab === it.key ? 'text-stone-900 font-bold' : 'text-stone-400'}`}
          >
            <it.icon size={18} />
            <span className="truncate">{it.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------- Profile picker (first run) ---------------------------------- */
function ProfilePicker({ settings, onChoose, onUpdateSettings }) {
  const [names, setNames] = useState(settings.people.map(p => p.name));
  return (
    <div className="min-h-screen bg-stone-100 flex items-center justify-center p-6">
      <div className="max-w-sm w-full bg-white rounded-xl border border-stone-200 p-6 text-center">
        <div className="w-12 h-12 rounded-lg bg-stone-900 text-white flex items-center justify-center mx-auto mb-3"><Utensils size={20} /></div>
        <div className="font-mono text-xl font-bold tracking-tight mb-1">KARTEI</div>
        <p className="text-sm text-stone-500 mb-4">Wer nutzt dieses Gerät?</p>
        <div className="space-y-2 text-left">
          {names.map((n, i) => (
            <div key={i} className="flex gap-2">
              <input value={n} onChange={e => { const next = [...names]; next[i] = e.target.value; setNames(next); }} className={inputCls} />
              <button onClick={async () => {
                const people = settings.people.map((p, idx) => ({ ...p, name: names[idx] || p.name }));
                await onUpdateSettings({ people });
                onChoose(i);
              }} className="px-3 rounded-lg bg-stone-900 text-white font-mono uppercase tracking-wide text-xs font-semibold whitespace-nowrap">Das bin ich</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Calendar tab ---------------------------------- */
function MonthGrid({ viewDate, setViewDate, selectedDay, setSelectedDay }) {
  const { mealplanIndex, settings, saveDayPlan } = useApp();
  const year = viewDate.getFullYear(), month = viewDate.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  // Background reconciliation for days of this month to ensure accurate dots
  useEffect(() => {
    let alive = true;
    const reconcile = async () => {
      for (let d = 1; d <= daysInMonth; d++) {
        if (!alive) break;
        const dk = dateKey(new Date(year, month, d));
        const raw = await storageGet(`mealplan:${dk}`, true, null);
        if (raw !== null) {
          const counts = mealTimeCounts(raw);
          const total = Object.values(counts).reduce((a, b) => a + b, 0);
          const currentEntry = mealplanIndex ? mealplanIndex[dk] : null;
          const currentTotal = currentEntry ? Object.values(currentEntry).reduce((a, b) => a + (typeof b === 'number' ? b : (b ? 1 : 0)), 0) : 0;
          if (total !== currentTotal) {
            await saveDayPlan(dk, raw);
          }
        }
      }
    };
    reconcile();
    return () => { alive = false; };
  }, [year, month, daysInMonth, saveDayPlan]);

  return (
    <div className={cardCls}>
      <div className="flex items-center justify-between mb-3">
        <button onClick={() => setViewDate(new Date(year, month - 1, 1))} className="p-2 hover:bg-stone-100 rounded-lg"><ChevronLeft size={18} /></button>
        <span className="font-mono font-semibold tracking-tight">{MONTHS[month].toUpperCase()} {year}</span>
        <button onClick={() => setViewDate(new Date(year, month + 1, 1))} className="p-2 hover:bg-stone-100 rounded-lg"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-stone-400 mb-1 font-mono">
        {WEEKDAYS.map(w => <div key={w}>{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const key = dateKey(d);
          const isSelected = key === selectedDay;
          const isToday = key === todayKey();
          const hasMeals = dayHasMeals(key, mealplanIndex, settings);
          return (
            <button key={i} onClick={() => setSelectedDay(key)}
              className={`aspect-square rounded-lg flex flex-col items-center justify-center text-sm relative ${isSelected ? 'bg-stone-900 text-white' : isToday ? 'bg-stone-200 text-stone-900 font-semibold' : 'hover:bg-stone-100 text-stone-700'}`}>
              {d.getDate()}
              {hasMeals && (
                <div className="flex justify-center mt-0.5 h-1">
                  <span className={`w-1 h-1 rounded-full ${isSelected ? 'bg-stone-300' : 'bg-stone-400'}`} />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SlotRow({ course, hasSlot = false, recipe, multiplier, onPick, onRemove, onMultiplier, onClickRecipe, onLongPressRecipe }) {
  const [localVal, setLocalVal] = useState(String(multiplier));

  useEffect(() => {
    setLocalVal(String(multiplier));
  }, [multiplier]);

  const handleInputChange = (e) => {
    const val = e.target.value;
    setLocalVal(val);
    if (val === '') return;
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed > 0) {
      onMultiplier(parsed);
    }
  };

  const longPressHandlers = useLongPress(
    () => {
      if (onLongPressRecipe) onLongPressRecipe();
    },
    () => {
      if (onClickRecipe) onClickRecipe();
    }
  );

  if (hasSlot && !recipe) {
    return (
      <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50/80 border border-amber-200">
        <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0 text-amber-600">
          <AlertTriangle size={16} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-xs text-amber-600 font-mono uppercase">{course.label}</div>
          <div className="text-sm font-medium text-stone-700 italic">Rezept wurde gelöscht</div>
        </div>
        <button type="button" onClick={onPick} title="Anderes Rezept wählen" className="px-2 py-1 text-xs font-mono bg-white border border-stone-300 rounded text-stone-700 hover:bg-stone-50">
          Ersetzen
        </button>
        <button type="button" onClick={onRemove} title="Slot leeren" className="p-1.5 text-stone-400 hover:text-rose-500 flex-shrink-0">
          <X size={16} />
        </button>
      </div>
    );
  }

  if (!recipe) {
    return (
      <button onClick={onPick} className="w-full flex items-center gap-2 p-3 rounded-lg border border-dashed border-stone-300 text-stone-400 hover:border-stone-500 hover:text-stone-700 text-sm">
        <course.icon size={16} /> <span className="flex-1 text-left">{course.label}</span> <Plus size={16} />
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2 p-2.5 rounded-lg bg-stone-50 border border-stone-200">
      <div {...longPressHandlers} className="flex-1 min-w-0 flex items-center gap-2 cursor-pointer hover:opacity-80">
        {getRecipePreview(recipe) ? <img src={getRecipePreview(recipe)} className="w-10 h-10 rounded-lg object-cover flex-shrink-0" /> : <div className="w-10 h-10 rounded-lg bg-stone-200 flex items-center justify-center flex-shrink-0"><course.icon size={16} className="text-stone-400" /></div>}
        <div className="flex-1 min-w-0">
          <div className="text-xs text-stone-400 font-mono uppercase flex items-center gap-1">
            {course.label}{recipe.placeholder && <span className="text-amber-600">· ausfüllen</span>}
          </div>
          <div className="text-sm font-medium text-stone-800 line-clamp-2 break-words leading-snug">{recipe.title}</div>
        </div>
      </div>
      <input type="number" step="0.5" min="0.1" value={localVal} onChange={handleInputChange} className="w-14 text-center text-sm border border-stone-300 rounded-lg py-1 focus:outline-none focus:ring-1 focus:ring-stone-900" />
      <button onClick={onRemove} className="p-1.5 text-stone-400 hover:text-rose-500 flex-shrink-0"><X size={16} /></button>
    </div>
  );
}

function RecipePickerSheet({ targetSlot = null, onClose, onPick }) {
  const { recipes, openAddRecipe, settings } = useApp();
  const alwaysShowNav = settings?.alwaysShowBottomNav !== false;
  const [query, setQuery] = useState('');
  const filtered = recipes.filter(r => !r.doNotSaveInBook).filter(r => r.title.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50" onClick={onClose}>
      <div className={`bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-md max-h-[85vh] sm:max-h-full flex flex-col ${alwaysShowNav ? 'mb-14 sm:mb-0' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-stone-200 flex items-center justify-between flex-shrink-0">
          <span className="font-mono font-semibold uppercase tracking-wide text-sm">Rezept wählen</span>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="p-3 flex-shrink-0">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rezept suchen..." className={inputCls + " pl-9"} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 space-y-1 min-h-0">
          {filtered.map(r => (
            <button key={r.id} onClick={() => onPick(r.id, targetSlot)} className="w-full flex items-center gap-2 p-2 rounded-lg hover:bg-stone-50 text-left">
              {getRecipePreview(r) ? <img src={getRecipePreview(r)} className="w-9 h-9 rounded-lg object-cover" /> : <div className="w-9 h-9 rounded-lg bg-stone-100" />}
              <span className="text-sm">{r.title}</span>
            </button>
          ))}
          {filtered.length === 0 && <div className="text-center text-sm text-stone-400 py-6">Keine Rezepte gefunden</div>}
        </div>
        <div className="p-3 border-t border-stone-200 flex-shrink-0">
          <button onClick={() => { const savedTarget = targetSlot ? { ...targetSlot } : null; onClose(); openAddRecipe({ onSaved: (r) => onPick(r.id, savedTarget) }); }} className={primaryBtnCls}>
            <Plus size={14} /> Neues Rezept
          </button>
        </div>
      </div>
    </div>
  );
}

function getDayEffectiveNote(plan) {
  if (plan && typeof plan.note === 'string') return plan.note;
  return '';
}

function DeleteNoteConfirmModal({ dateFormatted, onConfirm, onCancel }) {
  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-[60] p-4 animate-fade-in" onClick={onCancel}>
      <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-2xl space-y-4 border border-stone-200 animate-scale-up" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <div className="bg-rose-50 p-2.5 rounded-full text-rose-600">
            <AlertTriangle size={22} />
          </div>
          <div>
            <h3 className="font-semibold text-stone-850 font-mono uppercase tracking-wide text-xs">Notiz löschen?</h3>
            <p className="text-[10px] text-stone-400 font-mono">{dateFormatted}</p>
          </div>
        </div>
        <p className="text-sm text-stone-600 leading-relaxed">
          Möchtest du diese Notiz für <strong>{dateFormatted}</strong> wirklich löschen?
        </p>
        <div className="flex gap-2 pt-1">
          <button 
            type="button"
            onClick={onConfirm} 
            className="flex-1 py-2 rounded-lg bg-rose-600 text-white font-mono uppercase tracking-wide text-xs font-semibold hover:bg-rose-700 active:scale-[0.99] transition-colors"
          >
            Ja, löschen
          </button>
          <button 
            type="button"
            onClick={onCancel} 
            className="flex-1 py-2 rounded-lg border border-stone-300 text-stone-700 text-sm font-medium hover:bg-stone-50 active:scale-[0.99] transition-colors"
          >
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  );
}

function NoteBubbleModal({ dateFormatted, note, onSave, onDelete, onClose }) {
  const [text, setText] = useState(note);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleSaveAndClose = () => {
    if (text.trim() !== note.trim()) {
      onSave(text.trim());
    }
    onClose();
  };

  return (
    <>
      <div 
        className="fixed inset-0 bg-black/45 flex items-center justify-center z-50 p-4 animate-fade-in"
        onClick={handleSaveAndClose}
      >
        <div 
          className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-stone-200 animate-scale-up space-y-4"
          onClick={e => e.stopPropagation()}
        >
          <div className="flex items-center justify-between pb-2 border-b border-stone-100">
            <div>
              <h3 className="font-mono font-semibold uppercase tracking-wide text-xs text-stone-400">Tagesnotiz</h3>
              <p className="text-sm font-semibold text-stone-850">{dateFormatted}</p>
            </div>
            <button 
              onClick={handleSaveAndClose} 
              className="text-stone-400 hover:text-stone-700 p-1 rounded-lg hover:bg-stone-100 transition-colors"
              title="Schließen"
            >
              <X size={18} />
            </button>
          </div>

          <div>
            <label className={labelCls + " mb-1 block"}>Notiz bearbeiten</label>
            <textarea
              autoFocus
              rows={3}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Notiz eingeben..."
              className={inputCls + " resize-none font-sans leading-relaxed text-sm"}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  handleSaveAndClose();
                }
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200 text-xs font-mono uppercase font-semibold transition-colors"
            >
              <Trash2 size={13} /> Notiz löschen
            </button>
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="px-5 py-2 rounded-lg bg-stone-900 text-white text-xs font-mono uppercase font-semibold hover:bg-stone-800 transition-colors"
            >
              Fertig
            </button>
          </div>
        </div>
      </div>

      {showDeleteConfirm && (
        <DeleteNoteConfirmModal
          dateFormatted={dateFormatted}
          onConfirm={() => {
            setShowDeleteConfirm(false);
            onDelete();
            onClose();
          }}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </>
  );
}

function DayHeaderEmptyNote({ onSaveNote }) {
  const [val, setVal] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef(null);

  const handleBlur = () => {
    setIsFocused(false);
    if (val.trim()) {
      onSaveNote(val.trim());
      setVal('');
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      inputRef.current?.blur();
    } else if (e.key === 'Escape') {
      setVal('');
      inputRef.current?.blur();
    }
  };

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className="w-full relative flex items-center px-2.5 py-1 rounded-lg border border-stone-300 bg-stone-100 hover:bg-stone-200/70 hover:border-stone-400 focus-within:border-stone-500 focus-within:bg-white focus-within:ring-1 focus-within:ring-stone-400/40 transition-all duration-150 cursor-text shadow-2xs"
      title="Notiz für diesen Tag hinzufügen"
    >
      <input
        ref={inputRef}
        type="text"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder="+ Notiz hinzufügen"
        className="w-full bg-transparent text-xs text-stone-700 placeholder:text-stone-400 font-sans outline-none leading-tight selection:bg-stone-200 truncate focus:text-stone-900"
      />
    </div>
  );
}

function DayNoteBadge({ note, dateFormatted, onSaveNote, onDeleteNote }) {
  const [bubbleOpen, setBubbleOpen] = useState(false);

  return (
    <>
      <div
        onClick={() => setBubbleOpen(true)}
        className="group flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-stone-300/80 bg-stone-100 hover:bg-stone-200/80 hover:border-stone-400 transition-all cursor-pointer shadow-2xs"
        title="Klicken zum Vergrößern und Bearbeiten"
      >
        <span className="text-xs text-stone-800 font-medium font-sans truncate">{note}</span>
        <span className="text-[10px] text-stone-400 font-mono uppercase tracking-wider group-hover:text-stone-600 flex-shrink-0">
          Notiz
        </span>
      </div>

      {bubbleOpen && (
        <NoteBubbleModal
          dateFormatted={dateFormatted}
          note={note}
          onSave={onSaveNote}
          onDelete={onDeleteNote}
          onClose={() => setBubbleOpen(false)}
        />
      )}
    </>
  );
}

function DayDetail({ plan, onChange, selectedDay }) {
  const { recipes, settings, openRecipeDetail, openMoveMeal } = useApp();
  const [pickerSlot, setPickerSlot] = useState(null);

  const setSlot = (meal, course, recipeId, multiplier) => {
    const next = { ...plan, [meal]: { ...plan[meal], [course]: recipeId ? { recipeId, multiplier: multiplier || 1 } : null } };
    onChange(next);
  };
  const totals = useMemo(() => computeDayNutrition(plan, recipes), [plan, recipes]);

  const [y, m, d] = selectedDay.split('-').map(Number);
  const dayDate = new Date(y, m - 1, d);
  const dayDow = (dayDate.getDay() + 6) % 7;
  const formattedDate = formatLongDate(selectedDay);
  const effectiveNote = getDayEffectiveNote(plan, dayDow);
  const hasNote = Boolean(effectiveNote && effectiveNote.trim());

  return (
    <div className="space-y-3">
      {settings.showDayNotes !== false && (
        <div className="bg-white rounded-xl border border-stone-200 p-3 space-y-2">
          <div className="text-xs font-mono font-semibold uppercase text-stone-500 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <MessageSquare size={13} className="text-stone-400" />
              Tagesnotiz
            </span>
          </div>
          {hasNote ? (
            <DayNoteBadge
              note={effectiveNote}
              dateFormatted={formattedDate}
              onSaveNote={(newNote) => onChange({ ...plan, note: newNote })}
              onDeleteNote={() => onChange({ ...plan, note: '' })}
            />
          ) : (
            <DayHeaderEmptyNote
              onSaveNote={(newNote) => onChange({ ...plan, note: newNote })}
            />
          )}
        </div>
      )}
      <NutritionSummary totals={totals} people={settings.people} />
      {MEAL_TIMES.map(mt => (
        <div key={mt.key} className="bg-white rounded-xl border border-stone-200 overflow-hidden">
          <div className={`px-3 py-1.5 inline-flex items-center gap-1.5 rounded-br-xl text-white text-xs font-mono uppercase tracking-wider ${mt.color}`}>
            <mt.icon size={12} /> {mt.label}
          </div>
          <div className="p-3 pt-2.5 space-y-2">
            {COURSES.map(co => {
              const slot = plan[mt.key] && plan[mt.key][co.key];
              const recipe = slot ? recipes.find(r => r.id === slot.recipeId) : null;
              return (
                <SlotRow key={co.key} course={co} hasSlot={Boolean(slot)} recipe={recipe} multiplier={slot ? slot.multiplier : 1}
                  onPick={() => setPickerSlot({ meal: mt.key, course: co.key })}
                  onRemove={() => setSlot(mt.key, co.key, null)}
                  onMultiplier={(m) => setSlot(mt.key, co.key, slot.recipeId, m)}
                  onClickRecipe={() => recipe && openRecipeDetail({ recipe, multiplier: slot ? slot.multiplier : 1 })}
                  onLongPressRecipe={() => slot && openMoveMeal({ sourceDate: selectedDay, mealKey: mt.key, courseKey: co.key, recipeId: slot.recipeId, multiplier: slot.multiplier })}
                />
              );
            })}
          </div>
        </div>
      ))}
      {pickerSlot && (
        <RecipePickerSheet
          targetSlot={pickerSlot}
          onClose={() => setPickerSlot(null)}
          onPick={(recipeId, customSlot) => {
            const target = customSlot || pickerSlot;
            if (target && target.meal && target.course) {
              setSlot(target.meal, target.course, recipeId, 1);
            }
            setPickerSlot(null);
          }}
        />
      )}
    </div>
  );
}

function PlannedMealItem({ meal, course, slot, recipe, onLongPressRecipe, onClickRecipe }) {
  const longPressHandlers = useLongPress(
    () => {
      if (onLongPressRecipe) onLongPressRecipe();
    },
    () => {
      if (onClickRecipe) onClickRecipe();
    }
  );

  if (!recipe) {
    return (
      <div 
        {...longPressHandlers}
        className="flex items-center justify-between p-2 rounded-lg bg-amber-50/70 border border-amber-200 cursor-pointer hover:bg-amber-100/50 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-md bg-amber-100 flex items-center justify-center flex-shrink-0 text-amber-600">
            <AlertTriangle size={14} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] text-amber-700 font-mono uppercase tracking-wider flex items-center gap-1">
              {meal.label} ({course.label})
            </div>
            <div className="text-sm font-medium text-stone-700 italic">Rezept wurde gelöscht</div>
          </div>
        </div>
        <span className="text-[10px] font-mono text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded flex-shrink-0">
          Bearbeiten
        </span>
      </div>
    );
  }

  const preview = getRecipePreview(recipe);
  return (
    <div 
      {...longPressHandlers}
      className="flex items-center justify-between p-2 rounded-lg bg-stone-50 border border-stone-200/60 cursor-pointer hover:border-stone-400 hover:bg-stone-100/50 transition-colors"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {preview ? (
          <img src={preview} className="w-10 h-10 rounded-md object-cover flex-shrink-0 border border-stone-200" alt="" />
        ) : (
          <div className="w-10 h-10 rounded-md bg-stone-200/70 flex items-center justify-center flex-shrink-0">
            <course.icon size={14} className="text-stone-400" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[10px] text-stone-400 font-mono uppercase tracking-wider flex items-center gap-1">
            {meal.label} ({course.label})
          </div>
          <div className="text-sm font-medium text-stone-800 line-clamp-2 break-words leading-snug">{recipe.title}</div>
        </div>
      </div>
      {slot.multiplier !== 1 && (
        <span className="text-xs font-mono text-stone-500 bg-stone-200/80 px-2 py-0.5 rounded ml-2 flex-shrink-0">
          x{slot.multiplier}
        </span>
      )}
    </div>
  );
}

function WeekAddMealModal({ date, onClose }) {
  const { recipes, getDayPlan, saveDayPlan, triggerRefresh, openAddRecipe, settings } = useApp();
  const alwaysShowNav = settings?.alwaysShowBottomNav !== false;
  const [selectedMeal, setSelectedMeal] = useState('dinner');
  const [selectedCourse, setSelectedCourse] = useState('main');
  const [query, setQuery] = useState('');
  const [overwriteTarget, setOverwriteTarget] = useState(null);

  const formattedDate = formatLongDate(dateKey(date));
  const filtered = recipes.filter(r => !r.doNotSaveInBook).filter(r => r.title.toLowerCase().includes(query.toLowerCase()));

  const handlePick = async (recipeId) => {
    const dk = dateKey(date);
    const plan = await getDayPlan(dk);
    const existingSlot = plan[selectedMeal] && plan[selectedMeal][selectedCourse];
    if (existingSlot) {
      const existingRecipe = recipes.find(r => r.id === existingSlot.recipeId);
      const existingTitle = existingRecipe ? existingRecipe.title : 'Unbekanntes Rezept';
      setOverwriteTarget({ recipeId, existingTitle, plan });
    } else {
      await executeSave(recipeId, plan);
    }
  };

  const executeSave = async (recipeId, plan) => {
    const dk = dateKey(date);
    const next = { 
      ...plan, 
      [selectedMeal]: { 
        ...plan[selectedMeal], 
        [selectedCourse]: { recipeId, multiplier: 1 } 
      } 
    };
    await saveDayPlan(dk, next);
    triggerRefresh();
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50 animate-fade-in" onClick={onClose}>
        <div className={`bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-md max-h-[85vh] sm:max-h-[90vh] flex flex-col ${alwaysShowNav ? 'mb-14 sm:mb-0' : ''}`} onClick={e => e.stopPropagation()}>
          <div className="p-4 border-b border-stone-200 flex items-center justify-between flex-shrink-0">
            <div>
              <span className="font-mono font-semibold uppercase tracking-wide text-sm block">Gericht hinzufügen</span>
              <span className="text-xs text-stone-400 font-mono">{formattedDate}</span>
            </div>
            <button onClick={onClose} className="text-stone-450 hover:text-stone-750 transition-colors"><X size={20} /></button>
          </div>
          <div className="p-3 border-b border-stone-100 flex-shrink-0 space-y-3">
            <div>
              <label className={labelCls + " mb-1 block"}>Mahlzeit</label>
              <div className="grid grid-cols-3 gap-2">
                {MEAL_TIMES.map(mt => (
                  <button
                    key={mt.key}
                    type="button"
                    onClick={() => setSelectedMeal(mt.key)}
                    className={`py-1.5 rounded-lg text-xs font-semibold font-mono uppercase border tracking-wider transition-colors ${selectedMeal === mt.key ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}
                  >
                    {mt.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelCls + " mb-1 block"}>Gang</label>
              <div className="grid grid-cols-3 gap-2">
                {COURSES.map(co => (
                  <button
                    key={co.key}
                    type="button"
                    onClick={() => setSelectedCourse(co.key)}
                    className={`py-1.5 rounded-lg text-xs font-semibold font-mono uppercase border tracking-wider transition-colors ${selectedCourse === co.key ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}
                  >
                    {co.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="p-3 flex-shrink-0">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rezept suchen..." className={inputCls + " pl-9"} />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-3 space-y-1 min-h-0">
            {filtered.map(r => (
              <button key={r.id} onClick={() => handlePick(r.id)} className="w-full flex items-center gap-2 p-2 rounded-lg hover:bg-stone-50 text-left">
                {getRecipePreview(r) ? <img src={getRecipePreview(r)} className="w-9 h-9 rounded-lg object-cover" /> : <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center"><Utensils size={14} className="text-stone-300" /></div>}
                <span className="text-sm">{r.title}</span>
              </button>
            ))}
            {filtered.length === 0 && <div className="text-center text-sm text-stone-400 py-6">Keine Rezepte gefunden</div>}
          </div>
          <div className="p-3 border-t border-stone-200 flex-shrink-0">
            <button
              type="button"
              onClick={() => {
                const targetMeal = selectedMeal;
                const targetCourse = selectedCourse;
                const targetDate = date;
                onClose();
                openAddRecipe({
                  onSaved: async (r) => {
                    try {
                      const dk = dateKey(targetDate);
                      const plan = await getDayPlan(dk);
                      const next = {
                        ...plan,
                        [targetMeal]: {
                          ...plan[targetMeal],
                          [targetCourse]: { recipeId: r.id, multiplier: 1 }
                        }
                      };
                      await saveDayPlan(dk, next);
                      triggerRefresh();
                    } catch (err) {
                      console.error('Failed to attach new recipe to plan:', err);
                    }
                  }
                });
              }}
              className={primaryBtnCls}
            >
              <Plus size={14} /> Neues Rezept
            </button>
          </div>
        </div>
      </div>

      {overwriteTarget && (
        <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-[60] p-4 animate-fade-in">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-stone-200 animate-scale-up" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="bg-amber-50 p-2.5 rounded-full text-amber-600 animate-pulse">
                <AlertTriangle size={24} />
              </div>
              <div>
                <h3 className="font-semibold text-stone-850 font-mono uppercase tracking-wide text-xs">Eintrag überschreiben?</h3>
                <p className="text-[10px] text-stone-400 font-mono">Planungskonflikt</p>
              </div>
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              Für <strong>{formattedDate}</strong> ({MEAL_TIMES.find(m => m.key === selectedMeal)?.label} – {COURSES.find(c => c.key === selectedCourse)?.label}) ist bereits das Rezept <span className="font-medium text-stone-900">„{overwriteTarget.existingTitle}“</span> geplant.
              <br /><br />
              Möchtest du es überschreiben?
            </p>
            <div className="flex gap-2 pt-2">
              <button 
                type="button"
                onClick={async () => {
                  await executeSave(overwriteTarget.recipeId, overwriteTarget.plan);
                  setOverwriteTarget(null);
                }} 
                className="flex-1 py-2 rounded-lg bg-stone-900 text-white font-mono uppercase tracking-wide text-xs font-semibold active:scale-[0.99] hover:bg-stone-850 transition-colors"
              >
                Ja
              </button>
              <button 
                type="button"
                onClick={() => setOverwriteTarget(null)} 
                className="flex-1 py-2 rounded-lg border border-stone-300 text-stone-700 text-sm font-medium active:scale-[0.99] hover:bg-stone-50 transition-colors"
              >
                Nein
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function WeekSummary({ selectedDay }) {
  const { recipes, settings, getDayPlan, saveDayPlan, triggerRefresh, openRecipeDetail, openMoveMeal, refreshKey } = useApp();
  const [addMealModal, setAddMealModal] = useState(null);
  const [totals, setTotals] = useState(null);
  const [plans, setPlans] = useState([]);
  const [y, m, d] = selectedDay.split('-').map(Number);
  const monday = getMonday(new Date(y, m - 1, d));
  const endDate = new Date(monday); endDate.setDate(monday.getDate() + (settings.showNextMonday ? 7 : 6));
  const rangeLabel = `${monday.getDate()}.${monday.getMonth() + 1}. – ${endDate.getDate()}.${endDate.getMonth() + 1}.`;

  useEffect(() => {
    let alive = true;
    setTotals(null);
    setPlans([]);
    (async () => {
      const [yVal, mVal, dVal] = selectedDay.split('-').map(Number);
      const mon = getMonday(new Date(yVal, mVal - 1, dVal));
      const days = weekDatesFrom(mon, settings.showNextMonday);
      const sums = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
      const loadedPlans = [];
      for (const day of days) {
        const plan = await getDayPlan(dateKey(day));
        loadedPlans.push({ day, plan });
        const t = computeDayNutrition(plan, recipes);
        for (const k of NUTRIENT_KEYS) sums[k] += t[k];
      }
      if (alive) {
        setTotals(sums);
        setPlans(loadedPlans);
      }
    })();
    return () => { alive = false; };
  }, [selectedDay, recipes, settings.showNextMonday, getDayPlan, refreshKey]);

  const handleNoteChange = async (dk, currentPlan, newNote) => {
    const updatedPlan = { ...(currentPlan || emptyDayPlan()), note: newNote };
    setPlans(prev => prev.map(p => dateKey(p.day) === dk ? { ...p, plan: updatedPlan } : p));
    await saveDayPlan(dk, updatedPlan);
    triggerRefresh();
  };

  if (!totals) return <div className={cardCls + " text-center text-stone-300"}><Loader2 className="animate-spin inline" size={18} /></div>;

  const dayCount = settings.showNextMonday ? 8 : 7;
  const weeklyPeople = settings.people.map(p => ({ ...p, targets: { kcal: p.targets.kcal * dayCount, protein: p.targets.protein * dayCount, carbs: p.targets.carbs * dayCount, fat: p.targets.fat * dayCount } }));
  return (
    <div className="space-y-2">
      <div className="text-xs text-stone-400 font-mono px-1">WOCHE {rangeLabel}</div>
      <NutritionSummary totals={totals} people={weeklyPeople} />
      
      <div className="space-y-3 mt-4">
        {plans.map(({ day, plan }, idx) => {
          const formattedDate = formatLongDate(dateKey(day));
          const effectiveNote = getDayEffectiveNote(plan, idx);
          const hasNote = Boolean(effectiveNote && effectiveNote.trim());
          const plannedSlots = [];
          if (plan) {
            for (const mt of MEAL_TIMES) {
              for (const co of COURSES) {
                const slot = plan[mt.key] && plan[mt.key][co.key];
                if (slot) {
                  const recipe = recipes.find(r => r.id === slot.recipeId);
                  if (recipe) {
                    plannedSlots.push({ meal: mt, course: co, slot, recipe });
                  }
                }
              }
            }
          }
          
          return (
            <div key={dateKey(day)} className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
              <div className="text-sm font-semibold text-stone-700 font-mono border-b border-stone-100 pb-1.5 flex items-center justify-between gap-3">
                <span className="truncate flex-shrink-0">{formattedDate}</span>
                <div className="flex items-center gap-2 flex-1 justify-end min-w-0">
                  {settings.showDayNotes !== false && !hasNote && (
                    <div className="flex-1 max-w-[180px] sm:max-w-xs">
                      <DayHeaderEmptyNote
                        onSaveNote={(newNote) => handleNoteChange(dateKey(day), plan, newNote)}
                      />
                    </div>
                  )}
                  <button onClick={() => setAddMealModal({ date: day })} className="text-stone-400 hover:text-stone-700 p-0.5 rounded transition-colors flex-shrink-0" title="Gericht hinzufügen">
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              
              {settings.showDayNotes !== false && hasNote && (
                <DayNoteBadge
                  note={effectiveNote}
                  dateFormatted={formattedDate}
                  onSaveNote={(newNote) => handleNoteChange(dateKey(day), plan, newNote)}
                  onDeleteNote={() => handleNoteChange(dateKey(day), plan, '')}
                />
              )}
              
              {plannedSlots.length === 0 ? (
                <div className="text-xs text-stone-400 italic py-1 px-1">Keine Gerichte geplant</div>
              ) : (
                <div className="space-y-2">
                  {plannedSlots.map(({ meal, course, slot, recipe }) => (
                    <PlannedMealItem
                      key={`${meal.key}-${course.key}`}
                      meal={meal}
                      course={course}
                      slot={slot}
                      recipe={recipe}
                      onClickRecipe={() => openRecipeDetail({ recipe, multiplier: slot.multiplier })}
                      onLongPressRecipe={() => openMoveMeal({ sourceDate: dateKey(day), mealKey: meal.key, courseKey: course.key, recipeId: slot.recipeId, multiplier: slot.multiplier })}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {addMealModal && (
        <WeekAddMealModal
          date={addMealModal.date}
          onClose={() => setAddMealModal(null)}
        />
      )}
    </div>
  );
}

function WeekPlannerModal({ onClose }) {
  const { recipes, settings, bookmarksRecipes, bookmarksPages, addRecipe, getDayPlan, saveDayPlan, showToast } = useApp();
  const [motto, setMotto] = useState('');
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);
  const [log, setLog] = useState([]);

  const monday = getNextWeekMonday();
  const days = weekDatesFrom(monday, settings.showNextMonday);
  const sunday = days[days.length - 1];
  const rangeLabel = `${monday.getDate()}.${monday.getMonth() + 1}. – ${sunday.getDate()}.${sunday.getMonth() + 1}.`;

  const setEntry = (i, patch) => setLog(prev => prev.map((e, idx) => idx === i ? { ...e, ...patch } : e));

  const start = async () => {
    setStarted(true); setRunning(true);
    const plans = {};
    for (const d of days) plans[dateKey(d)] = await getDayPlan(dateKey(d));

    const needDinner = days.filter(d => {
      const plan = plans[dateKey(d)];
      return !plan || !plan.dinner || !plan.dinner.main;
    });
    const weekend = days.filter(d => d.getDay() === 6 || d.getDay() === 0);
    const needBreakfast = weekend.filter(d => {
      const plan = plans[dateKey(d)];
      return !plan || !plan.breakfast || !plan.breakfast.main;
    });

    const dinnerTypes = ['firefox-direct', 'firefox-site', 'firefox-site', 'ai-search', 'ai-search', 'cookbook', 'cookbook'];
    const queue = [];
    needDinner.slice(0, 7).forEach((d, i) => queue.push({ type: dinnerTypes[i], day: d, meal: 'dinner' }));
    needBreakfast.forEach(d => queue.push({ type: 'breakfast', day: d, meal: 'breakfast' }));

    if (queue.length === 0) { setRunning(false); showToast('Alle Ziel-Slots sind bereits belegt'); return; }

    setLog(queue.map(t => ({ label: `${LONG_WEEKDAYS[t.day.getDay()].slice(0, 2)} ${t.day.getDate()}.${t.day.getMonth() + 1}. – ${t.meal === 'dinner' ? 'Abendessen' : 'Frühstück'}`, status: 'pending', title: '' })));

    const target = averageTargets(settings.people);
    const chosen = [];
    const usedUrls = new Set(recipes.map(r => r.source && r.source.url).filter(Boolean));
    let directBm = bookmarksRecipes.find(b => looksLikeRecipePage(b) && !usedUrls.has(b.url));
    let siteDomains = pickSiteDomains(bookmarksPages, 2);
    let cookbookQueue = [...settings.cookbooks];

    for (let i = 0; i < queue.length; i++) {
      const task = queue[i];
      try {
        const isBreakfast = task.meal === 'breakfast';
        const share = isBreakfast ? 0.25 : 0.35;
        const kcalBudget = Math.round(target.kcal * share);
        let recipe;

        if (task.type === 'firefox-direct' && directBm) {
          const result = await extractRecipeFromUrl(directBm.url);
          recipe = buildRecipeFromExtraction(result, { type: 'firefox', url: directBm.url, label: 'Firefox-Favoriten' });
          usedUrls.add(directBm.url);
        } else if (task.type === 'firefox-site' && siteDomains.length) {
          const domain = siteDomains.shift();
          const q = `${motto ? motto + ' ' : ''}Hauptgericht Abendessen, ca. ${kcalBudget} kcal`;
          const result = await searchRecipeOnSite(domain, q);
          recipe = buildRecipeFromExtraction(result, { type: 'ai', url: result.sourceUrl || '', label: `Firefox-Website (${domain})` });
        } else if (task.type === 'cookbook' && cookbookQueue.length) {
          const cb = cookbookQueue.shift();
          const cookbookTitle = typeof cb === 'string' ? cb : cb.title;
          setEntry(i, { status: 'done', title: `Hinweis: Rezept aus „${cookbookTitle}“ wählen` });
          continue;
        } else {
          const dishHint = isBreakfast ? 'Frühstücksrezept' : 'Hauptgericht Abendessen';
          const q = `${motto ? motto + ' ' : ''}${dishHint}, ca. ${kcalBudget} kcal${chosen.length ? `. Bitte nicht ähnlich zu: ${chosen.join(', ')}` : ''}`;
          const result = await searchRecipeOnline(q);
          recipe = buildRecipeFromExtraction(result, { type: 'ai', url: result.sourceUrl || '', label: 'KI-Websuche' });
        }

        const saved = await addRecipe(recipe);
        chosen.push(saved.title);

        const dk = dateKey(task.day);
        const fresh = await getDayPlan(dk);
        if (!fresh[task.meal].main) {
          await saveDayPlan(dk, { ...fresh, [task.meal]: { ...fresh[task.meal], main: { recipeId: saved.id, multiplier: 1 } } });
        }
        setEntry(i, { status: 'done', title: saved.title });
      } catch (e) {
        setEntry(i, { status: 'error' });
      }
    }
    setRunning(false);
    showToast('Wochenplan aktualisiert');
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
      <div className="bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-lg max-h-full flex flex-col">
        <div className="p-4 border-b border-stone-200 flex items-center justify-between flex-shrink-0">
          <span className="font-mono font-semibold uppercase tracking-wide text-sm">Woche planen</span>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 min-h-0 space-y-3">
          <p className="text-sm text-stone-500">{rangeLabel} · Belegte Slots werden nicht überschrieben.</p>
          {!started && (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Motto / Ernährungsweise (optional)</label>
                <input value={motto} onChange={e => setMotto(e.target.value)} placeholder="z. B. Low-Carb, Vegan, sommerlich" className={inputCls + " mt-1"} />
              </div>
              <div className="text-xs text-stone-500 bg-stone-100 rounded-lg p-3 leading-relaxed">
                Geplant: 1× direkt aus Firefox-Favoriten, 2× per Websuche auf Firefox-Websites, 2× KI-Websuche, 2× Platzhalter aus Kochbüchern (jeweils Hauptspeise Abendessen) sowie 2× Frühstück für Sa/So. Nährwerte orientieren sich am Durchschnitt beider Tagesziele.
              </div>
              <button onClick={start} className={primaryBtnCls}><Sparkles size={14} /> Woche planen</button>
            </div>
          )}
          {started && (
            <div className="space-y-1.5">
              {log.map((e, i) => (
                <div key={i} className="flex items-center gap-2 text-sm py-1.5 border-b border-stone-100 last:border-0">
                  {e.status === 'pending' && <Loader2 size={14} className="animate-spin text-stone-300 flex-shrink-0" />}
                  {e.status === 'done' && <Check size={14} className="text-emerald-600 flex-shrink-0" />}
                  {e.status === 'error' && <AlertTriangle size={14} className="text-rose-500 flex-shrink-0" />}
                  <span className="text-stone-400 font-mono text-xs w-28 flex-shrink-0">{e.label}</span>
                  <span className="truncate">{e.title || (e.status === 'error' ? 'Fehlgeschlagen' : '…')}</span>
                </div>
              ))}
              {!running && <button onClick={onClose} className={secondaryBtnCls + " mt-2"}>Fertig</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CalendarTab() {
  const { getDayPlan, saveDayPlan, settings, refreshKey, plannerOpen, setPlannerOpen } = useApp();
  const [viewDate, setViewDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(todayKey());
  const [dayPlan, setDayPlan] = useState(null);
  const [dayLoading, setDayLoading] = useState(true);
  const [mode, setMode] = useState(settings.defaultCalendarView || 'week');

  const touchStartX = useRef(null);
  const touchStartY = useRef(null);
  const touchEndX = useRef(null);
  const touchEndY = useRef(null);
  const touchStartTime = useRef(0);

  const navigateCalendar = (direction) => {
    const [y, m, d] = selectedDay.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (mode === 'day') {
      date.setDate(date.getDate() + direction);
    } else {
      date.setDate(date.getDate() + (direction * 7));
    }
    const newKey = dateKey(date);
    setSelectedDay(newKey);
    setViewDate(date);
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.targetTouches[0].clientX;
    touchStartY.current = e.targetTouches[0].clientY;
    touchEndX.current = null;
    touchEndY.current = null;
    touchStartTime.current = Date.now();
  };

  const handleTouchMove = (e) => {
    touchEndX.current = e.targetTouches[0].clientX;
    touchEndY.current = e.targetTouches[0].clientY;
  };

  const handleTouchEnd = () => {
    if (
      touchStartX.current === null || touchEndX.current === null ||
      touchStartY.current === null || touchEndY.current === null
    ) {
      touchStartX.current = null;
      touchStartY.current = null;
      touchEndX.current = null;
      touchEndY.current = null;
      return;
    }
    const diffX = touchStartX.current - touchEndX.current;
    const diffY = touchStartY.current - touchEndY.current;
    const elapsed = Date.now() - touchStartTime.current;

    // Nur bei klarer horizontaler Wischgeste die Woche/den Tag wechseln:
    // 1. Min. 80px horizontaler Weg
    // 2. Horizontale Bewegung muss mindestens doppelt so groß wie die vertikale sein
    // 3. Maximale vertikale Drift von 60px (verhindert Auslösen beim vertikalen Scrollen)
    // 4. Schnelle Geste unter 600ms
    if (Math.abs(diffX) >= 80 && Math.abs(diffX) > Math.abs(diffY) * 2 && Math.abs(diffY) < 60 && elapsed < 600) {
      if (diffX > 0) {
        navigateCalendar(1);
      } else {
        navigateCalendar(-1);
      }
    }
    touchStartX.current = null;
    touchStartY.current = null;
    touchEndX.current = null;
    touchEndY.current = null;
  };

  useEffect(() => {
    let alive = true;
    setDayLoading(true);
    getDayPlan(selectedDay).then(plan => { if (alive) { setDayPlan(plan); setDayLoading(false); } });
    return () => { alive = false; };
  }, [selectedDay, refreshKey]);

  const handleChange = (plan) => { setDayPlan(plan); saveDayPlan(selectedDay, plan); };

  return (
    <div
      className="space-y-4 touch-pan-y"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <MonthGrid viewDate={viewDate} setViewDate={setViewDate} selectedDay={selectedDay} setSelectedDay={setSelectedDay} />
      <div className="flex items-center justify-between px-1">
        <div className="text-sm text-stone-500 font-mono">{formatLongDate(selectedDay)}</div>
        <div className="flex gap-1 bg-stone-100 rounded-lg p-0.5">
          <button onClick={() => setMode('day')} className={`px-2.5 py-1 rounded-md text-xs font-mono ${mode === 'day' ? 'bg-white shadow-sm' : 'text-stone-500'}`}>Tag</button>
          <button onClick={() => setMode('week')} className={`px-2.5 py-1 rounded-md text-xs font-mono ${mode === 'week' ? 'bg-white shadow-sm' : 'text-stone-500'}`}>Woche</button>
        </div>
      </div>
      {mode === 'week' ? <WeekSummary selectedDay={selectedDay} /> : (
        dayLoading || !dayPlan ? <div className="text-center py-8 text-stone-300"><Loader2 className="animate-spin inline" size={20} /></div> : <DayDetail plan={dayPlan} onChange={handleChange} selectedDay={selectedDay} />
      )}
      <button onClick={() => setPlannerOpen(true)} className={secondaryBtnCls}><Sparkles size={16} /> Nächste Woche automatisch planen</button>
      {plannerOpen && <WeekPlannerModal onClose={() => setPlannerOpen(false)} />}
    </div>
  );
}

/* ---------------------------------- Add recipe flow ---------------------------------- */
function SourcePicker({ onPick }) {
  const items = [
    { key: 'form', label: 'Manuell eingeben', icon: Edit2, desc: 'Rezept selbst eintippen' },
    { key: 'firefox', label: 'Aus Firefox-Favoriten', icon: BookOpen, desc: 'Gespeicherte Favoriten durchsuchen' },
    { key: 'cookbook', label: 'Aus Kochbuch', icon: Camera, desc: 'Titel, Seite & Foto erfassen' },
    { key: 'ai', label: 'KI, Browser & Import', icon: Sparkles, desc: 'Rezept per KI erstellen, im Browser suchen oder per Link importieren' },
  ];
  return (
    <div className="space-y-2">
      {items.map(it => (
        <button key={it.key} onClick={() => onPick(it.key)} className="w-full flex items-center gap-3 p-3 rounded-lg border border-stone-200 hover:border-stone-400 hover:bg-stone-50 text-left">
          <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center text-stone-600 flex-shrink-0"><it.icon size={18} /></div>
          <div>
            <div className="text-sm font-medium">{it.label}</div>
            <div className="text-xs text-stone-400">{it.desc}</div>
          </div>
        </button>
      ))}
    </div>
  );
}

function FirefoxImportPanel({ onBack, onNext }) {
  const { bookmarksRecipes, bookmarksPages, saveBookmarksRecipes, saveBookmarksPages } = useApp();
  const [query, setQuery] = useState('');
  const [error, setError] = useState(null);
  const [importing, setImporting] = useState(false);
  const [category, setCategory] = useState('recipes');
  const [highlightedUrl, setHighlightedUrl] = useState(null);
  const itemRefs = useRef({});

  const activeBookmarks = category === 'recipes' ? bookmarksRecipes : bookmarksPages;

  const handleFile = async (file) => {
    setError(null); setImporting(true);
    try {
      const parsed = await parseBookmarksFile(file);
      if (parsed.length === 0) {
        setError('Keine Links in der Datei gefunden.');
      } else {
        if (category === 'recipes') {
          await saveBookmarksRecipes(parsed);
        } else {
          await saveBookmarksPages(parsed);
        }
      }
    } catch (e) { setError('Datei konnte nicht gelesen werden.'); }
    finally { setImporting(false); }
  };

  const filtered = activeBookmarks.filter(l => l.title.toLowerCase().includes(query.toLowerCase()) || l.url.toLowerCase().includes(query.toLowerCase()));

  const handleRandomPick = () => {
    const list = filtered.length > 0 ? filtered : activeBookmarks;
    if (list.length === 0) return;
    const randomIndex = Math.floor(Math.random() * list.length);
    const chosen = list[randomIndex];
    setHighlightedUrl(chosen.url);
    setTimeout(() => {
      const el = itemRefs.current[chosen.url];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 50);
  };

  return (
    <div className="space-y-3">
      <button onClick={onBack} className="text-sm text-stone-400 flex items-center gap-1"><ChevronLeft size={14} /> Zurück</button>
      
      <div className="flex gap-1 bg-stone-100 rounded-lg p-0.5 w-full">
        <button 
          onClick={() => { setCategory('recipes'); setHighlightedUrl(null); }} 
          className={`flex-1 py-1.5 rounded-md text-xs font-mono transition-all ${category === 'recipes' ? 'bg-white shadow-sm font-semibold text-stone-900' : 'text-stone-500'}`}
        >
          Rezepte
        </button>
        <button 
          onClick={() => { setCategory('pages'); setHighlightedUrl(null); }} 
          className={`flex-1 py-1.5 rounded-md text-xs font-mono transition-all ${category === 'pages' ? 'bg-white shadow-sm font-semibold text-stone-900' : 'text-stone-500'}`}
        >
          Seiten
        </button>
      </div>

      {activeBookmarks.length === 0 ? (
        <div>
          <p className="text-sm text-stone-500 mb-3">Firefox → Bibliothek → Bookmarks → „Exportieren als HTML" – Datei hier hochladen. Wird dauerhaft in der Liste "{category === 'recipes' ? 'Rezepte' : 'Seiten'}" gespeichert.</p>
          <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-lg border-2 border-dashed border-stone-300 text-stone-400 cursor-pointer hover:border-stone-500">
            {importing ? <Loader2 size={22} className="animate-spin" /> : <Upload size={22} />}
            <span className="text-sm">Bookmarks-HTML auswählen ({category === 'recipes' ? 'Rezepte' : 'Seiten'})</span>
            <input type="file" accept=".html,.htm" className="hidden" onChange={e => e.target.files[0] && handleFile(e.target.files[0])} />
          </label>
          {error && <p className="text-sm text-rose-500 mt-2">{error}</p>}
        </div>
      ) : (
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-stone-400 font-mono">{activeBookmarks.length} {category === 'recipes' ? 'REZEPTE' : 'SEITEN'} GESPEICHERT</span>
            <label className="text-xs text-stone-500 hover:text-stone-900 cursor-pointer font-mono uppercase tracking-wide">
              Aktualisieren
              <input type="file" accept=".html,.htm" className="hidden" onChange={e => e.target.files[0] && handleFile(e.target.files[0])} />
            </label>
          </div>
          <div className="flex gap-2 mb-2">
            <div className="relative flex-1">
              <input 
                value={query} 
                onChange={e => { setQuery(e.target.value); setHighlightedUrl(null); }} 
                placeholder={category === 'recipes' ? "Rezepte filtern..." : "Seiten filtern..."} 
                className={inputCls} 
              />
              {query && (
                <button onClick={() => { setQuery(''); setHighlightedUrl(null); }} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700">
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleRandomPick}
              className="px-3 py-2 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 shadow-sm transition-all flex-shrink-0"
              title={category === 'recipes' ? "Zufälliges Rezept auswählen" : "Zufällige Seite auswählen"}
            >
              <Shuffle size={14} /> Zufall
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto space-y-1 pr-0.5">
            {filtered.map((l, i) => {
              const isHighlighted = l.url === highlightedUrl;
              return (
                <button 
                  key={l.url || i} 
                  ref={el => { if (el) itemRefs.current[l.url] = el; }}
                  onClick={() => onNext({ title: l.title, source: { type: 'firefox', url: l.url, label: `Firefox-Favoriten (${category === 'recipes' ? 'Rezepte' : 'Seiten'})` } })} 
                  className={`w-full text-left p-2.5 rounded-lg border transition-all ${
                    isHighlighted 
                      ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-400 shadow-sm' 
                      : 'hover:bg-stone-50 border-stone-100 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className={`text-sm font-medium truncate ${isHighlighted ? 'text-amber-950 font-semibold' : 'text-stone-900'}`}>{l.title}</div>
                    {isHighlighted && (
                      <span className="text-[10px] bg-amber-200/90 text-amber-900 px-1.5 py-0.5 rounded font-mono font-bold flex-shrink-0 animate-pulse">
                        Zufallstreffer
                      </span>
                    )}
                  </div>
                  <div className={`text-xs truncate ${isHighlighted ? 'text-amber-700' : 'text-stone-400'}`}>{l.url}</div>
                </button>
              );
            })}
            {filtered.length === 0 && <div className="text-sm text-stone-400 text-center py-4">Keine Treffer</div>}
          </div>
        </div>
      )}
    </div>
  );
}

function CookbookPanel({ onBack, onNext }) {
  const { settings, updateSettings, showToast } = useApp();
  const [cookbook, setCookbook] = useState('');
  const [newCookbook, setNewCookbook] = useState('');
  const [title, setTitle] = useState('');
  const [page, setPage] = useState('');
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);

  const handlePhoto = async (file) => {
    setBusy(true);
    try { setPhoto(await resizeImage(file)); } catch (e) { } finally { setBusy(false); }
  };

  const submit = async () => {
    let cb = cookbook;
    if (newCookbook.trim()) {
      cb = newCookbook.trim();
      const exists = settings.cookbooks.some(c => (typeof c === 'string' ? c : c.title) === cb);
      if (exists) {
        showToast('Dieses Kochbuch existiert bereits!', 'error');
        return;
      }
      await updateSettings({ cookbooks: [...settings.cookbooks, { title: cb, addedAt: Date.now() }] });
    }
    onNext({ title, photo, source: { type: 'cookbook', cookbook: cb, page, label: cb } });
  };

  const sortedCookbooks = [...settings.cookbooks].sort((a, b) => {
    const titleA = (typeof a === 'string' ? a : a.title).toLowerCase();
    const titleB = (typeof b === 'string' ? b : b.title).toLowerCase();
    return titleA.localeCompare(titleB);
  });

  return (
    <div className="space-y-3">
      <button onClick={onBack} className="text-sm text-stone-400 flex items-center gap-1"><ChevronLeft size={14} /> Zurück</button>
      <p className="text-sm text-stone-500">Rezept im Buch suchen und hier eintragen.</p>
      <div>
        <label className={labelCls}>Kochbuch</label>
        <select value={cookbook} onChange={e => setCookbook(e.target.value)} className={inputCls + " mt-1"}>
          <option value="">– auswählen –</option>
          {sortedCookbooks.map(c => {
            const val = typeof c === 'string' ? c : c.title;
            return <option key={val} value={val}>{val}</option>;
          })}
        </select>
        <input value={newCookbook} onChange={e => setNewCookbook(e.target.value)} placeholder="oder neues Kochbuch anlegen" className={inputCls + " mt-2"} />
      </div>
      <div>
        <label className={labelCls}>Rezeptname</label>
        <input value={title} onChange={e => setTitle(e.target.value)} className={inputCls + " mt-1"} />
      </div>
      <div>
        <label className={labelCls}>Seite</label>
        <input value={page} onChange={e => setPage(e.target.value)} className={inputCls + " mt-1"} />
      </div>
      <div>
        <label className={labelCls}>Foto (optional)</label>
        <div className="mt-1">
          {photo ? (
            <div className="relative w-24 h-24">
              <img src={photo} className="w-24 h-24 rounded-lg object-cover" />
              <button onClick={() => setPhoto(null)} className="absolute -top-1.5 -right-1.5 bg-white rounded-full p-0.5 border border-stone-300"><X size={12} /></button>
            </div>
          ) : (
            <label className="flex items-center justify-center w-24 h-24 rounded-lg border-2 border-dashed border-stone-300 text-stone-400 cursor-pointer">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => e.target.files[0] && handlePhoto(e.target.files[0])} />
            </label>
          )}
        </div>
      </div>
      <button disabled={!title || (!cookbook && !newCookbook.trim())} onClick={submit} className={primaryBtnCls}>Weiter</button>
    </div>
  );
}

function AIDirectSearch({ onNext }) {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const search = async () => {
    if (!query.trim()) return;
    setBusy(true); setError(null);
    try {
      const result = await searchRecipeOnline(query.trim());
      onNext({ title: result.title || query, servingsText: result.servings ? String(result.servings) : '4', ingredientsText: (result.ingredients || []).join('\n'), stepsText: (result.steps || []).join('\n'), nutrition: result.nutrition || null, source: { type: 'ai', url: result.sourceUrl || '', label: 'KI-Rezept' } });
    } catch (e) {
      console.error('Rezept-Generierung fehlgeschlagen:', e);
      setError('Generierung fehlgeschlagen: ' + (e.message || 'Bitte manuell eingeben.'));
    }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder="z. B. Spaghetti Carbonara" className={inputCls} onKeyDown={e => e.key === 'Enter' && search()} />
      <button onClick={search} disabled={busy || !query.trim()} className={primaryBtnCls}>
        {busy ? <><Loader2 size={14} className="animate-spin" /> Generierung läuft</> : <><Sparkles size={14} /> Generieren</>}
      </button>
      {error && <p className="text-sm text-rose-500">{error}</p>}
    </div>
  );
}

function InAppBrowser({ initialUrl, onClose, onSaveRecipe }) {
  const { showToast } = useApp();
  const iframeRef = useRef(null);
  const [urlInput, setUrlInput] = useState(initialUrl && initialUrl !== 'https://www.google.de' ? initialUrl : '');
  const [activeUrl, setActiveUrl] = useState(initialUrl && initialUrl !== 'https://www.google.de' ? initialUrl : '');
  const [viewMode, setViewMode] = useState('reader'); // 'reader' | 'web'
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  const [extracted, setExtracted] = useState(null);
  const [searchResults, setSearchResults] = useState([]);

  const QUICK_PORTALS = [
    { name: 'Chefkoch', url: 'https://www.chefkoch.de', icon: '🍳', desc: 'Größte Rezeptsammlung' },
    { name: 'EatSmarter', url: 'https://eatsmarter.de', icon: '🥗', desc: 'Gesunde Rezepte & Nährwerte' },
    { name: 'Lecker.de', url: 'https://www.lecker.de', icon: '🍰', desc: 'Kreative Rezepte & Backideen' },
    { name: 'Essen & Trinken', url: 'https://www.essen-und-trinken.de', icon: '🥘', desc: 'Gourmet- & Alltagsküche' },
    { name: 'Kitchen Stories', url: 'https://www.kitchenstories.com/de', icon: '🍝', desc: 'Schritt-für-Schritt Rezepte' },
    { name: 'DasKochrezept', url: 'https://www.daskochrezept.de', icon: '🥑', desc: 'Klassiker & schnelle Gerichte' },
  ];

  const navigateTo = async (inputStr) => {
    let clean = (inputStr || '').trim();
    if (!clean) return;

    const hasProtocol = /^https?:\/\//i.test(clean);
    const hasDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(clean) && !clean.includes(' ');

    if (!hasProtocol && !hasDomain) {
      await runSearch(clean);
      return;
    }

    if (!hasProtocol) {
      clean = 'https://' + clean;
    }

    setUrlInput(clean);
    setActiveUrl(clean);
    setError(null);
    setSearchResults([]);
    setExtracted(null);

    setBusy(true);
    try {
      const res = await extractRecipeFromUrl(clean);
      if (res && ((res.ingredients && res.ingredients.length > 0) || (res.steps && res.steps.length > 0))) {
        setExtracted(res);
        setViewMode('reader');
      } else {
        setViewMode('web');
      }
    } catch (e) {
      console.warn('Rezept-Extraktion beim Navigieren fehlgeschlagen:', e);
      setViewMode('web');
    } finally {
      setBusy(false);
    }
  };

  const runSearch = async (term) => {
    if (!term || !term.trim()) return;
    setSearching(true);
    setError(null);
    setExtracted(null);
    setActiveUrl('');
    try {
      const prompt = `Führe eine gezielte Rezeptsuche für "${term.trim()}" durch.
Finde 4 bis 6 konkrete, leckere Rezepte auf beliebten deutschsprachigen Rezept-Portalen (z. B. Chefkoch, EatSmarter, Lecker, Essen & Trinken).
Antworte AUSSCHLIESSLICH im folgenden JSON-Format:
{
  "results": [
    {
      "title": "Titel des Rezepts",
      "url": "Vollständige URL zum Rezept (https://...)",
      "domain": "z. B. chefkoch.de",
      "snippet": "1-2 Sätze kurze Beschreibung des Rezepts",
      "servings": 4
    }
  ]
}`;
      const res = await callAI(prompt, true);
      if (res && Array.isArray(res.results) && res.results.length > 0) {
        setSearchResults(res.results);
      } else {
        setError(`Keine Rezepte für „${term}“ gefunden.`);
      }
    } catch (err) {
      console.error('Rezept-Suche fehlgeschlagen:', err);
      setError('Websuche fehlgeschlagen. Du kannst eine Webadresse direkt oben eingeben.');
    } finally {
      setSearching(false);
    }
  };

  const ocrInputRef = useRef(null);

  const handleSaveAsLinkRecipe = () => {
    const targetUrl = (activeUrl || urlInput || '').trim();
    if (!targetUrl) {
      showToast('Keine Webadresse vorhanden', 'error');
      return;
    }
    const cleanUrl = /^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`;
    const domain = getDomainFromUrl(cleanUrl);
    const title = (extracted && extracted.title && extracted.title !== 'Rezept' && extracted.title !== 'Online-Rezept')
      ? extracted.title
      : titleFromUrl(cleanUrl);

    onSaveRecipe({
      title: title || `Rezept von ${domain}`,
      servingsText: extracted?.servings ? String(extracted.servings) : '4',
      ingredientsText: (extracted?.ingredients || []).join('\n'),
      stepsText: (extracted?.steps && extracted.steps.length > 0)
        ? extracted.steps.join('\n')
        : `Online-Rezept: Tippe auf den Link oder die Vorschau, um die Zubereitung auf ${domain} zu öffnen.`,
      nutrition: extracted?.nutrition || null,
      photo: extracted?.photo || `https://image.thum.io/get/width/600/crop/800/${cleanUrl}`,
      source: { type: 'link', url: cleanUrl, label: domain || 'Web-Import' },
      placeholder: !extracted?.ingredients?.length && !extracted?.steps?.length,
    });
  };

  const handleManualExtract = async () => {
    if (!activeUrl) return;
    setBusy(true);
    setError(null);
    try {
      // 1. Zuerst direkt aus dem geladenen Iframe auslesen (Same-Origin über den Proxy)
      let iframeDoc = null;
      try {
        iframeDoc = iframeRef.current?.contentDocument || iframeRef.current?.contentWindow?.document;
      } catch (err) {
        console.warn('Iframe-DOM-Zugriff nicht möglich:', err);
      }

      if (iframeDoc && iframeDoc.body) {
        const html = iframeDoc.documentElement?.outerHTML || iframeDoc.body.innerHTML;
        const scraped = extractRecipeFromHtml(html, activeUrl);
        if (scraped && ((scraped.ingredients && scraped.ingredients.length > 0) || (scraped.steps && scraped.steps.length > 0))) {
          setExtracted(scraped);
          setViewMode('reader');
          showToast('Original-Rezept aus geladener Seite extrahiert!');
          return;
        }

        const cleanText = extractCleanRecipeTextFromDoc(iframeDoc);
        if (cleanText && cleanText.length > 80) {
          const prompt = `Du bist ein präziser Daten-Extraktor für Kochrezepte. Extrahiere das Rezept AUSSCHLIESSLICH aus dem folgenden Originaltext der geladenen Seite (${activeUrl}).
STRIKTE REGELN:
1. Erfinde KEINE Zutaten oder Schritte. Verwende ausschließlich die im Text genannten Zutaten und Arbeitsschritte.
2. Wenn keine Zutaten im Text stehen, setze "ingredients": [].
3. Wenn keine Zubereitungsschritte im Text stehen, setze "steps": [].
4. Nimm keinesfalls Rezepte aus deinem Allgemeinwissen an!

Text der Seite:
${cleanText.slice(0, 18000)}

Antworte AUSSCHLIESSLICH mit JSON im Format: ${RECIPE_JSON_SCHEMA}. Halte "steps" kurz (max. 8 Schritte). "nutrition" = Schätzung pro Portion falls angegeben.`;

          const aiResult = await callAI(prompt, false);
          if (aiResult && ((aiResult.ingredients && aiResult.ingredients.length > 0) || (aiResult.steps && aiResult.steps.length > 0))) {
            aiResult.sourceUrl = activeUrl;
            setExtracted(aiResult);
            setViewMode('reader');
            showToast('Rezept aus Originaltext der Seite extrahiert!');
            return;
          }
        }
      }

      // 2. Fallback auf Multi-Proxy Backend- & KI-Extraktion
      const res = await extractRecipeFromUrl(activeUrl);
      if (res) {
        setExtracted(res);
        setViewMode('reader');
        if (res.ingredients && res.ingredients.length > 0) {
          showToast('Rezept erfolgreich analysiert!');
        } else {
          showToast('Rezept als Link erfasst. Bereit zum Speichern!', 'info');
        }
      }
    } catch (e) {
      console.warn('Manuelle Analyse fehlgeschlagen:', e);
      // Fallback: Als Link-Rezept bereitstellen
      const fallback = {
        title: titleFromUrl(activeUrl) || 'Online-Rezept',
        servings: 4,
        ingredients: [],
        steps: [],
        nutrition: null,
        photo: `https://image.thum.io/get/width/600/crop/800/${activeUrl}`,
        sourceUrl: activeUrl,
        isLinkRecipe: true
      };
      setExtracted(fallback);
      setViewMode('reader');
      showToast('Rezept als Link erfasst. Du kannst es direkt übernehmen!', 'info');
    } finally {
      setBusy(false);
    }
  };

  const handleImageOcr = async (file) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const reader = new FileReader();
      const base64Promise = new Promise((resolve, reject) => {
        reader.onload = () => {
          const res = reader.result;
          const base64 = res.includes(',') ? res.split(',')[1] : res;
          resolve({ base64, mimeType: file.type || 'image/jpeg' });
        };
        reader.onerror = reject;
      });
      reader.readAsDataURL(file);
      const { base64, mimeType } = await base64Promise;

      showToast('Analysiere Screenshot per OCR...', 'info');
      const res = await ocrRecipeFromImage(base64, mimeType);
      if (res && ((res.ingredients && res.ingredients.length > 0) || (res.steps && res.steps.length > 0))) {
        res.sourceUrl = activeUrl || '';
        setExtracted(res);
        setViewMode('reader');
        showToast('Rezept per OCR erfolgreich erkannt!');
      } else {
        throw new Error('Im Bild konnte kein Rezepttext erkannt werden.');
      }
    } catch (err) {
      console.error('OCR-Fehler:', err);
      setError(err.message || 'OCR-Texterkennung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleImageOcr(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [activeUrl]);

  const handleSaveToApp = () => {
    if (!extracted) {
      handleSaveAsLinkRecipe();
      return;
    }
    const targetUrl = activeUrl || urlInput || '';
    const domain = getDomainFromUrl(targetUrl);
    onSaveRecipe({
      title: extracted.title || titleFromUrl(targetUrl) || 'Importiertes Rezept',
      servingsText: extracted.servings ? String(extracted.servings) : '4',
      ingredientsText: (extracted.ingredients || []).join('\n'),
      stepsText: (extracted.steps && extracted.steps.length > 0)
        ? extracted.steps.join('\n')
        : (targetUrl ? `Online-Rezept: Auf ${domain} ansehen.` : ''),
      nutrition: extracted.nutrition || null,
      photo: extracted.photo || (targetUrl ? `https://image.thum.io/get/width/600/crop/800/${targetUrl}` : null),
      source: { type: 'link', url: targetUrl, label: domain || 'In-App-Browser' },
      placeholder: !extracted.ingredients?.length && !extracted.steps?.length,
    });
  };

  useEffect(() => {
    if (initialUrl && initialUrl !== 'https://www.google.de') {
      navigateTo(initialUrl);
    }
  }, [initialUrl]);

  return (
    <div className="fixed inset-0 bg-stone-900/70 backdrop-blur-sm flex flex-col z-50 animate-fade-in">
      {/* Top Browser Bar */}
      <div className="bg-stone-900 text-white p-2.5 sm:p-3 flex items-center gap-2 flex-shrink-0 border-b border-stone-800">
        <button
          onClick={() => {
            if (extracted && activeUrl) {
              setExtracted(null);
            } else if (activeUrl || searchResults.length > 0) {
              setActiveUrl('');
              setSearchResults([]);
              setUrlInput('');
            } else {
              onClose();
            }
          }}
          className="p-1.5 hover:bg-stone-800 rounded-lg text-stone-300 hover:text-white transition-colors"
          title="Zurück"
        >
          <ChevronLeft size={20} />
        </button>

        {/* Address / Search Bar */}
        <form
          onSubmit={e => {
            e.preventDefault();
            navigateTo(urlInput);
          }}
          className="flex-1 flex items-center bg-stone-800 rounded-xl px-2.5 py-1.5 border border-stone-700/60 focus-within:border-stone-500"
        >
          <Search size={14} className="text-stone-400 shrink-0 mr-2" />
          <input
            type="text"
            value={urlInput}
            onChange={e => setUrlInput(e.target.value)}
            placeholder="Rezept suchen (z. B. Gulasch) oder Website..."
            className="w-full bg-transparent text-xs text-white placeholder-stone-400 focus:outline-none font-sans"
          />
          {urlInput && (
            <button
              type="button"
              onClick={() => { setUrlInput(''); setActiveUrl(''); setSearchResults([]); setExtracted(null); }}
              className="text-stone-400 hover:text-stone-200 p-0.5"
            >
              <X size={13} />
            </button>
          )}
        </form>

        {/* Action Controls */}
        {activeUrl && (
          <div className="flex items-center gap-1.5">
            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 hover:bg-stone-800 rounded-lg text-stone-300 hover:text-white transition-colors"
              title="In neuem Browser-Tab öffnen"
            >
              <ExternalLink size={16} />
            </a>

            <button
              onClick={() => setViewMode(viewMode === 'reader' ? 'web' : 'reader')}
              className={`p-1.5 rounded-lg text-xs font-mono font-medium flex items-center gap-1 transition-colors ${
                viewMode === 'reader' ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40' : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
              }`}
              title={viewMode === 'reader' ? 'Zur Webansicht wechseln' : 'Zur Rezept-Vorschau wechseln'}
            >
              {viewMode === 'reader' ? <Globe size={15} /> : <BookOpen size={15} />}
              <span className="hidden sm:inline">{viewMode === 'reader' ? 'Web' : 'Reader'}</span>
            </button>

            <button
              onClick={handleSaveAsLinkRecipe}
              className="p-1.5 bg-stone-800 hover:bg-stone-700 text-emerald-400 border border-emerald-500/40 rounded-lg flex items-center gap-1 text-xs font-semibold px-2 transition-colors"
              title="Als Link-Rezept speichern (jederzeit anklickbar)"
            >
              <BookmarkPlus size={14} />
              <span className="hidden sm:inline">Als Link</span>
            </button>

            {!extracted && (
              <button
                onClick={handleManualExtract}
                disabled={busy}
                className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1 text-xs font-semibold px-2.5 transition-colors disabled:opacity-50"
                title="Rezept analysieren"
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span className="hidden sm:inline">Analysieren</span>
              </button>
            )}
          </div>
        )}

        {extracted && (
          <button
            onClick={handleSaveToApp}
            className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1 text-xs font-semibold px-3 transition-colors shadow-sm"
            title="Rezept speichern"
          >
            <Check size={15} />
            <span>Übernehmen</span>
          </button>
        )}

        <button
          onClick={onClose}
          className="p-1.5 hover:bg-stone-800 rounded-lg text-stone-400 hover:text-white transition-colors"
          title="Schließen"
        >
          <X size={20} />
        </button>
      </div>

      {/* Viewport */}
      <div className="flex-1 bg-stone-100 relative overflow-hidden flex flex-col">
        {busy && (
          <div className="absolute inset-0 bg-black/45 backdrop-blur-xs flex flex-col items-center justify-center text-white z-20 p-6 text-center">
            <Loader2 size={36} className="animate-spin mb-3 text-amber-400" />
            <div className="font-mono text-sm font-semibold tracking-wide uppercase">Rezept wird analysiert...</div>
            <p className="text-xs text-stone-300 mt-1">Zutaten und Schritte werden extrahiert</p>
          </div>
        )}

        {searching && (
          <div className="absolute inset-0 bg-black/45 backdrop-blur-xs flex flex-col items-center justify-center text-white z-20 p-6 text-center">
            <Loader2 size={36} className="animate-spin mb-3 text-emerald-400" />
            <div className="font-mono text-sm font-semibold tracking-wide uppercase">Rezeptsuche im Web...</div>
            <p className="text-xs text-stone-300 mt-1">Die besten Rezepte werden gesucht</p>
          </div>
        )}

        {error && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs flex flex-wrap justify-between items-center gap-2 z-10 shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-amber-600 shrink-0" />
              <span>{error}</span>
            </div>
            <div className="flex items-center gap-2">
              {activeUrl && (
                <button
                  type="button"
                  onClick={handleSaveAsLinkRecipe}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md shadow-xs flex items-center gap-1 text-xs"
                >
                  <ExternalLink size={12} /> Trotzdem als Link speichern
                </button>
              )}
              <button onClick={() => setError(null)} className="font-bold underline text-stone-500 hover:text-stone-700 ml-1">Ausblenden</button>
            </div>
          </div>
        )}

        {/* VIEW 1: EXTRACTED RECIPE (Reader View) */}
        {extracted && viewMode === 'reader' && (
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 max-w-xl mx-auto w-full bg-white shadow-sm my-2 rounded-2xl">
            <div className="text-center pb-3 border-b border-stone-200">
              <span className="font-mono text-[11px] uppercase tracking-widest text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                {extracted.isLinkRecipe ? 'Online-Rezept (Link)' : 'Gefundenes Rezept'}
              </span>
              <h2 className="text-xl font-bold mt-2 text-stone-900">{extracted.title || 'Rezept'}</h2>
              <div className="flex items-center justify-center gap-3 text-xs text-stone-500 mt-1">
                <span>{extracted.servings || 4} Portionen</span>
                {activeUrl && (
                  <a href={activeUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:text-emerald-900 flex items-center gap-1 font-mono text-[11px] font-semibold">
                    <ExternalLink size={11} /> Quelle öffnen
                  </a>
                )}
              </div>
            </div>

            {(!extracted.ingredients?.length && !extracted.steps?.length) && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 text-center space-y-2">
                <Globe size={24} className="text-emerald-600 mx-auto" />
                <div className="font-semibold text-emerald-950 text-sm">Online-Rezept bereit zum Speichern</div>
                <p className="text-xs text-emerald-700 max-w-md mx-auto leading-relaxed">
                  Dieses Rezept wird mit dem Web-Link gespeichert. Du kannst das Rezept jederzeit in Tischplan aufrufen und mit einem Klick das Original auf {getDomainFromUrl(activeUrl)} öffnen.
                </p>
                {activeUrl && (
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline pt-1"
                  >
                    <span>Webseite im neuen Tab testen</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}

            {extracted.nutrition && (
              <div className="grid grid-cols-4 gap-2 text-center">
                {NUTRIENT_KEYS.map(k => (
                  <div key={k} className="bg-stone-50 rounded-xl py-2 border border-stone-200">
                    <div className="text-sm font-bold font-mono text-stone-850">{extracted.nutrition[k] || 0}</div>
                    <div className="text-[10px] uppercase text-stone-400 font-mono tracking-wider">{NUTRIENT_LABELS[k]}</div>
                  </div>
                ))}
              </div>
            )}

            {extracted.ingredients && extracted.ingredients.length > 0 && (
              <div>
                <h3 className="font-mono uppercase tracking-wide text-xs text-stone-400 mb-2 font-bold">Zutaten</h3>
                <ul className="text-sm text-stone-700 space-y-1.5 bg-stone-50 p-3 rounded-xl border border-stone-200">
                  {extracted.ingredients.map((ing, i) => (
                    <li key={i} className="py-0.5 border-b border-stone-150 last:border-0 flex items-start gap-2">
                      <span className="text-emerald-600 font-bold">•</span>
                      <span>{ing}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {extracted.steps && extracted.steps.length > 0 && (
              <div>
                <h3 className="font-mono uppercase tracking-wide text-xs text-stone-400 mb-2 font-bold">Zubereitung</h3>
                <ol className="text-sm text-stone-700 space-y-2 list-decimal list-inside bg-stone-50 p-3 rounded-xl border border-stone-200">
                  {extracted.steps.map((step, i) => (
                    <li key={i} className="pl-1 align-top leading-relaxed">{step}</li>
                  ))}
                </ol>
              </div>
            )}

            <div className="pt-4 border-t border-stone-200 flex gap-2">
              <button
                type="button"
                onClick={() => setViewMode('web')}
                className="w-1/3 py-2.5 rounded-xl border border-stone-300 text-stone-600 text-xs font-medium hover:bg-stone-50 flex items-center justify-center gap-1"
              >
                <Globe size={13} /> Webseite
              </button>
              <button
                type="button"
                onClick={handleSaveToApp}
                className="flex-1 py-2.5 bg-stone-900 text-white rounded-xl font-bold font-mono text-xs uppercase tracking-wide hover:bg-stone-850 active:scale-[0.99] flex items-center justify-center gap-2 shadow"
              >
                <Check size={15} /> Rezept übernehmen &amp; Speichern
              </button>
            </div>
          </div>
        )}

        {/* VIEW 2: WEB VIEW (Iframe via Proxy) */}
        {activeUrl && viewMode === 'web' && (
          <div className="flex-1 w-full h-full relative flex flex-col">
            <div className="bg-stone-200/90 px-3 py-1.5 text-[11px] text-stone-700 flex items-center justify-between border-b border-stone-300 shrink-0">
              <span className="truncate max-w-[50%] font-mono">{activeUrl}</span>
              <div className="flex items-center gap-3 shrink-0">
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-stone-700 hover:text-stone-900 flex items-center gap-1 font-medium"
                >
                  <ExternalLink size={12} /> Im externen Tab öffnen
                </a>
                <button
                  type="button"
                  onClick={handleSaveAsLinkRecipe}
                  className="text-emerald-700 hover:text-emerald-900 font-bold flex items-center gap-1"
                >
                  <BookmarkPlus size={13} /> Als Link speichern
                </button>
              </div>
            </div>
            <iframe
              ref={iframeRef}
              src={`/api/proxy?url=${encodeURIComponent(activeUrl)}`}
              className="w-full flex-1 border-0 bg-white"
              sandbox="allow-same-origin allow-forms allow-scripts"
            />
            {/* Floating button bar */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex gap-2">
              <button
                type="button"
                onClick={handleManualExtract}
                disabled={busy}
                className="px-4 py-2.5 bg-stone-900/90 hover:bg-stone-900 text-white rounded-full font-mono text-xs font-bold uppercase tracking-wider shadow-xl backdrop-blur-sm flex items-center gap-2 border border-stone-700 active:scale-95 transition-all"
              >
                <Sparkles size={14} className="text-amber-400" />
                <span>Rezept analysieren</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAsLinkRecipe}
                className="px-4 py-2.5 bg-emerald-700/90 hover:bg-emerald-700 text-white rounded-full font-mono text-xs font-bold uppercase tracking-wider shadow-xl backdrop-blur-sm flex items-center gap-2 border border-emerald-500 active:scale-95 transition-all"
                title="Aktuelle Seite direkt als Rezept mit Link speichern"
              >
                <ExternalLink size={14} />
                <span>Als Link-Rezept speichern</span>
              </button>
            </div>
          </div>
        )}

        {/* VIEW 3: SEARCH RESULTS */}
        {!activeUrl && searchResults.length > 0 && (
          <div className="flex-1 overflow-y-auto p-4 max-w-xl mx-auto w-full space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono uppercase font-bold text-stone-500">
                Gefundene Rezepte ({searchResults.length}):
              </h3>
              <button
                onClick={() => setSearchResults([])}
                className="text-xs font-mono text-stone-400 hover:text-stone-700"
              >
                Zurück zu Portalen
              </button>
            </div>
            <div className="space-y-2">
              {searchResults.map((res, i) => (
                <div
                  key={i}
                  onClick={() => navigateTo(res.url)}
                  className="bg-white p-3.5 rounded-xl border border-stone-200 hover:border-stone-400 hover:shadow-sm cursor-pointer transition-all space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-sm text-stone-900 hover:text-emerald-700">{res.title}</h4>
                    {res.domain && (
                      <span className="shrink-0 text-[10px] font-mono font-medium text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                        {res.domain}
                      </span>
                    )}
                  </div>
                  {res.snippet && (
                    <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">{res.snippet}</p>
                  )}
                  <div className="flex items-center justify-between pt-1 text-[11px] text-emerald-700 font-medium">
                    <span>Rezept ansehen &amp; extrahieren →</span>
                    {res.servings && <span className="font-mono text-stone-400">{res.servings} Portionen</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VIEW 4: BROWSER HOME / PORTALS */}
        {!activeUrl && searchResults.length === 0 && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-xl mx-auto w-full space-y-5">
            <div className="text-center space-y-1.5 pt-2">
              <div className="w-12 h-12 bg-stone-900 text-amber-400 rounded-2xl flex items-center justify-center mx-auto shadow-md">
                <Globe size={24} />
              </div>
              <h3 className="font-bold text-base text-stone-900">Rezept-Browser</h3>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                Wähle ein Rezeptportal oder gib oben ein beliebiges Gericht oder eine URL ein.
              </p>
            </div>

            {/* Quick Portals Grid */}
            <div className="space-y-2">
              <label className={labelCls}>Beliebte Rezeptseiten</label>
              <div className="grid grid-cols-2 gap-2.5">
                {QUICK_PORTALS.map(portal => (
                  <button
                    key={portal.name}
                    type="button"
                    onClick={() => navigateTo(portal.url)}
                    className="p-3 bg-white rounded-xl border border-stone-200 hover:border-stone-400 hover:bg-stone-50/80 text-left transition-all flex items-center gap-3 shadow-xs"
                  >
                    <span className="text-2xl">{portal.icon}</span>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-stone-900 truncate">{portal.name}</div>
                      <div className="text-[10px] text-stone-400 truncate">{portal.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Suggestions */}
            <div className="space-y-2">
              <label className={labelCls}>Oder direkt suchen</label>
              <div className="flex flex-wrap gap-1.5">
                {["Kaiserschmarrn", "Spaghetti Bolognese", "Chili con Carne", "Apfelkuchen", "Linsensuppe", "Pizza Margherita"].map(dish => (
                  <button
                    key={dish}
                    type="button"
                    onClick={() => { setUrlInput(dish); runSearch(dish); }}
                    className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg text-xs font-medium text-stone-700 hover:bg-stone-100 hover:border-stone-300 transition-colors"
                  >
                    🔍 {dish}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function GoogleLinkSearch({ onNext }) {
  const [browserUrl, setBrowserUrl] = useState(null);

  return (
    <div className="space-y-3">
      <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-stone-900 font-semibold text-sm">
          <Globe size={18} className="text-emerald-600" />
          <span>In-App Rezept-Browser</span>
        </div>
        <p className="text-xs text-stone-600 leading-relaxed">
          Stöbere direkt auf Chefkoch, EatSmarter, Lecker oder lass die KI beliebige Rezepte aus dem Web heraussuchen und mit einem Klick importieren.
        </p>
        <button
          type="button"
          onClick={() => setBrowserUrl('')}
          className={primaryBtnCls}
        >
          <Search size={14} /> In-App-Browser öffnen
        </button>
      </div>

      {browserUrl !== null && (
        <InAppBrowser
          initialUrl={browserUrl}
          onClose={() => setBrowserUrl(null)}
          onSaveRecipe={(recipeData) => {
            setBrowserUrl(null);
            onNext(recipeData);
          }}
        />
      )}
    </div>
  );
}

function URLPasteSearch({ onNext }) {
  const { showToast } = useApp();
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [extracted, setExtracted] = useState(null);
  const [browserUrl, setBrowserUrl] = useState(null);
  const ocrInputRef = useRef(null);

  const handleSaveDirectAsLink = () => {
    const raw = urlInput.trim();
    if (!raw) {
      showToast('Bitte eine gültige URL eingeben', 'error');
      return;
    }
    const cleanUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const domain = getDomainFromUrl(cleanUrl);
    const title = titleFromUrl(cleanUrl);
    onNext({
      title: title || `Rezept von ${domain}`,
      servingsText: '4',
      ingredientsText: '',
      stepsText: `Online-Rezept: Auf ${domain} ansehen.`,
      nutrition: null,
      photo: `https://image.thum.io/get/width/600/crop/800/${cleanUrl}`,
      source: { type: 'link', url: cleanUrl, label: domain || 'Web-Import' },
      placeholder: true,
    });
  };

  const handleImport = async () => {
    if (!urlInput.trim()) {
      showToast('Bitte eine gültige URL eingeben', 'error');
      return;
    }
    setBusy(true);
    setExtracted(null);
    try {
      const result = await extractRecipeFromUrl(urlInput.trim());
      if (result) {
        if (!result.photo) {
          result.photo = `https://image.thum.io/get/width/600/crop/800/${urlInput.trim()}`;
        }
        setExtracted(result);
        if (result.ingredients && result.ingredients.length > 0) {
          showToast('Rezept erfolgreich extrahiert!');
        } else {
          showToast('Rezept als Link erfasst. Bereit zum Speichern!', 'info');
        }
        return;
      }
      throw new Error('Direkter Textabruf blockiert oder kein Rezept gefunden');
    } catch (e) {
      console.warn('Rezept-Extraktion fehlgeschlagen, öffne In-App-Browser:', e);
      showToast('Direktabruf blockiert. Seite wird im In-App-Browser geöffnet...', 'info');
      setBrowserUrl(urlInput.trim());
    } finally {
      setBusy(false);
    }
  };

  const handleImageOcr = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const reader = new FileReader();
      const base64Promise = new Promise((resolve, reject) => {
        reader.onload = () => {
          const res = reader.result;
          const base64 = res.includes(',') ? res.split(',')[1] : res;
          resolve({ base64, mimeType: file.type || 'image/jpeg' });
        };
        reader.onerror = reject;
      });
      reader.readAsDataURL(file);
      const { base64, mimeType } = await base64Promise;

      showToast('Analysiere Screenshot per OCR...', 'info');
      const result = await ocrRecipeFromImage(base64, mimeType);
      if (result && ((result.ingredients && result.ingredients.length >= 1) || (result.steps && result.steps.length >= 1))) {
        result.source = { type: 'ocr', label: 'Screenshot / OCR' };
        setExtracted(result);
        showToast('Rezept per OCR erfolgreich erkannt!');
      } else {
        throw new Error('Kein Rezept auf dem Bild erkannt');
      }
    } catch (e) {
      console.error('OCR-Fehler:', e);
      showToast('OCR-Erkennung fehlgeschlagen: ' + (e.message || ''), 'error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleImageOcr(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  if (extracted) {
    return (
      <div className="space-y-4">
        <div className="text-center pb-2 border-b border-stone-200">
          <span className="font-mono text-xs uppercase tracking-widest text-emerald-600 font-bold">
            {extracted.isLinkRecipe ? 'Online-Rezept (Link)' : 'Extrahiertes Originalrezept'}
          </span>
          <h2 className="text-xl font-bold mt-1 text-stone-900">{extracted.title || 'Rezept'}</h2>
          <p className="text-sm text-stone-500 mt-1">{extracted.servings || 4} Portionen</p>
        </div>

        {(!extracted.ingredients?.length && !extracted.steps?.length) && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center space-y-2">
            <Globe size={24} className="text-emerald-600 mx-auto" />
            <div className="font-semibold text-emerald-950 text-sm">Online-Rezept bereit zum Speichern</div>
            <p className="text-xs text-emerald-700 max-w-md mx-auto leading-relaxed">
              Dieses Rezept wird als Web-Link gespeichert. Der direkte Link bleibt im Rezept hinterlegt und ist jederzeit mit einem Klick erreichbar.
            </p>
          </div>
        )}

        {extracted.nutrition && (
          <div className="grid grid-cols-4 gap-2 text-center">
            {NUTRIENT_KEYS.map(k => (
              <div key={k} className="bg-stone-50 rounded-lg py-2 border border-stone-200">
                <div className="text-sm font-bold font-mono text-stone-850">{extracted.nutrition[k] || 0}</div>
                <div className="text-[10px] uppercase text-stone-450 font-mono tracking-wider">{NUTRIENT_LABELS[k]}</div>
              </div>
            ))}
          </div>
        )}

        {extracted.ingredients && extracted.ingredients.length > 0 && (
          <div>
            <h3 className="font-mono uppercase tracking-wide text-xs text-stone-400 mb-1.5 font-bold">Zutaten</h3>
            <ul className="text-sm text-stone-700 space-y-1">
              {extracted.ingredients.map((ing, i) => (
                <li key={i} className="py-1 border-b border-stone-100 last:border-0">• {ing}</li>
              ))}
            </ul>
          </div>
        )}

        {extracted.steps && extracted.steps.length > 0 && (
          <div>
            <h3 className="font-mono uppercase tracking-wide text-xs text-stone-400 mb-1.5 font-bold">Zubereitung</h3>
            <ol className="text-sm text-stone-700 space-y-2 list-decimal list-inside">
              {extracted.steps.map((step, i) => (
                <li key={i} className="pl-1 align-top leading-relaxed">{step}</li>
              ))}
            </ol>
          </div>
        )}

        <div className="pt-4 border-t border-stone-200 flex gap-2">
          <button onClick={() => setExtracted(null)} className="w-1/3 py-2.5 rounded-lg border border-stone-300 text-stone-600 text-sm font-medium hover:bg-stone-50">
            Zurück
          </button>
          <button
            onClick={() => {
              onNext({
                title: extracted.title || titleFromUrl(urlInput.trim()) || 'Importiertes Rezept',
                servingsText: extracted.servings ? String(extracted.servings) : '4',
                ingredientsText: (extracted.ingredients || []).join('\n'),
                stepsText: (extracted.steps && extracted.steps.length > 0)
                  ? extracted.steps.join('\n')
                  : `Online-Rezept: Auf ${getDomainFromUrl(urlInput.trim())} ansehen.`,
                nutrition: extracted.nutrition || null,
                photo: extracted.photo || `https://image.thum.io/get/width/600/crop/800/${urlInput.trim()}`,
                source: extracted.source || { type: 'link', url: urlInput.trim(), label: getDomainFromUrl(urlInput.trim()) }
              });
            }}
            className="flex-1 py-2.5 bg-stone-900 text-white rounded-lg font-semibold text-sm hover:bg-stone-850 active:scale-[0.99] flex items-center justify-center gap-2"
          >
            <Check size={16} /> Rezept übernehmen &amp; Speichern
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-500">
        Füge hier die Webadresse (URL) eines Rezeptes ein (z. B. von Chefkoch, Blogs, etc.).
      </p>
      <input
        value={urlInput}
        onChange={e => setUrlInput(e.target.value)}
        placeholder="https://www.chefkoch.de/rezepte/..."
        className={inputCls}
        onKeyDown={e => e.key === 'Enter' && handleImport()}
      />
      <div className="flex gap-2">
        <button 
          onClick={handleImport} 
          disabled={busy || !urlInput.trim()} 
          className={primaryBtnCls}
        >
          {busy ? (
            <><Loader2 size={15} className="animate-spin" /> Analysiere Rezept...</>
          ) : (
            <><Download size={15} /> Rezept importieren</>
          )}
        </button>
        <button
          type="button"
          onClick={handleSaveDirectAsLink}
          disabled={!urlInput.trim()}
          className="px-3 py-2.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 text-xs font-semibold font-mono uppercase shrink-0 flex items-center gap-1.5 transition-colors"
          title="Direkt als Link-Rezept speichern (jederzeit anklickbar)"
        >
          <BookmarkPlus size={14} />
          <span>Als Link</span>
        </button>
        <button
          type="button"
          onClick={() => setBrowserUrl(urlInput.trim() || '')}
          className="px-3 py-2.5 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-semibold font-mono uppercase shrink-0 flex items-center gap-1.5"
          title="Im In-App-Browser öffnen"
        >
          <Globe size={15} /> Browser
        </button>
      </div>

      <div className="pt-2 border-t border-stone-200">
        <div className="flex items-center justify-between text-xs text-stone-500 mb-1.5">
          <span>Oder Screenshot / Foto per OCR erkennen:</span>
          <span className="font-mono text-[10px] text-stone-400">Strg+V unterstützt</span>
        </div>
        <button
          type="button"
          onClick={() => ocrInputRef.current?.click()}
          disabled={busy}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-dashed border-stone-300 hover:border-stone-400 text-stone-700 bg-stone-50 hover:bg-stone-100 text-xs font-mono uppercase tracking-wide transition-colors"
        >
          <Camera size={14} className="text-stone-500" />
          <span>Screenshot / Foto hochladen</span>
        </button>
        <input
          ref={ocrInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={e => e.target.files[0] && handleImageOcr(e.target.files[0])}
        />
      </div>

      {browserUrl !== null && (
        <InAppBrowser
          initialUrl={browserUrl}
          onClose={() => setBrowserUrl(null)}
          onSaveRecipe={(recipeData) => {
            setBrowserUrl(null);
            onNext(recipeData);
          }}
        />
      )}
    </div>
  );
}

function AISearchPanel({ onBack, onNext }) {
  const [subTab, setSubTab] = useState('ai');
  return (
    <div className="space-y-3">
      <button onClick={onBack} className="text-sm text-stone-400 flex items-center gap-1"><ChevronLeft size={14} /> Zurück</button>
      <div className="flex gap-1 bg-stone-100 rounded-lg p-0.5 w-fit">
        <button onClick={() => setSubTab('ai')} className={`px-3 py-1.5 rounded-md text-xs font-mono ${subTab === 'ai' ? 'bg-white shadow-sm font-semibold text-stone-800' : 'text-stone-500'}`}>KI</button>
        <button onClick={() => setSubTab('google')} className={`px-3 py-1.5 rounded-md text-xs font-mono ${subTab === 'google' ? 'bg-white shadow-sm font-semibold text-stone-800' : 'text-stone-500'}`}>Browser</button>
        <button onClick={() => setSubTab('link')} className={`px-3 py-1.5 rounded-md text-xs font-mono ${subTab === 'link' ? 'bg-white shadow-sm font-semibold text-stone-800' : 'text-stone-500'}`}>Link Import</button>
      </div>
      {subTab === 'ai' && <AIDirectSearch onNext={onNext} />}
      {subTab === 'google' && <GoogleLinkSearch onNext={onNext} />}
      {subTab === 'link' && <URLPasteSearch onNext={onNext} />}
    </div>
  );
}

function RecipeForm({ initial, onBack, backLabel, onSave }) {
  const { showToast, recipes } = useApp();
  const [title, setTitle] = useState((initial && initial.title) || '');
  const [doNotSaveInBook, setDoNotSaveInBook] = useState((initial && initial.doNotSaveInBook) || false);
  const [servingsText, setServingsText] = useState((initial && initial.servingsText) || '4');
  const [ingredientsText, setIngredientsText] = useState((initial && initial.ingredientsText) || '');
  const [stepsText, setStepsText] = useState((initial && initial.stepsText) || '');
  const [nutrition, setNutrition] = useState((initial && initial.nutrition) || { kcal: '', protein: '', carbs: '', fat: '' });
  const [photo, setPhoto] = useState((initial && initial.photo) || null);
  const [busyPhoto, setBusyPhoto] = useState(false);
  const [busyNutrition, setBusyNutrition] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const source = (initial && initial.source) || { type: 'manual', label: 'Manuell' };
  const currentRecipeId = initial?.id || null;

  const duplicateNotice = useMemo(() => {
    if (isSubmitting) return null;
    const trimmed = (title || '').trim().toLowerCase();
    if (!trimmed || trimmed.length < 3) return null;
    const match = (recipes || []).find(r => r.id !== currentRecipeId && (r.title || '').trim().toLowerCase() === trimmed);
    if (match) return `Hinweis: Es existiert bereits ein Rezept namens „${match.title}“.`;
    if (source && source.url) {
      const cleanUrl = source.url.replace(/\/+$/, '');
      const urlMatch = (recipes || []).find(r => r.id !== currentRecipeId && r.source?.url && r.source.url.replace(/\/+$/, '') === cleanUrl);
      if (urlMatch) return `Hinweis: Diese Quell-URL ist bereits für „${urlMatch.title}“ gespeichert.`;
    }
    return null;
  }, [title, recipes, source, isSubmitting, currentRecipeId]);

  const handlePhoto = async (file) => {
    setBusyPhoto(true);
    try { setPhoto(await resizeImage(file)); } catch (e) { showToast('Foto konnte nicht geladen werden', 'error'); }
    finally { setBusyPhoto(false); }
  };

  const guessNutrition = async () => {
    if (!ingredientsText.trim()) { showToast('Bitte zuerst Zutaten eintragen', 'error'); return; }
    setBusyNutrition(true);
    try {
      const n = await estimateNutrition(ingredientsText, parseFloat(servingsText) || 1);
      setNutrition({ kcal: Math.round(n.kcal) || '', protein: Math.round(n.protein) || '', carbs: Math.round(n.carbs) || '', fat: Math.round(n.fat) || '' });
    } catch (e) { showToast('Schätzung fehlgeschlagen', 'error'); }
    finally { setBusyNutrition(false); }
  };

  const save = () => {
    if (!title.trim()) { showToast('Bitte einen Titel eingeben', 'error'); return; }
    setIsSubmitting(true);
    const recipe = {
      ...(currentRecipeId ? { id: currentRecipeId } : {}),
      title: title.trim(),
      servings: parseFloat(servingsText) || 1,
      ingredients: parseIngredientsText(ingredientsText),
      steps: stepsText.split('\n').map(s => s.trim()).filter(Boolean),
      nutrition: nutrition.kcal !== '' ? { kcal: +nutrition.kcal || 0, protein: +nutrition.protein || 0, carbs: +nutrition.carbs || 0, fat: +nutrition.fat || 0 } : null,
      photo,
      source,
      doNotSaveInBook,
    };
    onSave(recipe);
  };

  return (
    <div className="space-y-3">
      <button onClick={onBack} className="text-sm text-stone-400 flex items-center gap-1"><ChevronLeft size={14} /> {backLabel || 'Zurück'}</button>
      {source.type !== 'manual' && (
        <div className="text-xs bg-stone-100 text-stone-600 px-3 py-2 rounded-lg flex items-center gap-1.5 font-mono">
          <Sparkles size={12} /> {source.label}{source.cookbook ? ` – ${source.cookbook}${source.page ? `, S. ${source.page}` : ''}` : ''}
        </div>
      )}
      <div>
        <label className={labelCls}>Titel</label>
        <input value={title} onChange={e => setTitle(e.target.value)} className={inputCls + " mt-1"} />
        {duplicateNotice && (
          <div className="mt-1.5 text-xs bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5">
            <AlertTriangle size={13} className="text-amber-600 flex-shrink-0" />
            <span>{duplicateNotice}</span>
          </div>
        )}
      </div>
      <label className="flex items-center gap-2 py-1 cursor-pointer">
        <input 
          type="checkbox" 
          checked={doNotSaveInBook} 
          onChange={e => setDoNotSaveInBook(e.target.checked)} 
          className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
        />
        <span className="text-sm text-stone-700">Rezept soll nicht im Kochbuch gespeichert werden</span>
      </label>
      <div className="flex gap-3">
        <div className="w-24">
          <label className={labelCls}>Portionen</label>
          <input type="number" value={servingsText} onChange={e => setServingsText(e.target.value)} className={inputCls + " mt-1"} />
        </div>
        <div className="flex-1">
          <label className={labelCls}>Foto</label>
          <div className="mt-1">
            {photo ? (
              <div className="relative w-10 h-10 inline-block">
                <img src={photo} className="w-10 h-10 rounded-lg object-cover" />
                <button onClick={() => setPhoto(null)} className="absolute -top-1.5 -right-1.5 bg-white rounded-full p-0.5 border border-stone-300"><X size={10} /></button>
              </div>
            ) : (
              <label className="inline-flex items-center justify-center w-10 h-10 rounded-lg border-2 border-dashed border-stone-300 text-stone-400 cursor-pointer">
                {busyPhoto ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                <input type="file" accept="image/*" className="hidden" onChange={e => e.target.files[0] && handlePhoto(e.target.files[0])} />
              </label>
            )}
          </div>
        </div>
      </div>
      <div>
        <label className={labelCls}>Zutaten – eine Zeile pro Zutat (z. B. „200 g Mehl")</label>
        <textarea value={ingredientsText} onChange={e => setIngredientsText(e.target.value)} rows={5} className={inputCls + " mt-1 font-mono"} />
      </div>
      <div>
        <label className={labelCls}>Zubereitung – ein Schritt pro Zeile</label>
        <textarea value={stepsText} onChange={e => setStepsText(e.target.value)} rows={5} className={inputCls + " mt-1"} />
      </div>
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className={labelCls}>Nährwerte / Portion</label>
          <button onClick={guessNutrition} disabled={busyNutrition} className="text-xs text-stone-500 hover:text-stone-900 flex items-center gap-1 font-mono uppercase tracking-wide">
            {busyNutrition ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} KI schätzen
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <NutritionInput label="kcal" value={nutrition.kcal} onChange={v => setNutrition({ ...nutrition, kcal: v })} />
          <NutritionInput label="Eiw. g" value={nutrition.protein} onChange={v => setNutrition({ ...nutrition, protein: v })} />
          <NutritionInput label="KH g" value={nutrition.carbs} onChange={v => setNutrition({ ...nutrition, carbs: v })} />
          <NutritionInput label="Fett g" value={nutrition.fat} onChange={v => setNutrition({ ...nutrition, fat: v })} />
        </div>
      </div>
      <button onClick={save} className={primaryBtnCls}>Speichern</button>
    </div>
  );
}

function AddRecipeModal({ onClose, onSaved }) {
  const { addRecipe, showToast, settings } = useApp();
  const alwaysShowNav = settings?.alwaysShowBottomNav !== false;
  const [step, setStep] = useState('source');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const goForm = (prefill) => { setDraft(prefill); setStep('form'); };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
      <div className={`bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-lg max-h-[85vh] sm:max-h-full flex flex-col ${alwaysShowNav ? 'mb-14 sm:mb-0' : ''}`}>
        <div className="p-4 border-b border-stone-200 flex items-center justify-between flex-shrink-0">
          <span className="font-mono font-semibold uppercase tracking-wide text-sm">Neues Rezept</span>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 min-h-0">
          {step === 'source' && <SourcePicker onPick={setStep} />}
          {step === 'firefox' && <FirefoxImportPanel onBack={() => setStep('source')} onNext={goForm} />}
          {step === 'cookbook' && <CookbookPanel onBack={() => setStep('source')} onNext={goForm} />}
          {step === 'ai' && <AISearchPanel onBack={() => setStep('source')} onNext={goForm} />}
          {step === 'form' && <RecipeForm initial={draft} onBack={() => setStep('source')} onSave={async (recipe) => {
            if (saving) return;
            setSaving(true);
            try {
              const saved = await addRecipe(recipe);
              showToast('Rezept gespeichert');
              if (onSaved) await onSaved(saved);
              onClose();
            } catch (err) {
              console.error('Failed to save recipe:', err);
              showToast('Fehler beim Speichern', 'error');
            } finally {
              setSaving(false);
            }
          }} />}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Recipes tab ---------------------------------- */
/* ---------------------------------- Cook Mode Modal (Instagram Story Slide Style) ---------------------------------- */
function getWordStems(text) {
  if (!text) return [];
  const cleaned = text
    .toLowerCase()
    .replace(/[0-9]+/g, ' ')
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, ' ');
  const words = cleaned.split(/\s+/).filter(w => w.length >= 3);

  const stems = new Set();
  const stopwords = new Set(['ein', 'eine', 'einen', 'einem', 'einer', 'eines', 'der', 'die', 'das', 'den', 'dem', 'des', 'und', 'oder', 'mit', 'für', 'vom', 'zum', 'zur', 'auf', 'aus', 'bei', 'nach', 'über', 'unter', 'vor', 'stück', 'gramm', 'kilo', 'prise', 'teelöffel', 'esslöffel', 'packung', 'dose', 'glas', 'becher', 'el', 'tl', 'g', 'kg', 'ml', 'l', 'stk']);

  words.forEach(word => {
    if (stopwords.has(word)) return;
    stems.add(word);
    let stem = word;
    if (stem.endsWith('en') && stem.length > 4) stem = stem.slice(0, -2);
    else if (stem.endsWith('es') && stem.length > 4) stem = stem.slice(0, -2);
    else if (stem.endsWith('er') && stem.length > 4) stem = stem.slice(0, -2);
    else if (stem.endsWith('n') && stem.length > 4) stem = stem.slice(0, -1);
    else if (stem.endsWith('e') && stem.length > 4) stem = stem.slice(0, -1);
    else if (stem.endsWith('s') && stem.length > 4) stem = stem.slice(0, -1);

    if (stem.length >= 3) {
      stems.add(stem);
    }
  });

  return Array.from(stems);
}

function isIngredientMentionedInStep(ing, stepText) {
  if (!ing || !stepText) return false;
  const stepLower = stepText.toLowerCase();

  // "Alle Zutaten" / "restlichen Zutaten" case
  if (stepLower.includes("alle zutaten") || stepLower.includes("restlichen zutaten")) {
    return true;
  }

  const nameLower = (ing.name || '').toLowerCase().trim();
  const rawLower = (ing.raw || '').toLowerCase().trim();

  // Helper to check if any term matches or fits equivalence groups
  const checkMatch = (term) => {
    if (!term || term.length < 3) return false;
    // Direct containment (includes or is included in)
    if (stepLower.includes(term) || term.includes(stepLower)) return true;

    // Equivalence mappings (synonyms / compounding)
    const equivs = [
      ['hefe', 'frischhefe', 'trockenhefe', 'hefewürfel'],
      ['würstchen', 'bockwurst', 'wiener', 'bratwurst', 'wurst'],
      ['feta', 'schafskäse', 'hirtenkäse', 'schafskase'],
      ['hähnchenbrust', 'hähnchenbrustfilet', 'hahnchenbrust', 'hahnchenbrustfilet', 'hühnerbrust', 'hähnchen', 'hahnchen'],
      ['gurke', 'salatgurke', 'minigurke']
    ];

    for (const group of equivs) {
      const hasTerm = group.some(g => term.includes(g) || g.includes(term));
      if (hasTerm) {
        const hasStepMatch = group.some(g => stepLower.includes(g) || g.includes(stepLower));
        if (hasStepMatch) return true;
      }
    }
    return false;
  };

  if (checkMatch(nameLower) || checkMatch(rawLower)) {
    return true;
  }

  // Fallback to stem matching
  const ingText = `${ing.name || ''} ${ing.raw || ''}`;
  const ingStems = getWordStems(ingText);

  for (const stem of ingStems) {
    if (stepLower.includes(stem)) {
      return true;
    }
    if (checkMatch(stem)) {
      return true;
    }
  }

  return false;
}

function parseTimersFromText(text) {
  if (!text) return [];
  const regex = /(?:(\d+(?:[.,]\d+)?)\s*(?:bis|-)\s*)?(\d+(?:[.,]\d+)?)\s*(min(?:ute|uten|s)?|std|stunde|stunden|h|sek(?:unde|unden)?|sec(?:ond|onds|s)?|s)\b/gi;
  const timers = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    const rawVal = parseFloat(match[2].replace(',', '.'));
    const unit = match[3].toLowerCase();
    let seconds = 0;

    if (unit.startsWith('std') || unit.startsWith('stunde') || unit === 'h') {
      seconds = rawVal * 3600;
    } else if (unit.startsWith('sek') || unit.startsWith('sec') || unit === 's') {
      seconds = rawVal;
    } else {
      seconds = rawVal * 60;
    }

    if (seconds > 0) {
      timers.push({
        label: match[0].trim(),
        seconds: Math.round(seconds),
      });
    }
  }
  return timers;
}

function StepTimer({ durationSeconds, label }) {
  const [timeLeft, setTimeLeft] = useState(durationSeconds);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    let interval = null;
    if (isRunning && timeLeft > 0) {
      interval = setInterval(() => setTimeLeft(t => t - 1), 1000);
    } else if (timeLeft === 0 && isRunning) {
      setIsRunning(false);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Timer abgelaufen! 🔔', { body: `Der Timer (${label}) ist fertig!` });
      }
    }
    return () => clearInterval(interval);
  }, [isRunning, timeLeft, label]);

  const formatTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between shadow-sm my-3">
      <div className="flex items-center gap-2">
        <Clock className={`text-amber-600 ${isRunning ? 'animate-spin' : ''}`} size={18} />
        <div>
          <div className="text-xs font-mono uppercase text-amber-800 font-semibold">{label}</div>
          <div className="text-xl font-bold font-mono text-amber-950">{formatTime(timeLeft)}</div>
        </div>
      </div>
      <div className="flex gap-1.5">
        <button
          onClick={() => setIsRunning(!isRunning)}
          className={`px-3 py-1.5 rounded-lg text-xs font-mono uppercase font-bold text-white shadow ${isRunning ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
        >
          {isRunning ? 'Pause' : 'Start'}
        </button>
        <button
          onClick={() => { setIsRunning(false); setTimeLeft(durationSeconds); }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-mono uppercase font-semibold bg-stone-200 text-stone-700 hover:bg-stone-300"
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
  );
}

function CookModeModal({ recipe, multiplier = 1, onClose }) {
  const [stepIdx, setStepIdx] = useState(0);
  const steps = recipe.steps || [];
  const totalSteps = steps.length;
  const currentStepText = steps[stepIdx] || '';

  // Auto screen wake lock during cook mode
  useEffect(() => {
    let wakeLock = null;
    if ('wakeLock' in navigator) {
      navigator.wakeLock.request('screen').then(wl => { wakeLock = wl; }).catch(() => {});
    }
    return () => {
      if (wakeLock) wakeLock.release();
    };
  }, []);

  const detectedTimers = useMemo(() => parseTimersFromText(currentStepText), [currentStepText]);

  const formatIngredient = (ing) => {
    if (ing.amount == null) return ing.raw || ing.name;
    const scaledAmount = ing.amount * multiplier;
    const formattedAmt = Math.round(scaledAmount * 100) / 100;
    return `${formattedAmt} ${ing.unit || ''} ${ing.name}`.trim();
  };

  const nextStep = () => {
    if (stepIdx < totalSteps - 1) setStepIdx(s => s + 1);
  };
  const prevStep = () => {
    if (stepIdx > 0) setStepIdx(s => s - 1);
  };

  return (
    <div className="fixed inset-0 bg-stone-950/95 flex flex-col z-[100] animate-fade-in text-white select-none">
      {/* Top Header & Story Progress Bars */}
      <div className="p-4 space-y-3 bg-stone-900 border-b border-stone-800">
        {/* Story Progress Indicators */}
        <div className="flex gap-1.5 w-full">
          {steps.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                i === stepIdx ? 'bg-amber-500 shadow-sm' : i < stepIdx ? 'bg-emerald-500' : 'bg-stone-700'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-mono uppercase px-2.5 py-0.5 rounded-full font-semibold">
            Schritt {stepIdx + 1} / {totalSteps}
          </span>
          <button onClick={onClose} className="p-1.5 rounded-full bg-stone-800 text-stone-300 hover:text-white hover:bg-stone-700" title="Kochmodus beenden">
            <X size={20} />
          </button>
        </div>
        <h3 className="font-bold text-base sm:text-lg text-white leading-snug break-words">{recipe.title}</h3>
      </div>

      {/* Main Story Slide Container */}
      <div className="flex-1 overflow-y-auto p-4 max-w-xl mx-auto w-full flex flex-col justify-between space-y-4">
        {/* Step Instruction Text */}
        <div className="bg-stone-900 border border-stone-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="text-xs font-mono uppercase tracking-widest text-amber-400">Anweisung</div>
          <p className="text-lg sm:text-xl font-medium text-stone-100 leading-relaxed font-sans">
            {currentStepText}
          </p>

          {/* Timers */}
          {detectedTimers.length > 0 && (
            <div className="pt-2 border-t border-stone-800">
              {detectedTimers.map((t, idx) => (
                <StepTimer key={idx} durationSeconds={t.seconds} label={t.label} />
              ))}
            </div>
          )}
        </div>

        {/* Step Ingredients List */}
        {recipe.ingredients && recipe.ingredients.length > 0 && (
          <div className="bg-stone-900/60 border border-stone-800 rounded-2xl p-4 shadow">
            <div className="text-xs font-mono uppercase tracking-wider text-stone-400 mb-2 flex items-center gap-1.5">
              <Utensils size={14} className="text-amber-400" /> Benötigte Zutaten ({recipe.servings * multiplier} Portionen)
            </div>
            <ul className="grid grid-cols-2 gap-1.5 text-xs text-stone-200">
              {recipe.ingredients.map((ing, i) => {
                const formatted = formatIngredient(ing);
                const isMentioned = isIngredientMentionedInStep(ing, currentStepText);
                return (
                  <li
                    key={i}
                    className={`p-1.5 rounded-lg border ${
                      isMentioned ? 'bg-amber-500/20 border-amber-500/40 text-amber-200 font-semibold' : 'bg-stone-950/40 border-stone-800 text-stone-300'
                    }`}
                  >
                    • {formatted}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex gap-3 pt-2">
          <button
            onClick={prevStep}
            disabled={stepIdx === 0}
            className="flex-1 py-3 rounded-xl border border-stone-800 bg-stone-900 text-white font-mono uppercase text-xs font-semibold disabled:opacity-30 active:scale-95 flex items-center justify-center gap-1"
          >
            <ChevronLeft size={18} /> Zurück
          </button>
          {stepIdx < totalSteps - 1 ? (
            <button
              onClick={nextStep}
              className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-stone-950 font-mono uppercase text-xs font-bold shadow-lg flex items-center justify-center gap-1"
            >
              Weiter <ChevronRight size={18} />
            </button>
          ) : (
            <button
              onClick={async () => {
                try {
                  await recordStatEvent(EVENT_TYPES.RECIPE_COOKED, { recipeId: recipe.id, recipeTitle: recipe.title });
                  showToast('Rezept als gekocht verbucht! 🍳');
                } catch (e) {
                  console.error(e);
                }
                onClose();
              }}
              className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-mono uppercase text-xs font-bold shadow-lg flex items-center justify-center gap-1"
            >
              <Check size={18} /> Fertig! (Gekocht)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function RecipeDetailModal({ recipe: initialRecipe, multiplier = 1, onClose }) {
  const { recipes, updateRecipe, deleteRecipe, showToast, settings } = useApp();
  const alwaysShowNav = settings?.alwaysShowBottomNav !== false;
  const recipe = recipes.find(r => r.id === initialRecipe.id) || initialRecipe;
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [cookMode, setCookMode] = useState(false);

  const [isWakeLocked, setIsWakeLocked] = useState(false);
  const wakeLockRef = useRef(null);

  const toggleWakeLock = async () => {
    if (!('wakeLock' in navigator)) {
      showToast('Wake Lock nicht unterstützt');
      return;
    }
    try {
      if (!isWakeLocked) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        setIsWakeLocked(true);
        showToast('Bildschirm bleibt aktiv 🔆');
      } else {
        if (wakeLockRef.current) {
          await wakeLockRef.current.release();
          wakeLockRef.current = null;
        }
        setIsWakeLocked(false);
        showToast('Bildschirm-Ruhezustand aktiv 💤');
      }
    } catch (err) {
      console.error(err);
      showToast('Fehler bei Bildschirmsteuerung');
    }
  };

  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (wakeLockRef.current !== null && document.visibilityState === 'visible') {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        } catch (err) {
          console.error("Re-acquiring wake lock failed:", err);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLockRef.current) {
        wakeLockRef.current.release();
      }
    };
  }, []);

  useEffect(() => { if (confirmDelete) { const t = setTimeout(() => setConfirmDelete(false), 3000); return () => clearTimeout(t); } }, [confirmDelete]);

  const formatIngredient = (ing) => {
    if (ing.amount == null) return ing.raw || ing.name;
    const scaledAmount = ing.amount * multiplier;
    const formattedAmt = Math.round(scaledAmount * 100) / 100;
    return `${formattedAmt} ${ing.unit || ''} ${ing.name}`.trim();
  };

  if (cookMode) {
    return <CookModeModal recipe={recipe} multiplier={multiplier} onClose={() => setCookMode(false)} />;
  }

  if (editing) {
    return (
      <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50">
        <div className={`bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-lg max-h-full flex flex-col ${alwaysShowNav ? 'mb-14 sm:mb-0' : ''}`}>
          <div className="p-4 border-b border-stone-200 flex items-center justify-between flex-shrink-0">
            <span className="font-mono font-semibold uppercase tracking-wide text-sm">Rezept bearbeiten</span>
            <button onClick={onClose}><X size={20} /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 min-h-0">
            <RecipeForm
              initial={{
                id: recipe.id,
                title: recipe.title, servingsText: String(recipe.servings),
                ingredientsText: ingredientsToText(recipe.ingredients), stepsText: recipe.steps.join('\n'),
                nutrition: recipe.nutrition || { kcal: '', protein: '', carbs: '', fat: '' },
                photo: recipe.photo, source: recipe.source,
              }}
              backLabel="Abbrechen"
              onBack={() => setEditing(false)}
              onSave={async (updated) => {
                await updateRecipe(recipe.id, { title: updated.title, servings: updated.servings, ingredients: updated.ingredients, steps: updated.steps, nutrition: updated.nutrition, photo: updated.photo, placeholder: false });
                showToast('Rezept aktualisiert');
                onClose();
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (fullScreen) {
    if (recipe.photo) {
      return (
        <div 
          className="fixed inset-0 bg-black/95 flex items-center justify-center z-[100] cursor-zoom-out animate-fade-in"
          onClick={() => setFullScreen(false)}
        >
          <img 
            src={recipe.photo} 
            className="max-w-full max-h-full object-contain p-4 select-none animate-scale-up" 
            alt={recipe.title} 
          />
          <button 
            className="absolute top-4 right-4 text-white hover:text-stone-300 bg-black/55 p-2.5 rounded-full transition-colors hover:bg-black/75"
            onClick={(e) => { e.stopPropagation(); setFullScreen(false); }}
          >
            <X size={24} />
          </button>
        </div>
      );
    } else if (recipe.source?.url) {
      const preview = getRecipePreview(recipe);
      return (
        <div 
          className="fixed inset-0 bg-black/95 flex flex-col z-[100] animate-fade-in"
          onClick={() => setFullScreen(false)}
        >
          <div className="bg-stone-900 text-white p-3 flex items-center gap-3 flex-shrink-0" onClick={e => e.stopPropagation()}>
            <button onClick={() => setFullScreen(false)} className="p-1.5 hover:bg-stone-800 rounded-lg text-stone-300 hover:text-white" title="Zurück">
              <ChevronLeft size={20} />
            </button>
            <div className="flex-1 bg-stone-800 rounded-lg px-3 py-1.5 text-xs font-mono truncate text-stone-300 select-all">
              {recipe.source.url}
            </div>
            <a href={recipe.source.url} target="_blank" rel="noopener noreferrer" className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1.5 text-xs font-semibold px-3 flex-shrink-0" title="Website öffnen">
              <ExternalLink size={14} />
              <span>Website öffnen</span>
            </a>
            <button onClick={() => setFullScreen(false)} className="p-1.5 hover:bg-stone-800 rounded-lg text-stone-300 hover:text-white" title="Schließen">
              <X size={20} />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-hidden cursor-zoom-out p-4">
            {preview ? (
              <img 
                src={preview} 
                className="max-w-full max-h-full object-contain select-none animate-scale-up" 
                alt={recipe.title} 
              />
            ) : (
              <div className="text-stone-400 font-mono text-sm">Keine Vorschau verfügbar</div>
            )}
          </div>
        </div>
      );
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50" onClick={onClose}>
      <div className={`bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-lg max-h-full flex flex-col ${alwaysShowNav ? 'mb-14 sm:mb-0' : ''}`} onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-stone-200 flex items-start justify-between gap-3 flex-shrink-0">
          <h3 className="font-mono font-semibold text-stone-900 leading-snug break-words flex-1 min-w-0">{recipe.title}</h3>
          <div className="flex items-center gap-2 flex-shrink-0 ml-2 pt-0.5">
            <button onClick={() => setEditing(true)} className="text-stone-400 hover:text-stone-900" title="Bearbeiten"><Edit2 size={17} /></button>
            <button onClick={onClose} className="text-stone-400 hover:text-stone-900" title="Schließen"><X size={20} /></button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
          {recipe.placeholder && (
            <div className="text-xs bg-amber-50 text-amber-700 px-3 py-2 rounded-lg">Platzhalter – bitte über „Bearbeiten" ausfüllen.</div>
          )}
          {getRecipePreview(recipe) && (
            <div 
              className={`relative group overflow-hidden rounded-lg border border-stone-200 ${
                recipe.source?.url ? 'cursor-pointer' : 'cursor-zoom-in'
              }`}
              onClick={() => {
                if (recipe.source?.url) {
                  window.open(recipe.source.url, '_blank', 'noopener,noreferrer');
                } else {
                  setFullScreen(true);
                }
              }}
              title={recipe.source?.url ? 'Website in neuem Tab öffnen' : 'Bild vergrößern'}
            >
              <img 
                src={getRecipePreview(recipe)} 
                className="w-full h-40 object-cover" 
                alt={recipe.title} 
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                {recipe.source?.url ? (
                  <ExternalLink size={24} className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-sm" />
                ) : (
                  <Search size={24} className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-sm" />
                )}
              </div>
              {recipe.source?.url && (
                <div className="absolute bottom-2 right-2 bg-black/60 backdrop-blur-sm text-[10px] text-white font-mono px-2 py-0.5 rounded flex items-center gap-1">
                  <ExternalLink size={10} /> {recipe.photo ? 'Link öffnen' : 'Website-Vorschau'}
                </div>
              )}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <StarRating value={recipe.rating} onChange={(v) => updateRecipe(recipe.id, { rating: v })} size={20} />
            <div className="flex items-center gap-1.5">
              <button
                onClick={async () => {
                  try {
                    await recordStatEvent(EVENT_TYPES.RECIPE_COOKED, { recipeId: recipe.id, recipeTitle: recipe.title });
                    showToast('Als gekocht verbucht! 🍳');
                  } catch (e) {
                    console.error(e);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono font-bold bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white shadow transition-all"
                title="Als tatsächlich gekocht verbuchen"
              >
                <Check size={13} />
                <span>Gekocht</span>
              </button>
              <button
                onClick={() => setCookMode(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono font-bold bg-amber-600 hover:bg-amber-700 active:scale-95 text-white shadow transition-all"
                title="Rezept Schritt für Schritt im Kochmodus zubereiten"
              >
                <Sparkles size={13} />
                <span>Kochmodus</span>
              </button>
              <button
                onClick={toggleWakeLock}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-mono border transition-colors ${
                  isWakeLocked
                    ? 'bg-amber-500 text-white border-amber-500 animate-pulse'
                    : 'bg-stone-50 text-stone-500 border-stone-200 hover:bg-stone-100 hover:text-stone-700'
                }`}
                title={isWakeLocked ? 'Bildschirm-Ruhezustand zulassen' : 'Verhindern, dass der Bildschirm ausgeht'}
              >
                <Sun size={12} className={isWakeLocked ? 'animate-spin' : ''} />
                <span>{isWakeLocked ? 'Wach aktiv' : 'Wach bleiben'}</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-stone-500 font-mono">
            {multiplier !== 1 ? (
              <span className="px-2.5 py-1 bg-amber-100 text-amber-900 font-bold rounded-full">
                {Math.round(recipe.servings * multiplier * 100) / 100} Portionen (Original: {recipe.servings})
              </span>
            ) : (
              <span className="px-2 py-1 bg-stone-100 rounded-full">{recipe.servings} Portionen</span>
            )}
            {recipe.source && recipe.source.label && <span className="px-2 py-1 bg-stone-100 rounded-full">{recipe.source.label}</span>}
            {recipe.source && recipe.source.url && <a href={recipe.source.url} target="_blank" rel="noopener noreferrer" className="px-2 py-1 bg-stone-100 rounded-full flex items-center gap-1">Quelle <ExternalLink size={10} /></a>}
          </div>

          {recipe.source?.url && (
            <a
              href={recipe.source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 text-amber-900 transition-all group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Globe size={18} className="text-amber-600 shrink-0" />
                <div className="min-w-0 text-left">
                  <div className="text-xs font-bold truncate">Original-Rezept im Web öffnen</div>
                  <div className="text-[11px] text-stone-500 font-mono truncate">{recipe.source.url}</div>
                </div>
              </div>
              <ExternalLink size={16} className="text-amber-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </a>
          )}

          {recipe.nutrition && (
            <div className="grid grid-cols-4 gap-2 text-center">
              {NUTRIENT_KEYS.map(k => (
                <div key={k} className="bg-stone-50 rounded-lg py-2">
                  <div className="text-sm font-semibold font-mono">{Math.round((recipe.nutrition[k] || 0) * multiplier)}</div>
                  <div className="text-xs text-stone-400">{NUTRIENT_LABELS[k]}</div>
                </div>
              ))}
            </div>
          )}

          {(!recipe.ingredients || recipe.ingredients.length === 0) && (!recipe.steps || recipe.steps.length === 0) && (
            <div className="p-4 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 text-center space-y-2.5">
              <BookOpen size={24} className="mx-auto text-stone-400" />
              <p className="text-xs text-stone-700 font-medium">
                Dieses Rezept ist als Web-Link hinterlegt. Die Zutaten und Zubereitungsschritte findest du direkt auf der Website.
              </p>
              {recipe.source?.url && (
                <a
                  href={recipe.source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold shadow hover:bg-amber-700 transition"
                >
                  <ExternalLink size={13} /> Original-Rezept aufrufen
                </a>
              )}
            </div>
          )}

          {recipe.ingredients && recipe.ingredients.length > 0 && (
            <div>
              <div className={labelCls + " mb-1"}>Zutaten</div>
              <ul className="text-sm text-stone-600 space-y-0.5">{recipe.ingredients.map((ing, i) => <li key={i}>• {formatIngredient(ing)}</li>)}</ul>
            </div>
          )}
          {recipe.steps && recipe.steps.length > 0 && (
            <div>
              <div className={labelCls + " mb-1"}>Zubereitung</div>
              <ol className="text-sm text-stone-600 space-y-1 list-decimal list-inside">{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
            </div>
          )}
          <button onClick={() => confirmDelete ? (deleteRecipe(recipe.id), onClose()) : setConfirmDelete(true)} className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium ${confirmDelete ? 'border-rose-600 bg-rose-50 text-rose-700' : 'border-rose-200 text-rose-600'}`}>
            <Trash2 size={16} /> {confirmDelete ? 'Wirklich löschen?' : 'Rezept löschen'}
          </button>
        </div>
      </div>
    </div>
  );
}

function RecipeGridItem({ recipe, onClick, onLongPress }) {
  const handlers = useLongPress(
    () => onLongPress(recipe),
    () => onClick(recipe)
  );
  return (
    <div 
      {...handlers} 
      className="bg-white rounded-xl border border-stone-200 overflow-hidden text-left cursor-pointer hover:border-stone-400 hover:bg-stone-50 transition-colors relative group"
    >
      {getRecipePreview(recipe) ? (
        <div className="relative w-full h-24">
          <img src={getRecipePreview(recipe)} className="w-full h-full object-cover" alt="" />
          {recipe.source?.url && (
            <span className="absolute top-1.5 right-1.5 bg-black/60 backdrop-blur-sm text-[10px] text-white px-1.5 py-0.5 rounded flex items-center gap-0.5 font-mono">
              <ExternalLink size={9} /> Link
            </span>
          )}
        </div>
      ) : (
        <div className="w-full h-24 bg-stone-100 flex items-center justify-center relative">
          <Utensils size={20} className="text-stone-300" />
          {recipe.source?.url && (
            <span className="absolute top-1.5 right-1.5 bg-amber-50 text-amber-700 border border-amber-200 text-[10px] px-1.5 py-0.5 rounded flex items-center gap-0.5 font-mono">
              <ExternalLink size={9} /> Link
            </span>
          )}
        </div>
      )}
      <div className="p-2.5">
        <div className="text-sm font-medium line-clamp-2 break-words leading-snug flex items-center gap-1">
          {recipe.title}
          {recipe.placeholder && <span className="text-amber-500">●</span>}
        </div>
        <div className="text-xs text-stone-400 font-mono">
          {recipe.nutrition ? `${recipe.nutrition.kcal} kcal` : (recipe.source?.url ? 'Web-Rezept' : 'keine Nährwerte')}
        </div>
      </div>
    </div>
  );
}

function ManageRecipeModal({ recipe, onClose }) {
  const { updateRecipe, deleteRecipe, showToast } = useApp();
  const [title, setTitle] = useState(recipe.title);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await updateRecipe(recipe.id, { title: title.trim() });
      showToast('Rezept umbenannt');
      onClose();
    } catch (err) {
      showToast('Fehler beim Umbenennen', 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteRecipe(recipe.id);
      showToast('Rezept gelöscht');
      onClose();
    } catch (err) {
      showToast('Fehler beim Löschen', 'error');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50 animate-fade-in" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-md p-4 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center pb-2 border-b border-stone-150">
          <span className="font-mono font-semibold uppercase tracking-wide text-sm">Rezept verwalten</span>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-700"><X size={20} /></button>
        </div>
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className={labelCls}>Name des Rezepts</label>
            <input 
              value={title} 
              onChange={e => setTitle(e.target.value)} 
              className={inputCls + " mt-1"} 
              required 
            />
          </div>
          <button type="submit" className={primaryBtnCls}>Speichern</button>
        </form>
        <div className="pt-2 border-t border-stone-100">
          {confirmDelete ? (
            <div className="flex gap-2">
              <button 
                type="button"
                onClick={handleDelete} 
                className="flex-1 py-2.5 rounded-lg bg-rose-600 text-white font-mono uppercase tracking-wide text-xs font-semibold hover:bg-rose-700 transition-colors"
              >
                Ja, endgültig löschen
              </button>
              <button 
                type="button"
                onClick={() => setConfirmDelete(false)} 
                className="flex-1 py-2.5 rounded-lg border border-stone-300 text-stone-700 text-sm font-medium hover:bg-stone-50 transition-colors"
              >
                Nein, Abbrechen
              </button>
            </div>
          ) : (
            <button 
              type="button"
              onClick={() => setConfirmDelete(true)} 
              className="w-full py-2.5 rounded-lg border border-rose-200 text-rose-600 text-xs font-mono uppercase tracking-wide font-semibold hover:bg-rose-50 transition-colors"
            >
              Rezept löschen
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function RecipesTab() {
  const { recipes, openAddRecipe } = useApp();
  const [query, setQuery] = useState('');
  const [onlyUnrated, setOnlyUnrated] = useState(false);
  const [sortMode, setSortMode] = useState('alpha-asc'); // 'alpha-asc', 'date-desc', 'rating-desc'
  const [selected, setSelected] = useState(null);
  const [manageRecipe, setManageRecipe] = useState(null);

  const filtered = recipes
    .filter(r => !r.doNotSaveInBook)
    .filter(r => r.title.toLowerCase().includes(query.toLowerCase()))
    .filter(r => !onlyUnrated || (!r.rating || r.rating === 0))
    .sort((a, b) => {
      if (sortMode === 'rating-desc') {
        const ratingA = typeof a.rating === 'number' ? a.rating : 0;
        const ratingB = typeof b.rating === 'number' ? b.rating : 0;
        if (ratingB !== ratingA) return ratingB - ratingA;
        return (a.title || '').localeCompare(b.title || '', 'de');
      } else if (sortMode === 'date-desc') {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeB !== timeA) return timeB - timeA;
        return (a.title || '').localeCompare(b.title || '', 'de');
      } else {
        return (a.title || '').localeCompare(b.title || '', 'de');
      }
    });

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rezepte durchsuchen" className={inputCls + " pl-9"} />
        </div>
        <select
          value={sortMode}
          onChange={e => setSortMode(e.target.value)}
          className="bg-white text-stone-700 border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-stone-900 cursor-pointer flex-shrink-0"
          title="Rezepte sortieren"
        >
          <option value="alpha-asc">A-Z Name</option>
          <option value="rating-desc">★ Bewertung</option>
          <option value="date-desc">🕒 Datum</option>
        </select>
        <button 
          onClick={() => setOnlyUnrated(!onlyUnrated)} 
          className={`px-3 rounded-lg border text-xs font-mono flex items-center gap-1.5 flex-shrink-0 transition-colors ${
            onlyUnrated 
              ? 'bg-amber-50 border-amber-400 text-amber-900 font-bold' 
              : 'bg-white border-stone-300 text-stone-600 hover:bg-stone-50'
          }`}
          title="Nur unbewertete Rezepte anzeigen"
        >
          <Star size={14} className={onlyUnrated ? 'fill-amber-500 text-amber-500' : 'text-stone-400'} />
          <span className="hidden sm:inline">Unbewertet</span>
        </button>
        <button onClick={() => openAddRecipe({})} className="px-4 rounded-lg bg-stone-900 text-white flex-shrink-0" title="Neues Rezept"><Plus size={18} /></button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {filtered.map(r => (
          <RecipeGridItem
            key={r.id}
            recipe={r}
            onClick={(recipe) => setSelected(recipe)}
            onLongPress={(recipe) => setManageRecipe(recipe)}
          />
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="text-center text-sm text-stone-400 py-10">
          {onlyUnrated ? 'Keine unbewerteten Rezepte gefunden.' : 'Noch keine Rezepte – tippe auf + um eines hinzuzufügen.'}
        </div>
      )}
      {selected && <RecipeDetailModal recipe={selected} onClose={() => setSelected(null)} />}
      {manageRecipe && <ManageRecipeModal recipe={manageRecipe} onClose={() => setManageRecipe(null)} />}
    </div>
  );
}

/* ---------------------------------- Bring! Shopping Database & Components ---------------------------------- */

function triggerShoppingThrottledNotification(actionText) {
  try {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const currentHourKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}`;
    const lastNotifiedHour = localStorage.getItem('tischplan_shopping_notified_hour');

    if (lastNotifiedHour === currentHourKey) {
      return; // Already notified in this hour
    }

    localStorage.setItem('tischplan_shopping_notified_hour', currentHourKey);

    if ('serviceWorker' in navigator && 'Notification' in window && Notification.permission === 'granted') {
      navigator.serviceWorker.ready.then(reg => {
        reg.showNotification('Einkaufsliste 🛒', {
          body: actionText || 'Artikel auf der Einkaufsliste geändert.',
          icon: '/icon.svg',
          badge: '/icon.svg',
          tag: 'tischplan-shopping-update',
          requireInteraction: false
        });
      }).catch(() => {});
    }
  } catch (e) {
    console.error('Notification error', e);
  }
}

/* ---------------------------------- Product Detail & Save Modal ---------------------------------- */
function ProductDetailModal({ item, product, onClose, onSaveDetail, onRemoveItem, onSaveToDatabase }) {
  const [detailsList, setDetailsList] = useState(() => getItemDetails(item));
  const [newDetailInput, setNewDetailInput] = useState('');
  const [editingIdx, setEditingIdx] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [showSaveDb, setShowSaveDb] = useState(false);
  const [customCat, setCustomCat] = useState(product ? product.category : 'Grundzutaten');
  const [customIcon, setCustomIcon] = useState(product ? product.icon : 'Package');
  const [customImage, setCustomImage] = useState(product?.image || item?.image || '');

  const presetOptions = useMemo(() => {
    const set = new Set(DEFAULT_PRESET_DETAILS);
    if (product && product.suggestedDetails) {
      product.suggestedDetails.forEach(d => set.add(d));
    }
    return Array.from(set);
  }, [product]);

  const handleAddTag = (text) => {
    const trimmed = (text || '').trim();
    if (!trimmed) return;
    const nextList = addDetailToItem(detailsList, trimmed);
    setDetailsList(nextList);
    setNewDetailInput('');
  };

  const handleRemoveTag = (index) => {
    const nextList = removeDetailFromItem(detailsList, index);
    setDetailsList(nextList);
  };

  const handleStartEdit = (idx, text) => {
    setEditingIdx(idx);
    setEditingText(text);
  };

  const handleFinishEdit = () => {
    if (editingIdx !== null) {
      const nextList = updateDetailInItem(detailsList, editingIdx, editingText);
      setDetailsList(nextList);
    }
    setEditingIdx(null);
    setEditingText('');
  };

  const handleSave = () => {
    const summary = formatDetailsSummary(detailsList);
    onSaveDetail(item.id, summary, detailsList, customImage);
    onClose();
  };

  const handleSaveDbSubmit = () => {
    if (onSaveToDatabase) {
      onSaveToDatabase(item, customCat, customIcon, customImage);
    }
    handleSave();
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[70] p-4 animate-fade-in" onClick={onClose}>
      <div className="bg-white text-stone-800 rounded-xl max-w-sm w-full p-5 shadow-xl space-y-4 border border-stone-200 animate-scale-up" onClick={e => e.stopPropagation()}>
        {/* Header with tile preview */}
        <div className="flex items-center gap-3 border-b border-stone-200 pb-3">
          <div className="w-12 h-12 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center flex-shrink-0 shadow-sm overflow-hidden">
            <ProductPictogram
              id={product?.id || item.productId || item.id}
              name={item.name}
              image={customImage || product?.image || item.image}
              icon={customIcon || product?.icon || item.icon}
              category={customCat || product?.category || item.category}
              className="w-7 h-7 text-rose-700 stroke-[2]"
            />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-base text-stone-900 truncate">{item.name}</h3>
            <p className="text-xs text-stone-400 font-mono uppercase tracking-wider">{product?.category || item.category || 'Produkt'}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100">
            <X size={20} />
          </button>
        </div>

        {/* Aktuelle Details (Tags / Chips) */}
        <div className="space-y-2">
          <label className="text-xs font-mono uppercase tracking-wide text-stone-400 block">Zugeordnete Angaben ({detailsList.length})</label>
          <div className="flex flex-wrap gap-1.5 min-h-[32px] p-2 bg-stone-50 rounded-lg border border-stone-200">
            {detailsList.length === 0 && (
              <span className="text-xs text-stone-400 italic">Noch keine Details hinterlegt</span>
            )}
            {detailsList.map((tagText, idx) => {
              const text = typeof tagText === 'string' ? tagText : (tagText?.text || '');
              const isOrigin = text.startsWith('aus ') || text.startsWith('vom ') || tagText?.type === 'origin';
              return (
                <span
                  key={idx}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border shadow-xs ${
                    isOrigin
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-white border-stone-300 text-stone-800'
                  }`}
                >
                  {editingIdx === idx ? (
                    <input
                      type="text"
                      value={editingText}
                      onChange={e => setEditingText(e.target.value)}
                      onBlur={handleFinishEdit}
                      onKeyDown={e => e.key === 'Enter' && handleFinishEdit()}
                      className="w-20 px-1 py-0.5 text-xs bg-white border border-stone-400 rounded outline-none"
                      autoFocus
                    />
                  ) : (
                    <span
                      onClick={() => handleStartEdit(idx, text)}
                      className="cursor-pointer hover:underline"
                      title="Klicken zum Bearbeiten"
                    >
                      {text}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(idx)}
                    className="text-stone-400 hover:text-rose-600 transition-colors"
                    title="Detail entfernen"
                  >
                    <X size={12} />
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        {/* Detail Input */}
        <div>
          <label className="text-xs font-mono uppercase tracking-wide text-stone-400 mb-1 block">Weiteres Detail hinzufügen</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={newDetailInput}
              onChange={e => setNewDetailInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddTag(newDetailInput)}
              placeholder="z. B. 1kg, Gala, bio, Freitag..."
              className="flex-1 px-3 py-1.5 rounded-lg bg-stone-50 border border-stone-300 text-stone-900 text-sm focus:outline-none focus:ring-1 focus:ring-stone-900"
            />
            <button
              type="button"
              onClick={() => handleAddTag(newDetailInput)}
              disabled={!newDetailInput.trim()}
              className="px-3 py-1.5 rounded-lg bg-stone-900 text-white font-mono uppercase text-xs font-semibold disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>

        {/* Vorgefertigte Details */}
        <div>
          <label className="text-xs font-mono uppercase tracking-wide text-stone-400 mb-1.5 block">Vorschläge & Mengen antippen</label>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
            {presetOptions.map((opt, i) => {
              const isSelected = detailsList.some(d => {
                const t = typeof d === 'string' ? d : (d?.text || '');
                return t.toLowerCase() === opt.toLowerCase();
              });
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    if (isSelected) {
                      const foundIdx = detailsList.findIndex(d => {
                        const t = typeof d === 'string' ? d : (d?.text || '');
                        return t.toLowerCase() === opt.toLowerCase();
                      });
                      if (foundIdx >= 0) handleRemoveTag(foundIdx);
                    } else {
                      handleAddTag(opt);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    isSelected
                      ? 'bg-stone-900 text-white font-bold shadow-xs'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {isSelected ? `✓ ${opt}` : `+ ${opt}`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom DB save option */}
        {!product && !showSaveDb && (
          <button
            type="button"
            onClick={() => setShowSaveDb(true)}
            className="w-full py-2 rounded-lg border border-dashed border-stone-300 text-xs font-mono uppercase tracking-wide text-rose-700 hover:bg-stone-50 flex items-center justify-center gap-1.5"
          >
            <PlusCircle size={14} /> In Produktdatenbank speichern
          </button>
        )}

        {showSaveDb && (
          <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 space-y-3">
            <div className="text-xs font-semibold text-rose-800 font-mono uppercase tracking-wide">In Datenbank speichern</div>
            <div>
              <label className="text-[10px] font-mono text-stone-400 uppercase block mb-1">Kategorie</label>
              <select
                value={customCat}
                onChange={e => setCustomCat(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-stone-800 text-xs"
              >
                {SHOPPING_CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-mono text-stone-400 uppercase block mb-1">Piktogramm</label>
              <div className="flex gap-2 flex-wrap">
                {['Apple', 'Carrot', 'Fish', 'Milk', 'Egg', 'Wheat', 'Wine', 'Flame', 'Package', 'Droplets', 'Heart', 'Shield'].map(ic => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setCustomIcon(ic)}
                    className={`p-1.5 rounded-lg border ${customIcon === ic ? 'border-rose-500 bg-rose-50 text-rose-800' : 'border-stone-200 bg-white text-stone-500'}`}
                  >
                    <ProductPictogram icon={ic} category={customCat} className="w-5 h-5 text-current" />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-[10px] font-mono text-stone-400 uppercase block mb-1">1:1 Piktogramm (SVG / Bild)</label>
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  placeholder="URL oder /icons/products/name.svg"
                  value={customImage}
                  onChange={e => setCustomImage(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-stone-800 text-xs font-mono"
                />
                <label className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 text-xs font-mono cursor-pointer flex items-center gap-1 flex-shrink-0">
                  <Upload size={13} /> Datei
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = ev => setCustomImage(ev.target?.result || '');
                        reader.readAsDataURL(file);
                      }
                    }}
                  />
                </label>
                {customImage && (
                  <button
                    type="button"
                    onClick={() => setCustomImage('')}
                    className="p-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded border border-rose-200"
                    title="Piktogramm zurücksetzen"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <p className="text-[10px] text-stone-400 mt-1">
                Leer lassen für automatischen Bring!-Kreidebuchstaben oder Piktogramm aus der Datenbank.
              </p>
            </div>
          </div>
        )}

        {/* Buttons */}
        <div className="space-y-2 pt-2">
          <button
            onClick={showSaveDb ? handleSaveDbSubmit : handleSave}
            className="w-full py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 active:scale-[0.99] text-white font-mono uppercase text-xs font-bold shadow transition-all"
          >
            Details speichern
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => { onRemoveItem(item.id); onClose(); }}
              className="flex-1 py-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 text-xs font-mono uppercase font-semibold flex items-center justify-center gap-1"
            >
              <Trash2 size={13} /> Löschen
            </button>
            <button
              onClick={onClose}
              className="flex-1 py-2 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-mono uppercase font-semibold"
            >
              Abbrechen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Week Ingredient Resolution Modal ---------------------------------- */
function WeekIngredientResolutionModal({ pendingChoices, allProducts, onConfirm, onCancel }) {
  const [choices, setChoices] = useState(() => {
    return pendingChoices.map((pc, idx) => {
      const fallbackName = pc.suggestedProduct ? pc.suggestedProduct.name : (pc.suggestedName || pc.rawName || pc.ingredientRaw || '');
      return {
        idx,
        mode: 'suggested', // 'suggested' or 'custom'
        customName: fallbackName,
      };
    });
  });

  const handleToggleMode = (idx, mode) => {
    setChoices(prev => prev.map(c => c.idx === idx ? { ...c, mode } : c));
  };

  const handleCustomChange = (idx, customName) => {
    setChoices(prev => prev.map(c => c.idx === idx ? { ...c, customName } : c));
  };

  const handleSubmit = () => {
    const resolvedResults = pendingChoices.map((pc, idx) => {
      const choice = choices.find(c => c.idx === idx);
      const useSuggested = !choice || choice.mode === 'suggested';
      const defaultName = pc.suggestedProduct?.name || pc.suggestedName || pc.rawName || pc.ingredientRaw;
      const productName = useSuggested ? defaultName : (choice.customName.trim() || defaultName);
      const isNew = useSuggested ? pc.isNewProduct : !allProducts.some(p => p.name.toLowerCase() === productName.toLowerCase());
      return {
        ...pc,
        finalProductName: productName,
        isNewProduct: isNew,
      };
    });
    onConfirm(resolvedResults);
  };

  return (
    <div className="fixed inset-0 bg-black/45 flex items-end sm:items-center justify-center z-[75] p-3 animate-fade-in" onClick={onCancel}>
      <div className="bg-white text-stone-800 rounded-t-2xl sm:rounded-xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl border border-stone-200" onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-stone-200 flex items-center justify-between">
          <div>
            <span className="font-mono font-bold uppercase text-xs tracking-wider text-amber-700 flex items-center gap-1.5">
              <HelpCircle size={15} /> Zutaten-Abgleich
            </span>
            <p className="text-xs text-stone-500 mt-0.5">Folgende Zutaten konnten nicht eindeutig zugeordnet werden:</p>
          </div>
          <button onClick={onCancel} className="text-stone-400 hover:text-stone-700 p-1"><X size={18} /></button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 flex-1 min-h-0">
          {pendingChoices.map((pc, idx) => {
            const currentChoice = choices.find(c => c.idx === idx);
            const isSuggested = !currentChoice || currentChoice.mode === 'suggested';
            const displayName = pc.rawName || pc.ingredientRaw || pc.suggestedName || 'Zutat';
            const detailStr = (pc.amount != null || pc.unit) ? `${pc.amount != null ? pc.amount : ''} ${pc.unit || ''}`.trim() : '';
            const suggestedDisplayName = pc.suggestedProduct?.name || pc.suggestedName || displayName;
            const sourcesList = pc.sources || (pc.recipeTitle ? [pc.recipeTitle] : []);

            return (
              <div key={idx} className="p-3 bg-stone-50 rounded-xl border border-stone-200 space-y-2.5">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm font-semibold text-stone-900">
                      {displayName} {detailStr ? <span className="font-normal text-stone-500 text-xs">({detailStr})</span> : null}
                    </div>
                    {sourcesList.length > 0 && (
                      <div className="text-[11px] text-stone-400 font-mono">
                        Aus: {sourcesList.join(', ')}
                      </div>
                    )}
                  </div>
                  {pc.isNewProduct && (
                    <span className="text-[10px] font-mono uppercase bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold">
                      Neues Produkt
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                    <input
                      type="radio"
                      name={`choice_${idx}`}
                      checked={isSuggested}
                      onChange={() => handleToggleMode(idx, 'suggested')}
                      className="text-stone-900 focus:ring-stone-900"
                    />
                    <span>
                      Wie vorgeschlagen: <strong>{suggestedDisplayName}</strong>
                    </span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                    <input
                      type="radio"
                      name={`choice_${idx}`}
                      checked={!isSuggested}
                      onChange={() => handleToggleMode(idx, 'custom')}
                      className="text-stone-900 focus:ring-stone-900"
                    />
                    <span>Selbst eingeben / zuordnen:</span>
                  </label>

                  {!isSuggested && (
                    <div className="pl-6 pt-1">
                      <input
                        type="text"
                        value={currentChoice?.customName || ''}
                        onChange={e => handleCustomChange(idx, e.target.value)}
                        placeholder="Produktname..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-stone-200 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2 rounded-lg border border-stone-300 text-stone-700 text-xs font-mono uppercase font-semibold hover:bg-stone-50"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-2 py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-mono uppercase font-bold shadow"
          >
            Auswahl übernehmen &amp; hinzufügen
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Rewind Modal (Jahresrückblick) ---------------------------------- */
function RewindModal({ report, year, profileName, onClose }) {
  if (!report) return null;
  const {
    topShoppingProducts = [],
    topCookedRecipes = [],
    monthBreakdown = [],
    topCatalogWords = [],
    totalEvents = 0,
    isPreview,
  } = report;

  const activeMonths = monthBreakdown
    .filter(m => m.count > 0)
    .sort((a, b) => b.count - a.count);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-[80] p-3 animate-fade-in" onClick={onClose}>
      <div className="bg-stone-950 text-stone-100 rounded-t-2xl sm:rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col shadow-2xl border border-stone-800 select-none" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="p-5 border-b border-stone-800 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white tracking-tight">Tischplan Rewind {year}</h2>
              {isPreview && (
                <span className="text-[10px] font-mono uppercase tracking-widest bg-amber-500/20 text-amber-400 border border-amber-500/40 px-2 py-0.5 rounded-full font-bold">
                  Vorschau
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400 mt-1">
              Dein kulinarisches Jahr auf einen Blick 🥞
            </p>
          </div>
          <button onClick={onClose} className="text-stone-400 hover:text-white p-1 rounded-lg">
            <X size={20} />
          </button>
        </div>

        {/* Info banner */}
        <div className="px-5 py-2.5 bg-stone-900/80 border-b border-stone-800/80 text-[11px] font-mono text-stone-400 flex items-center justify-between">
          <span>Auswertung bis {new Date().toLocaleDateString('de-DE')}</span>
          <span>{totalEvents} Ereignisse erfasst</span>
        </div>

        {/* Scrollable Story Cards */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 min-h-0">
          {/* Card 1: Meistgekochte Rezepte */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-stone-900 to-stone-900/60 border border-stone-800 space-y-3">
            <div className="flex items-center gap-2 text-amber-400 font-mono text-xs uppercase tracking-wider font-semibold">
              <Utensils size={14} /> Meistgekochte Rezepte
            </div>
            {topCookedRecipes.length > 0 ? (
              <div className="space-y-2">
                {topCookedRecipes.map((r, i) => (
                  <div key={i} className="flex items-center justify-between text-sm py-1 border-b border-stone-800/50 last:border-0">
                    <span className="truncate pr-2 font-medium text-stone-200">
                      <span className="text-amber-500 font-mono mr-2 font-bold">{i + 1}.</span> {r.title}
                    </span>
                    <span className="font-mono text-xs bg-amber-500/10 text-amber-300 px-2 py-0.5 rounded-full flex-shrink-0">
                      {r.count}x gekocht
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone-400 italic py-2">
                Noch keine Rezepte als gekocht bestätigt. Starte dein erstes Kochabenteuer!
              </p>
            )}
          </div>

          {/* Card 2: Top Einkaufsprodukte */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-stone-900 to-stone-900/60 border border-stone-800 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs uppercase tracking-wider font-semibold">
              <ShoppingCart size={14} /> Häufigste Einkaufsprodukte
            </div>
            {topShoppingProducts.length > 0 ? (
              <div className="space-y-2">
                {topShoppingProducts.map((p, i) => (
                  <div key={i} className="flex items-center justify-between text-sm py-1 border-b border-stone-800/50 last:border-0">
                    <span className="truncate pr-2 font-medium text-stone-200">
                      <span className="text-emerald-500 font-mono mr-2 font-bold">{i + 1}.</span> {p.name}
                    </span>
                    <span className="font-mono text-[11px] text-stone-400 flex items-center gap-1.5">
                      <span className="text-emerald-300 font-bold">{p.total ?? p.count}x</span>
                      <span className="text-[10px] text-stone-500">({p.manual ?? 0} man. / {p.auto ?? 0} auto)</span>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone-400 italic py-2">
                Bisher keine Einkaufslisten-Ereignisse verzeichnet.
              </p>
            )}
          </div>

          {/* Card 3: Aktivste Monate */}
          {activeMonths.length > 0 && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-stone-900 to-stone-900/60 border border-stone-800 space-y-3">
              <div className="flex items-center gap-2 text-indigo-400 font-mono text-xs uppercase tracking-wider font-semibold">
                <Calendar size={14} /> Koch-Aktivität nach Monat
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {activeMonths.slice(0, 4).map(m => (
                  <div key={m.name} className="p-2 bg-stone-950/60 rounded-lg border border-stone-800 flex justify-between items-center">
                    <span className="font-medium text-stone-300">{m.name}</span>
                    <span className="font-mono font-bold text-indigo-300">{m.count}x</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Card 4: Häufige Rezept-Titelwörter */}
          {topCatalogWords.length > 0 && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-stone-900 to-stone-900/60 border border-stone-800 space-y-3">
              <div className="flex items-center gap-2 text-rose-400 font-mono text-xs uppercase tracking-wider font-semibold">
                <Tag size={14} /> Beliebte Themen im Rezeptbestand
              </div>
              <div className="flex flex-wrap gap-1.5">
                {topCatalogWords.map(tw => (
                  <span key={tw.word} className="px-2.5 py-1 rounded-full text-xs font-mono bg-rose-500/10 border border-rose-500/20 text-rose-300">
                    #{tw.word} <span className="opacity-60 text-[10px]">({tw.count})</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Profil-Hinweis */}
          <div className="text-center text-xs text-stone-500 font-mono pt-2">
            Zusammenfassung für {profileName || 'deinen Haushalt'} · Tischplan
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-stone-800 flex justify-end">
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-white text-stone-950 font-mono uppercase text-xs font-bold transition-colors"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Weekly Import Confirmation Modal ---------------------------------- */
function WeeklyConfirmModal({ onConfirm, onClose }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[70] p-4 animate-fade-in">
      <div className="bg-white text-stone-800 rounded-xl max-w-sm w-full p-5 shadow-xl space-y-4 border border-stone-200 animate-scale-up">
        <div className="flex items-center gap-3 text-amber-600">
          <AlertTriangle size={24} />
          <h3 className="font-bold text-base text-stone-900">Wochenzutaten bereits hinzugefügt</h3>
        </div>
        <p className="text-xs text-stone-600 leading-relaxed">
          Die Zutaten der nächsten 7 Tage wurden für diese Woche bereits auf die Einkaufsliste gesetzt. Möchtest du die Zutaten wirklich erneut hinzufügen?
        </p>
        <div className="flex gap-2 pt-2">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-lg border border-stone-300 text-stone-700 text-xs font-mono uppercase font-semibold hover:bg-stone-50"
          >
            Abbrechen
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-mono uppercase font-bold shadow"
          >
            Erneut hinzufügen
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Bring! Tile Component (Corporate Design) ---------------------------------- */
function ShoppingTile({ item, product, isActive, onShortClick, onLongPress }) {
  const handlers = useLongPress(
    () => onLongPress(item),
    () => onShortClick(item),
    450
  );

  const detailRef = useRef(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  const previewInfo = useMemo(() => getDetailsPreviewInfo(item), [item]);
  const detailText = previewInfo.summary;

  useEffect(() => {
    const checkOverflow = () => {
      const el = detailRef.current;
      if (el) {
        setIsOverflowing(el.scrollWidth > el.clientWidth + 1);
      } else {
        setIsOverflowing(false);
      }
    };
    checkOverflow();
    window.addEventListener('resize', checkOverflow);
    return () => window.removeEventListener('resize', checkOverflow);
  }, [detailText, previewInfo.count]);

  const iconName = product?.icon || item.icon;
  const categoryName = product?.category || item.category;
  const imageSrc = product?.image || item.image;
  const productId = product?.id || item.productId || item.id;

  const showMoreIndicator = isOverflowing || previewInfo.extraCount > 0;

  return (
    <div
      {...handlers}
      className={`rounded-xl p-2.5 min-h-[100px] flex flex-col items-center justify-between cursor-pointer select-none transition-all duration-200 relative shadow-sm group ${
        isActive
          ? 'bg-rose-50 hover:bg-rose-100/80 active:scale-95 text-rose-950 border border-rose-200'
          : 'bg-stone-50 hover:bg-stone-100 active:scale-95 text-stone-800 border border-stone-200'
      }`}
    >
      {/* Top right edit indicator */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onLongPress(item); }}
        className="absolute top-1.5 right-1.5 p-1 rounded-full text-stone-400 hover:text-stone-800 hover:bg-stone-200/50 transition-all opacity-80 sm:opacity-0 group-hover:opacity-100"
        title="Details bearbeiten"
      >
        <MoreVertical size={14} />
      </button>

      {/* Pictogram */}
      <div className="my-auto pt-1 flex items-center justify-center">
        <ProductPictogram
          id={productId}
          name={item.name}
          image={imageSrc}
          icon={iconName}
          category={categoryName}
          className={`w-8 h-8 stroke-[1.75] ${isActive ? 'text-rose-600' : 'text-stone-600'}`}
        />
      </div>

      {/* Product Name & Detail */}
      <div className="w-full text-center space-y-0.5 mt-1">
        <div className={`text-xs sm:text-sm font-bold leading-tight truncate px-1 ${isActive ? 'text-rose-950' : 'text-stone-800'}`}>
          {item.name}
        </div>
        {detailText ? (
          <div
            onClick={(e) => {
              if (showMoreIndicator) {
                e.stopPropagation();
                onLongPress(item);
              }
            }}
            title={showMoreIndicator ? `${detailText} (Tippen für alle Details)` : detailText}
            className={`inline-flex items-center justify-center gap-1 max-w-full px-1.5 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold ${
              isActive ? 'bg-rose-200/80 text-rose-900' : 'bg-stone-200/70 text-stone-600'
            }`}
          >
            <span ref={detailRef} className="truncate min-w-0">
              {detailText}
            </span>
            {showMoreIndicator && (
              <span
                className={`flex-shrink-0 inline-flex items-center px-1 py-0.2 rounded-full text-[9px] font-mono font-bold leading-tight ${
                  isActive
                    ? 'bg-rose-700 text-white shadow-2xs'
                    : 'bg-stone-600 text-white shadow-2xs'
                }`}
              >
                {previewInfo.extraCount > 0 ? `+${previewInfo.extraCount}` : '···'}
              </span>
            )}
          </div>
        ) : (
          <div className="h-4"></div>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------- Main Bring! Shopping Tab (Corporate Design) ---------------------------------- */
function ShoppingTab() {
  const { recipes, showToast } = useApp();
  const [items, setItems] = useState([]);
  const [customDb, setCustomDb] = useState([]);
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState('logical'); // 'alphabetical', 'date', 'logical'
  const [detailModalItem, setDetailModalItem] = useState(null);
  const [showWeeklyConfirm, setShowWeeklyConfirm] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState({});
  const [resolutionData, setResolutionData] = useState(null);

  const [extraRindDetailsState, setExtraRindDetailsState] = useState([]);

  // Load state from localStorage on mount & check daily CSV auto-sync
  useEffect(() => {
    (async () => {
      const storedItems = await storageGet('shopping_items_v2', true, []);
      let storedCustom = await storageGet('shopping_custom_db', true, []);

      // Ensure every item has a unique ID, filter deleted products and migrate legacy product names
      const seenIds = new Set();
      const sanitizedItems = (storedItems || [])
        .filter(i => {
          const n = (i.name || '').trim();
          return n !== 'Coca-Cola Zero Sugar' && n !== 'Coca Cola Zero Sugar' && n !== 'Coca-Cola Zero';
        })
        .map(i => {
          let item = { ...i };
          if (!item.id || seenIds.has(item.id)) {
            item.id = uid();
          }
          seenIds.add(item.id);

          if (item.name === 'TK-Dönerfleisch / Gyros') {
            item.name = 'Dönerfleisch / Gyros / Kebap';
          } else if (item.name === 'TK-Pizza Salami' || item.name === 'TK-Pizza-Salami') {
            item.name = 'TK-Pizza';
            if (!item.detail) item.detail = 'Salami';
          } else if (item.name === 'TK-Asia-Pfannengemüse') {
            item.name = 'TK-Gemüsemix';
            if (!item.detail) item.detail = 'Asia';
          } else if (item.name === 'TK-Frühlingsrollen') {
            item.name = 'Frühlingsrollen';
          } else if (item.name === 'Hackfleisch (gemischt)' || item.name === 'Hackfleisch gemischt') {
            item.name = 'Hackfleisch';
            if (!item.detail) item.detail = 'Gemischt';
          } else if (item.name === 'Rinderhackfleisch') {
            item.name = 'Rindfleisch';
            if (!item.detail) item.detail = 'Rinderhackfleisch';
          }
          return item;
        });

      // Filter out removed products from custom DB, merge duplicate Rindfleisch details
      const extraRind = [];
      const sanitizedCustom = (storedCustom || [])
        .filter(p => {
          const n = (p.name || '').trim();
          if (n === 'Coca-Cola Zero Sugar' || n === 'Coca Cola Zero Sugar' || n === 'Coca-Cola Zero') return false;
          if (n === 'TK-Pizza Salami' || n === 'TK-Pizza-Salami' || n === 'TK-Asia-Pfannengemüse') return false;
          if (n.toLowerCase() === 'rindfleisch' || n === 'Rinderhackfleisch') {
            if (p.suggestedDetails && Array.isArray(p.suggestedDetails)) {
              extraRind.push(...p.suggestedDetails);
            }
            return false; // Remove duplicate Rindfleisch from custom DB, built-in has it!
          }
          return true;
        })
        .map(p => {
          if (p.name === 'TK-Dönerfleisch / Gyros') return { ...p, name: 'Dönerfleisch / Gyros / Kebap' };
          if (p.name === 'TK-Frühlingsrollen') return { ...p, name: 'Frühlingsrollen' };
          if (p.name === 'Hackfleisch (gemischt)' || p.name === 'Hackfleisch gemischt') return { ...p, name: 'Hackfleisch' };
          return p;
        });

      if (extraRind.length > 0) {
        setExtraRindDetailsState(extraRind);
      }
      setItems(sanitizedItems);
      setCustomDb(sanitizedCustom);
    })();
  }, []);

  // Sync items to localStorage
  const updateShoppingItems = async (newItems, actionText = null) => {
    setItems(newItems);
    await storageSet('shopping_items_v2', newItems, true);
    if (actionText) {
      triggerShoppingThrottledNotification(actionText);
    }
  };

  // Combine built-in DB and custom DB, deduplicating by lowercase name and merging details
  const allProducts = useMemo(() => {
    const map = new Map();
    BUILTIN_PRODUCTS.forEach(p => {
      const copy = { ...p, suggestedDetails: [...(p.suggestedDetails || [])] };
      if (copy.id === 'rindfleisch' && extraRindDetailsState.length > 0) {
        copy.suggestedDetails = Array.from(new Set([...copy.suggestedDetails, ...extraRindDetailsState]));
      }
      map.set(copy.name.toLowerCase().trim(), copy);
    });
    customDb.forEach(p => {
      const key = (p.name || '').toLowerCase().trim();
      if (!key) return;
      if (map.has(key)) {
        const existing = map.get(key);
        if (p.suggestedDetails && p.suggestedDetails.length > 0) {
          existing.suggestedDetails = Array.from(new Set([...(existing.suggestedDetails || []), ...p.suggestedDetails]));
        }
      } else {
        map.set(key, { ...p });
      }
    });
    return Array.from(map.values());
  }, [customDb, extraRindDetailsState]);

  // Current month for seasonal filtering (1 - 12)
  const currentMonth = useMemo(() => new Date().getMonth() + 1, []);

  // Search Autocomplete Suggestions
  const suggestions = useMemo(() => {
    const raw = search.trim();
    if (!raw) return [];
    const qLower = raw.toLowerCase();
    const qNorm = normalizeGerman(raw);
    return allProducts.filter(p => {
      const pLower = p.name.toLowerCase();
      const pNorm = normalizeGerman(p.name);
      return pLower.includes(qLower) || pNorm.includes(qNorm);
    }).slice(0, 8);
  }, [search, allProducts]);

  // Add / Activate product from search or catalog
  const handleActivateProduct = (productOrName) => {
    const isObject = typeof productOrName === 'object' && productOrName !== null;
    const name = isObject ? productOrName.name : productOrName.trim();
    if (!name) return;

    const normName = normalizeGerman(name);
    const matchedProd = isObject 
      ? productOrName 
      : (allProducts.find(p => p.name.toLowerCase() === name.toLowerCase()) || allProducts.find(p => normalizeGerman(p.name) === normName));

    const newItem = {
      id: uid(),
      productId: matchedProd ? matchedProd.id : null,
      name: matchedProd ? matchedProd.name : name,
      category: matchedProd ? matchedProd.category : 'Grundzutaten',
      icon: matchedProd ? matchedProd.icon : 'Package',
      detail: '',
      addedAt: Date.now(),
      completed: false,
      lastUsedAt: Date.now(),
    };

    let next = [newItem, ...items];

    updateShoppingItems(next, `${name} zur Einkaufsliste hinzugefügt.`);
    setSearch('');
    showToast(`${name} auf die Liste gesetzt`);

    try {
      recordStatEvent(EVENT_TYPES.SHOPPING_ADD, { productName: name, source: 'manual' });
    } catch (e) {
      console.error(e);
    }
  };

  // Short Click on Tile: Toggle active (Rot) vs inactive (Teal in Zuletzt verwendet)
  const handleShortClickTile = (item) => {
    const isNowCompleted = !item.completed;
    const next = items.map(i => i.id === item.id ? {
      ...i,
      completed: isNowCompleted,
      lastUsedAt: Date.now(),
    } : i);

    const text = isNowCompleted ? `${item.name} abgehakt.` : `${item.name} wieder auf die Einkaufsliste gesetzt.`;
    updateShoppingItems(next, text);

    if (!isNowCompleted) {
      try {
        recordStatEvent(EVENT_TYPES.SHOPPING_ADD, { productName: item.name, source: 'manual' });
      } catch (e) {
        console.error(e);
      }
    }
  };

  // Update Item Details
  const handleSaveDetail = (itemId, newDetail, newDetailsArray = null, customImage = undefined) => {
    const next = items.map(i => {
      if (i.id !== itemId) return i;
      const updated = { ...i };
      if (customImage !== undefined) {
        updated.image = customImage;
      }
      if (Array.isArray(newDetailsArray)) {
        updated.details = newDetailsArray;
        updated.detail = formatDetailsSummary(newDetailsArray);
      } else {
        updated.detail = newDetail;
        updated.details = getItemDetails({ ...i, detail: newDetail });
      }
      return updated;
    });
    updateShoppingItems(next);
    showToast('Details aktualisiert');
  };

  // Remove Item from list completely
  const handleRemoveItem = (itemId) => {
    const next = items.filter(i => i.id !== itemId);
    updateShoppingItems(next, 'Artikel von der Einkaufsliste entfernt.');
    showToast('Artikel entfernt');
  };

  // Save custom product to permanent DB
  const handleSaveToDatabase = async (item, category, icon, image = null) => {
    const customId = item.productId || ('custom_' + uid());
    const newProd = {
      id: customId,
      name: item.name,
      category,
      icon,
      image,
      suggestedDetails: DEFAULT_PRESET_DETAILS,
    };

    const nextCustom = [...customDb.filter(c => c.id !== customId), newProd];
    setCustomDb(nextCustom);
    await storageSet('shopping_custom_db', nextCustom, true);

    const nextItems = items.map(i => i.id === item.id ? {
      ...i,
      productId: customId,
      category,
      icon,
      image,
    } : i);
    await updateShoppingItems(nextItems);
    showToast(`${item.name} in Produktdatenbank gespeichert!`);
  };

  // Sort Active Items
  const activeItems = useMemo(() => {
    const list = items.filter(i => !i.completed);
    if (sortMode === 'alphabetical') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    } else if (sortMode === 'date') {
      return [...list].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    } else {
      // Supermarkt Logisch
      return [...list].sort((a, b) => {
        const catA = a.category || 'Grundzutaten';
        const catB = b.category || 'Grundzutaten';
        const idxA = SUPERMARKET_ORDER.indexOf(catA) >= 0 ? SUPERMARKET_ORDER.indexOf(catA) : 99;
        const idxB = SUPERMARKET_ORDER.indexOf(catB) >= 0 ? SUPERMARKET_ORDER.indexOf(catB) : 99;
        if (idxA !== idxB) return idxA - idxB;
        return a.name.localeCompare(b.name, 'de');
      });
    }
  }, [items, sortMode]);

  // Inactive / Recent items ("Zuletzt verwendet")
  const recentItems = useMemo(() => {
    return items.filter(i => i.completed).sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  }, [items]);

  // Catalog Products grouped by Category (all products remain visible)
  const categoryCatalogMap = useMemo(() => {
    const map = {};
    SHOPPING_CATEGORIES.forEach(c => map[c] = []);

    allProducts.forEach(p => {
      // Add to main category
      if (map[p.category]) map[p.category].push(p);

      // Add to Saisonales if seasonal for current month
      if (p.seasonalMonths && p.seasonalMonths.includes(currentMonth)) {
        if (map['Saisonales']) map['Saisonales'].push(p);
      }
    });

    return map;
  }, [allProducts, currentMonth]);

  // Category list sorted alphabetically (with Saisonales first, then alphabetical)
  const sortedCatalogCategories = useMemo(() => {
    const cats = SHOPPING_CATEGORIES.filter(c => c !== 'Saisonales').sort((a, b) => a.localeCompare(b, 'de'));
    return ['Saisonales', ...cats];
  }, []);

  // Apply resolved items to shopping state
  const applyWeeklyResolvedItems = async (resolvedList, dateObj = new Date()) => {
    let nextItems = [...items];
    let addedCount = 0;

    for (const newItem of resolvedList) {
      const existingIdx = nextItems.findIndex(i => (i.productId && i.productId === newItem.productId) || i.name.toLowerCase() === newItem.name.toLowerCase());
      const newTags = Array.isArray(newItem.details) ? newItem.details : getItemDetails(newItem);

      if (existingIdx >= 0) {
        const existing = nextItems[existingIdx];
        let mergedDetails = getItemDetails(existing);
        newTags.forEach(t => {
          const text = typeof t === 'string' ? t : (t?.text || '');
          if (text) {
            mergedDetails = addDetailToItem(mergedDetails, text);
          }
        });
        nextItems[existingIdx] = {
          ...existing,
          completed: false,
          details: mergedDetails,
          detail: formatDetailsSummary(mergedDetails),
          addedAt: Date.now(),
        };
      } else {
        nextItems.unshift({
          ...newItem,
          details: newTags,
          detail: formatDetailsSummary(newTags),
          addedAt: Date.now(),
          completed: false,
          lastUsedAt: Date.now(),
        });
      }

      try {
        await recordStatEvent(EVENT_TYPES.SHOPPING_ADD, { productName: newItem.name, source: 'auto' });
      } catch (e) {
        console.error(e);
      }

      addedCount++;
    }

    const currentWeekKey = getISOWeekKey(dateObj);
    const importedWeeks = await storageGet('shopping_imported_weeks', true, []);
    if (!importedWeeks.includes(currentWeekKey)) {
      await storageSet('shopping_imported_weeks', [...importedWeeks, currentWeekKey], true);
    }

    await updateShoppingItems(nextItems, `Zutaten der kommenden Woche hinzugefügt (${addedCount} Artikel).`);
    showToast(`${addedCount} Zutaten der Woche zur Liste hinzugefügt!`);
  };

  const handleResolutionConfirm = async (resolvedDecisions) => {
    if (!resolutionData) return;
    const { resolvedItems, today } = resolutionData;
    const additionalItems = resolvedDecisions.map(rd => {
      const matched = allProducts.find(p => p.name.toLowerCase() === rd.finalProductName.toLowerCase());
      const prodId = matched ? matched.id : (rd.isNewProduct ? uid() : rd.finalProductName.toLowerCase());
      const category = matched ? matched.category : 'Grundzutaten';
      const icon = matched ? matched.icon : 'Package';

      let amountStr = '';
      if (rd.amount != null && rd.amount > 0) {
        amountStr = `${Math.round(rd.amount * 10) / 10} ${rd.unit || ''}`.trim();
      }

      let tags = [{ id: uid(), text: 'Automatisch hinzugefügt', type: 'origin', origin: 'week_plan' }];
      if (amountStr) tags.push({ id: uid(), text: amountStr, type: 'amount' });
      if (rd.sources && rd.sources.length > 0) {
        rd.sources.forEach(src => tags.push({ id: uid(), text: src, type: 'source' }));
      }

      return {
        id: uid(),
        productId: prodId,
        name: rd.finalProductName,
        category,
        icon,
        details: tags,
        detail: formatDetailsSummary(tags),
      };
    });

    const fullList = [...resolvedItems, ...additionalItems];
    setResolutionData(null);
    await applyWeeklyResolvedItems(fullList, today);
  };

  // Weekly Import Handler
  const executeWeeklyImport = async () => {
    const today = new Date();
    const usage = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today); d.setDate(d.getDate() + i);
      const plan = await storageGet(`mealplan:${dateKey(d)}`, true, null);
      if (!plan) continue;
      for (const mt of MEAL_KEYS) for (const co of COURSE_KEYS) {
        const slot = plan[mt] && plan[mt][co];
        if (slot) {
          const recipe = recipes.find(r => r.id === slot.recipeId);
          if (recipe) usage.push({ recipe, multiplier: slot.multiplier });
        }
      }
    }

    if (usage.length === 0) {
      showToast('Keine Rezepte in den nächsten 7 Tagen geplant.');
      return;
    }

    const { resolvedItems, pendingChoices } = analyzeWeekIngredients(usage, allProducts);

    if (pendingChoices.length > 0) {
      setResolutionData({ resolvedItems, pendingChoices, today });
      return;
    }

    await applyWeeklyResolvedItems(resolvedItems, today);
  };

  const handleWeeklyImportClick = async () => {
    const today = new Date();
    const currentWeekKey = getISOWeekKey(today);
    const importedWeeks = await storageGet('shopping_imported_weeks', true, []);

    if (importedWeeks.includes(currentWeekKey)) {
      setShowWeeklyConfirm(true);
    } else {
      executeWeeklyImport();
    }
  };

  const toggleCategoryCollapse = (cat) => {
    setCollapsedCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  return (
    <div className="space-y-4 pb-12 select-none">
      {/* Container header & actions */}
      <div className={cardCls + " space-y-3"}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2 pr-2">
            <ShoppingCart className="text-stone-900 stroke-[2.25]" size={20} />
            <h2 className="font-bold text-base tracking-tight text-stone-900 font-mono uppercase">Einkaufsliste</h2>
          </div>

          <div className="flex items-center gap-2 ml-2 sm:ml-4">
            {/* Sort Selector Dropdown */}
            <div className="relative">
              <select
                value={sortMode}
                onChange={e => setSortMode(e.target.value)}
                className="bg-stone-50 text-stone-700 border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-stone-900 cursor-pointer"
              >
                <option value="logical">⇅ Supermarkt</option>
                <option value="alphabetical">A-Z Name</option>
                <option value="date">🕒 Neueste</option>
              </select>
            </div>

            {/* Wochenzutaten Button */}
            <button
              onClick={handleWeeklyImportClick}
              className="bg-stone-900 hover:bg-stone-800 active:scale-95 text-white px-3 py-1.5 rounded-lg text-xs font-mono uppercase font-semibold flex items-center gap-1.5 shadow-sm transition-all"
              title="Alle Zutaten der nächsten 7 Tage hinzufügen"
            >
              <Plus size={14} /> Wochen-Zutaten
            </button>
          </div>
        </div>

        {/* Search Bar with Autocomplete */}
        <div className="relative">
          <div className="relative flex items-center">
            <Search className="absolute left-3.5 text-stone-400" size={16} />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Was brauchst du? (z.B. Hackfleisch, Haferflocken...)"
              className={inputCls + " pl-10 pr-10 py-2.5"}
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 text-stone-400 hover:text-stone-700">
                <X size={16} />
              </button>
            )}
          </div>

          {/* Instant Autocomplete Suggestions */}
          {search.trim() && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-stone-200 rounded-xl shadow-xl z-50 max-h-64 overflow-y-auto divide-y divide-stone-100 animate-fade-in">
              {suggestions.map(p => (
                <button
                  key={p.id}
                  onClick={() => handleActivateProduct(p)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-stone-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <ProductPictogram id={p.id} name={p.name} image={p.image} icon={p.icon} category={p.category} className="w-5 h-5 text-rose-600" />
                    <div>
                      <span className="text-sm font-semibold text-stone-800">{p.name}</span>
                      <span className="text-xs text-stone-400 block font-mono">{p.category}</span>
                    </div>
                  </div>
                  <Plus size={16} className="text-stone-600" />
                </button>
              ))}

              {/* Add custom item if no exact match */}
              <button
                onClick={() => handleActivateProduct(search.trim())}
                className="w-full px-4 py-3 flex items-center gap-2 text-rose-700 hover:bg-stone-50 font-mono text-xs font-semibold"
              >
                <PlusCircle size={16} /> "{search.trim()}" als eigenes Produkt hinzufügen
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Active Items (Rot/Coral Tiles Grid) */}
      <div className={cardCls + " space-y-3"}>
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-xs text-stone-700 uppercase font-mono tracking-wider flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
            Einkaufsliste ({activeItems.length})
          </h3>
          <span className="text-[10px] text-stone-400 font-mono">Tippen = Abhaken · Halten = Details</span>
        </div>

        {activeItems.length > 0 ? (
          <div className="grid grid-cols-3 gap-2.5">
            {activeItems.map(item => (
              <ShoppingTile
                key={item.id}
                item={item}
                product={allProducts.find(p => p.id === item.productId || p.name.toLowerCase() === item.name.toLowerCase())}
                isActive={true}
                onShortClick={handleShortClickTile}
                onLongPress={setDetailModalItem}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-stone-400 border border-dashed border-stone-200 rounded-xl bg-stone-50/50">
            <ShoppingCart size={28} className="mx-auto mb-2 text-stone-300" />
            <p className="text-sm font-medium text-stone-600">Deine Einkaufsliste ist leer!</p>
            <p className="text-xs text-stone-400 mt-1">Suche oben nach Produkten oder tippe auf Produkte unten im Katalog.</p>
          </div>
        )}
      </div>

      {/* Catalog & Zuletzt verwendet Container */}
      <div className={cardCls + " space-y-5"}>
        {/* Section 1: Zuletzt verwendet (ALWAYS AT THE VERY TOP ABOVE OTHER CATEGORIES) */}
        {recentItems.length > 0 && (
          <div className="space-y-2 border-b border-stone-100 pb-4">
            <button
              onClick={() => toggleCategoryCollapse('zuletzt_verwendet')}
              className="w-full flex items-center justify-between text-left group"
            >
              <h3 className="font-bold text-xs text-stone-700 uppercase font-mono tracking-wider flex items-center gap-2">
                <RotateCcw size={15} className="text-stone-500" /> Zuletzt verwendet ({recentItems.length})
              </h3>
              {collapsedCategories['zuletzt_verwendet'] ? <ChevronRight size={16} className="text-stone-400" /> : <ChevronDown size={16} className="text-stone-400" />}
            </button>

            {!collapsedCategories['zuletzt_verwendet'] && (
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                {recentItems.slice(0, 18).map(item => (
                  <ShoppingTile
                    key={item.id}
                    item={item}
                    product={allProducts.find(p => p.id === item.productId || p.name.toLowerCase() === item.name.toLowerCase())}
                    isActive={false}
                    onShortClick={handleShortClickTile}
                    onLongPress={setDetailModalItem}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Section 2: Catalog Categories (Alphabetically Sorted) */}
        <div className="space-y-4">
          <div className="text-[10px] text-stone-400 font-mono uppercase tracking-widest">Produktdatenbank Katalog</div>

          {sortedCatalogCategories.map(cat => {
            const catProducts = categoryCatalogMap[cat] || [];
            if (catProducts.length === 0) return null;
            const isCollapsed = !!collapsedCategories[cat];

            return (
              <div key={cat} className="space-y-2 border-b border-stone-100 last:border-0 pb-3">
                <button
                  onClick={() => toggleCategoryCollapse(cat)}
                  className="w-full flex items-center justify-between text-left py-1 hover:text-stone-900 transition-colors"
                >
                  <h4 className="font-semibold text-xs sm:text-sm text-stone-800 font-sans tracking-wide flex items-center gap-2">
                    <ProductPictogram icon={''} category={cat} className="w-4 h-4 text-stone-600" />
                    {cat} <span className="text-stone-400 font-mono text-xs">({catProducts.length})</span>
                  </h4>
                  {isCollapsed ? <ChevronRight size={16} className="text-stone-400" /> : <ChevronDown size={16} className="text-stone-400" />}
                </button>

                {!isCollapsed && (
                  <div className="grid grid-cols-3 gap-2.5 pt-1">
                    {catProducts.map(p => {
                      const dummyItem = {
                        id: p.id,
                        productId: p.id,
                        name: p.name,
                        category: p.category,
                        icon: p.icon,
                        detail: '',
                        completed: true
                      };
                      return (
                        <ShoppingTile
                          key={p.id}
                          item={dummyItem}
                          product={p}
                          isActive={false}
                          onShortClick={() => handleActivateProduct(p)}
                          onLongPress={() => setDetailModalItem(dummyItem)}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Detail & Save Modal */}
      {detailModalItem && (
        <ProductDetailModal
          item={detailModalItem}
          product={allProducts.find(p => (p.id === detailModalItem.productId) || (p.name.toLowerCase() === detailModalItem.name.toLowerCase()))}
          onClose={() => setDetailModalItem(null)}
          onSaveDetail={handleSaveDetail}
          onRemoveItem={handleRemoveItem}
          onSaveToDatabase={handleSaveToDatabase}
        />
      )}

      {/* Weekly Confirm Modal */}
      {showWeeklyConfirm && (
        <WeeklyConfirmModal
          onConfirm={() => {
            setShowWeeklyConfirm(false);
            executeWeeklyImport();
          }}
          onClose={() => setShowWeeklyConfirm(false)}
        />
      )}

      {/* Week Ingredient Resolution Modal */}
      {resolutionData && (
        <WeekIngredientResolutionModal
          pendingChoices={resolutionData.pendingChoices}
          allProducts={allProducts}
          onConfirm={handleResolutionConfirm}
          onCancel={() => setResolutionData(null)}
        />
      )}
    </div>
  );
}

function getISOWeekKey(d) {
  const date = new Date(d.getTime());
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + 3 - (date.getDay() + 6) % 7);
  const week1 = new Date(date.getFullYear(), 0, 4);
  const weekNum = 1 + Math.round(((date.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
  return `${date.getFullYear()}-W${pad(weekNum)}`;
}

function consolidateIngredientsForNextWeek(usageList, allProducts) {
  const itemMap = new Map();

  for (const { recipe, multiplier } of usageList) {
    for (const ing of recipe.ingredients || []) {
      const rawName = (ing.name || ing.raw || '').trim();
      if (!rawName) continue;

      const lowerName = rawName.toLowerCase();
      let matchedProd = allProducts.find(p => p.name.toLowerCase() === lowerName);

      if (!matchedProd) {
        if (lowerName.includes('hackfleisch') || lowerName.includes('minced meat')) matchedProd = allProducts.find(p => p.id === 'hackfleisch');
        else if (lowerName.includes('apfel') || lowerName.includes('äpfel') || lowerName.includes('apple')) matchedProd = allProducts.find(p => p.id === 'apfel');
        else if (lowerName.includes('tomate') || lowerName.includes('tomato')) matchedProd = allProducts.find(p => p.id === 'tomaten');
        else if (lowerName.includes('zwiebel') || lowerName.includes('onion')) matchedProd = allProducts.find(p => p.id === 'zwiebeln');
        else if (lowerName.includes('knoblauch') || lowerName.includes('garlic')) matchedProd = allProducts.find(p => p.id === 'knoblauch');
        else if (lowerName.includes('kartoffel') || lowerName.includes('potato')) matchedProd = allProducts.find(p => p.id === 'kartoffeln');
        else if (lowerName.includes('nudel') || lowerName.includes('spaghetti') || lowerName.includes('penne') || lowerName.includes('pasta')) matchedProd = allProducts.find(p => p.id === 'nudeln');
        else if (lowerName.includes('reis') || lowerName.includes('rice')) matchedProd = allProducts.find(p => p.id === 'reis');
        else if (lowerName.includes('milch') || lowerName.includes('milk')) matchedProd = allProducts.find(p => p.id === 'milch');
        else if (lowerName.includes('eier') || lowerName.includes('egg')) matchedProd = allProducts.find(p => p.id === 'eier');
        else if (lowerName.includes('butter')) matchedProd = allProducts.find(p => p.id === 'butter');
        else if (lowerName.includes('käse') || lowerName.includes('cheese') || lowerName.includes('gouda')) matchedProd = allProducts.find(p => p.id === 'gouda');
        else if (lowerName.includes('sahne')) matchedProd = allProducts.find(p => p.id === 'schlagsahne');
        else if (lowerName.includes('olivenöl') || lowerName.includes('öl')) matchedProd = allProducts.find(p => p.id === 'olivenol');
        else if (lowerName.includes('brot') || lowerName.includes('bread')) matchedProd = allProducts.find(p => p.id === 'brot');
        else if (lowerName.includes('cola')) matchedProd = allProducts.find(p => p.id === 'cola');
      }

      const prodId = matchedProd ? matchedProd.id : lowerName;
      const displayName = matchedProd ? matchedProd.name : rawName;
      const category = matchedProd ? matchedProd.category : 'Grundzutaten';
      const icon = matchedProd ? matchedProd.icon : 'Package';

      let unit = (ing.unit || '').toLowerCase().trim();
      let amount = ing.amount != null ? ing.amount * multiplier : null;

      // Conversion: 1 pound = 453.6g
      if (unit === 'pound' || unit === 'pounds' || unit === 'lb' || unit === 'lbs') {
        if (amount != null) amount = amount * 453.6;
        unit = 'g';
      }

      if (itemMap.has(prodId)) {
        const existing = itemMap.get(prodId);
        if (amount != null && existing.amount != null && (existing.unit === unit || !existing.unit)) {
          existing.amount += amount;
        } else if (amount != null && existing.amount == null) {
          existing.amount = amount;
          existing.unit = unit;
        }
      } else {
        itemMap.set(prodId, {
          productId: prodId,
          name: displayName,
          category,
          icon,
          amount,
          unit,
        });
      }
    }
  }

  const result = [];
  for (const [prodId, data] of itemMap.entries()) {
    let detailStr = '';
    if (data.amount != null && data.amount > 0) {
      if (data.unit === 'g' && data.amount >= 1000) {
        detailStr = (Math.round((data.amount / 1000) * 10) / 10) + 'kg';
      } else if (data.unit === 'ml' && data.amount >= 1000) {
        detailStr = (Math.round((data.amount / 1000) * 10) / 10) + 'l';
      } else {
        detailStr = Math.round(data.amount * 10) / 10 + (data.unit ? ' ' + data.unit : '');
      }
    }

    result.push({
      id: prodId,
      productId: prodId,
      name: data.name,
      category: data.category,
      icon: data.icon,
      detail: detailStr,
      addedAt: Date.now(),
      completed: false,
      lastUsedAt: Date.now(),
    });
  }

  return result;
}

/* ---------------------------------- Cookbook tab ---------------------------------- */
function CookbookTab() {
  const { recipes, settings, updateSettings, updateRecipe, deleteRecipe, closeVolume, showToast } = useApp();
  const volumes = settings.cookbookVolumes || [];
  const openVol = volumes.find(v => !v.closedAt);
  const [selectedVolId, setSelectedVolId] = useState((openVol && openVol.id) || (volumes[0] && volumes[0].id));
  const [editTitle, setEditTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [closing, setClosing] = useState(false);
  const [newVolTitle, setNewVolTitle] = useState('');

  useEffect(() => { if (!selectedVolId && volumes[0]) setSelectedVolId(volumes[0].id); }, [volumes.length]);

  const selectedVol = volumes.find(v => v.id === selectedVolId) || volumes[0];
  const volRecipes = selectedVol ? recipes.filter(r => r.bookVolume === selectedVol.id && !r.doNotSaveInBook) : [];

  const saveTitle = () => {
    const nextVols = volumes.map(v => v.id === selectedVol.id ? { ...v, title: titleDraft.trim() || v.title } : v);
    updateSettings({ cookbookVolumes: nextVols });
    setEditTitle(false);
  };
  const dateRangeLabel = (v) => {
    const s = new Date(v.startedAt);
    const startTxt = `${s.getDate()}.${s.getMonth() + 1}.${s.getFullYear()}`;
    if (!v.closedAt) return `seit ${startTxt}`;
    const e = new Date(v.closedAt);
    return `${startTxt} – ${e.getDate()}.${e.getMonth() + 1}.${e.getFullYear()}`;
  };

  if (!selectedVol) return <div className="text-center text-sm text-stone-400 py-10">Lädt...</div>;

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {volumes.slice().reverse().map(v => (
          <button key={v.id} onClick={() => setSelectedVolId(v.id)} className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-mono whitespace-nowrap ${v.id === selectedVolId ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}>
            {v.title}{!v.closedAt && ' ●'}
          </button>
        ))}
      </div>

      <div className="bg-stone-900 rounded-xl p-8 text-center">
        <div className="inline-block border-2 border-stone-700 px-6 py-4 rounded">
          <div className="font-mono text-xs tracking-widest text-stone-500 mb-1">REZEPTSAMMLUNG</div>
          {editTitle ? (
            <div className="flex gap-2 justify-center items-center">
              <input value={titleDraft} onChange={e => setTitleDraft(e.target.value)} className="px-2 py-1 rounded text-stone-900 text-sm" />
              <button onClick={saveTitle} className="text-white"><Check size={16} /></button>
            </div>
          ) : (
            <button onClick={() => { setTitleDraft(selectedVol.title); setEditTitle(true); }} className="flex items-center gap-2 mx-auto">
              <span className="font-mono text-2xl font-bold text-white tracking-tight">{selectedVol.title}</span>
              <Edit2 size={13} className="text-stone-500" />
            </button>
          )}
        </div>
        <p className="text-xs text-stone-500 mt-3 font-mono">{volRecipes.length} REZEPTE · {dateRangeLabel(selectedVol).toUpperCase()}</p>
      </div>

      {!selectedVol.closedAt && (
        closing ? (
          <div className={cardCls + " space-y-2"}>
            <label className={labelCls}>Titel für neues Kochbuch</label>
            <input value={newVolTitle} onChange={e => setNewVolTitle(e.target.value)} placeholder={`Band ${volumes.length + 1}`} className={inputCls} />
            <div className="flex gap-2">
              <button onClick={() => setClosing(false)} className={secondaryBtnCls}>Abbrechen</button>
              <button onClick={async () => { await closeVolume(newVolTitle); setClosing(false); setNewVolTitle(''); showToast('Neues Kochbuch gestartet'); }} className={primaryBtnCls}>Bestätigen</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setClosing(true)} className={secondaryBtnCls}><BookOpen size={16} /> Kochbuch beenden &amp; neues starten</button>
        )
      )}

      <button onClick={() => window.print()} className={secondaryBtnCls}>
        <Printer size={16} /> Drucken / Als PDF speichern
      </button>

      <div id="cookbook-print" className="space-y-4">
        {volRecipes.map(r => (
          <div key={r.id} className="bg-white rounded-xl border border-stone-200 p-4 break-inside-avoid">
            <div className="flex gap-3">
              {getRecipePreview(r) && <img src={getRecipePreview(r)} className="w-16 h-16 rounded-lg object-cover flex-shrink-0" />}
              <div className="flex-1 min-w-0">
                <div className="font-mono font-semibold truncate flex items-center gap-1.5">
                  {r.title}
                  {r.placeholder && <span className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-sans normal-case flex-shrink-0">Ausfüllen</span>}
                </div>
                <div className="text-xs text-stone-400 font-mono">{r.servings} Portionen{r.nutrition ? ` · ${r.nutrition.kcal} kcal/Portion` : ''}</div>
                <StarRating value={r.rating} onChange={(v) => updateRecipe(r.id, { rating: v })} size={14} />
              </div>
              <div className="no-print"><RemoveButton onConfirm={() => deleteRecipe(r.id)} /></div>
            </div>
            {!r.placeholder && (
              <div className="grid grid-cols-2 gap-3 mt-3 text-sm">
                <ul className="text-stone-600 space-y-0.5">{r.ingredients.map((ing, i) => <li key={i}>• {ing.raw}</li>)}</ul>
                <ol className="text-stone-600 space-y-0.5 list-decimal list-inside">{r.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
              </div>
            )}
          </div>
        ))}
        {volRecipes.length === 0 && <div className="text-center text-sm text-stone-400 py-10">Noch keine Rezepte in diesem Band.</div>}
      </div>
    </div>
  );
}

/* ---------------------------------- Settings tab ---------------------------------- */
function SettingsTab() {
  const {
    settings, updateSettings, profile, recipes, mealplanIndex, getDayPlan, saveDayPlan, triggerRefresh,
    bookmarksRecipes, bookmarksPages,
    saveBookmarksRecipes, saveBookmarksPages,
    clearBookmarksRecipes, clearBookmarksPages,
    showToast
  } = useApp();
  const [people, setPeople] = useState(settings.people);
  const [openCalcPerson, setOpenCalcPerson] = useState(null);
  const [openNutrientsPerson, setOpenNutrientsPerson] = useState(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [cookbookInput, setCookbookInput] = useState('');
  const [cookbookAuthorInput, setCookbookAuthorInput] = useState('');
  const [shelfScanBusy, setShelfScanBusy] = useState(false);
  const [shelfCandidates, setShelfCandidates] = useState([]);
  const [shelfScanError, setShelfScanError] = useState(null);
  const [bmBusy, setBmBusy] = useState(null);
  const [testCodeInput, setTestCodeInput] = useState('');
  const [rewindData, setRewindData] = useState(null);
  const [mcpConfigTab, setMcpConfigTab] = useState('remote'); // 'remote' | 'stdio'
  const [showMcpKey, setShowMcpKey] = useState(false);
  const cookbookSort = settings.cookbookSort || 'date-desc';
  const setCookbookSort = async (val) => { await updateSettings({ cookbookSort: val }); };
  useEffect(() => { setPeople(settings.people); }, [settings.people]);

  const aiConfig = resolveAiConfig(settings);
  const [modelInput, setModelInput] = useState(settings.openrouterModel || DEFAULT_OPENROUTER_MODEL);
  useEffect(() => { setModelInput(settings.openrouterModel || DEFAULT_OPENROUTER_MODEL); }, [settings.openrouterModel]);
  const saveOpenRouterModel = async (value) => {
    const id = (value || '').trim();
    if (!isValidOpenRouterModel(id)) {
      showToast('Ungültige Modell-ID (Format: anbieter/modell)', 'error');
      setModelInput(settings.openrouterModel || DEFAULT_OPENROUTER_MODEL);
      return;
    }
    if (id === settings.openrouterModel) return;
    await updateSettings({ openrouterModel: id });
    showToast(`KI-Modell: ${id}`);
  };

  const openRewindModal = async (targetYear = new Date().getFullYear(), isPreview = true) => {
    try {
      const rawStats = await storageGet(STATS_STORAGE_KEY, true, { events: [], enabled: true });
      const statsState = Array.isArray(rawStats)
        ? { events: rawStats, enabled: true }
        : (rawStats && typeof rawStats === 'object' ? rawStats : { events: [], enabled: true });
      const report = generateRewindReport({
        targetYear,
        statsState,
        recipes: Array.isArray(recipes) ? recipes : [],
        isPreview,
      });
      const activePerson = settings.people?.[profile?.personIndex ?? 0];
      setRewindData({ report, year: targetYear, profileName: activePerson?.name || 'Haushalt' });
    } catch (e) {
      console.error(e);
      showToast('Konnte Jahresrückblick nicht laden', 'error');
    }
  };

  const handleTestCodeSubmit = () => {
    const code = (testCodeInput || '').trim().toUpperCase();
    if (code === 'TISCHPLAN-REWIND') {
      openRewindModal(new Date().getFullYear(), true);
      setTestCodeInput('');
      showToast('Vorschau-Modus geöffnet! 🎉');
    } else {
      showToast('Ungültiger Code', 'error');
    }
  };

  const handleClearStats = async () => {
    if (window.confirm('Möchtest du die gespeicherten internen Nutzungsstatistiken wirklich unwiderruflich löschen?')) {
      await storageSet(STATS_STORAGE_KEY, { events: [], enabled: true }, true);
      showToast('Statistiken gelöscht');
    }
  };

  const generateNewMcpKey = async () => {
    const bytes = new Uint8Array(24);
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    const newKey = `tp_mcp_${hex}`;
    await updateSettings({ mcpApiKey: newKey, mcpEnabled: true });
    setShowMcpKey(true);
    showToast('Neuer MCP-Schlüssel generiert & gespeichert');
  };

  const copyTextToClipboard = async (text, label = 'Kopiert') => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} in die Zwischenablage kopiert!`);
    } catch (_) {
      showToast('Kopieren fehlgeschlagen', 'error');
    }
  };

  const appOrigin = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://tischplan.pages.dev';
  const activeMcpKey = settings.mcpApiKey || '<DEIN_MCP_SCHLÜSSEL>';
  const remoteMcpUrl = `${appOrigin}/api/mcp?key=${activeMcpKey}`;
  const remoteMcpConfigJson = JSON.stringify({
    mcpServers: {
      tischplan: {
        url: remoteMcpUrl,
      },
    },
  }, null, 2);
  const stdioMcpConfigJson = JSON.stringify({
    mcpServers: {
      tischplan: {
        command: 'node',
        args: ['scripts/mcp-server.js'],
        env: {
          TISCHPLAN_URL: appOrigin,
          TISCHPLAN_MCP_KEY: activeMcpKey,
        },
      },
    },
  }, null, 2);

  const savePeople = async () => { await updateSettings({ people }); showToast('Gespeichert'); };

  const updatePersonField = (idx, updater) => {
    setPeople(prev => prev.map((p, i) => (i === idx ? updater(p) : p)));
  };

  const applyDeterministicCalc = (idx) => {
    const p = people[idx];
    const bp = p.bodyProfile || { sex: 'diverse', age: 30, heightCm: 175, weightKg: 70, activityLevel: 'light', goal: 'maintain' };
    const calc = calculateDeterministicTargets(bp);
    updatePersonField(idx, cur => ({
      ...cur,
      bodyProfile: { ...bp, lastBmr: calc.bmr },
      maintenanceKcal: calc.maintenanceKcal,
      waterTarget: calc.waterTarget,
      targets: { ...(cur.targets || {}), ...calc.targets },
    }));
    showToast(`Ziele berechnet: ${calc.targets.kcal} kcal (Grundumsatz ${calc.bmr} kcal, Bedarf ${calc.maintenanceKcal} kcal)`);
  };

  const toggleNutrientForPerson = (idx, key, enabled) => {
    updatePersonField(idx, cur => ({
      ...cur,
      enabledNutrients: {
        ...(cur.enabledNutrients || {}),
        [key]: enabled,
      },
    }));
  };

  const toggleGroupNutrientsForPerson = (idx, groupId, enabled) => {
    const keys = NUTRIENT_CATALOG.filter(n => n.group === groupId).map(n => n.key);
    updatePersonField(idx, cur => {
      const nextMap = { ...(cur.enabledNutrients || {}) };
      for (const k of keys) nextMap[k] = enabled;
      return { ...cur, enabledNutrients: nextMap };
    });
  };

  const handleExportJsonBackup = async () => {
    setTransferBusy(true);
    try {
      const mealplans = {};
      for (const dk of Object.keys(mealplanIndex || {})) {
        const plan = await getDayPlan(dk);
        if (plan) mealplans[dk] = plan;
      }
      const shoppingItems = await storageGet('shopping_items_v2', true, []);
      const calorieLogsByPerson = {};
      const weightLogsByPerson = {};
      for (let i = 0; i < (settings.people?.length || 2); i++) {
        calorieLogsByPerson[i] = await storageGet(`calorie_logs_${i}`, true, {}) || {};
        weightLogsByPerson[i] = await storageGet(`weight_logs_${i}`, true, []) || [];
      }
      const payload = buildFullBackupPayload({
        version: '1.13.0',
        settings,
        recipes,
        mealplanIndex,
        mealplans,
        shoppingItems,
        calorieLogsByPerson,
        weightLogsByPerson,
      });
      triggerFileDownload(`tischplan-backup-${todayKey()}.json`, JSON.stringify(payload, null, 2), 'application/json');
      showToast('Vollständiges JSON-Backup exportiert!');
    } catch (e) {
      console.error(e);
      showToast('Export fehlgeschlagen: ' + (e.message || 'Fehler'), 'error');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleExportCaloriesCsv = async () => {
    setTransferBusy(true);
    try {
      const idx = profile?.personIndex ?? 0;
      const personName = (settings.people?.[idx]?.name || `person${idx + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const logs = await storageGet(`calorie_logs_${idx}`, true, {}) || {};
      const csv = calorieLogsToCsv(logs);
      triggerFileDownload(`tischplan-kalorien-${personName}-${todayKey()}.csv`, csv, 'text/csv;charset=utf-8');
      showToast('Kalorientagebuch als CSV exportiert!');
    } catch (e) {
      showToast('CSV-Export fehlgeschlagen: ' + (e.message || 'Fehler'), 'error');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleExportWeightCsv = async () => {
    setTransferBusy(true);
    try {
      const idx = profile?.personIndex ?? 0;
      const personName = (settings.people?.[idx]?.name || `person${idx + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const wLogs = await storageGet(`weight_logs_${idx}`, true, []) || [];
      const csv = weightLogsToCsv(wLogs);
      triggerFileDownload(`tischplan-gewicht-${personName}-${todayKey()}.csv`, csv, 'text/csv;charset=utf-8');
      showToast('Gewichtsverlauf als CSV exportiert!');
    } catch (e) {
      showToast('CSV-Export fehlgeschlagen: ' + (e.message || 'Fehler'), 'error');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleImportFile = async (file) => {
    if (!file) return;
    setTransferBusy(true);
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.csv')) {
        const idx = profile?.personIndex ?? 0;
        const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/)[0] || '';
        if (/gewicht/i.test(firstLine) && !/kcal/i.test(firstLine)) {
          const incoming = csvToWeightLogs(text);
          const existing = await storageGet(`weight_logs_${idx}`, true, []) || [];
          const merged = mergeWeightLogs(existing, incoming);
          await storageSet(`weight_logs_${idx}`, merged, true);
          showToast(`${incoming.length} Gewichtseinträge aus CSV importiert!`);
        } else {
          const incoming = csvToCalorieLogs(text);
          const existing = await storageGet(`calorie_logs_${idx}`, true, {}) || {};
          const merged = mergeCalorieLogs(existing, incoming);
          await storageSet(`calorie_logs_${idx}`, merged, true);
          showToast(`${Object.keys(incoming).length} Tage aus Kalorien-CSV importiert!`);
        }
        triggerRefresh();
      } else {
        const validation = validateBackupPayload(text);
        if (!validation.valid) {
          showToast(validation.error, 'error');
        } else {
          setPendingBackup(validation);
        }
      }
    } catch (e) {
      showToast('Import fehlgeschlagen: ' + (e.message || 'Ungültige Datei'), 'error');
    } finally {
      setTransferBusy(false);
    }
  };

  const executeBackupImport = async (mode = 'merge') => {
    if (!pendingBackup?.payload?.data) return;
    setTransferBusy(true);
    try {
      const d = pendingBackup.payload.data;
      if (d.settings && typeof d.settings === 'object') {
        await updateSettings(d.settings);
      }
      if (Array.isArray(d.recipes) && d.recipes.length > 0) {
        if (mode === 'replace') {
          await storageSet('recipes', d.recipes, true);
        } else {
          const existing = await storageGet('recipes', true, []) || [];
          const seen = new Set(existing.map(r => r.id));
          const merged = [...existing, ...d.recipes.filter(r => r && !seen.has(r.id))];
          await storageSet('recipes', merged, true);
        }
      }
      if (d.mealplans && typeof d.mealplans === 'object') {
        for (const [dk, plan] of Object.entries(d.mealplans)) {
          if (plan) await saveDayPlan(dk, plan);
        }
      }
      if (Array.isArray(d.shoppingItems) && d.shoppingItems.length > 0) {
        if (mode === 'replace') {
          await storageSet('shopping_items_v2', d.shoppingItems, true);
        } else {
          const existing = await storageGet('shopping_items_v2', true, []) || [];
          const seen = new Set(existing.map(i => i.id));
          await storageSet('shopping_items_v2', [...existing, ...d.shoppingItems.filter(i => i && !seen.has(i.id))], true);
        }
      }
      if (d.calorieLogsByPerson && typeof d.calorieLogsByPerson === 'object') {
        for (const [idx, incLogs] of Object.entries(d.calorieLogsByPerson)) {
          if (mode === 'replace') {
            await storageSet(`calorie_logs_${idx}`, incLogs || {}, true);
          } else {
            const existing = await storageGet(`calorie_logs_${idx}`, true, {}) || {};
            await storageSet(`calorie_logs_${idx}`, mergeCalorieLogs(existing, incLogs || {}), true);
          }
        }
      }
      if (d.weightLogsByPerson && typeof d.weightLogsByPerson === 'object') {
        for (const [idx, incWeights] of Object.entries(d.weightLogsByPerson)) {
          if (mode === 'replace') {
            await storageSet(`weight_logs_${idx}`, incWeights || [], true);
          } else {
            const existing = await storageGet(`weight_logs_${idx}`, true, []) || [];
            await storageSet(`weight_logs_${idx}`, mergeWeightLogs(existing, incWeights || []), true);
          }
        }
      }
      setPendingBackup(null);
      showToast('Backup erfolgreich importiert! Seite wird aktualisiert...');
      setTimeout(() => window.location.reload(), 600);
    } catch (e) {
      showToast('Backup-Import fehlgeschlagen: ' + (e.message || 'Fehler'), 'error');
    } finally {
      setTransferBusy(false);
    }
  };
  const handleNotificationToggle = async (enabled) => {
    if (enabled) {
      if ('Notification' in window) {
        const permission = await Notification.requestPermission();
        if (permission === 'denied') {
          showToast('Mitteilungsberechtigung wurde blockiert. Bitte in den Browsereinstellungen freigeben.', 'error');
        } else if (permission === 'default') {
          showToast('Mitteilungsberechtigung ist erforderlich für System-Mitteilungen.', 'warning');
        }
      } else {
        showToast('Dieser Browser unterstützt keine System-Mitteilungen.', 'warning');
      }
    }
    await updateSettings({ notificationEnabled: enabled });
  };
  const formatCookbookTitle = (titleStr, authorStr) => {
    const t = (titleStr || '').trim();
    const a = (authorStr || '').trim();
    if (!t) return '';
    return a ? `${t} (${a})` : t;
  };
  const addCookbookEntry = async (titleStr, authorStr = '') => {
    const t = (titleStr || '').trim();
    const a = (authorStr || '').trim();
    if (!t) return false;
    const formatted = formatCookbookTitle(t, a);
    const exists = settings.cookbooks.some(c => {
      const existingTitle = (typeof c === 'string' ? c : c.title || '').toLowerCase();
      return existingTitle === formatted.toLowerCase() || existingTitle === t.toLowerCase();
    });
    if (exists) {
      showToast('Dieses Kochbuch existiert bereits!', 'error');
      return false;
    }
    const newEntry = { title: formatted, bookTitle: t, author: a, addedAt: Date.now() };
    await updateSettings({ cookbooks: [...settings.cookbooks, newEntry] });
    return true;
  };
  const addCookbook = async () => {
    const ok = await addCookbookEntry(cookbookInput, cookbookAuthorInput);
    if (ok) {
      setCookbookInput('');
      setCookbookAuthorInput('');
    }
  };
  const removeCookbook = async (c) => {
    const cTitle = typeof c === 'string' ? c : c.title;
    await updateSettings({ cookbooks: settings.cookbooks.filter(x => (typeof x === 'string' ? x : x.title) !== cTitle) });
  };
  const handleShelfPhotoScan = async (file) => {
    if (!file) return;
    setShelfScanBusy(true);
    setShelfScanError(null);
    try {
      const dataUrl = await resizeImage(file, 1600, 0.88);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      showToast('KI analysiert Bücherregal im Hintergrund...', 'info');
      const res = await analyzeCookbookShelfImage(base64, 'image/jpeg');
      const books = Array.isArray(res?.books) ? res.books : (Array.isArray(res) ? res : []);
      const cleaned = books
        .map(b => ({
          id: uid(),
          title: (b?.title || '').trim(),
          author: (b?.author || '').trim(),
        }))
        .filter(b => b.title.length > 0);
      if (cleaned.length === 0) {
        setShelfScanError('Es konnten keine Bücher auf dem Foto erkannt werden.');
        showToast('Keine Bücher auf dem Foto erkannt', 'warning');
      } else {
        setShelfCandidates(prev => [...cleaned, ...prev]);
        showToast(`${cleaned.length} ${cleaned.length === 1 ? 'Buch' : 'Bücher'} vom Regal erkannt!`);
      }
    } catch (e) {
      console.error('Regal-Analyse fehlgeschlagen:', e);
      setShelfScanError(e.message || 'Analyse fehlgeschlagen');
      showToast('Regal-Analyse fehlgeschlagen: ' + (e.message || 'Unbekannter Fehler'), 'error');
    } finally {
      setShelfScanBusy(false);
    }
  };
  const handleAcceptShelfCandidate = async (cand, mode = 'both') => {
    const t = (cand.title || '').trim();
    const a = (cand.author || '').trim();
    let finalTitle = t;
    let finalAuthor = '';
    if (mode === 'both') {
      finalTitle = t;
      finalAuthor = a;
    } else if (mode === 'title') {
      finalTitle = t;
      finalAuthor = '';
    } else if (mode === 'author') {
      finalTitle = a || t;
      finalAuthor = '';
    }
    if (!finalTitle) return;
    const ok = await addCookbookEntry(finalTitle, finalAuthor);
    if (ok) {
      setShelfCandidates(prev => prev.filter(item => item.id !== cand.id));
      showToast(`„${formatCookbookTitle(finalTitle, finalAuthor)}“ übernommen`);
    }
  };
  const handleAcceptAllShelfCandidates = async () => {
    if (shelfCandidates.length === 0) return;
    const existingLower = new Set(
      settings.cookbooks.map(c => (typeof c === 'string' ? c : c.title || '').toLowerCase())
    );
    const toAdd = [];
    const now = Date.now();
    shelfCandidates.forEach((cand, idx) => {
      const t = (cand.title || '').trim();
      const a = (cand.author || '').trim();
      if (!t) return;
      const formatted = formatCookbookTitle(t, a);
      if (!existingLower.has(formatted.toLowerCase()) && !existingLower.has(t.toLowerCase())) {
        existingLower.add(formatted.toLowerCase());
        toAdd.push({ title: formatted, bookTitle: t, author: a, addedAt: now + idx });
      }
    });
    if (toAdd.length > 0) {
      await updateSettings({ cookbooks: [...settings.cookbooks, ...toAdd] });
      showToast(`${toAdd.length} ${toAdd.length === 1 ? 'Kochbuch' : 'Kochbücher'} übernommen!`);
    } else {
      showToast('Alle erkannten Bücher sind bereits vorhanden', 'info');
    }
    setShelfCandidates([]);
  };
  const handleRejectShelfCandidate = (id) => {
    setShelfCandidates(prev => prev.filter(item => item.id !== id));
  };
  const handleUpdateShelfCandidate = (id, field, value) => {
    setShelfCandidates(prev => prev.map(item => item.id === id ? { ...item, [field]: value } : item));
  };
  const switchProfile = async (idx) => {
    await storageSet('profile', { personIndex: idx }, false);
    window.location.reload();
  };
  const handleBookmarkUpload = async (file, type) => {
    setBmBusy(type);
    try {
      const parsed = await parseBookmarksFile(file);
      if (type === 'recipes') {
        await saveBookmarksRecipes(parsed);
      } else {
        await saveBookmarksPages(parsed);
      }
      showToast('Favoriten aktualisiert');
    }
    catch (e) { showToast('Datei konnte nicht gelesen werden', 'error'); }
    finally { setBmBusy(null); }
  };

  const sortedCookbooks = [...settings.cookbooks].sort((a, b) => {
    const titleA = (typeof a === 'string' ? a : a.title).toLowerCase();
    const titleB = (typeof b === 'string' ? b : b.title).toLowerCase();
    const dateA = typeof a === 'string' ? 0 : a.addedAt || 0;
    const dateB = typeof b === 'string' ? 0 : b.addedAt || 0;

    if (cookbookSort === 'alpha-asc') {
      return titleA.localeCompare(titleB);
    } else if (cookbookSort === 'alpha-desc') {
      return titleB.localeCompare(titleA);
    } else if (cookbookSort === 'date-asc') {
      return dateA - dateB || titleA.localeCompare(titleB);
    } else { // 'date-desc'
      return dateB - dateA || titleA.localeCompare(titleB);
    }
  });

  return (
    <div className="space-y-4">
      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide"><Users size={15} /> Personen &amp; Tagesziele</div>
        {people.map((p, i) => {
          const isNutritionOn = p.showNutrition !== false;
          return (
            <div key={i} className="mb-3 last:mb-0 p-3 bg-stone-50 rounded-lg space-y-2.5">
              <input 
                value={p.name} 
                onChange={e => { const next = [...people]; next[i] = { ...next[i], name: e.target.value }; setPeople(next); }} 
                className={inputCls + " text-sm font-medium"} 
                placeholder={`Person ${i + 1}`}
              />
              
              <label className="flex items-center gap-2 py-0.5 cursor-pointer select-none">
                <input 
                  type="checkbox" 
                  checked={isNutritionOn} 
                  onChange={e => { 
                    const next = [...people]; 
                    next[i] = { ...next[i], showNutrition: e.target.checked }; 
                    setPeople(next); 
                  }} 
                  className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
                />
                <span className="text-xs font-mono font-medium text-stone-700">Nährwerte erfassen &amp; anzeigen</span>
              </label>

              {isNutritionOn && (
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {NUTRIENT_KEYS.map(k => (
                    <div key={k}>
                      <input 
                        type="number" 
                        value={p.targets ? p.targets[k] : 0} 
                        onChange={e => { 
                          const next = [...people]; 
                          next[i] = { ...next[i], targets: { ...(next[i].targets || {}), [k]: parseInt(e.target.value) || 0 } }; 
                          setPeople(next); 
                        }} 
                        className="w-full px-2 py-1 rounded-lg border border-stone-300 text-sm text-center focus:outline-none focus:ring-1 focus:ring-stone-900" 
                      />
                      <div className="text-xs text-stone-400 text-center mt-0.5 font-mono">{NUTRIENT_LABELS[k]}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Kalorien-Reiter Einstellungen */}
              <div className="pt-2 border-t border-stone-200/60 space-y-2">
                <label className="flex items-center gap-2 py-0.5 cursor-pointer select-none">
                  <input 
                    type="checkbox" 
                    checked={p.caloriesEnabled !== false} 
                    onChange={e => { 
                      const next = [...people]; 
                      next[i] = { ...next[i], caloriesEnabled: e.target.checked }; 
                      setPeople(next); 
                    }} 
                    className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
                  />
                  <span className="text-xs font-mono font-medium text-stone-700">Reiter "Kalorien" aktivieren</span>
                </label>

                {p.caloriesEnabled !== false && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className={labelCls}>PIN / Passwort (optional)</label>
                      <input 
                        type="password"
                        value={p.caloriesPin || ''} 
                        placeholder="Kein Passwort"
                        onChange={e => { 
                          const next = [...people]; 
                          next[i] = { ...next[i], caloriesPin: e.target.value }; 
                          setPeople(next); 
                        }} 
                        className={inputCls + " text-sm font-mono mt-1"} 
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Wasser-Ziel (Liter)</label>
                      <input 
                        type="number"
                        step="0.1"
                        value={p.waterTarget ?? 2.2} 
                        onChange={e => { 
                          const next = [...people]; 
                          next[i] = { ...next[i], waterTarget: parseFloat(e.target.value) || 2.2 }; 
                          setPeople(next); 
                        }} 
                        className={inputCls + " text-sm font-mono mt-1"} 
                      />
                    </div>
                  </div>
                )}

                {/* Deterministische Zielberechnung (ohne KI) */}
                <div className="pt-2 border-t border-stone-200/60">
                  <button
                    type="button"
                    onClick={() => setOpenCalcPerson(openCalcPerson === i ? null : i)}
                    className="w-full flex items-center justify-between text-xs font-mono font-semibold text-stone-700 hover:text-stone-900 py-1"
                  >
                    <span>Automatische Zielberechnung (Größe, Gewicht, Alter, Aktivität)</span>
                    {openCalcPerson === i ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>

                  {openCalcPerson === i && (() => {
                    const bp = p.bodyProfile || { sex: 'diverse', age: 30, heightCm: 175, weightKg: 70, targetWeightKg: '', activityLevel: 'light', goal: 'maintain' };
                    const setBp = (patch) => updatePersonField(i, cur => ({ ...cur, bodyProfile: { ...bp, ...patch } }));
                    return (
                      <div className="mt-2 p-3 bg-white rounded-lg border border-stone-200 space-y-2.5">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <div>
                            <label className={labelCls}>Geschlecht</label>
                            <select value={bp.sex || 'diverse'} onChange={e => setBp({ sex: e.target.value })} className={inputCls + " text-xs mt-1"}>
                              {SEX_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className={labelCls}>Alter (Jahre)</label>
                            <input type="number" min="10" max="120" value={bp.age ?? 30} onChange={e => setBp({ age: parseInt(e.target.value) || 0 })} className={inputCls + " text-xs font-mono mt-1"} />
                          </div>
                          <div>
                            <label className={labelCls}>Größe (cm)</label>
                            <input type="number" min="100" max="250" value={bp.heightCm ?? 175} onChange={e => setBp({ heightCm: parseInt(e.target.value) || 0 })} className={inputCls + " text-xs font-mono mt-1"} />
                          </div>
                          <div>
                            <label className={labelCls}>Gewicht (kg)</label>
                            <input type="number" step="0.1" min="30" max="300" value={bp.weightKg ?? 70} onChange={e => setBp({ weightKg: parseFloat(e.target.value) || 0 })} className={inputCls + " text-xs font-mono mt-1"} />
                          </div>
                          <div>
                            <label className={labelCls}>Zielgewicht (kg)</label>
                            <input type="number" step="0.1" min="30" max="300" value={bp.targetWeightKg ?? ''} placeholder="optional" onChange={e => setBp({ targetWeightKg: e.target.value === '' ? '' : parseFloat(e.target.value) })} className={inputCls + " text-xs font-mono mt-1"} />
                          </div>
                          <div>
                            <label className={labelCls}>Ziel</label>
                            <select value={bp.goal || 'maintain'} onChange={e => setBp({ goal: e.target.value })} className={inputCls + " text-xs mt-1"}>
                              {WEIGHT_GOALS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className={labelCls}>Aktivitätslevel</label>
                          <select value={bp.activityLevel || 'light'} onChange={e => setBp({ activityLevel: e.target.value })} className={inputCls + " text-xs mt-1"}>
                            {ACTIVITY_LEVELS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={() => applyDeterministicCalc(i)}
                          className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-mono font-semibold uppercase tracking-wide"
                        >
                          Kalorien-, Makro- &amp; Mikronährstoffziele berechnen
                        </button>
                        <p className="text-[10px] text-stone-400">
                          Rein deterministische Berechnung nach Mifflin-St Jeor &amp; D-A-CH-Referenzwerten (ohne KI). Danach unten auf „Speichern“ klicken.
                        </p>
                      </div>
                    );
                  })()}
                </div>

                {/* Alle Nährstoffe (Makros, Vitamine & Mineralstoffe) pro Benutzer ein-/ausschalten */}
                <div className="pt-2 border-t border-stone-200/60">
                  <button
                    type="button"
                    onClick={() => setOpenNutrientsPerson(openNutrientsPerson === i ? null : i)}
                    className="w-full flex items-center justify-between text-xs font-mono font-semibold text-stone-700 hover:text-stone-900 py-1"
                  >
                    <span>
                      Nährstoffe, Vitamine &amp; Mineralstoffe verwalten ({NUTRIENT_CATALOG.filter(n => isNutrientEnabled(p, n.key)).length}/{NUTRIENT_CATALOG.length} aktiv)
                    </span>
                    {openNutrientsPerson === i ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>

                  {openNutrientsPerson === i && (
                    <div className="mt-2 p-3 bg-white rounded-lg border border-stone-200 space-y-3">
                      {NUTRIENT_GROUPS.map(group => {
                        const items = NUTRIENT_CATALOG.filter(n => n.group === group.id);
                        const allOn = items.every(n => isNutrientEnabled(p, n.key));
                        return (
                          <div key={group.id} className="space-y-1.5">
                            <div className="flex items-center justify-between border-b border-stone-100 pb-1">
                              <span className="text-[11px] font-mono uppercase font-bold text-stone-600">{group.label}</span>
                              <button
                                type="button"
                                onClick={() => toggleGroupNutrientsForPerson(i, group.id, !allOn)}
                                className="text-[10px] font-mono text-emerald-700 hover:underline"
                              >
                                {allOn ? 'Alle ausschalten' : 'Alle einschalten'}
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {items.map(n => {
                                const enabled = isNutrientEnabled(p, n.key);
                                const currentTarget = getNutrientTarget(p, n.key);
                                return (
                                  <div key={n.key} className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-xs ${enabled ? 'bg-emerald-50/40 border-emerald-200' : 'bg-stone-50 border-stone-200/70 opacity-75'}`}>
                                    <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                                      <input
                                        type="checkbox"
                                        checked={enabled}
                                        onChange={e => toggleNutrientForPerson(i, n.key, e.target.checked)}
                                        className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                                      />
                                      <span className="truncate font-medium text-stone-800">{n.label}</span>
                                    </label>
                                    {enabled && (
                                      <div className="flex items-center gap-1 shrink-0">
                                        <input
                                          type="number"
                                          step={n.decimals > 0 ? '0.1' : '1'}
                                          value={currentTarget}
                                          onChange={e => {
                                            const val = parseFloat(e.target.value) || 0;
                                            updatePersonField(i, cur => ({
                                              ...cur,
                                              targets: { ...(cur.targets || {}), [n.key]: val },
                                            }));
                                          }}
                                          className="w-16 px-1.5 py-0.5 rounded border border-stone-300 text-right text-[11px] font-mono bg-white"
                                        />
                                        <span className="text-[10px] font-mono text-stone-400 w-7">{n.unit}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {p.caloriesPin && (
                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <span className="text-emerald-700 font-mono text-[11px] flex items-center gap-1">
                      <Check size={12} /> Passwort aktiv
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...people];
                        next[i] = { ...next[i], caloriesPin: '' };
                        setPeople(next);
                        showToast('Passwort zurückgesetzt (Entwickler-Reset)');
                      }}
                      className="text-stone-400 hover:text-rose-600 underline font-mono text-[11px]"
                    >
                      Passwort zurücksetzen (Entwickler-Reset)
                    </button>
                  </div>
                )}
              </div>

              {profile.personIndex === i && <div className="text-xs text-stone-400 mt-1 font-mono">DIESES GERÄT</div>}
            </div>
          );
        })}
        <button onClick={savePeople} className={primaryBtnCls + " mt-1"}>Speichern</button>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide"><Calendar size={15} /> Kalender-Einstellungen</div>
        <div className="space-y-3">
          <div>
            <label className={labelCls}>Standardansicht</label>
            <div className="flex gap-2 mt-1">
              <button onClick={() => updateSettings({ defaultCalendarView: 'week' })} className={`flex-1 py-2 rounded-lg text-sm font-mono ${settings.defaultCalendarView !== 'day' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}>Woche</button>
              <button onClick={() => updateSettings({ defaultCalendarView: 'day' })} className={`flex-1 py-2 rounded-lg text-sm font-mono ${settings.defaultCalendarView === 'day' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}>Tag</button>
            </div>
          </div>
          <label className="flex items-center gap-2 py-1.5 cursor-pointer">
            <input type="checkbox" checked={!!settings.showNextMonday} onChange={e => updateSettings({ showNextMonday: e.target.checked })} className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" />
            <span className="text-sm text-stone-700">Nächsten Montag in Wochenansicht anzeigen (8 Tage)</span>
          </label>
          <label className="flex items-center gap-2 py-1.5 cursor-pointer">
            <input type="checkbox" checked={settings.showDayNotes !== false} onChange={e => updateSettings({ showDayNotes: e.target.checked })} className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" />
            <span className="text-sm text-stone-700">Tagesnotizen im Kalender anzeigen</span>
          </label>
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <RotateCcw size={15} /> Mahlzeiten-Vorbelegung
        </div>
        <div className="space-y-3">
          <label className="flex items-center gap-2 py-1.5 cursor-pointer">
            <input 
              type="checkbox" 
              checked={!!settings.recurringMealEnabled} 
              onChange={e => updateSettings({ recurringMealEnabled: e.target.checked })} 
              className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
            />
            <span className="text-sm font-medium text-stone-800">Mahlzeit an Wochentagen fest vorbelegen</span>
          </label>
          <p className="text-xs text-stone-500">
            Wird ab der nächsten beginnenden Woche automatisch für die ausgewählten Tage und Mahlzeiten eingetragen. Im Planer wie gewohnt entfern- und anpassbar.
          </p>

          {settings.recurringMealEnabled && (
            <div className="space-y-3 pt-2 border-t border-stone-100">
              <div>
                <label className={labelCls}>Wochentage</label>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {[
                    { day: 1, label: 'Mo', full: 'Montag' },
                    { day: 2, label: 'Di', full: 'Dienstag' },
                    { day: 3, label: 'Mi', full: 'Mittwoch' },
                    { day: 4, label: 'Do', full: 'Donnerstag' },
                    { day: 5, label: 'Fr', full: 'Freitag' },
                    { day: 6, label: 'Sa', full: 'Samstag' },
                    { day: 0, label: 'So', full: 'Sonntag' },
                  ].map(item => {
                    const days = Array.isArray(settings.recurringMealDays) ? settings.recurringMealDays : [1];
                    const isSelected = days.includes(item.day);
                    return (
                      <button
                        key={item.day}
                        type="button"
                        title={item.full}
                        onClick={() => {
                          const next = isSelected 
                            ? days.filter(d => d !== item.day) 
                            : [...days, item.day];
                          updateSettings({ recurringMealDays: next });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all ${
                          isSelected 
                            ? 'bg-stone-900 text-white shadow-sm' 
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Mahlzeit (Tageszeit)</label>
                  <select
                    value={settings.recurringMealTime || 'dinner'}
                    onChange={e => updateSettings({ recurringMealTime: e.target.value })}
                    className={inputCls + " text-sm font-mono mt-1"}
                  >
                    <option value="breakfast">Frühstück</option>
                    <option value="lunch">Mittagessen</option>
                    <option value="dinner">Abendessen</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Gang</label>
                  <select
                    value={settings.recurringMealCourse || 'main'}
                    onChange={e => updateSettings({ recurringMealCourse: e.target.value })}
                    className={inputCls + " text-sm font-mono mt-1"}
                  >
                    <option value="snack">Snack</option>
                    <option value="main">Hauptspeise</option>
                    <option value="dessert">Nachspeise / Dessert</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={labelCls}>Gericht / Mahlzeit</label>
                <input
                  type="text"
                  value={settings.recurringMealDish || ''}
                  onChange={e => updateSettings({ recurringMealDish: e.target.value })}
                  placeholder="z. B. Haferflocken mit Beeren, Pasta, Salat..."
                  className={inputCls + " text-sm mt-1"}
                />
              </div>

              <div>
                <label className="flex items-center gap-2 py-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.recurringMealSaveAsRecipe !== false}
                    onChange={e => updateSettings({ recurringMealSaveAsRecipe: e.target.checked })}
                    className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                  />
                  <span className="text-sm text-stone-700">Als Rezept im Kochbuch speichern</span>
                </label>
                <p className="text-[11px] text-stone-400">
                  Wenn deaktiviert, wird die Mahlzeit nur im Planer eingetragen, ohne das Kochbuch zu belegen.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <Bell size={15} /> Erinnerungen
        </div>
        <div className="space-y-3">
          <label className="flex items-center gap-2 py-1.5 cursor-pointer">
            <input 
              type="checkbox" 
              checked={!!settings.notificationEnabled} 
              onChange={e => handleNotificationToggle(e.target.checked)} 
              className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
            />
            <span className="text-sm text-stone-700">Erinnerungen aktivieren</span>
          </label>
          
          {settings.notificationEnabled && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className={labelCls}>Wochentag</label>
                <select 
                  value={settings.notificationDay ?? 1} 
                  onChange={e => updateSettings({ notificationDay: parseInt(e.target.value) })}
                  className={inputCls + " text-sm font-mono mt-1"}
                >
                  <option value={1}>Montag</option>
                  <option value={2}>Dienstag</option>
                  <option value={3}>Mittwoch</option>
                  <option value={4}>Donnerstag</option>
                  <option value={5}>Freitag</option>
                  <option value={6}>Samstag</option>
                  <option value={0}>Sonntag</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Uhrzeit</label>
                <input 
                  type="time" 
                  value={settings.notificationTime || '18:00'} 
                  onChange={e => updateSettings({ notificationTime: e.target.value })}
                  className={inputCls + " text-sm font-mono mt-1"}
                />
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-stone-200/60 space-y-2">
            <label className="flex items-center gap-2 py-1.5 cursor-pointer">
              <input 
                type="checkbox" 
                checked={!!settings.calorieReminderEnabled} 
                onChange={async e => {
                  const en = e.target.checked;
                  if (en && 'Notification' in window) {
                    await Notification.requestPermission();
                  }
                  updateSettings({ calorieReminderEnabled: en });
                }} 
                className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
              />
              <span className="text-sm font-semibold text-stone-800">Kalorien- &amp; Streak-Erinnerungen</span>
            </label>
            <p className="text-xs text-stone-500 leading-normal">
              Erinnert regelmäßig an Mahlzeiten (09:00, 13:00, 19:00) und warnt abends um 20:30 Uhr vor dem Verlust deines Streaks!
            </p>
          </div>
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <Grid size={15} /> Ansicht &amp; Navigation
        </div>
        <div className="space-y-3">
          <label className="flex items-start gap-2.5 py-1.5 cursor-pointer">
            <input 
              type="checkbox" 
              checked={settings.alwaysShowBottomNav !== false} 
              onChange={e => updateSettings({ alwaysShowBottomNav: e.target.checked })} 
              className="mt-0.5 rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
            />
            <div>
              <span className="text-sm font-medium text-stone-800">Navigationsleiste immer sichtbar</span>
              <p className="text-xs text-stone-500 mt-0.5 leading-normal">
                Die untere Buttonleiste (Plan, Kalorien, etc.) bleibt auch beim Öffnen von Rezepten auf dem Smartphone sichtbar, sodass man direkt zwischen den Bereichen wechseln kann.
              </p>
            </div>
          </label>
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <Sparkles size={15} className="text-amber-500" /> KI-Einstellungen
        </div>
        <p className="text-xs text-stone-500 leading-normal">
          API-Keys werden ausschließlich im Cloudflare Worker hinterlegt – niemals im Browser sichtbar.
        </p>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 font-mono uppercase tracking-wide">Gerät zuordnen</div>
        <div className="flex gap-2">
          {settings.people.map((p, i) => (
            <button key={i} onClick={() => switchProfile(i)} className={`flex-1 py-2 rounded-lg text-sm font-mono ${profile.personIndex === i ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}>{p.name}</button>
          ))}
        </div>
      </div>

      <div className={cardCls}>
        <div className="flex justify-between items-center mb-2">
          <div className="text-sm font-semibold font-mono uppercase tracking-wide">Kochbücher (physisch)</div>
          {settings.cookbooks.length > 1 && (
            <select 
              value={cookbookSort} 
              onChange={e => setCookbookSort(e.target.value)} 
              className="text-xs border-0 bg-transparent text-stone-500 font-mono focus:ring-0 focus:outline-none cursor-pointer hover:text-stone-900 pr-6 py-0.5"
            >
              <option value="date-desc">Neueste zuerst</option>
              <option value="date-asc">Älteste zuerst</option>
              <option value="alpha-asc">A-Z (aufsteigend)</option>
              <option value="alpha-desc">Z-A (absteigend)</option>
            </select>
          )}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 mb-2">
          <input value={cookbookInput} onChange={e => setCookbookInput(e.target.value)} placeholder="Titel hinzufügen" className={inputCls + " flex-1"} onKeyDown={e => e.key === 'Enter' && addCookbook()} />
          <div className="flex gap-2">
            <input value={cookbookAuthorInput} onChange={e => setCookbookAuthorInput(e.target.value)} placeholder="Autor (optional)" className={inputCls + " sm:w-44"} onKeyDown={e => e.key === 'Enter' && addCookbook()} />
            <button onClick={addCookbook} className="px-3 py-2 rounded-lg bg-stone-900 text-white flex-shrink-0" title="Kochbuch hinzufügen"><Plus size={16} /></button>
          </div>
        </div>

        {/* KI-Regal-Scan per Foto */}
        <div className="mb-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <label className={secondaryBtnCls + " cursor-pointer text-xs font-mono py-2 px-3 flex-1 min-w-[200px]"}>
              {shelfScanBusy ? (
                <><Loader2 size={14} className="animate-spin text-amber-600" /> KI analysiert Bücherregal im Hintergrund...</>
              ) : (
                <><Camera size={14} className="text-stone-700" /> <Sparkles size={13} className="text-amber-500" /> Regal fotografieren &amp; Bücher per KI erkennen</>
              )}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={shelfScanBusy}
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) handleShelfPhotoScan(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <p className="text-[11px] text-stone-400 mt-1">
            Fotografiere dein Kochbuch-Regal – die KI listet erkannte Bücher mit Autor im Hintergrund zur Auswahl auf.
          </p>
          {shelfScanError && (
            <div className="mt-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
              <span>{shelfScanError}</span>
              <button onClick={() => setShelfScanError(null)} className="text-rose-400 hover:text-rose-700 ml-2"><X size={14} /></button>
            </div>
          )}
        </div>

        {/* Erkannte Bücher aus dem Regal-Scan */}
        {shelfCandidates.length > 0 && (
          <div className="mb-3 p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-mono font-bold uppercase tracking-wide text-amber-900 flex items-center gap-1.5">
                <Sparkles size={13} className="text-amber-600" /> Erkannte Bücher ({shelfCandidates.length})
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAcceptAllShelfCandidates}
                  className="px-2.5 py-1 rounded-lg bg-stone-900 text-white text-[11px] font-mono font-semibold hover:bg-stone-800 flex items-center gap-1"
                >
                  <Check size={12} /> Alle übernehmen
                </button>
                <button
                  type="button"
                  onClick={() => setShelfCandidates([])}
                  className="px-2 py-1 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-100 text-[11px] font-mono"
                >
                  Verwerfen
                </button>
              </div>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
              {shelfCandidates.map(cand => (
                <div key={cand.id} className="p-2.5 bg-white rounded-lg border border-amber-200/80 shadow-2xs space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-[10px] font-mono uppercase text-stone-400 block">Titel</label>
                      <input
                        type="text"
                        value={cand.title}
                        onChange={e => handleUpdateShelfCandidate(cand.id, 'title', e.target.value)}
                        placeholder="Buchtitel"
                        className="w-full px-2 py-1 rounded border border-stone-200 text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-stone-900"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono uppercase text-stone-400 block">Autor</label>
                      <input
                        type="text"
                        value={cand.author}
                        onChange={e => handleUpdateShelfCandidate(cand.id, 'author', e.target.value)}
                        placeholder="Autor (optional)"
                        className="w-full px-2 py-1 rounded border border-stone-200 text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-stone-900"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {cand.author.trim() ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAcceptShelfCandidate(cand, 'both')}
                          disabled={!cand.title.trim()}
                          className="px-2.5 py-1 rounded-md bg-stone-900 text-white text-[11px] font-mono font-semibold hover:bg-stone-800 disabled:opacity-40 flex items-center gap-1"
                          title="Titel & Autor übernehmen"
                        >
                          <Check size={11} /> Titel &amp; Autor
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAcceptShelfCandidate(cand, 'title')}
                          disabled={!cand.title.trim()}
                          className="px-2 py-1 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 text-[11px] font-mono font-medium disabled:opacity-40"
                          title="Nur den Buchtitel übernehmen"
                        >
                          Nur Titel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAcceptShelfCandidate(cand, 'author')}
                          className="px-2 py-1 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 text-[11px] font-mono font-medium"
                          title="Nur den Autor übernehmen"
                        >
                          Nur Autor
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAcceptShelfCandidate(cand, 'title')}
                        disabled={!cand.title.trim()}
                        className="px-2.5 py-1 rounded-md bg-stone-900 text-white text-[11px] font-mono font-semibold hover:bg-stone-800 disabled:opacity-40 flex items-center gap-1"
                      >
                        <Check size={11} /> Übernehmen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRejectShelfCandidate(cand.id)}
                      className="ml-auto px-2 py-1 rounded-md text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 text-[11px] font-mono flex items-center gap-1"
                      title="Vorschlag ablehnen"
                    >
                      <X size={12} /> Ablehnen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1">
          {sortedCookbooks.map(c => {
            const val = typeof c === 'string' ? c : c.title;
            return (
              <div key={val} className="flex items-center justify-between px-3 py-2 bg-stone-50 rounded-lg text-sm">
                <span className="truncate pr-2">{val}</span>
                <button onClick={() => removeCookbook(c)} title="Entfernen" className="flex-shrink-0"><X size={14} className="text-stone-400 hover:text-rose-500" /></button>
              </div>
            );
          })}
          {settings.cookbooks.length === 0 && <div className="text-xs text-stone-400">Noch keine hinterlegt.</div>}
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 font-mono uppercase tracking-wide">Firefox-Favoriten: Rezepte</div>
        <p className="text-xs text-stone-500 mb-2">{bookmarksRecipes.length} Rezepte gespeichert – Grundlage für Direkt-Import.</p>
        <div className="flex gap-2 mb-4">
          <label className={secondaryBtnCls + " cursor-pointer"}>
            {bmBusy === 'recipes' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Aktualisieren
            <input type="file" accept=".html,.htm" className="hidden" onChange={e => e.target.files[0] && handleBookmarkUpload(e.target.files[0], 'recipes')} />
          </label>
          {bookmarksRecipes.length > 0 && <button onClick={clearBookmarksRecipes} className="px-3 rounded-lg border border-stone-300 text-stone-500 text-sm flex-shrink-0">Leeren</button>}
        </div>

        <div className="text-sm font-semibold mb-2 font-mono uppercase tracking-wide border-t border-stone-100 pt-3">Firefox-Favoriten: Seiten</div>
        <p className="text-xs text-stone-500 mb-2">{bookmarksPages.length} Koch-Webseiten gespeichert – Grundlage für Domänen-Suche im Wochenplaner.</p>
        <div className="flex gap-2">
          <label className={secondaryBtnCls + " cursor-pointer"}>
            {bmBusy === 'pages' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Aktualisieren
            <input type="file" accept=".html,.htm" className="hidden" onChange={e => e.target.files[0] && handleBookmarkUpload(e.target.files[0], 'pages')} />
          </label>
          {bookmarksPages.length > 0 && <button onClick={clearBookmarksPages} className="px-3 rounded-lg border border-stone-300 text-stone-500 text-sm flex-shrink-0">Leeren</button>}
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <Shield size={15} className="text-stone-700" /> Datenschutz &amp; Vorschauen
        </div>
        <label className="flex items-center gap-2 py-0.5 cursor-pointer select-none">
          <input 
            type="checkbox" 
            checked={!!settings.disableExternalScreenshots} 
            onChange={e => updateSettings({ disableExternalScreenshots: e.target.checked })} 
            className="rounded border-stone-300 text-stone-900 focus:ring-stone-900" 
          />
          <span className="text-xs font-mono font-medium text-stone-700">Keine Rezept-URLs an externe Screenshot-Dienste senden</span>
        </label>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <Cpu size={15} className="text-violet-600" /> KI-Modell
        </div>
        <p className="text-xs text-stone-500 mb-3">Gilt für alle KI-Funktionen: Rezeptsuche, Import, Foto-Analyse und Nährwerte.</p>
        <div className="flex gap-2 mb-3" role="radiogroup" aria-label="KI-Anbieter">
          {AI_PROVIDERS.map(p => (
            <button
              key={p.id}
              id={`ai-provider-${p.id}`}
              type="button"
              role="radio"
              aria-checked={aiConfig.provider === p.id}
              onClick={() => aiConfig.provider !== p.id && updateSettings({ aiProvider: p.id }).then(() => showToast(`KI-Anbieter: ${p.label}`))}
              className={`flex-1 py-2 px-2 rounded-lg text-left transition-colors ${aiConfig.provider === p.id ? 'bg-stone-900 text-white' : 'border border-stone-300 text-stone-700 hover:bg-stone-50'}`}
            >
              <div className="text-sm font-mono font-semibold">{p.label}</div>
              <div className={`text-[10px] font-mono ${aiConfig.provider === p.id ? 'text-stone-300' : 'text-stone-400'}`}>{p.description}</div>
            </button>
          ))}
        </div>
        {aiConfig.provider === 'openrouter' && (
          <div className="space-y-2 border-t border-stone-100 pt-3">
            <label htmlFor="openrouter-model-input" className={labelCls}>OpenRouter-Modell</label>
            <input
              id="openrouter-model-input"
              type="text"
              value={modelInput}
              onChange={e => setModelInput(e.target.value)}
              onBlur={e => saveOpenRouterModel(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
              placeholder={DEFAULT_OPENROUTER_MODEL}
              spellCheck={false}
              autoCapitalize="off"
              className={inputCls + " font-mono text-xs"}
            />
            <div className="flex flex-wrap gap-1.5">
              {OPENROUTER_MODEL_PRESETS.map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => { setModelInput(m.id); saveOpenRouterModel(m.id); }}
                  className={`px-2 py-1 rounded-full text-[11px] font-mono border ${aiConfig.model === m.id ? 'bg-violet-50 border-violet-300 text-violet-700' : 'border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-stone-400">
              Beliebige Modell-ID von <a href="https://openrouter.ai/models" target="_blank" rel="noopener noreferrer" className="underline">openrouter.ai/models</a> möglich. Für Foto-Funktionen muss das Modell Bilder unterstützen.
            </p>
          </div>
        )}
      </div>

      <div className={cardCls}>
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold flex items-center gap-2 font-mono uppercase tracking-wide">
            <Globe size={15} className="text-emerald-600" /> MCP-Server (Agenten-Anbindung)
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.mcpEnabled !== false}
              onChange={e => updateSettings({ mcpEnabled: e.target.checked })}
              className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
            />
            <span className="text-xs font-mono text-stone-700">Aktiv</span>
          </label>
        </div>
        <p className="text-xs text-stone-500 leading-normal mb-3">
          Verbinde KI-Agenten (wie Antigravity) direkt mit deiner <strong>Einkaufsliste</strong> (z. B. für automatische Bestellungen bei Rewe Lieferservice oder Picnic inkl. Abhaken), deinen <strong>Rezepten mit Datum</strong> und dem <strong>Kalorien-Tracker</strong>.
        </p>

        <div className="space-y-3">
          <div>
            <label className={labelCls}>MCP-Zugriffsschlüssel</label>
            <div className="flex gap-1.5 mt-1">
              <input
                type={showMcpKey ? 'text' : 'password'}
                readOnly
                value={settings.mcpApiKey || ''}
                placeholder="Noch kein Schlüssel generiert"
                className={inputCls + " font-mono text-xs bg-stone-50 flex-1"}
              />
              {settings.mcpApiKey && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowMcpKey(v => !v)}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-stone-600 hover:bg-stone-50 text-xs font-mono flex-shrink-0"
                  >
                    {showMcpKey ? 'Verbergen' : 'Zeigen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyTextToClipboard(settings.mcpApiKey, 'MCP-Schlüssel')}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-mono flex items-center gap-1 flex-shrink-0"
                    title="Schlüssel kopieren"
                  >
                    <Copy size={13} />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={generateNewMcpKey}
                className="px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-mono font-semibold hover:bg-stone-800 flex-shrink-0"
              >
                {settings.mcpApiKey ? 'Neu' : 'Generieren'}
              </button>
            </div>
          </div>

          <div className="border-t border-stone-100 pt-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className={labelCls}>Konfiguration für Antigravity (mcp_config.json)</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setMcpConfigTab('remote')}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono ${mcpConfigTab === 'remote' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}
                >
                  Remote HTTP
                </button>
                <button
                  type="button"
                  onClick={() => setMcpConfigTab('stdio')}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono ${mcpConfigTab === 'stdio' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}
                >
                  Lokal (Stdio)
                </button>
              </div>
            </div>

            <pre className="p-2.5 rounded-lg bg-stone-900 text-stone-100 text-[11px] font-mono overflow-x-auto leading-relaxed select-all">
              {mcpConfigTab === 'remote' ? remoteMcpConfigJson : stdioMcpConfigJson}
            </pre>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  copyTextToClipboard(
                    mcpConfigTab === 'remote' ? remoteMcpConfigJson : stdioMcpConfigJson,
                    'MCP-Konfiguration'
                  )
                }
                className={secondaryBtnCls + " py-1.5 text-xs font-mono flex-1"}
              >
                <Copy size={13} /> JSON-Config kopieren
              </button>
              {settings.mcpApiKey && (
                <button
                  type="button"
                  onClick={() => copyTextToClipboard(remoteMcpUrl, 'MCP-Endpunkt-URL')}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-mono flex items-center gap-1.5"
                >
                  <ExternalLink size={13} /> URL kopieren
                </button>
              )}
            </div>

            <div className="text-[11px] text-stone-500 bg-stone-50 rounded-lg p-2.5 space-y-1">
              <div className="font-mono font-semibold text-stone-700 uppercase text-[10px]">Bereitgestellte MCP-Tools:</div>
              <div className="font-mono text-[11px] text-stone-600">
                • <strong>Einkaufsliste:</strong> get_shopping_list, add_shopping_items, check_shopping_items, update_shopping_item_details, remove_shopping_items
              </div>
              <div className="font-mono text-[11px] text-stone-600">
                • <strong>Rezepte &amp; Datum:</strong> get_mealplan_with_recipes, get_recipes, schedule_meal
              </div>
              <div className="font-mono text-[11px] text-stone-600">
                • <strong>Kalorien &amp; Streak:</strong> get_calories_summary, log_calorie_entry
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <Sparkles size={15} className="text-amber-500" /> Jahresrückblick &amp; Statistiken
        </div>
        <div className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={testCodeInput}
              onChange={e => setTestCodeInput(e.target.value)}
              placeholder="TISCHPLAN-REWIND"
              className={inputCls + " text-xs font-mono uppercase"}
              onKeyDown={e => e.key === 'Enter' && handleTestCodeSubmit()}
            />
            <button
              type="button"
              onClick={handleTestCodeSubmit}
              className="px-3 py-2 bg-stone-900 text-white rounded-lg text-xs font-mono font-semibold uppercase flex-shrink-0 active:scale-95"
            >
              Öffnen
            </button>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => openRewindModal(new Date().getFullYear(), true)}
              className="flex-1 py-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-mono font-medium text-stone-700 flex items-center justify-center gap-1.5"
            >
              <Sparkles size={13} className="text-amber-500" /> Rückblick {new Date().getFullYear()} ansehen
            </button>
            <button
              type="button"
              onClick={handleClearStats}
              className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-mono"
              title="Gespeicherte Statistiken löschen"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      </div>

      <div className={cardCls}>
        <div className="text-sm font-semibold mb-2 flex items-center gap-2 font-mono uppercase tracking-wide">
          <Download size={15} className="text-emerald-600" /> Daten-Export &amp; Import (Backup)
        </div>
        <p className="text-xs text-stone-500 mb-3 leading-normal">
          Sichere alle Daten (Einstellungen, Rezepte, Speisepläne, Einkaufsliste, Kalorientagebuch &amp; Gewichtsverlauf) als JSON-Backup oder exportiere Tagebuch &amp; Gewicht als CSV.
        </p>

        <div className="space-y-2">
          <button
            type="button"
            disabled={transferBusy}
            onClick={handleExportJsonBackup}
            className={primaryBtnCls}
          >
            {transferBusy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Vollständiges Backup exportieren (JSON)
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={transferBusy}
              onClick={handleExportCaloriesCsv}
              className={secondaryBtnCls + " py-2 text-xs font-mono"}
            >
              <Download size={13} /> Kalorien-Tagebuch (CSV)
            </button>
            <button
              type="button"
              disabled={transferBusy}
              onClick={handleExportWeightCsv}
              className={secondaryBtnCls + " py-2 text-xs font-mono"}
            >
              <Download size={13} /> Gewichtsverlauf (CSV)
            </button>
          </div>

          <div className="pt-2 border-t border-stone-100">
            <label className={secondaryBtnCls + " cursor-pointer py-2 text-xs font-mono"}>
              {transferBusy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              Backup (.json) oder CSV importieren
              <input
                type="file"
                accept=".json,.csv"
                className="hidden"
                disabled={transferBusy}
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) handleImportFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {pendingBackup && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
              <div className="font-semibold text-amber-900">
                Backup erkannt (v{pendingBackup.summary.version})
              </div>
              <div className="text-amber-800 font-mono text-[11px] space-y-0.5">
                <div>• Rezepte: {pendingBackup.summary.recipesCount} · Speiseplan-Tage: {pendingBackup.summary.mealplanDaysCount}</div>
                <div>• Kalorien-Tage: {pendingBackup.summary.calorieDaysCount} · Gewichtseinträge: {pendingBackup.summary.weightEntriesCount}</div>
                <div>• Einkaufsliste: {pendingBackup.summary.shoppingItemsCount} Einträge</div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => executeBackupImport('merge')}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-semibold text-xs"
                >
                  Zusammenführen (Merge)
                </button>
                <button
                  type="button"
                  disabled={transferBusy}
                  onClick={() => executeBackupImport('replace')}
                  className="flex-1 py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-mono font-semibold text-xs"
                >
                  Überschreiben
                </button>
                <button
                  type="button"
                  onClick={() => setPendingBackup(null)}
                  className="py-2 px-3 rounded-lg border border-amber-300 text-amber-900 font-mono text-xs"
                >
                  Abbrechen
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={cardCls + " bg-stone-50 border-dashed border-stone-300 text-center flex flex-col items-center justify-center p-4"}>
        <div className="text-xs text-stone-400 font-mono uppercase tracking-widest">Programmversion</div>
        <div className="text-lg font-bold text-stone-800 mt-1">v1.13.0</div>
        <div className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full mt-1.5 border border-emerald-100 uppercase tracking-wider font-mono">
          Codename: Nudelauflauf 🍝
        </div>
        <div className="text-[10px] text-stone-450 mt-2 font-mono uppercase leading-normal">
          Verlauf: v1.0.0 (Apfelkuchen) · v1.1.0 (Brokkoliauflauf) · v1.2.0 (Cacio e Pepe) · v1.3.6 (Dampfnudel) · v1.4.1 (Erbsensuppe) · v1.5.7 (Flammkuchen) · v1.6.0 (Gyros) · v1.7.3 (Hefezopf) · v1.8.22 (Ingwertee) · v1.9.1 (Jägermeister) · v1.10.19 (Kaiserschmarrn) · v1.11.7 (Lebkuchen) · v1.12.2 (Milchreis) · v1.13.0 (Nudelauflauf)
        </div>
      </div>

      {rewindData && (
        <RewindModal
          report={rewindData.report}
          year={rewindData.year}
          profileName={rewindData.profileName}
          onClose={() => setRewindData(null)}
        />
      )}
    </div>
  );
}

/* ---------------------------------- Reminder Modal ---------------------------------- */
function ReminderModal({ onClose, onAction }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-4">
      <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl space-y-4 border border-stone-200 animate-scale-up">
        <div className="flex items-center gap-3">
          <div className="bg-stone-100 p-2.5 rounded-full text-stone-700">
            <Bell size={24} className="animate-bounce" />
          </div>
          <div>
            <h3 className="font-semibold text-stone-800 font-mono uppercase tracking-wide text-xs">Erinnerung</h3>
            <p className="text-[10px] text-stone-400 font-mono">Tischplan Speiseplaner</p>
          </div>
        </div>
        <div className="text-stone-700 font-semibold text-base py-1">
          Rezepte in Tischplan eintragen
        </div>
        <div className="space-y-2 pt-2">
          <button 
            onClick={() => onAction('generate')} 
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-stone-900 text-white font-mono uppercase tracking-wide text-xs font-semibold hover:bg-stone-850 active:scale-[0.99]"
          >
            Plan automatisch generieren
          </button>
          <button 
            onClick={() => onAction('ok')} 
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-stone-300 text-stone-700 text-sm font-medium hover:bg-stone-50 active:scale-[0.99]"
          >
            OK
          </button>
          <button 
            onClick={() => onAction('snooze')} 
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs text-stone-450 hover:text-stone-900 hover:underline font-mono uppercase tracking-wider text-center"
          >
            Verschieben (1 Stunde)
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Move Meal Modal ---------------------------------- */
function MoveMealModal({ data, onClose }) {
  const { getDayPlan, saveDayPlan, recipes, showToast, triggerRefresh } = useApp();
  const [targetDate, setTargetDate] = useState(data.sourceDate);
  const [targetMeal, setTargetMeal] = useState(data.mealKey);
  const [targetCourse, setTargetCourse] = useState(data.courseKey);
  const [multiplier, setMultiplier] = useState(String(data.multiplier || 1));
  const [busy, setBusy] = useState(false);

  const recipe = recipes.find(r => r.id === data.recipeId);
  const isSameSlot = targetDate === data.sourceDate && targetMeal === data.mealKey && targetCourse === data.courseKey;

  const handleMove = async () => {
    if (!targetDate) return;
    setBusy(true);
    try {
      const parsedMultiplier = parseFloat(multiplier) || 1;

      if (isSameSlot) {
        const plan = await getDayPlan(data.sourceDate);
        if (!plan[targetMeal]) {
          plan[targetMeal] = { snack: null, main: null, dessert: null };
        }
        plan[targetMeal][targetCourse] = { recipeId: data.recipeId, multiplier: parsedMultiplier };
        await saveDayPlan(data.sourceDate, plan);
        showToast("Menge aktualisiert");
      } else {
        // 1. Remove from source
        const sourcePlan = await getDayPlan(data.sourceDate);
        if (sourcePlan[data.mealKey]) {
          sourcePlan[data.mealKey][data.courseKey] = null;
        }
        await saveDayPlan(data.sourceDate, sourcePlan);

        // 2. Add to target
        const targetPlan = await getDayPlan(targetDate);
        if (!targetPlan[targetMeal]) {
          targetPlan[targetMeal] = { snack: null, main: null, dessert: null };
        }
        targetPlan[targetMeal][targetCourse] = { recipeId: data.recipeId, multiplier: parsedMultiplier };
        await saveDayPlan(targetDate, targetPlan);
        showToast("Essen verschoben");
      }

      triggerRefresh();
      onClose();
    } catch (e) {
      console.error(e);
      showToast(isSameSlot ? "Speichern fehlgeschlagen" : "Verschieben fehlgeschlagen", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      const sourcePlan = await getDayPlan(data.sourceDate);
      if (sourcePlan[data.mealKey]) {
        sourcePlan[data.mealKey][data.courseKey] = null;
      }
      await saveDayPlan(data.sourceDate, sourcePlan);

      showToast("Essen gelöscht");
      triggerRefresh();
      onClose();
    } catch (e) {
      console.error(e);
      showToast("Löschen fehlgeschlagen", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-md max-h-full flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-stone-200 flex items-center justify-end flex-shrink-0">
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="p-4 space-y-4">
          <div>
            <div className="text-xs text-stone-400 font-mono uppercase">Gericht</div>
            <div className="text-sm font-semibold text-stone-850 mt-0.5">{recipe?.title || "Unbekannt"}</div>
          </div>
          <div>
            <label className={labelCls}>Menge (x-fach)</label>
            <input 
              type="number" 
              step="0.5" 
              min="0.1" 
              value={multiplier} 
              onChange={e => setMultiplier(e.target.value)} 
              className={inputCls + " mt-1 font-mono"} 
            />
          </div>
          <div>
            <label className={labelCls}>Ziel-Datum</label>
            <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} className={inputCls + " mt-1"} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Mahlzeit</label>
              <select value={targetMeal} onChange={e => setTargetMeal(e.target.value)} className={inputCls + " mt-1 bg-white"}>
                {MEAL_TIMES.map(mt => <option key={mt.key} value={mt.key}>{mt.label}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Gang</label>
              <select value={targetCourse} onChange={e => setTargetCourse(e.target.value)} className={inputCls + " mt-1 bg-white"}>
                {COURSES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={onClose} className={secondaryBtnCls} disabled={busy}>Abbrechen</button>
            <button onClick={handleDelete} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-sm font-medium active:scale-[0.99] disabled:opacity-40 hover:bg-rose-50/50" disabled={busy}>
              <Trash2 size={14} /> Löschen
            </button>
            <button onClick={handleMove} className={primaryBtnCls} disabled={busy || !targetDate}>
              {busy ? (isSameSlot ? "Speichere..." : "Verschiebe...") : (isSameSlot ? "Speichern" : "Verschieben")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- App ---------------------------------- */
export default function App() {
  const [loading, setLoading] = useState(true);
  const [recipes, setRecipes] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [profile, setProfile] = useState(null);
  const [mealplanIndex, setMealplanIndex] = useState({});
  const [bookmarksRecipes, setBookmarksRecipes] = useState([]);
  const [bookmarksPages, setBookmarksPages] = useState([]);
  const [tab, setTab] = useState('calendar');
  const [toast, setToast] = useState(null);
  const [addModal, setAddModal] = useState(null);
  const [recipeDetailModal, setRecipeDetailModal] = useState(null);
  const [moveMealModal, setMoveMealModal] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [plannerOpen, setPlannerOpen] = useState(false);

  const recipesRef = useRef([]);
  const settingsRef = useRef(settings);
  const mealplanIndexRef = useRef({});
  const settingsFallbackRef = useRef(false);

  useEffect(() => {
    recipesRef.current = recipes;
  }, [recipes]);

  useEffect(() => {
    settingsRef.current = settings;
    if (typeof window !== 'undefined') {
      window.__tischplan_disable_external_screenshots = Boolean(settings?.disableExternalScreenshots);
    }
  }, [settings]);

  useEffect(() => {
    mealplanIndexRef.current = mealplanIndex;
  }, [mealplanIndex]);

  useEffect(() => {
    (async () => {
      const [rRes, sRes, p, idx, bmRecipes, bmPages] = await Promise.all([
        storageGetDetailed('recipes', true, []),
        storageGetDetailed('settings', true, DEFAULT_SETTINGS),
        storageGet('profile', false, null),
        storageGet('mealplan_index', true, {}),
        storageGet('firefox_bookmarks_recipes', true, []),
        storageGet('firefox_bookmarks_pages', true, []),
      ]);
      const r = rRes.value;
      const s = sRes.value;
      settingsFallbackRef.current = sRes.source === 'fallback';
      if (!sRes.canPersist || !rRes.canPersist) {
        const failedRes = !sRes.canPersist ? sRes : rRes;
        setSyncStatus(
          failedRes.source === 'local-cache' ? SYNC_STATES.OFFLINE : SYNC_STATES.ERROR,
          failedRes.error || 'Cloud-Daten konnten nicht geladen werden'
        );
      }

      let settingsNext = s, recipesNext = r, persistSettings = false, persistRecipes = false;
      if (!settingsNext.cookbooks) {
        settingsNext = { ...settingsNext, cookbooks: [] };
        persistSettings = true;
      } else if (settingsNext.cookbooks.length > 0) {
        let migrated = false;
        const migratedCookbooks = settingsNext.cookbooks.map(c => {
          if (typeof c === 'string') {
            migrated = true;
            return { title: c, addedAt: Date.now() };
          }
          return c;
        });
        if (migrated) {
          settingsNext = { ...settingsNext, cookbooks: migratedCookbooks };
          persistSettings = true;
        }
      }
      if (!settingsNext.cookbookVolumes || settingsNext.cookbookVolumes.length === 0) {
        const vol = { id: uid(), title: settingsNext.coverTitle || 'Unser Kochbuch', startedAt: new Date().toISOString(), closedAt: null };
        settingsNext = { ...settingsNext, cookbookVolumes: [vol] };
        recipesNext = recipesNext.map(rec => rec.bookVolume ? rec : { ...rec, bookVolume: vol.id });
        persistSettings = true; persistRecipes = true;
      }
      const fixedRecipes = recipesNext.map(rec => {
        let updated = rec;
        let changed = false;
        if (!updated.id) { updated = { ...updated, id: uid() }; changed = true; }
        if (!('rating' in updated)) { updated = { ...updated, rating: null }; changed = true; }
        if (!('placeholder' in updated)) { updated = { ...updated, placeholder: false }; changed = true; }
        return changed ? updated : rec;
      });
      if (fixedRecipes.some((rec, i) => rec !== recipesNext[i])) { recipesNext = fixedRecipes; persistRecipes = true; }

      if (settingsNext.people && settingsNext.people.length > 0) {
        settingsNext = {
          ...settingsNext,
          people: settingsNext.people.map(p => ({
            ...p,
            showNutrition: p.showNutrition !== false,
          }))
        };
      }

      setRecipes(recipesNext); setSettings(settingsNext); setProfile(p); setMealplanIndex(idx);
      recipesRef.current = recipesNext;
      settingsRef.current = settingsNext;
      mealplanIndexRef.current = idx;
      setBookmarksRecipes(bmRecipes); setBookmarksPages(bmPages);
      setLoading(false);
      if (persistSettings && sRes.canPersist) await storageSet('settings', settingsNext, true);
      if (persistRecipes && rRes.canPersist) await storageSet('recipes', recipesNext, true);
    })();
  }, []);

  const showToast = (msg, type) => { setToast({ msg, type: type || 'info' }); setTimeout(() => setToast(null), 3000); };

  const addRecipe = async (recipe) => {
    const currentRecipes = recipesRef.current;
    const trimmedTitle = (recipe.title || '').trim().toLowerCase();
    const existing = currentRecipes.find(r => (r.title || '').trim().toLowerCase() === trimmedTitle);
    if (existing) {
      return existing;
    }
    const vol = currentOpenVolume(settings);
    const full = {
      rating: null, placeholder: false, photo: null,
      ...recipe,
      id: recipe.id || uid(),
      createdAt: recipe.createdAt || new Date().toISOString(),
      bookVolume: recipe.bookVolume || (vol && vol.id) || null,
    };
    const next = [...currentRecipes, full];
    setRecipes(next);
    recipesRef.current = next;
    await storageSet('recipes', next, true);
    return full;
  };
  const updateRecipe = async (id, patch) => {
    const next = recipesRef.current.map(r => r.id === id ? { ...r, ...patch } : r);
    setRecipes(next);
    recipesRef.current = next;
    await storageSet('recipes', next, true);
  };
  const deleteRecipe = async (id) => {
    const next = recipesRef.current.filter(r => r.id !== id);
    setRecipes(next);
    recipesRef.current = next;
    await storageSet('recipes', next, true);
  };
  const updateSettings = async (patch) => {
    const next = { ...settingsRef.current, ...patch };
    setSettings(next);
    settingsRef.current = next;
    if (settingsFallbackRef.current) {
      showToast('Einstellungen konnten beim Start nicht vom Server geladen werden – bitte Seite neu laden, bevor Änderungen gespeichert werden.', 'error');
      return;
    }
    await storageSet('settings', next, true);
  };
  const closeVolume = async (newTitle) => {
    const vols = settings.cookbookVolumes || [];
    const now = new Date().toISOString();
    const updatedVols = vols.map(v => v.closedAt ? v : { ...v, closedAt: now });
    const newVol = { id: uid(), title: (newTitle && newTitle.trim()) || `Band ${vols.length + 1}`, startedAt: now, closedAt: null };
    await updateSettings({ cookbookVolumes: [...updatedVols, newVol] });
  };
  const chooseProfile = async (idx) => {
    const next = { personIndex: idx };
    setProfile(next);
    await storageSet('profile', next, false);
  };
  const saveDayPlan = useCallback(async (dk, plan) => {
    await storageSet(`mealplan:${dk}`, plan, true);
    const counts = mealTimeCounts(plan);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const nextIndex = { ...mealplanIndexRef.current };
    if (total > 0) nextIndex[dk] = counts; else delete nextIndex[dk];
    setMealplanIndex(nextIndex);
    mealplanIndexRef.current = nextIndex;
    await storageSet('mealplan_index', nextIndex, true);
  }, []);
  const getDayPlan = useCallback(async (dk) => {
    const raw = await storageGet(`mealplan:${dk}`, true, null);
    if (raw !== null) return raw;

    const curSettings = settingsRef.current || settings;
    if (curSettings && curSettings.recurringMealEnabled && curSettings.recurringMealDish && curSettings.recurringMealDish.trim()) {
      const nextMon = getNextWeekMonday();
      const nextMonKey = dateKey(nextMon);
      if (dk >= nextMonKey) {
        const [y, m, d] = dk.split('-').map(Number);
        const dayDate = new Date(y, m - 1, d);
        const dayOfWeek = dayDate.getDay(); // 0 = Sunday, 1 = Monday, ...
        const targetDays = Array.isArray(curSettings.recurringMealDays) ? curSettings.recurringMealDays : [1];

        if (targetDays.includes(dayOfWeek)) {
          const dishTitle = curSettings.recurringMealDish.trim();
          const saveAsRecipe = curSettings.recurringMealSaveAsRecipe !== false;
          const mealTime = curSettings.recurringMealTime || 'dinner';
          const course = curSettings.recurringMealCourse || 'main';

          let recipe = (recipesRef.current || []).find(r => (r.title || '').trim().toLowerCase() === dishTitle.toLowerCase());
          if (!recipe) {
            const vol = currentOpenVolume(curSettings);
            const newRecipe = {
              id: uid(),
              title: dishTitle,
              servings: 1,
              ingredients: [],
              steps: [],
              nutrition: null,
              photo: null,
              rating: null,
              placeholder: false,
              source: { type: 'manual', label: 'Vorbelegung' },
              doNotSaveInBook: !saveAsRecipe,
              createdAt: new Date().toISOString(),
              bookVolume: (saveAsRecipe && vol) ? vol.id : null,
            };
            const nextRecs = [...(recipesRef.current || []), newRecipe];
            setRecipes(nextRecs);
            recipesRef.current = nextRecs;
            await storageSet('recipes', nextRecs, true);
            recipe = newRecipe;
          }

          const prefilled = emptyDayPlan();
          prefilled[mealTime] = { ...prefilled[mealTime], [course]: { recipeId: recipe.id, multiplier: 1 } };
          await saveDayPlan(dk, prefilled);
          return prefilled;
        }
      }
    }
    return emptyDayPlan();
  }, [saveDayPlan, settings]);
  const triggerRefresh = useCallback(() => setRefreshKey(prev => prev + 1), []);
  const saveBookmarksRecipes = async (newLinks) => {
    const map = new Map(bookmarksRecipes.map(b => [b.url, b]));
    for (const l of newLinks) map.set(l.url, l);
    const merged = Array.from(map.values());
    setBookmarksRecipes(merged);
    await storageSet('firefox_bookmarks_recipes', merged, true);
  };
  const clearBookmarksRecipes = async () => {
    setBookmarksRecipes([]);
    await storageSet('firefox_bookmarks_recipes', [], true);
  };
  const saveBookmarksPages = async (newLinks) => {
    const map = new Map(bookmarksPages.map(b => [b.url, b]));
    for (const l of newLinks) map.set(l.url, l);
    const merged = Array.from(map.values());
    setBookmarksPages(merged);
    await storageSet('firefox_bookmarks_pages', merged, true);
  };
  const clearBookmarksPages = async () => {
    setBookmarksPages([]);
    await storageSet('firefox_bookmarks_pages', [], true);
  };

  const [showReminder, setShowReminder] = useState(false);

  // Handle actions from notifications (native or in-app)
  const handleNotificationAction = async (action) => {
    setShowReminder(false);
    if (action === 'generate') {
      setTab('calendar');
      setPlannerOpen(true);
    } else if (action === 'snooze') {
      const snoozeTime = Date.now() + 60 * 60 * 1000; // 1 hour
      await updateSettings({ snoozedUntil: snoozeTime });
      showToast('Erinnerung um 1 Stunde verschoben');
    } else if (action === 'ok') {
      setTab('calendar');
    }
  };

  // 1. Listen for URL search parameters (e.g. from opened notification link)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action) {
      handleNotificationAction(action);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [settings]);

  // 2. Listen for messages from Service Worker
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      const handler = (event) => {
        if (event.data && event.data.action) {
          handleNotificationAction(event.data.action);
        }
      };
      navigator.serviceWorker.addEventListener('message', handler);
      return () => navigator.serviceWorker.removeEventListener('message', handler);
    }
  }, [settings]);

  // 3. Background schedule check loop (checks every 15s)
  useEffect(() => {
    if (!settings.notificationEnabled) return;

    const interval = setInterval(async () => {
      const now = new Date();
      const currentDay = now.getDay(); // 0 = Sunday, 1 = Monday, etc.
      const currentHourMin = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

      let shouldNotify = false;

      // Regular check
      if (currentDay === parseInt(settings.notificationDay) && currentHourMin === settings.notificationTime) {
        const lastNotifiedDate = settings.lastNotifiedAt ? new Date(settings.lastNotifiedAt) : null;
        const alreadyNotified = lastNotifiedDate &&
          lastNotifiedDate.getDate() === now.getDate() &&
          lastNotifiedDate.getHours() === now.getHours() &&
          lastNotifiedDate.getMinutes() === now.getMinutes();

        if (!alreadyNotified) {
          shouldNotify = true;
        }
      }

      // Snooze check
      if (settings.snoozedUntil && Date.now() >= settings.snoozedUntil) {
        shouldNotify = true;
      }

      // Duolingo-style calorie reminder check
      if (settings.calorieReminderEnabled) {
        const times = settings.calorieReminderTimes || ['09:00', '13:00', '19:00', '20:30'];
        if (times.includes(currentHourMin)) {
          const todayIso = dateKey(now);
          const lastCalRemKey = `last_cal_rem_${todayIso}_${currentHourMin}`;
          if (!localStorage.getItem(lastCalRemKey)) {
            localStorage.setItem(lastCalRemKey, '1');
            try {
              for (let k = 0; k < localStorage.length; k++) {
                const kName = localStorage.key(k);
                if (kName && kName.startsWith('last_cal_rem_')) {
                  const segs = kName.split('_');
                  if (segs[3]) {
                    const diffDays = (now.getTime() - new Date(segs[3]).getTime()) / 86400000;
                    if (diffDays > 7) localStorage.removeItem(kName);
                  }
                }
              }
            } catch (pruneErr) {}
            const isLate = currentHourMin >= '20:00';
            const title = isLate ? 'Streak in Gefahr! 🔥' : 'Mahlzeit tracken 🥗';
            const body = isLate
              ? 'Vergiss nicht, dein Essen heute noch einzutragen, um deinen Streak zu sichern!'
              : 'Trage deine Mahlzeiten in Tischplan ein, um deine Nährwerte im Blick zu behalten.';

            if ('serviceWorker' in navigator && 'Notification' in window && Notification.permission === 'granted') {
              navigator.serviceWorker.ready.then(reg => {
                reg.showNotification(title, { body, icon: '/icon.svg', badge: '/icon.svg', tag: 'calorie-reminder' });
              });
            } else if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(title, { body });
            }
          }
        }
      }

      if (shouldNotify) {
        // Update notification state to prevent multiple fires
        await updateSettings({
          lastNotifiedAt: Date.now(),
          snoozedUntil: null
        });

        // Trigger native notification
        if ('serviceWorker' in navigator && 'Notification' in window && Notification.permission === 'granted') {
          const reg = await navigator.serviceWorker.ready;
          reg.showNotification('Rezepte in Tischplan eintragen', {
            body: 'Wochenplan verwalten oder automatisch generieren.',
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: 'tischplan-reminder',
            actions: [
              { action: 'generate', title: 'Plan automatisch generieren' },
              { action: 'ok', title: 'OK' },
              { action: 'snooze', title: 'Verschieben' }
            ],
            requireInteraction: true
          });
        }

        // Show in-app modal if active
        if (document.visibilityState === 'visible') {
          setShowReminder(true);
        }
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [settings]);

  if (loading) return <LoadingScreen />;
  if (!profile) return <ProfilePicker settings={settings} onChoose={chooseProfile} onUpdateSettings={updateSettings} />;

  const activePerson = settings.people?.[profile?.personIndex ?? 0];
  const isCaloriesEnabled = activePerson?.caloriesEnabled !== false;

  return (
    <AppCtx.Provider value={{
      recipes, settings, profile, setProfile, mealplanIndex,
      bookmarksRecipes, bookmarksPages,
      addRecipe, updateRecipe, deleteRecipe, updateSettings, closeVolume, showToast,
      openAddRecipe: setAddModal, getDayPlan, saveDayPlan,
      saveBookmarksRecipes, saveBookmarksPages,
      clearBookmarksRecipes, clearBookmarksPages,
      openRecipeDetail: setRecipeDetailModal,
      openMoveMeal: setMoveMealModal,
      refreshKey,
      triggerRefresh,
      plannerOpen, setPlannerOpen,
    }}>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #cookbook-print, #cookbook-print * { visibility: visible; }
          #cookbook-print { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>
      <div className="min-h-screen bg-stone-100 text-stone-800 font-sans pb-20">
        <TopBar />
        <main className="max-w-2xl mx-auto px-4 py-4">
          {tab === 'calendar' && <CalendarTab />}
          {tab === 'calories' && isCaloriesEnabled && (
            <CaloriesTab
              profile={profile}
              settings={settings}
              onUpdateSettings={updateSettings}
              getDayPlan={getDayPlan}
              storageGet={storageGet}
              storageSet={storageSet}
              showToast={showToast}
              callAI={callAI}
              recipes={recipes}
              mealplanIndex={mealplanIndex}
            />
          )}
          {tab === 'recipes' && <RecipesTab />}
          {tab === 'shopping' && <ShoppingTab />}
          {tab === 'cookbook' && <CookbookTab />}
          {tab === 'settings' && <SettingsTab />}
        </main>
        <BottomNav
          tab={tab}
          setTab={setTab}
          isCaloriesEnabled={isCaloriesEnabled}
          alwaysShow={settings.alwaysShowBottomNav !== false}
          onTabClick={() => {
            if (recipeDetailModal) setRecipeDetailModal(null);
          }}
        />
        {addModal && <AddRecipeModal onClose={() => setAddModal(null)} onSaved={addModal.onSaved} />}
        {recipeDetailModal && (
          <RecipeDetailModal
            recipe={recipeDetailModal.recipe}
            multiplier={recipeDetailModal.multiplier || 1}
            onClose={() => setRecipeDetailModal(null)}
          />
        )}
        {moveMealModal && (
          <MoveMealModal
            data={moveMealModal}
            onClose={() => setMoveMealModal(null)}
          />
        )}
        {showReminder && (
          <ReminderModal
            onClose={() => setShowReminder(false)}
            onAction={handleNotificationAction}
          />
        )}
        {toast && <Toast toast={toast} />}
      </div>
    </AppCtx.Provider>
  );
}
