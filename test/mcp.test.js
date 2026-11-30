import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/mcp.js';
import { buildDeliveryOrderItem, handleMcpJsonRpc } from '../src/modules/mcpTools.js';

function createMockEnv(initialData = {}, envKey = undefined) {
  const store = new Map(Object.entries(initialData));
  const kv = {
    async get(key) {
      return store.has(key) ? JSON.stringify(store.get(key)) : null;
    },
    async put(key, value) {
      store.set(key, JSON.parse(value));
    },
  };
  return {
    store,
    env: {
      TISCHPLAN_STORAGE: kv,
      ...(envKey ? { TISCHPLAN_MCP_KEY: envKey } : {}),
    },
  };
}

test('MCP: Rejects unauthorized requests and accepts token via query or Bearer header', async () => {
  const { env } = createMockEnv({
    settings: { mcpEnabled: true, mcpApiKey: 'tp_mcp_secret123' },
  });

  // Missing token -> 401
  const resNoToken = await onRequestGet({
    request: new Request('https://tischplan.example/api/mcp'),
    env,
  });
  assert.equal(resNoToken.status, 401);

  // Wrong token -> 403
  const resBadToken = await onRequestGet({
    request: new Request('https://tischplan.example/api/mcp?key=wrong_key'),
    env,
  });
  assert.equal(resBadToken.status, 403);

  // Valid query token -> 200
  const resQueryOk = await onRequestGet({
    request: new Request('https://tischplan.example/api/mcp?key=tp_mcp_secret123'),
    env,
  });
  assert.equal(resQueryOk.status, 200);
  const info = await resQueryOk.json();
  assert.equal(info.status, 'ok');
  assert.ok(info.tools.some(t => t.name === 'get_shopping_list'));

  // Valid Authorization Bearer header -> 200
  const resBearerOk = await onRequestPost({
    request: new Request('https://tischplan.example/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tp_mcp_secret123',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    }),
    env,
  });
  assert.equal(resBearerOk.status, 200);
  const rpcInit = await resBearerOk.json();
  assert.equal(rpcInit.result.serverInfo.name, 'tischplan-mcp');
});

