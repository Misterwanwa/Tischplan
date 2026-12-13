// Cloudflare Pages Function – Offene Lebensmitteldatenbanken (Open Food Facts & USDA FoodData Central)
// Proxy vermeidet CORS-Probleme und hält einen optionalen USDA_API_KEY serverseitig.

import { parseOpenFoodFactsProduct, parseUsdaFood } from '../../src/modules/foodParsers.js';

function verifyOrigin(context) {
  const requestUrl = new URL(context.request.url);
  const origin = context.request.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== requestUrl.host && !originHost.endsWith('.pages.dev')) {
        return false;
      }
    } catch (_) {
      return false;
    }
  }
  return true;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function queryOpenFoodFacts(query, limit = 8) {
  const url = `https://de.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=${limit}&fields=code,product_name,product_name_de,generic_name,generic_name_de,brands,serving_size,image_front_small_url,nutriments`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'TischplanApp/1.13 (https://tischplan.pages.dev)' },
  });
  if (!res.ok) throw new Error(`Open Food Facts HTTP ${res.status}`);
  const data = await res.json();
  const products = Array.isArray(data?.products) ? data.products : [];
  return products
    .map(p => parseOpenFoodFactsProduct(p))
    .filter(item => item && (item.per100g.kcal > 0 || item.per100g.protein > 0 || item.per100g.carbs > 0 || item.per100g.fat > 0));
}

async function queryUsda(query, apiKey, limit = 8) {
  const key = apiKey || 'DEMO_KEY';
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(query)}&pageSize=${limit}&dataType=${encodeURIComponent('Foundation,SR Legacy,Survey (FNDDS),Branded')}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    if (res.status === 429) throw new Error('USDA API Limit erreicht (DEMO_KEY). Bitte kurz warten oder eigenen USDA_API_KEY setzen.');
    throw new Error(`USDA HTTP ${res.status}`);
  }
  const data = await res.json();
  const foods = Array.isArray(data?.foods) ? data.foods : [];
  return foods.map(f => parseUsdaFood(f)).filter(Boolean);
}

export async function onRequestGet(context) {
  if (!verifyOrigin(context)) {
    return new Response(JSON.stringify({ error: 'Cross-origin access denied' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=300',
  };

  const { searchParams } = new URL(context.request.url);
  const query = (searchParams.get('q') || '').trim();
  const source = (searchParams.get('source') || 'all').toLowerCase();

  if (query.length < 2 || query.length > 120) {
    return new Response(JSON.stringify({ error: 'Suchbegriff muss zwischen 2 und 120 Zeichen lang sein.' }), {
      status: 400,
      headers,
    });
  }

  const results = [];
  const warnings = [];
  const tasks = [];

  if (source === 'all' || source === 'off') {
    tasks.push(
      queryOpenFoodFacts(query, source === 'off' ? 12 : 7)
        .then(items => results.push(...items))
        .catch(err => warnings.push(`Open Food Facts: ${err.message}`))
    );
  }

  if (source === 'all' || source === 'usda') {
    tasks.push(
      queryUsda(query, context.env.USDA_API_KEY, source === 'usda' ? 12 : 7)
        .then(items => results.push(...items))
        .catch(err => warnings.push(`USDA: ${err.message}`))
    );
  }

  await Promise.all(tasks);

  return new Response(JSON.stringify({ query, source, results, warnings }), { headers });
}