test('MCP: Shopping list tools for Rewe / Picnic ordering and checking off items', async () => {
  const { env, store } = createMockEnv({
    settings: { mcpEnabled: true, mcpApiKey: 'tp_mcp_test' },
    shopping_items_v2: [
      {
        id: 'item_1',
        name: 'Äpfel',
        category: 'Obst & Gemüse',
        details: ['1kg', 'Bio', 'Gala', 'aus Apfelkuchen'],
        detail: '1kg · Bio · Gala · aus Apfelkuchen',
        completed: false,
      },
      {
        id: 'item_2',
        name: 'Hafermilch',
        category: 'Milchprodukte & Eier',
        details: ['2l', 'Barista'],
        detail: '2l · Barista',
        completed: false,
      },
      {
        id: 'item_3',
        name: 'Butter',
        category: 'Milchprodukte & Eier',
        details: [],
        detail: '',
        completed: true,
      },
    ],
  });

  const callTool = async (name, args = {}) => {
    const res = await onRequestPost({
      request: new Request('https://tischplan.example/api/mcp?key=tp_mcp_test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 42,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
      env,
    });
    const body = await res.json();
    assert.equal(body.result.isError, false);
    return body.result.structuredContent;
  };

  // 1. Get active shopping list
  const list = await callTool('get_shopping_list');
  assert.equal(list.totalActiveCount, 2);
  assert.equal(list.items.length, 2);
  const apple = list.items.find(i => i.name === 'Äpfel');
  assert.equal(apple.quantityHint, '1kg');
  assert.equal(apple.searchQuery, 'Äpfel Bio Gala');
  assert.deepEqual(apple.recipeSources, ['aus Apfelkuchen']);

  // 2. Check off ordered items (e.g. after adding to Rewe/Picnic cart)
  const checkRes = await callTool('check_shopping_items', {
    namesOrIds: ['Äpfel'],
    completed: true,
  });
  assert.equal(checkRes.updatedCount, 1);
  assert.equal(checkRes.remainingActiveCount, 1);
  assert.equal(store.get('shopping_items_v2').find(i => i.name === 'Äpfel').completed, true);

  // 3. Add a new shopping item via MCP
  const addRes = await callTool('add_shopping_items', {
    items: [{ name: ' Vollkornnudeln ', category: 'Grundzutaten', details: ['500g', 'Bio'] }],
  });
  assert.equal(addRes.modifiedCount, 1);
  assert.equal(addRes.items[0].name, 'Vollkornnudeln');
  assert.equal(addRes.items[0].quantityHint, '500g');
});

test('MCP: Mealplan with dates and recipes + scheduling meals', async () => {
  const { env } = createMockEnv({
    settings: { mcpEnabled: true, mcpApiKey: 'tp_mcp_test' },
    recipes: [
      {
        id: 'rec_lasagne',
        title: 'Gemüse-Lasagne',
        servings: 4,
        nutrition: { kcal: 550, protein: 24, carbs: 60, fat: 22 },
        ingredients: [{ raw: '500 g Lasagneplatten' }, { raw: '400 g Zucchini' }],
        steps: ['Gemüse schneiden', 'Schichten und backen'],
      },
    ],
    mealplan_index: { '2026-12-01': { breakfast: 0, lunch: 0, dinner: 1 } },
    'mealplan:2026-12-01': {
      breakfast: { snack: null, main: null, dessert: null },
      lunch: { snack: null, main: null, dessert: null },
      dinner: { snack: null, main: { recipeId: 'rec_lasagne', multiplier: 1 }, dessert: null },
    },
  });

  const callTool = async (name, args = {}) => {
    const res = await onRequestPost({
      request: new Request('https://tischplan.example/api/mcp?key=tp_mcp_test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 99,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
      env,
    });
    const body = await res.json();
    assert.equal(body.result.isError, false);
    return body.result.structuredContent;
  };

  // Get mealplan for date range
  const mp = await callTool('get_mealplan_with_recipes', {
    startDate: '2026-12-01',
    endDate: '2026-12-02',
  });
  assert.equal(mp.totalPlannedMeals, 1);
  assert.equal(mp.days[0].meals[0].title, 'Gemüse-Lasagne');
  assert.equal(mp.days[0].meals[0].date, '2026-12-01');
  assert.equal(mp.days[0].plannedNutritionTotal.kcal, 550);

  // Get recipes with scheduled dates attached
  const recs = await callTool('get_recipes', { onlyScheduled: true });
  assert.equal(recs.returnedCount, 1);
  assert.equal(recs.recipes[0].scheduledDates[0].date, '2026-12-01');

  // Schedule a meal on 2026-12-02
  const sched = await callTool('schedule_meal', {
    date: '2026-12-02',
    mealTime: 'lunch',
    course: 'main',
    recipeIdOrTitle: 'Gemüse-Lasagne',
    multiplier: 2,
  });
  assert.equal(sched.success, true);
  assert.equal(sched.scheduledRecipe.id, 'rec_lasagne');
});

test('MCP: Calorie summary and logging calorie entries', async () => {
  const { env } = createMockEnv({
    settings: {
      mcpEnabled: true,
      mcpApiKey: 'tp_mcp_test',
      people: [
        { name: 'Kevin', waterTarget: 2.5, targets: { kcal: 2200, protein: 120, carbs: 240, fat: 70 } },
        { name: 'Partner', waterTarget: 2.0, targets: { kcal: 1800, protein: 80, carbs: 200, fat: 60 } },
      ],
    },
    calorie_logs_0: {
      '2026-11-30': {
        water: 1.5,
        burnedKcal: 200,
        meals: {
          breakfast: [{ id: 'm1', name: 'Porridge', kcal: 400, protein: 15, carbs: 65, fat: 8 }],
          lunch: [],
          dinner: [],
          snack: [],
        },
      },
    },
  });

  const callTool = async (name, args = {}) => {
    const res = await onRequestPost({
      request: new Request('https://tischplan.example/api/mcp?key=tp_mcp_test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 77,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
      env,
    });
    const body = await res.json();
    assert.equal(body.result.isError, false);
    return body.result.structuredContent;
  };

  // Log a dinner entry + water for Kevin
  const logRes = await callTool('log_calorie_entry', {
    person: 'Kevin',
    date: '2026-11-30',
    mealTime: 'dinner',
    name: 'Lachs mit Ofengemüse',
    kcal: 650,
    protein: 45,
    carbs: 35,
    fat: 32,
    isVegetable: true,
    addWaterLiters: 0.5,
  });
  assert.equal(logRes.success, true);
  assert.equal(logRes.waterLiters, 2.0);

  // Get summary for Kevin on 2026-11-30
  const summary = await callTool('get_calories_summary', {
    person: 'Kevin',
    startDate: '2026-11-30',
    endDate: '2026-11-30',
  });
  assert.equal(summary.profiles.length, 1);
  const kevinDay = summary.profiles[0].days[0];
  assert.equal(kevinDay.totals.kcal, 1050);
  assert.equal(kevinDay.totals.protein, 60);
  assert.equal(kevinDay.waterLiters, 2.0);
  assert.equal(kevinDay.remainingKcal, 2200 - 1050 + 200);
});
