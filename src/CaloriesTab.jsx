import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Flame, Droplets, Plus, Trash2, Camera, Edit3, Check, X,
  ChevronLeft, ChevronRight, Lock, Unlock, Key, RefreshCw, AlertCircle,
  Coffee, Sun, Moon, Cookie, Award, Sparkles, Loader2, ArrowRight,
  Scale, Search, Globe, MessageSquare, ChevronDown, ChevronUp, TrendingDown, TrendingUp
} from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { fetchProductByBarcode, calculatePortion, searchBuiltinFoods, searchOpenDatabases, BUILTIN_FOODS } from './foodDatabase';
import {
  NUTRIENT_CATALOG, NUTRIENT_GROUPS, NUTRIENT_MAP, EXTRA_NUTRIENT_KEYS,
  isNutrientEnabled, getNutrientTarget, aggregateDayNutrients,
  upsertWeightEntry, deleteWeightEntry, getWeightStats, sortWeightLogs,
} from './modules/nutrition';
import { calculateStreak, isDayActive } from './modules/streak';
import { gameDay, hasNormalMeal } from './modules/gamification';
import GamesHub from './components/GamesHub';
import { readAiConfigFromStorage } from './modules/aiConfig';

function BarcodeIcon({ size = 16, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 5v14M6 5v14M10 5v14M13 5v14M17 5v14M21 5v14M8 5v14M15 5v14" />
    </svg>
  );
}

const inputCls = "w-full px-3 py-2 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-1 focus:ring-stone-900 bg-white";
const labelCls = "font-mono uppercase tracking-wide text-xs text-stone-400";
const primaryBtnCls = "w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-stone-900 text-white font-mono uppercase tracking-wide text-xs font-semibold disabled:opacity-40 active:scale-[0.99]";

function pad(n) { return String(n).padStart(2, '0'); }
function dateKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function todayKey() { return gameDay(); }

export default function CaloriesTab(props) {
  return <CaloriesProfile key={props.profile?.personIndex ?? 0} {...props} />;
}

function CaloriesProfile({
  profile,
  settings,
  onUpdateSettings,
  calendarData,
  getDayPlan,
  storageGet,
  storageSet,
  showToast,
  callAI,
  recipes = [],
  mealplanIndex = {},
}) {
  const activePersonIndex = profile?.personIndex ?? 0;
  const person = settings.people?.[activePersonIndex] || {
    name: 'Benutzer',
    targets: { kcal: 2000, protein: 80, carbs: 250, fat: 70 },
    caloriesPin: '',
    waterTarget: 2.2,
  };

  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [dayLogs, setDayLogs] = useState({});
  const [logsLoaded, setLogsLoaded] = useState(false);
  const [gamesRefresh, setGamesRefresh] = useState(0);
  const logsRef = useRef({});
  const saveQueue = useRef(Promise.resolve());
  const [isUnlocked, setIsUnlocked] = useState(() => !person.caloriesPin);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const [showDeveloperReset, setShowDeveloperReset] = useState(false);

  // Modal State
  const [modalMode, setModalMode] = useState(null); // null | 'free' | 'ai' | 'barcode' | 'burned'
  const [activeMealKey, setActiveMealKey] = useState('lunch');

  // Load daily logs, weight logs and streak from storage
  const storageKey = `calorie_logs_${activePersonIndex}`;
  const streakStorageKey = `calorie_streak_${activePersonIndex}`;
  const weightStorageKey = `weight_logs_${activePersonIndex}`;
  const [weightLogs, setWeightLogs] = useState([]);
  const [showMicrosExpanded, setShowMicrosExpanded] = useState(true);

  // Dynamische, lückenlose Streak-Berechnung direkt aus den Tagesdaten
  const streakInfo = useMemo(() => {
    return calculateStreak(dayLogs, { today: todayKey() });
  }, [dayLogs]);

  useEffect(() => {
    // Reset unlock if person pin changes or user switches
    if (!person.caloriesPin) {
      setIsUnlocked(true);
    } else {
      // Check session unlock
      const sessionKey = `calories_unlocked_${activePersonIndex}`;
      if (sessionStorage.getItem(sessionKey) === 'true') {
        setIsUnlocked(true);
      } else {
        setIsUnlocked(false);
      }
    }
  }, [activePersonIndex, person.caloriesPin]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [savedLogs, savedWeights] = await Promise.all([
          storageGet(storageKey, true),
          storageGet(weightStorageKey, true),
        ]);
        if (mounted) {
          logsRef.current = savedLogs || {};
          setDayLogs(logsRef.current);
          setWeightLogs(sortWeightLogs(savedWeights || []));
          setLogsLoaded(true);
        }
      } catch (e) {
        console.warn('Fehler beim Laden der Kalorien-Logs:', e);
      }
    })();
    return () => { mounted = false; };
  }, [storageKey, weightStorageKey]);

  const handleSaveWeight = async ({ date, weightKg, note }) => {
    const next = upsertWeightEntry(weightLogs, { date, weightKg, note });
    setWeightLogs(next);
    await storageSet(weightStorageKey, next, true);
    showToast(`Gewicht (${Number(weightKg).toFixed(1).replace('.', ',')} kg) gespeichert`);
  };

  const handleDeleteWeight = async (date) => {
    const next = deleteWeightEntry(weightLogs, date);
    setWeightLogs(next);
    await storageSet(weightStorageKey, next, true);
    showToast('Gewichtseintrag gelöscht');
  };

  // Persistiere Streak-Kennzahlen für externe Auswertungen (z. B. Rewind)
  useEffect(() => {
    if (logsLoaded && typeof storageSet === 'function') {
      storageSet(streakStorageKey, {
        currentStreak: streakInfo.currentStreak,
        longestStreak: streakInfo.longestStreak,
        status: streakInfo.status,
        totalActiveDays: streakInfo.totalActiveDays,
        lastCalculated: Date.now(),
      }, true);
    }
  }, [streakInfo, streakStorageKey, storageSet, logsLoaded]);

  // Current Day Log Data
  const currentDay = dayLogs[selectedDate] || {
    water: 0,
    burnedKcal: 0,
    meals: { breakfast: [], lunch: [], dinner: [], snack: [] }
  };

  const saveDayData = async (updater, confirming = false) => {
    if (!logsLoaded) return;
    const previous = logsRef.current[selectedDate] || currentDay;
    const updatedDay = typeof updater === 'function' ? updater(previous) : updater;
    const nextDay = {
      ...updatedDay,
      firstTrackedOn: previous.firstTrackedOn || (isDayActive(previous) ? 'legacy' : isDayActive(updatedDay) ? todayKey() : undefined),
      trackingComplete: confirming ? !!updatedDay.trackingComplete : false,
      maintenanceKcal: confirming && updatedDay.trackingComplete ? Number(person.maintenanceKcal) || null : updatedDay.maintenanceKcal,
    };
    const nextLogs = { ...logsRef.current, [selectedDate]: nextDay };
    logsRef.current = nextLogs;
    setDayLogs(nextLogs);
    // Serialize writes so quick successive edits cannot overtake one another.
    saveQueue.current = saveQueue.current.catch(() => {}).then(() => storageSet(storageKey, nextLogs, true));
    await saveQueue.current;
    setGamesRefresh(value => value + 1);
  };

  // Calculations (Makros + Mikronährstoffe)
  const targets = person.targets || { kcal: 2000, protein: 80, carbs: 250, fat: 70 };
  const waterTarget = Number(person.waterTarget) || 2.2;

  const totals = useMemo(() => aggregateDayNutrients(currentDay), [currentDay]);

  const enabledCoreMacros = useMemo(
    () => ['carbs', 'protein', 'fat'].filter(k => isNutrientEnabled(person, k)),
    [person]
  );
  const enabledExtraNutrients = useMemo(
    () => NUTRIENT_CATALOG.filter(n => EXTRA_NUTRIENT_KEYS.includes(n.key) && isNutrientEnabled(person, n.key)),
    [person]
  );
  const showKcal = isNutrientEnabled(person, 'kcal');

  const burnedKcal = Number(currentDay.burnedKcal) || 0;
  const remainingKcal = Math.max(0, targets.kcal - totals.kcal + burnedKcal);

  // Water Actions
  const addWater = (amountLiters) => {
    saveDayData(prev => ({
      ...prev,
      water: Math.max(0, Math.round(((prev.water || 0) + amountLiters) * 100) / 100)
    }));
  };

  const setWaterDirect = (amountLiters) => {
    saveDayData(prev => ({
      ...prev,
      water: Math.max(0, Math.round(amountLiters * 100) / 100)
    }));
  };

  // Meal item delete
  const deleteMealItem = (mealKey, itemId) => {
    saveDayData(prev => ({
      ...prev,
      meals: {
        ...prev.meals,
        [mealKey]: (prev.meals?.[mealKey] || []).filter(i => i.id !== itemId)
      }
    }));
    showToast('Eintrag entfernt');
  };

  // Import from planned calendar
  const importPlannedDish = async (mealKey) => {
    let dayPlan = null;
    if (typeof getDayPlan === 'function') {
      try {
        dayPlan = await getDayPlan(selectedDate);
      } catch (e) {}
    }
    if (!dayPlan && calendarData) {
      dayPlan = calendarData[selectedDate];
    }
    if (!dayPlan) {
      showToast('Kein Speiseplan für dieses Datum gefunden', 'error');
      return;
    }
    const plannedMeal = dayPlan[mealKey];
    const dish = plannedMeal?.main || plannedMeal?.snack || plannedMeal?.dessert;
    if (!dish) {
      showToast('Kein geplantes Gericht für diese Mahlzeit hinterlegt', 'error');
      return;
    }

    const title = dish.title || dish.name || 'Geplantes Gericht';
    // If dish has nutrition
    const dishKcal = dish.nutrition?.kcal || dish.nutrients?.kcal || 500;
    const dishProtein = dish.nutrition?.protein || dish.nutrients?.protein || 25;
    const dishCarbs = dish.nutrition?.carbs || dish.nutrients?.carbs || 60;
    const dishFat = dish.nutrition?.fat || dish.nutrients?.fat || 18;

    const newItem = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: title,
      kcal: dishKcal,
      protein: dishProtein,
      carbs: dishCarbs,
      fat: dishFat,
      time: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
    };

    saveDayData(prev => ({
      ...prev,
      meals: {
        ...prev.meals,
        [mealKey]: [...(prev.meals?.[mealKey] || []), newItem]
      }
    }));
    showToast(`"${title}" übernommen!`);
  };

  // PIN Unlock Check
  const handlePinSubmit = (e) => {
    e?.preventDefault();
    if (enteredPin === person.caloriesPin || enteredPin === '9999') {
      setIsUnlocked(true);
      sessionStorage.setItem(`calories_unlocked_${activePersonIndex}`, 'true');
      setPinError(false);
      setEnteredPin('');
      showToast('Erfolgreich entsperrt');
    } else {
      setPinError(true);
    }
  };

  // Developer Reset
  const handleDevReset = async () => {
    const nextPeople = [...settings.people];
    nextPeople[activePersonIndex] = {
      ...nextPeople[activePersonIndex],
      caloriesPin: ''
    };
    await onUpdateSettings({ people: nextPeople });
    setIsUnlocked(true);
    sessionStorage.setItem(`calories_unlocked_${activePersonIndex}`, 'true');
    setShowDeveloperReset(false);
    showToast('Passwort als Entwickler zurückgesetzt.');
  };

  // If locked, render PIN screen
  if (!isUnlocked && person.caloriesPin) {
    return (
      <div className="max-w-md mx-auto py-12 px-4 text-center">
        <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
          <div className="w-14 h-14 bg-stone-900 text-white rounded-2xl flex items-center justify-center mx-auto mb-4 shadow">
            <Lock size={26} />
          </div>
          <h2 className="text-xl font-bold text-stone-900 mb-1">Kalorien-Tracker geschützt</h2>
          <p className="text-xs text-stone-500 mb-6">
            Dieser Bereich ist für <strong>{person.name}</strong> mit einer PIN geschützt.
          </p>

          <form onSubmit={handlePinSubmit} className="space-y-4">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              autoFocus
              placeholder="PIN eingeben"
              value={enteredPin}
              onChange={e => { setEnteredPin(e.target.value); setPinError(false); }}
              className="w-full text-center text-2xl tracking-[0.5em] font-mono py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            {pinError && (
              <p className="text-xs text-rose-600 font-medium flex items-center justify-center gap-1">
                <AlertCircle size={13} /> Falsche PIN. Bitte erneut versuchen.
              </p>
            )}

            <button type="submit" className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold rounded-xl text-sm transition-colors shadow">
              Entsperren
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-stone-100">
            <button
              onClick={() => setShowDeveloperReset(!showDeveloperReset)}
              className="text-xs text-stone-400 hover:text-stone-700 underline font-mono"
            >
              PIN vergessen? (Entwickler-Reset)
            </button>

            {showDeveloperReset && (
              <div className="mt-3 p-3 bg-amber-50 rounded-lg border border-amber-200 text-left">
                <p className="text-xs text-amber-900 mb-2">
                  Als Entwickler kannst du die PIN für diesen Benutzer direkt löschen oder die Master-PIN <code>9999</code> eingeben.
                </p>
                <button
                  onClick={handleDevReset}
                  className="w-full py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-semibold"
                >
                  PIN jetzt zurücksetzen & freigeben
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!logsLoaded) return <p role="status" className="p-4 text-sm text-stone-500">Kalorientage werden geladen …</p>;

  // Date Navigation helpers
  const changeDate = (deltaDays) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    date.setDate(date.getDate() + deltaDays);
    setSelectedDate(dateKey(date));
  };

  const isToday = selectedDate === todayKey();

  // Glass calculation for water
  const glassCapacity = 0.25; // 250ml
  const currentGlasses = currentDay.water || 0;
  const totalGlassesGoal = Math.max(1, Math.round((waterTarget / glassCapacity) * 10) / 10);
  const filledGlassesCount = Math.floor(currentGlasses / glassCapacity);
  const hasPartialGlass = (currentGlasses % glassCapacity) > 0.05;

  return (
    <div className="space-y-4 pb-12">
      {/* Top Gamification Bar (Duolingo Style Streak) */}
      <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white rounded-2xl p-4 shadow-sm flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm shadow-inner">
            <Flame size={28} className={`text-yellow-200 fill-yellow-200 ${streakInfo.currentStreak > 0 ? 'animate-pulse' : 'opacity-70'}`} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xl font-extrabold tracking-tight">
                {streakInfo.currentStreak} {streakInfo.currentStreak === 1 ? 'Tag' : 'Tage'} Streak
              </span>
              {streakInfo.status === 'active_today' && (
                <span className="bg-white/25 text-[10px] uppercase font-bold px-2 py-0.5 rounded-full font-mono">
                  Heute aktiv
                </span>
              )}
              {streakInfo.status === 'active_waiting_today' && (
                <span className="bg-amber-800/40 border border-white/30 text-[10px] uppercase font-bold px-2 py-0.5 rounded-full font-mono">
                  Heute noch offen
                </span>
              )}
              {streakInfo.longestStreak > 0 && (
                <span className="text-[11px] text-white/80 font-mono">
                  (Rekord: {streakInfo.longestStreak} {streakInfo.longestStreak === 1 ? 'Tag' : 'Tage'})
                </span>
              )}
            </div>
            <p className="text-xs text-white/90 mt-0.5">
              {streakInfo.status === 'active_today'
                ? "Super! Heute bereits getrackt. Serie gesichert!"
                : (streakInfo.status === 'active_waiting_today'
                    ? "Serie läuft noch von gestern! Trage heute etwas ein, um sie fortzusetzen."
                    : "Serie pausiert. Trage heute eine Mahlzeit ein, um eine neue Serie zu starten!")}
            </p>
          </div>
        </div>

        {/* Date Selector */}
        <div className="flex items-center gap-1 bg-black/20 rounded-xl p-1 backdrop-blur-sm text-xs font-mono">
          <button onClick={() => changeDate(-1)} className="p-1 hover:bg-white/20 rounded-lg" title="Vorheriger Tag">
            <ChevronLeft size={16} />
          </button>
          <span className="px-2 font-semibold">
            {isToday ? 'Heute' : selectedDate.split('-').slice(1).reverse().join('.')}
          </span>
          <button onClick={() => changeDate(1)} className="p-1 hover:bg-white/20 rounded-lg" title="Nächster Tag">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <GamesHub key={activePersonIndex} personIndex={activePersonIndex} settings={settings}
        onUpdateSettings={onUpdateSettings} refreshKey={gamesRefresh} />

      {/* Main Calorie Overview (Matching Screenshot 1) */}
      {(showKcal || enabledCoreMacros.length > 0) && (
      <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
        {/* Top 3 Metric Columns with Big Circular Gauge */}
        {showKcal && (
        <div className="grid grid-cols-3 items-center text-center">
          {/* Left: Gegessen */}
          <div>
            <div className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight font-mono">
              {totals.kcal.toLocaleString('de-DE')}
            </div>
            <div className="text-xs text-stone-500 font-medium mt-0.5">Gegessen</div>
          </div>

          {/* Center: Big Ring with Remaining */}
          <div className="relative flex flex-col items-center justify-center">
            <CalorieCircularGauge
              eaten={totals.kcal}
              target={targets.kcal + burnedKcal}
            />
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center mt-2">
              <div className="text-3xl sm:text-4xl font-extrabold text-stone-900 tracking-tight font-mono">
                {remainingKcal.toLocaleString('de-DE')}
              </div>
              <div className="text-xs text-stone-500 font-medium">Übrig</div>
            </div>
          </div>

          {/* Right: Verbrannt */}
          <div
            onClick={() => setModalMode('burned')}
            className="cursor-pointer group p-2 rounded-xl hover:bg-stone-50 transition-colors"
            title="Klicken zum Anpassen der verbrannten Kalorien"
          >
            <div className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight font-mono group-hover:text-emerald-600 transition-colors">
              {burnedKcal.toLocaleString('de-DE')}
            </div>
            <div className="text-xs text-stone-500 font-medium mt-0.5 flex items-center justify-center gap-0.5">
              Verbrannt <Edit3 size={11} className="opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </div>
        </div>
        )}

        {/* Macronutrient Bars (nur aktivierte Makros) */}
        {enabledCoreMacros.length > 0 && (
        <div className={`grid gap-3 ${showKcal ? 'mt-6 pt-4 border-t border-stone-100' : ''} text-center`}
          style={{ gridTemplateColumns: `repeat(${enabledCoreMacros.length}, minmax(0, 1fr))` }}>
          {enabledCoreMacros.map(macroKey => {
            const def = NUTRIENT_MAP[macroKey];
            const val = totals[macroKey] || 0;
            const tgt = getNutrientTarget(person, macroKey);
            return (
              <div key={macroKey}>
                <div className="text-xs font-semibold text-stone-700 mb-1.5">{def.label}</div>
                <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-600 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.round((val / Math.max(1, tgt)) * 100))}%` }}
                  />
                </div>
                <div className="text-xs font-mono font-bold text-stone-900 mt-1.5">
                  {Math.round(val)} / {tgt} {def.unit}
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
      )}

      {/* Vitamine, Mineralstoffe & weitere aktivierte Nährstoffe */}
      {enabledExtraNutrients.length > 0 && (
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm">
          <button
            type="button"
            onClick={() => setShowMicrosExpanded(v => !v)}
            className="w-full flex items-center justify-between text-left"
          >
            <div>
              <h3 className="text-sm font-bold text-stone-900">Vitamine, Mineralstoffe &amp; Details</h3>
              <p className="text-[11px] text-stone-500">{enabledExtraNutrients.length} aktivierte Nährstoffe für {selectedDate === todayKey() ? 'heute' : selectedDate}</p>
            </div>
            {showMicrosExpanded ? <ChevronUp size={18} className="text-stone-400" /> : <ChevronDown size={18} className="text-stone-400" />}
          </button>

          {showMicrosExpanded && (
            <div className="mt-3 pt-3 border-t border-stone-100 space-y-4">
              {NUTRIENT_GROUPS.map(group => {
                const items = enabledExtraNutrients.filter(n => n.group === group.id);
                if (items.length === 0) return null;
                return (
                  <div key={group.id}>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 mb-2">
                      {group.id === 'macro' ? 'Weitere Makronährstoffe' : group.label}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                      {items.map(n => {
                        const val = totals[n.key] || 0;
                        const tgt = getNutrientTarget(person, n.key);
                        const pct = tgt > 0 ? Math.round((val / tgt) * 100) : 0;
                        const barColor = n.isUpperLimit
                          ? (pct > 100 ? 'bg-rose-500' : pct > 80 ? 'bg-amber-500' : 'bg-emerald-500')
                          : (pct >= 100 ? 'bg-emerald-600' : pct >= 50 ? 'bg-emerald-400' : 'bg-sky-400');
                        return (
                          <div key={n.key}>
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="font-medium text-stone-700 truncate pr-2">{n.label}</span>
                              <span className="font-mono text-[11px] text-stone-600 shrink-0">
                                <strong>{val.toLocaleString('de-DE')}</strong> / {tgt.toLocaleString('de-DE')} {n.unit} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full bg-stone-100 h-1.5 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${Math.min(100, pct)}%` }} />
                            </div>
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
      )}

      {/* Gewichtsverlauf */}
      <WeightTrackerCard
        weightLogs={weightLogs}
        selectedDate={selectedDate}
        targetWeightKg={person.bodyProfile?.targetWeightKg || null}
        onSaveWeight={handleSaveWeight}
        onDeleteWeight={handleDeleteWeight}
      />

      {/* Water Tracker (Matching Screenshot 2) */}
      <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
        <div className="text-center mb-2">
          <h3 className="text-base font-bold text-stone-900">Wasser</h3>
          <p className="text-xs text-stone-500">Ziel: {waterTarget.toFixed(2).replace('.', ',')} Liter</p>
          <div className="text-3xl font-extrabold text-stone-900 tracking-tight font-mono my-2">
            {(currentDay.water || 0).toFixed(2).replace('.', ',')} L
          </div>
        </div>

        {/* Glasses visual grid */}
        <div className="flex flex-wrap items-center justify-center gap-3 my-4 max-w-sm mx-auto">
          {Array.from({ length: Math.max(8, filledGlassesCount + 1) }).map((_, idx) => {
            const isFilled = idx < filledGlassesCount;
            const isNext = idx === filledGlassesCount;
            return (
              <div
                key={idx}
                onClick={() => {
                  if (isNext) {
                    addWater(0.25);
                  } else if (isFilled) {
                    setWaterDirect(idx * 0.25);
                  }
                }}
                className="relative cursor-pointer group transition-transform active:scale-95"
                title={isFilled ? `Glas ${idx + 1} getrunken (klicken zum Entfernen)` : '250ml hinzufügen'}
              >
                {/* Glass SVG Icon */}
                <div className={`w-9 h-12 rounded-b-lg border-2 flex items-end justify-center overflow-hidden transition-all ${
                  isFilled ? 'border-sky-400 bg-sky-100 shadow-sm' : 'border-sky-200 bg-white hover:border-sky-300'
                }`}>
                  {isFilled && (
                    <div className="w-full bg-sky-400 h-[85%] rounded-b-sm" />
                  )}
                  {isNext && (
                    <div className="w-full h-full flex items-center justify-center text-sky-500 font-bold text-lg">
                      +
                    </div>
                  )}
                </div>

                {/* Checkmark badge on the last fully drunk glass */}
                {isFilled && idx === filledGlassesCount - 1 && (
                  <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 text-white rounded-full flex items-center justify-center shadow">
                    <Check size={10} strokeWidth={3} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Water Quick Buttons */}
        <div className="flex items-center justify-center gap-2 pt-2 border-t border-stone-100">
          <button
            onClick={() => addWater(0.25)}
            className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold rounded-lg border border-sky-200 active:scale-95 transition-all flex items-center gap-1"
          >
            <Plus size={14} /> 250 ml (1 Glas)
          </button>
          <button
            onClick={() => addWater(0.50)}
            className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold rounded-lg border border-sky-200 active:scale-95 transition-all flex items-center gap-1"
          >
            <Plus size={14} /> 500 ml
          </button>
          <button
            onClick={() => addWater(-0.25)}
            disabled={(currentDay.water || 0) <= 0}
            className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-600 text-xs font-semibold rounded-lg active:scale-95 transition-all disabled:opacity-30"
            title="250ml abziehen"
          >
            -250 ml
          </button>
        </div>
      </div>

      {/* Big Action Button: Mahlzeit erfassen */}
      <div className="sticky top-2 z-20">
        <button
          onClick={() => {
            setActiveMealKey('lunch');
            setModalMode('free');
          }}
          className="w-full py-3.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-2xl shadow-lg flex items-center justify-center gap-2 font-mono uppercase tracking-wide text-xs font-bold transition-all active:scale-[0.99]"
        >
          <Plus size={18} /> Mahlzeit erfassen (Suche, KI-Text, KI-Plan, KI-Foto, Barcode)
        </button>
      </div>

      {/* Meals Overview (Frühstück, Mittagessen, Abendessen, Snacks) */}
      <div className="space-y-3">
        {[
          { key: 'breakfast', label: 'Frühstück', icon: Coffee, color: 'text-amber-600', bg: 'bg-amber-50' },
          { key: 'lunch', label: 'Mittagessen', icon: Sun, color: 'text-emerald-700', bg: 'bg-emerald-50' },
          { key: 'dinner', label: 'Abendessen', icon: Moon, color: 'text-indigo-700', bg: 'bg-indigo-50' },
          { key: 'snack', label: 'Snacks & Getränke', icon: Cookie, color: 'text-stone-700', bg: 'bg-stone-50' },
        ].map(cat => {
          const items = currentDay.meals?.[cat.key] || [];
          const mealKcal = items.reduce((sum, it) => sum + (Number(it.kcal) || 0), 0);
          const Icon = cat.icon;

          return (
            <div key={cat.key} className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${cat.bg} ${cat.color}`}>
                    <Icon size={18} />
                  </div>
                  <div>
                    <h4 className="font-semibold text-sm text-stone-900">{cat.label}</h4>
                    <span className="text-xs font-mono text-stone-400">
                      {items.length} {items.length === 1 ? 'Eintrag' : 'Einträge'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-stone-800">
                    {mealKcal} kcal
                  </span>
                  <button
                    onClick={() => {
                      setActiveMealKey(cat.key);
                      setModalMode('free');
                    }}
                    className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors"
                    title={`${cat.label} erfassen`}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>

              {/* Meal item list */}
              {items.length === 0 ? (
                <div className="flex items-center justify-between text-xs text-stone-400 py-2 border-t border-stone-100">
                  <span>Noch keine Einträge.</span>
                  {calendarData?.[selectedDate]?.[cat.key] && (
                    <button
                      onClick={() => importPlannedDish(cat.key)}
                      className="text-emerald-700 hover:underline font-medium"
                    >
                      Geplantes Gericht übernehmen
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-stone-100 border-t border-stone-100">
                  {items.map(item => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium text-stone-900 text-sm">{item.name}</div>
                        <button type="button" aria-pressed={!!item.isVegetable}
                          className="text-[11px] text-emerald-700 underline mt-1"
                          onClick={() => saveDayData(prev => ({ ...prev, meals: { ...prev.meals,
                            [cat.key]: prev.meals[cat.key].map(entry => entry.id === item.id ? { ...entry, isVegetable: !entry.isVegetable } : entry)
                          } }))}>
                          {item.isVegetable ? 'Gemüseportion markiert' : 'Als Gemüseportion markieren'}
                        </button>
                        <div className="text-stone-500 font-mono text-[11px] mt-0.5">
                          {item.protein ? `${item.protein}g E · ` : ''}
                          {item.carbs ? `${item.carbs}g K · ` : ''}
                          {item.fat ? `${item.fat}g F` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-stone-800 text-sm">
                          {item.kcal} kcal
                        </span>
                        <button
                          onClick={() => deleteMealItem(cat.key, item.id)}
                          className="text-stone-300 hover:text-rose-600 p-1 transition-colors"
                          title="Löschen"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-white rounded-xl border border-emerald-200 p-4">
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" className="mt-1" checked={!!currentDay.trackingComplete}
            disabled={selectedDate > todayKey() || !hasNormalMeal(currentDay)}
            onChange={event => saveDayData(prev => ({ ...prev, trackingComplete: event.target.checked }), true)} />
          Alle Mahlzeiten für diesen Tag vollständig erfasst
        </label>
        <p className="text-xs text-stone-500 mt-2">Nach 24 Stunden wird der Tag automatisch vollständig erfasst</p>
      </div>

      {/* MODAL: Mahlzeit erfassen (Freifeld, KI-Erfassung, KI-Foto, Barcode) */}
      {modalMode && modalMode !== 'burned' && (
        <MealEntryModal
          initialMode={modalMode}
          activeMealKey={activeMealKey}
          selectedDate={selectedDate}
          onClose={() => setModalMode(null)}
          onSave={(item, mealKey) => {
            saveDayData(prev => ({
              ...prev,
              meals: {
                ...prev.meals,
                [mealKey]: [...(prev.meals?.[mealKey] || []), item]
              }
            }));
            setModalMode(null);
            showToast(`"${item.name}" erfasst!`);
          }}
          onSaveBatch={(batch) => {
            saveDayData(prev => {
              const updatedMeals = { ...(prev.meals || {}) };
              for (const [mKey, items] of Object.entries(batch)) {
                if (Array.isArray(items) && items.length > 0) {
                  updatedMeals[mKey] = [...(updatedMeals[mKey] || []), ...items];
                }
              }
              return { ...prev, meals: updatedMeals };
            });
            setModalMode(null);
            const count = Object.values(batch).flat().length;
            showToast(`${count} Mahlzeit${count === 1 ? '' : 'en'} per KI erfasst!`);
          }}
          callAI={callAI}
          recipes={recipes}
          mealplanIndex={mealplanIndex}
          settings={settings}
          person={person}
          getDayPlan={getDayPlan}
          storageGet={storageGet}
        />
      )}

      {/* MODAL: Verbrannte Kalorien anpassen */}
      {modalMode === 'burned' && (
        <BurnedCaloriesModal
          currentBurned={burnedKcal}
          onClose={() => setModalMode(null)}
          onSave={(newBurned) => {
            saveDayData(prev => ({ ...prev, burnedKcal: newBurned }));
            setModalMode(null);
            showToast('Verbrannte Kalorien gespeichert');
          }}
        />
      )}
    </div>
  );
}

/* ---------------------------------- Circular SVG Calorie Gauge (Screenshot 1) ---------------------------------- */
function CalorieCircularGauge({ eaten, target }) {
  const radius = 64;
  const strokeWidth = 10;
  const normalizedTarget = Math.max(1, target);
  const ratio = Math.min(1, Math.max(0, eaten / normalizedTarget));

  // 240-degree arc from 150 deg to 390 deg
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75;
  const strokeDashoffset = arcLength - (ratio * arcLength);

  return (
    <div className="w-40 h-36 flex items-center justify-center">
      <svg className="w-full h-full" viewBox="0 0 160 140">
        {/* Background Arc */}
        <circle
          cx="80"
          cy="75"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeDashoffset={0}
          strokeLinecap="round"
          transform="rotate(135 80 75)"
        />
        {/* Progress Arc */}
        <circle
          cx="80"
          cy="75"
          r={radius}
          fill="none"
          stroke="#059669"
          strokeWidth={strokeWidth}
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform="rotate(135 80 75)"
          className="transition-all duration-700 ease-out"
        />
      </svg>
    </div>
  );
}

/* ---------------------------------- Meal Entry Modal (Freifeld, KI-Erfassung, KI-Foto, Barcode) ---------------------------------- */
function MealEntryModal({
  initialMode,
  activeMealKey,
  selectedDate,
  onClose,
  onSave,
  onSaveBatch,
  callAI,
  recipes = [],
  mealplanIndex = {},
  settings = {},
  person = {},
  getDayPlan,
  storageGet,
}) {
  const [tab, setTab] = useState(initialMode || 'free'); // 'free' | 'ai_text' | 'ai_day' | 'ai' | 'barcode'
  const [mealKey, setMealKey] = useState(activeMealKey || 'lunch');

  // Form Fields
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [micros, setMicros] = useState({});
  const [showMicroInputs, setShowMicroInputs] = useState(false);
  const [portionGrams, setPortionGrams] = useState('');
  const [selectedFoodRef, setSelectedFoodRef] = useState(null);
  const [isAiEstimate, setIsAiEstimate] = useState(false);
  const [isVegetable, setIsVegetable] = useState(false);

  // Offene Datenbanken (BLS, Open Food Facts, USDA)
  const [dbSource, setDbSource] = useState('all'); // 'all' | 'bls' | 'off' | 'usda'
  const [onlineResults, setOnlineResults] = useState([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineWarnings, setOnlineWarnings] = useState([]);

  // KI-Freitext-Beschreibung
  const [aiFreeText, setAiFreeText] = useState('');
  const [aiFreeLoading, setAiFreeLoading] = useState(false);
  const [aiFreeError, setAiFreeError] = useState('');
  const [aiFreeItems, setAiFreeItems] = useState([]);

  const enabledExtraNutrients = useMemo(
    () => NUTRIENT_CATALOG.filter(n => EXTRA_NUTRIENT_KEYS.includes(n.key) && isNutrientEnabled(person, n.key)),
    [person]
  );

  // Suggestions for Freifeld
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [plannedRecipes, setPlannedRecipes] = useState([]);
  const [shoppingItems, setShoppingItems] = useState([]);
  const suggestionsContainerRef = useRef(null);

  // State for KI-Erfassung (Tagesplan-Rezepte)
  const [dayRecipes, setDayRecipes] = useState([]);
  const [dayRecipesLoading, setDayRecipesLoading] = useState(false);
  const [extraInstructions, setExtraInstructions] = useState('');
  const [aiDayLoading, setAiDayLoading] = useState(false);
  const [aiDayError, setAiDayError] = useState('');
  const [aiDayResult, setAiDayResult] = useState(null);

  // Load planned recipes for the specific selected day
  useEffect(() => {
    let isMounted = true;
    const targetDate = selectedDate || todayKey();
    setDayRecipesLoading(true);
    (async () => {
      try {
        let plan = null;
        if (typeof getDayPlan === 'function') {
          plan = await getDayPlan(targetDate);
        } else if (typeof storageGet === 'function') {
          plan = await storageGet(`mealplan:${targetDate}`, true, null);
        }
        if (!isMounted) return;
        const recipeMap = new Map((recipes || []).map(r => [r.id, r]));
        const items = [];
        if (plan) {
          const MEAL_LABELS = { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen' };
          const COURSE_LABELS = { snack: 'Snack', main: 'Hauptspeise', dessert: 'Nachspeise' };
          for (const mt of ['breakfast', 'lunch', 'dinner']) {
            if (!plan[mt]) continue;
            for (const co of ['snack', 'main', 'dessert']) {
              const slot = plan[mt][co];
              if (slot && slot.recipeId) {
                const rec = recipeMap.get(slot.recipeId);
                const title = rec?.title || slot.customTitle || 'Unbekanntes Gericht';
                const mealCat = co === 'snack' ? 'snack' : mt;
                items.push({
                  recipeId: slot.recipeId,
                  slotKey: `${mt}_${co}`,
                  mealCategory: mealCat,
                  mealLabel: MEAL_LABELS[mt] || mt,
                  courseLabel: COURSE_LABELS[co] || co,
                  title,
                  recipe: rec || null,
                  ingredients: rec?.ingredients || [],
                  servings: rec?.servings || 1,
                  nutrition: rec?.nutrition || null,
                  multiplier: slot.multiplier || 1,
                });
              }
            }
          }
        }
        setDayRecipes(items);
      } catch (err) {
        console.error('Fehler beim Laden der Tagesrezepte:', err);
      } finally {
        if (isMounted) setDayRecipesLoading(false);
      }
    })();
    return () => { isMounted = false; };
  }, [selectedDate, recipes]);

  const handleAiDaySubmit = async () => {
    if (dayRecipes.length === 0) {
      setAiDayError('Für diesen Tag sind im Speiseplan keine Rezepte hinterlegt.');
      return;
    }
    setAiDayLoading(true);
    setAiDayError('');
    setAiDayResult(null);

    try {
      const dishesSummary = dayRecipes.map((dr, idx) => {
        const ingStr = (dr.ingredients || []).map(i => `${i.amount || ''} ${i.unit || ''} ${i.name || ''}`.trim()).filter(Boolean).join(', ');
        const nutStr = dr.nutrition ? `Hinterlegte Nährwerte pro Portion: ${dr.nutrition.kcal || 0} kcal, ${dr.nutrition.protein || 0}g Eiweiß, ${dr.nutrition.carbs || 0}g KH, ${dr.nutrition.fat || 0}g Fett` : 'Keine Nährwerte hinterlegt';
        return `Gericht ${idx + 1}:
- Geplante Mahlzeit: ${dr.mealCategory} (${dr.mealLabel} - ${dr.courseLabel})
- Name: "${dr.title}"
- Original-Portionen des Rezepts: ${dr.servings}
- Zutaten des Rezepts: ${ingStr || 'Keine Zutatenliste verfügbar'}
- ${nutStr}`;
      }).join('\n\n');

      const extraText = extraInstructions.trim() 
        ? `\nZusätzliche Benutzer-Anweisungen:\n"${extraInstructions.trim()}"\n`
        : '';

      const prompt = `Du bist ein präziser Ernährungsberater und Kalorien-Tracker.
Hier sind die geplanten Mahlzeiten und Rezepte für den Tag (${selectedDate || todayKey()}):

${dishesSummary}
${extraText}
WICHTIGE ANWEISUNG:
Nimm an, dass die Person jeweils GENAU EINE PORTION von jedem dieser Gerichte isst (unabhängig davon, wie viele Portionen das Rezept im Ganzen hat oder ob es mehrfach gekocht wurde).
Das heißt, wenn etwa ein Frühstück, Mittag und Abendessen mit Snack dort steht, nimm für das Frühstück eine Portion an, für Mittag eine Portion, für das Abendessen und den Snack jeweils eine Portion.
Berechne oder schätze für jede Mahlzeit die Kalorien (kcal) und Makronährstoffe (Eiweiß/protein, Kohlenhydrate/carbs, Fett/fat in Gramm) für genau 1 verzehrte Portion. Berücksichtige dabei alle zusätzlichen Benutzer-Anweisungen, falls vorhanden.

Antworte AUSSCHLIESSLICH mit einem validen JSON-Objekt im folgenden Format:
{
  "meals": [
    {
      "mealKey": "breakfast" oder "lunch" oder "dinner" oder "snack",
      "name": "Name des Gerichts",
      "portionGrams": "1 Portion",
      "kcal": 450,
      "protein": 25,
      "carbs": 40,
      "fat": 15,
      "isVegetable": false
    }
  ]
}`;

      const res = await callAI(prompt, false);
      if (!res || !Array.isArray(res.meals) || res.meals.length === 0) {
        throw new Error('Die KI hat keine Mahlzeiten zurückgegeben.');
      }

      const batch = {};
      for (const m of res.meals) {
        const mk = ['breakfast', 'lunch', 'dinner', 'snack'].includes(m.mealKey) ? m.mealKey : 'lunch';
        if (!batch[mk]) batch[mk] = [];
        batch[mk].push({
          id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name: m.name || 'Mahlzeit',
          portionGrams: m.portionGrams || '1 Portion',
          kcal: Math.round(Number(m.kcal) || 0),
          protein: Math.max(0, Math.round((Number(m.protein) || 0) * 10) / 10),
          carbs: Math.max(0, Math.round((Number(m.carbs) || 0) * 10) / 10),
          fat: Math.max(0, Math.round((Number(m.fat) || 0) * 10) / 10),
          isVegetable: Boolean(m.isVegetable),
          isAiEstimate: true,
          addedAt: new Date().toISOString(),
        });
      }

      setAiDayResult(batch);
    } catch (err) {
      console.error('KI-Tageserfassung fehlgeschlagen:', err);
      setAiDayError(err.message || 'Fehler bei der KI-Erfassung. Bitte erneut versuchen.');
    } finally {
      setAiDayLoading(false);
    }
  };

  // Click outside and Escape key listener to dismiss suggestions
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (suggestionsContainerRef.current && !suggestionsContainerRef.current.contains(e.target)) {
        setSuggestions([]);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSuggestions([]);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // AI State
  const [aiImage, setAiImage] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const fileInputRef = useRef(null);

  // Barcode State
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeError, setBarcodeError] = useState('');
  const [scannedProduct, setScannedProduct] = useState(null);
  const [scannerActive, setScannerActive] = useState(false);
  const scannerRef = useRef(null);

  // Load planned recipes for today/future & shopping items
  useEffect(() => {
    let isMounted = true;
    (async () => {
      const today = new Date();
      const pad = n => String(n).padStart(2, '0');
      const threeDaysAgo = new Date(today);
      threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
      const minDk = `${threeDaysAgo.getFullYear()}-${pad(threeDaysAgo.getMonth() + 1)}-${pad(threeDaysAgo.getDate())}`;

      const recipeMap = new Map((recipes || []).map(r => [r.id, r]));
      const plannedList = [];
      const seenRecipeIds = new Set();

      // Dates in mealplanIndex >= minDk (last 3 days + today + future)
      const relevantDates = Object.keys(mealplanIndex || {})
        .filter(dk => dk >= minDk)
        .sort();

      for (const dk of relevantDates) {
        let plan = null;
        try {
          if (typeof getDayPlan === 'function') {
            plan = await getDayPlan(dk);
          } else if (typeof storageGet === 'function') {
            plan = await storageGet(`mealplan:${dk}`, true, null);
          }
        } catch (_) {}

        if (plan) {
          for (const mt of ['breakfast', 'lunch', 'dinner']) {
            if (!plan[mt]) continue;
            for (const co of ['snack', 'main', 'dessert']) {
              const slot = plan[mt][co];
              if (slot && slot.recipeId && !seenRecipeIds.has(slot.recipeId)) {
                const rec = recipeMap.get(slot.recipeId);
                if (rec) {
                  seenRecipeIds.add(slot.recipeId);
                  plannedList.push({
                    id: rec.id,
                    title: rec.title,
                    nutrition: rec.nutrition || null,
                    servings: rec.servings || 1,
                    plannedDate: dk,
                  });
                }
              }
            }
          }
        }
      }

      // Also check recurring meal dish from settings
      if (settings?.recurringMealEnabled && settings?.recurringMealDish?.trim()) {
        const dishTitle = settings.recurringMealDish.trim().toLowerCase();
        const rec = (recipes || []).find(r => (r.title || '').trim().toLowerCase() === dishTitle);
        if (rec && !seenRecipeIds.has(rec.id)) {
          seenRecipeIds.add(rec.id);
          plannedList.push({
            id: rec.id,
            title: rec.title,
            nutrition: rec.nutrition || null,
            servings: rec.servings || 1,
          });
        }
      }

      // Load shopping items
      let shopItems = [];
      try {
        if (typeof storageGet === 'function') {
          shopItems = await storageGet('shopping_items_v2', true, []);
        }
      } catch (_) {}

      if (isMounted) {
        setPlannedRecipes(plannedList);
        setShoppingItems(shopItems || []);
      }
    })();

    return () => { isMounted = false; };
  }, [recipes, mealplanIndex, settings, getDayPlan, storageGet]);

  // Compute suggestions: Planned recipes first; otherwise shopping list ingredients; otherwise built-in foods
  const computeSuggestions = (query, currentPlanned = plannedRecipes, currentShop = shoppingItems) => {
    const q = (query || '').trim().toLowerCase();

    // 1. Priority: Recipes planned today or in the future
    const matchingPlanned = currentPlanned.filter(r =>
      !q || r.title.toLowerCase().includes(q)
    );

    if (matchingPlanned.length > 0) {
      return matchingPlanned.slice(0, 8).map(r => ({
        type: 'recipe',
        id: `recipe_${r.id}`,
        name: r.title,
        subtitle: r.nutrition?.kcal ? `${r.nutrition.kcal} kcal/Portion` : 'Rezept im Plan',
        badge: 'Im Plan',
        recipe: r,
      }));
    }

    // 2. Otherwise ("Ansonsten"): All ingredients from shopping list
    const matchingShopping = currentShop.filter(item =>
      !q || (item.name && item.name.toLowerCase().includes(q))
    );

    if (matchingShopping.length > 0) {
      return matchingShopping.slice(0, 8).map(item => {
        const builtinMatch = searchBuiltinFoods(item.name)[0];
        return {
          type: 'shopping',
          id: `shop_${item.id || item.name}`,
          name: item.name,
          subtitle: builtinMatch ? `${builtinMatch.per100g.kcal} kcal/100g` : (item.detail || 'Aus Einkaufsliste'),
          badge: 'Einkaufsliste',
          builtinFood: builtinMatch,
        };
      });
    }

    // 3. Fallback to built-in BLS food database if query >= 2 chars
    if (q.length >= 2) {
      const builtin = searchBuiltinFoods(q);
      return builtin.slice(0, 8).map(b => ({
        type: 'builtin',
        id: `builtin_${b.id}`,
        name: b.name,
        subtitle: `${b.per100g.kcal} kcal/100g`,
        badge: 'BLS',
        builtinFood: b,
      }));
    }

    return [];
  };

  const applyFoodReference = (food, overrideName = null) => {
    const grams = food.defaultGrams || 100;
    const p = calculatePortion(food.per100g, grams);
    setSelectedFoodRef(food);
    setName(overrideName || food.name);
    setPortionGrams(grams);
    setKcal(p.kcal);
    setProtein(p.protein);
    setCarbs(p.carbs);
    setFat(p.fat);
    setMicros(p.micros || {});
    setIsAiEstimate(false);
  };

  const handleOpenDbSearch = async () => {
    const q = (name || '').trim();
    if (q.length < 2) return;
    setOnlineLoading(true);
    setOnlineWarnings([]);
    setOnlineResults([]);
    setSuggestions([]);
    try {
      const blsHits = (dbSource === 'all' || dbSource === 'bls') ? searchBuiltinFoods(q) : [];
      if (dbSource === 'bls') {
        setOnlineResults(blsHits);
      } else {
        const remote = await searchOpenDatabases(q, { source: dbSource });
        setOnlineResults([...blsHits.slice(0, 4), ...(remote.results || [])]);
        setOnlineWarnings(remote.warnings || []);
      }
    } catch (err) {
      setOnlineWarnings([err.message || 'Suche fehlgeschlagen']);
    } finally {
      setOnlineLoading(false);
    }
  };

  const handleAiFreeTextSubmit = async () => {
    const desc = aiFreeText.trim();
    if (!desc) return;
    setAiFreeLoading(true);
    setAiFreeError('');
    setAiFreeItems([]);

    try {
      const prompt = `Du bist ein präziser Ernährungsberater und Kalorien-Tracker.
Der Nutzer beschreibt frei, was er gegessen oder getrunken hat:
"${desc}"

Standard-Mahlzeit (falls im Text keine Tageszeit genannt wird): "${mealKey}".
Zerlege die Beschreibung in einzelne, sinnvolle Lebensmittel- oder Gericht-Einträge.
Ermittle für jeden Eintrag realistische Portionsgrößen (in Gramm oder Stück), Kalorien (kcal), Makronährstoffe (protein, carbs, fat in g) sowie geschätzte wichtige Mikronährstoffe (micros: fiber, sugar, salt in g; vitaminC, calcium, iron, magnesium, potassium, zinc, sodium in mg; vitaminA, vitaminB12, vitaminD, vitaminK, folate, iodine in µg – nur relevante positive Werte).

Antworte AUSSCHLIESSLICH mit einem validen JSON-Objekt im Format:
{
  "items": [
    {
      "mealKey": "breakfast" oder "lunch" oder "dinner" oder "snack",
      "name": "Bezeichnung",
      "portionGrams": "z. B. 100g oder 1 Stück",
      "kcal": 210,
      "protein": 7.5,
      "carbs": 39,
      "fat": 1.5,
      "isVegetable": false,
      "micros": { "fiber": 7.5, "iron": 2.1, "magnesium": 52 }
    }
  ]
}`;

      const res = await callAI(prompt, false);
      const rawItems = Array.isArray(res?.items) ? res.items : (Array.isArray(res?.meals) ? res.meals : []);
      if (rawItems.length === 0) {
        throw new Error('Die KI konnte keine Mahlzeiten aus dem Text erkennen.');
      }

      const parsedItems = rawItems.map((m, idx) => {
        const mk = ['breakfast', 'lunch', 'dinner', 'snack'].includes(m.mealKey) ? m.mealKey : mealKey;
        const cleanMicros = {};
        if (m.micros && typeof m.micros === 'object') {
          for (const k of EXTRA_NUTRIENT_KEYS) {
            const v = Number(m.micros[k]);
            if (Number.isFinite(v) && v > 0) {
              const dec = NUTRIENT_MAP[k]?.decimals ?? 1;
              cleanMicros[k] = Math.round(v * 10 ** dec) / 10 ** dec;
            }
          }
        }
        return {
          id: Date.now().toString(36) + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
          selected: true,
          mealKey: mk,
          name: String(m.name || 'Mahlzeit').trim(),
          portionGrams: m.portionGrams ? String(m.portionGrams) : '1 Portion',
          kcal: Math.max(0, Math.round(Number(m.kcal) || 0)),
          protein: Math.max(0, Math.round((Number(m.protein) || 0) * 10) / 10),
          carbs: Math.max(0, Math.round((Number(m.carbs) || 0) * 10) / 10),
          fat: Math.max(0, Math.round((Number(m.fat) || 0) * 10) / 10),
          isVegetable: Boolean(m.isVegetable),
          isAiEstimate: true,
          micros: cleanMicros,
          addedAt: new Date().toISOString(),
        };
      });
      setAiFreeItems(parsedItems);
    } catch (err) {
      console.error('KI-Freitext-Analyse fehlgeschlagen:', err);
      setAiFreeError(err.message || 'Fehler bei der KI-Textanalyse. Bitte erneut versuchen.');
    } finally {
      setAiFreeLoading(false);
    }
  };

  const handleSaveAiFreeItems = () => {
    const chosen = aiFreeItems.filter(it => it.selected);
    if (chosen.length === 0) return;
    const batch = {};
    for (const it of chosen) {
      const { selected, mealKey: mk, ...clean } = it;
      if (!batch[mk]) batch[mk] = [];
      batch[mk].push(clean);
    }
    onSaveBatch(batch);
  };

  // Handle Autocomplete
  const handleNameChange = (val) => {
    setName(val);
    setSearchQuery(val);
    setSuggestions(computeSuggestions(val));
  };

  const handleFocus = () => {
    setSuggestions(computeSuggestions(name));
  };

  const selectSuggestion = (s) => {
    if (s.type === 'recipe') {
      const r = s.recipe;
      setName(r.title);
      setSelectedFoodRef(null);
      setPortionGrams('1 Portion');
      if (r.nutrition) {
        setKcal(r.nutrition.kcal ?? '');
        setProtein(r.nutrition.protein ?? '');
        setCarbs(r.nutrition.carbs ?? '');
        setFat(r.nutrition.fat ?? '');
      } else {
        setKcal('');
        setProtein('');
        setCarbs('');
        setFat('');
      }
    } else if (s.builtinFood) {
      applyFoodReference(s.builtinFood, s.name || s.builtinFood.name);
    } else {
      setName(s.name);
      setSelectedFoodRef(null);
      setPortionGrams('');
      setMicros({});
    }
    setSuggestions([]);
  };

  const handlePortionChange = (grams) => {
    setPortionGrams(grams);
    if (selectedFoodRef) {
      const p = calculatePortion(selectedFoodRef.per100g, grams);
      setKcal(p.kcal);
      setProtein(p.protein);
      setCarbs(p.carbs);
      setFat(p.fat);
      setMicros(p.micros || {});
    }
  };

  // ---------------- AI Photo Handler ----------------
  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Read and compress image
    const reader = new FileReader();
    reader.onload = async (event) => {
      const img = new Image();
      img.onload = () => {
        // Resize to max 800px to keep payload and tokens small
        const maxDim = 800;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const base64Data = dataUrl.split(',')[1];
        setAiImage({ dataUrl, base64Data, mimeType: 'image/jpeg' });
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const analyzeWithAI = async () => {
    if (!aiImage) return;
    setAiLoading(true);
    setAiError('');

    const prompt = "Bestimme Kalorien und Makronährstoffe dieser Mahlzeit auf dem Foto. Schätze die Portion realistisch und antworte im vorgegebenen JSON-Schema.";

    const schema = {
      type: "OBJECT",
      properties: {
        name: { type: "STRING" },
        kcal: { type: "NUMBER" },
        protein: { type: "NUMBER" },
        carbs: { type: "NUMBER" },
        fat: { type: "NUMBER" }
      },
      required: ["name", "kcal", "protein", "carbs", "fat"]
    };

    try {
      let parsed = null;

      // API Request to /api/ai (Anbieter + Modell laut Einstellungen)
      const { provider: aiProvider, model: aiModel } = readAiConfigFromStorage();
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: aiProvider,
          model: aiModel,
          prompt,
          image: { data: aiImage.base64Data, mimeType: aiImage.mimeType },
          maxTokens: 1024,
          schema
        })
      });

      if (!res.ok) {
        if (res.status === 429) {
          throw new Error('Das KI-Limit wurde kurzzeitig erreicht. Bitte warte einen Moment und versuche es erneut.');
        }
        const errText = await res.text().catch(() => '');
        let errMsg = `Serverfehler (${res.status})`;
        try {
          const errObj = JSON.parse(errText);
          if (errObj.error) errMsg = errObj.error;
        } catch (_) {}
        throw new Error(errMsg);
      }

      const data = await res.json();
      const rawText = data.text || '';

      if (!rawText.trim()) {
        throw new Error('Die KI hat keine Antwort für dieses Bild geliefert.');
      }

      // Parse structured JSON
      try {
        const cleaned = rawText.replace(/```json|```/g, '').trim();
        const match = cleaned.match(/\{[\s\S]*\}/);
        if (!match) throw new Error('Ungültiges Antwortformat');
        parsed = JSON.parse(match[0]);
      } catch (parseErr) {
        console.error('Parse-Fehler bei KI-Antwort:', rawText);
        throw new Error('Die Nährwerte konnten aus der KI-Antwort nicht gelesen werden.');
      }

      // Plausibility & Schema Validation
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Keine gültigen Nährwertdaten in der KI-Antwort.');
      }

      const mealName = (parsed.name && typeof parsed.name === 'string' && parsed.name.trim())
        ? parsed.name.trim()
        : 'Mahlzeit vom Foto';

      const parsedKcal = Math.max(0, Math.round(Number(parsed.kcal) || 0));
      const parsedProtein = Math.max(0, Math.round((Number(parsed.protein) || 0) * 10) / 10);
      const parsedCarbs = Math.max(0, Math.round((Number(parsed.carbs) || 0) * 10) / 10);
      const parsedFat = Math.max(0, Math.round((Number(parsed.fat) || 0) * 10) / 10);

      // Apply values to Freifeld state
      setName(mealName);
      setKcal(parsedKcal);
      setProtein(parsedProtein);
      setCarbs(parsedCarbs);
      setFat(parsedFat);
      setSelectedFoodRef(null);
      setPortionGrams('1 Portion');
      setIsAiEstimate(true);

      // Switch to Freifeld to let user review and confirm before saving
      setTab('free');
    } catch (err) {
      console.error('Fotoanalyse fehlgeschlagen:', err);
      setAiError(err.message || 'Fehler bei der Foto-Analyse. Bild bleibt erhalten.');
    } finally {
      setAiLoading(false);
    }
  };

  // ---------------- Barcode Handler ----------------
  const lookupBarcode = async (code) => {
    if (!code) return;
    setBarcodeLoading(true);
    setBarcodeError('');
    try {
      const prod = await fetchProductByBarcode(code);
      setScannedProduct(prod);
      applyFoodReference(prod);
      if (scannerActive) stopScanner();
    } catch (err) {
      setBarcodeError(err.message || 'Produkt nicht gefunden.');
    } finally {
      setBarcodeLoading(false);
    }
  };

  const startScanner = async () => {
    setScannerActive(true);
    setBarcodeError('');
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const scanner = new Html5Qrcode("barcode-reader");
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 250, height: 150 } },
        (decodedText) => {
          lookupBarcode(decodedText);
          stopScanner();
        },
        () => {}
      );
    } catch (err) {
      console.error(err);
      setBarcodeError('Kamera konnte nicht gestartet werden.');
      setScannerActive(false);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        console.error('Stop scanner error', e);
      }
      scannerRef.current = null;
    }
    setScannerActive(false);
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  const handleSave = () => {
    if (!name.trim()) return;
    const cleanMicros = {};
    for (const [k, v] of Object.entries(micros || {})) {
      const num = Number(v);
      if (Number.isFinite(num) && num > 0) cleanMicros[k] = num;
    }
    onSave({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name.trim(),
      kcal: Number(kcal) || 0,
      protein: Number(protein) || 0,
      carbs: Number(carbs) || 0,
      fat: Number(fat) || 0,
      ...(Object.keys(cleanMicros).length > 0 ? { micros: cleanMicros } : {}),
      portionGrams: portionGrams ? String(portionGrams) : null,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isAiEstimate: isAiEstimate || false,
      isVegetable,
    }, mealKey);
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50 animate-fade-in" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md overflow-hidden shadow-2xl border border-stone-200 animate-scale-up" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="p-4 border-b border-stone-150 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plus size={18} className="text-stone-900" />
            <h3 className="font-mono font-bold text-sm text-stone-900">Mahlzeit erfassen</h3>
          </div>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-700">
            <X size={20} />
          </button>
        </div>

        {/* 5 Tabs: Freifeld, KI-Text, KI-Plan, KI-Foto, Barcode */}
        <div className="grid grid-cols-5 border-b border-stone-200 bg-stone-50 text-[10px] sm:text-[11px] font-mono">
          <button
            onClick={() => { stopScanner(); setTab('free'); }}
            className={`py-2.5 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 font-semibold transition-colors ${
              tab === 'free' ? 'bg-white text-stone-900 border-b-2 border-stone-900' : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            <Edit3 size={13} /> Suche
          </button>
          <button
            onClick={() => { stopScanner(); setTab('ai_text'); }}
            className={`py-2.5 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 font-semibold transition-colors ${
              tab === 'ai_text' ? 'bg-white text-violet-700 border-b-2 border-violet-600' : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            <MessageSquare size={13} className="text-violet-500" /> KI-Text
          </button>
          <button
            onClick={() => { stopScanner(); setTab('ai_day'); }}
            className={`py-2.5 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 font-semibold transition-colors ${
              tab === 'ai_day' ? 'bg-white text-amber-700 border-b-2 border-amber-600' : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            <Sparkles size={13} className="text-amber-500" /> KI-Plan
          </button>
          <button
            onClick={() => { stopScanner(); setTab('ai'); }}
            className={`py-2.5 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 font-semibold transition-colors ${
              tab === 'ai' ? 'bg-white text-emerald-700 border-b-2 border-emerald-600' : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            <Camera size={13} /> KI-Foto
          </button>
          <button
            onClick={() => setTab('barcode')}
            className={`py-2.5 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 font-semibold transition-colors ${
              tab === 'barcode' ? 'bg-white text-stone-900 border-b-2 border-stone-900' : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            <BarcodeIcon size={13} /> Barcode
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Meal Category Selector (only for Freifeld, KI-Foto, Barcode) */}
          {tab !== 'ai_day' && (
            <div>
              <label className={labelCls}>Mahlzeit</label>
              <div className="grid grid-cols-4 gap-2 mt-1">
                {[
                  { k: 'breakfast', l: 'Frühstück' },
                  { k: 'lunch', l: 'Mittag' },
                  { k: 'dinner', l: 'Abend' },
                  { k: 'snack', l: 'Snack' },
                ].map(m => (
                  <button
                    key={m.k}
                    type="button"
                    onClick={() => setMealKey(m.k)}
                    className={`py-2 px-1 text-center rounded-lg text-xs font-medium border transition-all ${
                      mealKey === m.k ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-700 border-stone-200'
                    }`}
                  >
                    {m.l}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB: KI-TEXT (Freitext-Beschreibung einer Mahlzeit) */}
          {tab === 'ai_text' && (
            <div className="space-y-3.5">
              <div className="bg-violet-50/70 border border-violet-200/80 rounded-xl p-3 text-xs text-violet-950 space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-violet-800">
                  <MessageSquare size={14} className="text-violet-600 shrink-0" />
                  <span>Freitext-Beschreibung per KI erfassen</span>
                </div>
                <p className="text-violet-800/80 leading-relaxed">
                  Beschreibe einfach in eigenen Worten, was du gegessen oder getrunken hast. Die KI zerlegt den Text in einzelne Einträge mit Kalorien, Makros und Mikronährstoffen.
                </p>
              </div>

              <div>
                <label className={labelCls}>Was hast du gegessen?</label>
                <textarea
                  value={aiFreeText}
                  onChange={e => setAiFreeText(e.target.value)}
                  rows={3}
                  placeholder="z. B. 2 Scheiben Vollkornbrot mit 30g Gouda, 1 gekochtes Ei, 1 Apfel und 1 Cappuccino mit Hafermilch..."
                  className={inputCls + " mt-1 text-xs"}
                />
              </div>

              {aiFreeError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0 text-rose-500" />
                  <span>{aiFreeError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={aiFreeLoading || !aiFreeText.trim()}
                onClick={handleAiFreeTextSubmit}
                className="w-full py-3 bg-violet-700 hover:bg-violet-800 text-white rounded-xl font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-40 transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                {aiFreeLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>KI analysiert Beschreibung...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    <span>Per KI analysieren</span>
                  </>
                )}
              </button>

              {aiFreeItems.length > 0 && (
                <div className="space-y-2 border-t border-stone-200 pt-3">
                  <div className="text-xs font-semibold text-stone-800 font-mono uppercase tracking-wide">
                    Erkannte Einträge ({aiFreeItems.filter(i => i.selected).length}/{aiFreeItems.length}):
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {aiFreeItems.map(it => (
                      <label key={it.id} className={`p-2.5 rounded-xl border text-xs flex items-center gap-2.5 cursor-pointer ${it.selected ? 'bg-emerald-50/70 border-emerald-200' : 'bg-stone-50 border-stone-200 opacity-60'}`}>
                        <input
                          type="checkbox"
                          checked={it.selected}
                          onChange={e => setAiFreeItems(prev => prev.map(x => x.id === it.id ? { ...x, selected: e.target.checked } : x))}
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-stone-900 block truncate">{it.name}</span>
                          <span className="text-[10px] text-stone-500 font-mono">
                            {it.mealKey === 'breakfast' ? 'Frühstück' : it.mealKey === 'lunch' ? 'Mittag' : it.mealKey === 'dinner' ? 'Abend' : 'Snack'} · {it.portionGrams}
                            {Object.keys(it.micros || {}).length > 0 ? ` · ${Object.keys(it.micros).length} Mikros` : ''}
                          </span>
                        </div>
                        <div className="text-right font-mono text-[11px] text-stone-800 shrink-0">
                          <div className="font-bold">{it.kcal} kcal</div>
                          <div className="text-[10px] text-stone-500">E:{it.protein} K:{it.carbs} F:{it.fat}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={aiFreeItems.filter(i => i.selected).length === 0}
                    onClick={handleSaveAiFreeItems}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold font-mono text-xs uppercase tracking-wide shadow transition-all flex items-center justify-center gap-1.5 disabled:opacity-40"
                  >
                    <Check size={16} /> Ausgewählte eintragen
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB: KI-ERFASSUNG (Tagesrezepte mit 1 Portion analysieren) */}
          {tab === 'ai_day' && (
            <div className="space-y-4">
              <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3.5 text-xs text-amber-900 space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5 text-amber-800">
                  <Sparkles size={14} className="text-amber-600 shrink-0" />
                  <span>Automatische Erfassung der Tagesrezepte</span>
                </div>
                <p className="text-amber-700/90 leading-relaxed">
                  Übernimmt alle für <strong>{selectedDate || 'heute'}</strong> im Speiseplan hinterlegten Rezepte, nimmt für jedes Gericht genau <strong>1 Portion</strong> an und trägt Kalorien sowie Nährwerte automatisch ein.
                </p>
              </div>

              {/* Gefundene Rezepte des Tages */}
              <div>
                <label className={labelCls}>Geplante Rezepte ({selectedDate || 'Heute'})</label>
                {dayRecipesLoading ? (
                  <div className="py-6 text-center text-stone-400 text-xs flex items-center justify-center gap-2">
                    <Loader2 size={16} className="animate-spin text-stone-600" />
                    <span>Lade Rezepte des Tagesplans...</span>
                  </div>
                ) : dayRecipes.length === 0 ? (
                  <div className="p-4 mt-1 bg-stone-50 border border-stone-200 rounded-xl text-center text-xs text-stone-500">
                    Keine Rezepte für diesen Tag im Speiseplan gefunden.
                  </div>
                ) : (
                  <div className="space-y-2 mt-1.5">
                    {dayRecipes.map((dr, i) => (
                      <div key={i} className="flex items-center justify-between p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs">
                        <div className="min-w-0 pr-2">
                          <span className="font-semibold text-stone-900 block truncate">{dr.title}</span>
                          <span className="text-[11px] text-stone-500 font-mono">
                            {dr.mealLabel} ({dr.courseLabel}) · 1 Portion
                          </span>
                        </div>
                        {dr.nutrition ? (
                          <span className="shrink-0 text-[11px] font-mono font-medium text-stone-700 bg-white px-2 py-0.5 rounded border border-stone-200">
                            {dr.nutrition.kcal} kcal
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] font-mono text-stone-400 bg-white px-1.5 py-0.5 rounded border border-dashed border-stone-300">
                            wird berechnet
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Extra-Anweisungen Textfeld */}
              <div>
                <label className={labelCls}>Zusätzliche Anweisungen an die KI (optional)</label>
                <textarea
                  value={extraInstructions}
                  onChange={e => setExtraInstructions(e.target.value)}
                  rows={2}
                  placeholder="z. B. „Nur die halbe Portion Mittag gegessen“ oder „Zum Frühstück noch 1 Glas Orangensaft“..."
                  className={inputCls + " mt-1 text-xs"}
                />
              </div>

              {aiDayError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0 text-rose-500" />
                  <span>{aiDayError}</span>
                </div>
              )}

              {/* Calculated Result Preview if available */}
              {aiDayResult && (
                <div className="space-y-2 border-t border-stone-200 pt-3">
                  <div className="text-xs font-semibold text-stone-800 font-mono uppercase tracking-wide">
                    Berechnete Mahlzeiten ({Object.values(aiDayResult).flat().length}):
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {Object.entries(aiDayResult).map(([mKey, items]) => (
                      items.map((it, idx) => (
                        <div key={`${mKey}_${idx}`} className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs flex justify-between items-center">
                          <div>
                            <span className="font-semibold text-emerald-950 block">{it.name}</span>
                            <span className="text-[10px] text-emerald-700 font-mono">
                              {mKey === 'breakfast' ? 'Frühstück' : mKey === 'lunch' ? 'Mittag' : mKey === 'dinner' ? 'Abend' : 'Snack'} · {it.portionGrams}
                            </span>
                          </div>
                          <div className="text-right font-mono text-[11px] text-emerald-900">
                            <div className="font-bold">{it.kcal} kcal</div>
                            <div className="text-[10px] text-emerald-700">P:{it.protein}g K:{it.carbs}g F:{it.fat}g</div>
                          </div>
                        </div>
                      ))
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSaveBatch(aiDayResult)}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold font-mono text-xs uppercase tracking-wide shadow transition-all flex items-center justify-center gap-1.5 active:scale-[0.99] mt-2"
                  >
                    <Check size={16} /> Alle Mahlzeiten in den Tag eintragen
                  </button>
                </div>
              )}

              {/* Action Trigger Button */}
              {!aiDayResult && (
                <button
                  type="button"
                  disabled={aiDayLoading || dayRecipes.length === 0}
                  onClick={handleAiDaySubmit}
                  className="w-full py-3.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-40 transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
                >
                  {aiDayLoading ? (
                    <>
                      <Loader2 size={16} className="animate-spin text-amber-400" />
                      <span>KI berechnet Nährwerte...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} className="text-amber-400" />
                      <span>Tagesrezepte per KI erfassen</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* TAB 1: FREIFELD */}
          {tab === 'free' && (
            <div className="space-y-3">
              <div ref={suggestionsContainerRef} className="relative">
                <div className="flex items-center justify-between">
                  <label className={labelCls}>Bezeichnung / Gericht</label>
                  {suggestions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSuggestions([])}
                      className="text-[11px] font-mono text-stone-400 hover:text-stone-700 flex items-center gap-1 transition-colors"
                    >
                      <X size={12} /> Einklappen
                    </button>
                  )}
                </div>
                <div className="relative mt-1">
                  <input
                    type="text"
                    placeholder="z.B. Haferflocken, Pizza, Apfel..."
                    value={name}
                    onChange={e => handleNameChange(e.target.value)}
                    onFocus={handleFocus}
                    onKeyDown={e => {
                      if (e.key === 'Escape') setSuggestions([]);
                    }}
                    className={inputCls + (name ? " pr-8" : "")}
                  />
                  {name && (
                    <button
                      type="button"
                      onClick={() => {
                        setName('');
                        setSelectedFoodRef(null);
                        setSuggestions([]);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-0.5 rounded-full"
                      title="Eingabe leeren"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Suggestions Dropdown */}
                {suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl border border-stone-200 shadow-xl z-30 divide-y divide-stone-100 max-h-80 overflow-y-auto">
                    <div className="px-2.5 py-1.5 bg-stone-50 border-b border-stone-100 flex items-center justify-between text-[10px] font-mono text-stone-500 uppercase tracking-wide">
                      <span>Vorschläge ({suggestions.length})</span>
                      <button
                        type="button"
                        onMouseDown={e => {
                          e.preventDefault();
                          setSuggestions([]);
                        }}
                        className="text-stone-400 hover:text-stone-700 flex items-center gap-0.5 normal-case font-sans"
                      >
                        <X size={11} /> Schließen
                      </button>
                    </div>
                    {suggestions.map(s => (
                      <div
                        key={s.id}
                        onMouseDown={e => {
                          e.preventDefault();
                          selectSuggestion(s);
                        }}
                        className="p-2.5 hover:bg-stone-50 cursor-pointer flex items-center justify-between text-xs transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-bold shrink-0 ${
                            s.badge === 'Im Plan' ? 'bg-emerald-100 text-emerald-800' :
                            s.badge === 'Einkaufsliste' ? 'bg-rose-100 text-rose-800' :
                            'bg-stone-100 text-stone-600'
                          }`}>
                            {s.badge}
                          </span>
                          <span className="font-medium text-stone-900 truncate">{s.name}</span>
                        </div>
                        <span className="text-stone-400 font-mono shrink-0 ml-2">{s.subtitle}</span>
                      </div>
                    ))}
                  </div>
                )}
                {/* Offene Datenbanken durchsuchen (BLS, Open Food Facts, USDA) */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'all', label: 'Alle DBs' },
                    { id: 'bls', label: 'BLS' },
                    { id: 'off', label: 'Open Food Facts' },
                    { id: 'usda', label: 'USDA' },
                  ].map(src => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setDbSource(src.id)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono border transition-colors ${
                        dbSource === src.id
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      {src.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={onlineLoading || (name || '').trim().length < 2}
                    onClick={handleOpenDbSearch}
                    className="ml-auto px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-mono font-semibold flex items-center gap-1 disabled:opacity-40"
                  >
                    {onlineLoading ? <Loader2 size={12} className="animate-spin" /> : <Globe size={12} />}
                    DB-Suche
                  </button>
                </div>

                {onlineWarnings.length > 0 && (
                  <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                    {onlineWarnings.join(' · ')}
                  </div>
                )}

                {onlineResults.length > 0 && (
                  <div className="mt-2 bg-stone-50 rounded-xl border border-stone-200 divide-y divide-stone-100 max-h-52 overflow-y-auto">
                    <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] font-mono uppercase text-stone-500">
                      <span>Datenbank-Treffer ({onlineResults.length})</span>
                      <button type="button" onClick={() => setOnlineResults([])} className="hover:text-stone-900">Schließen</button>
                    </div>
                    {onlineResults.map(food => {
                      const microCount = Object.keys(food.per100g?.micros || {}).length;
                      return (
                        <button
                          key={food.id}
                          type="button"
                          onClick={() => {
                            applyFoodReference(food);
                            setOnlineResults([]);
                          }}
                          className="w-full text-left p-2.5 hover:bg-white transition-colors flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                                food.source === 'BLS' ? 'bg-amber-100 text-amber-800' :
                                food.source === 'USDA' ? 'bg-sky-100 text-sky-800' :
                                'bg-emerald-100 text-emerald-800'
                              }`}>
                                {food.source || 'DB'}
                              </span>
                              <span className="font-medium text-stone-900 truncate">{food.name}</span>
                            </div>
                            <div className="text-[10px] text-stone-500 font-mono mt-0.5">
                              E:{food.per100g.protein}g · K:{food.per100g.carbs}g · F:{food.per100g.fat}g
                              {microCount > 0 ? ` · +${microCount} Mikros` : ''}
                            </div>
                          </div>
                          <span className="font-mono font-bold text-stone-700 shrink-0 text-[11px]">
                            {food.per100g.kcal} kcal
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedFoodRef && (
                <div>
                  <label className={labelCls}>Menge / Portion (Gramm)</label>
                  <input
                    type="number"
                    value={portionGrams}
                    onChange={e => handlePortionChange(e.target.value)}
                    placeholder="100"
                    className={inputCls + " mt-1"}
                  />
                </div>
              )}

              {isAiEstimate && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles size={14} className="text-emerald-600 shrink-0" />
                    <span>KI-Schätzung vom Foto. Bitte kurz prüfen und ggf. anpassen.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAiEstimate(false)}
                    className="text-emerald-600 hover:text-emerald-900 p-0.5"
                    title="Hinweis schließen"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              {/* Horizontale Makro-Zeile (4 Spalten) */}
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2 pt-1">
                <div className="min-w-0">
                  <label className="text-[10px] sm:text-xs font-mono uppercase tracking-tight text-stone-500 block text-center truncate mb-1" title="Kalorien">
                    Kcal
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={kcal}
                    onChange={e => {
                      const v = e.target.value.replace(/[^0-9]/g, '');
                      setKcal(v);
                    }}
                    placeholder="0"
                    className="w-full px-1.5 sm:px-2 py-2 rounded-lg border border-stone-300 text-xs sm:text-sm font-mono font-bold text-stone-900 bg-white focus:outline-none focus:ring-1 focus:ring-stone-900 text-center"
                  />
                  <span className="text-[9px] font-mono text-stone-400 block text-center mt-0.5">kcal</span>
                </div>
                <div className="min-w-0">
                  <label className="text-[10px] sm:text-xs font-mono uppercase tracking-tight text-stone-500 block text-center truncate mb-1" title="Eiweiß">
                    Eiweiß
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={protein}
                    onChange={e => {
                      const v = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
                      setProtein(v);
                    }}
                    placeholder="0"
                    className="w-full px-1.5 sm:px-2 py-2 rounded-lg border border-stone-300 text-xs sm:text-sm font-mono text-stone-900 bg-white focus:outline-none focus:ring-1 focus:ring-stone-900 text-center"
                  />
                  <span className="text-[9px] font-mono text-stone-400 block text-center mt-0.5">g</span>
                </div>
                <div className="min-w-0">
                  <label className="text-[10px] sm:text-xs font-mono uppercase tracking-tight text-stone-500 block text-center truncate mb-1" title="Kohlenhydrate">
                    Kohlenh.
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={carbs}
                    onChange={e => {
                      const v = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
                      setCarbs(v);
                    }}
                    placeholder="0"
                    className="w-full px-1.5 sm:px-2 py-2 rounded-lg border border-stone-300 text-xs sm:text-sm font-mono text-stone-900 bg-white focus:outline-none focus:ring-1 focus:ring-stone-900 text-center"
                  />
                  <span className="text-[9px] font-mono text-stone-400 block text-center mt-0.5">g</span>
                </div>
                <div className="min-w-0">
                  <label className="text-[10px] sm:text-xs font-mono uppercase tracking-tight text-stone-500 block text-center truncate mb-1" title="Fett">
                    Fett
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={fat}
                    onChange={e => {
                      const v = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
                      setFat(v);
                    }}
                    placeholder="0"
                    className="w-full px-1.5 sm:px-2 py-2 rounded-lg border border-stone-300 text-xs sm:text-sm font-mono text-stone-900 bg-white focus:outline-none focus:ring-1 focus:ring-stone-900 text-center"
                  />
                  <span className="text-[9px] font-mono text-stone-400 block text-center mt-0.5">g</span>
                </div>
              </div>

              {/* Aktivierte Vitamine & Mineralstoffe (optional bearbeitbar) */}
              {enabledExtraNutrients.length > 0 && (
                <div className="pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => setShowMicroInputs(v => !v)}
                    className="w-full flex items-center justify-between text-xs font-mono text-stone-600 hover:text-stone-900 py-1"
                  >
                    <span>
                      Vitamine &amp; Mineralstoffe ({Object.keys(micros || {}).filter(k => Number(micros[k]) > 0).length} Werte)
                    </span>
                    {showMicroInputs ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  {showMicroInputs && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                      {enabledExtraNutrients.map(n => (
                        <div key={n.key}>
                          <label className="text-[10px] font-mono text-stone-500 block truncate" title={n.label}>
                            {n.shortLabel} ({n.unit})
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={micros[n.key] ?? ''}
                            onChange={e => {
                              const v = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
                              setMicros(prev => ({ ...prev, [n.key]: v }));
                            }}
                            placeholder="0"
                            className="w-full px-2 py-1 rounded-lg border border-stone-200 text-xs font-mono text-stone-900 bg-white focus:outline-none focus:ring-1 focus:ring-stone-900"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: KI-FOTO */}
          {tab === 'ai' && (
            <div className="space-y-4 text-center">
              <div className="p-4 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50 flex flex-col items-center justify-center">
                {aiImage ? (
                  <div className="space-y-3 w-full">
                    <img
                      src={aiImage.dataUrl}
                      alt="Mahlzeit"
                      className="max-h-56 mx-auto rounded-xl object-contain shadow"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs text-stone-500 hover:text-stone-900 font-mono underline"
                    >
                      Anderes Foto wählen
                    </button>
                  </div>
                ) : (
                  <div className="py-6 space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                      <Camera size={28} />
                    </div>
                    <div>
                      <h4 className="font-bold text-stone-900 text-sm">Foto deiner Mahlzeit</h4>
                    </div>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-mono uppercase tracking-wide text-xs font-semibold rounded-xl shadow transition-all active:scale-95"
                    >
                      Foto aufnehmen / wählen
                    </button>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleImageUpload}
                />
              </div>

              {aiError && (
                <div className="space-y-2">
                  <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl flex items-center gap-2 text-left border border-rose-200">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{aiError}</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={analyzeWithAI}
                      className="flex-1 py-2 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-mono uppercase font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <RefreshCw size={13} /> Erneut versuchen
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('free')}
                      className="flex-1 py-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-mono uppercase font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Edit3 size={13} /> Manuell erfassen
                    </button>
                  </div>
                </div>
              )}

              {aiImage && (
                <button
                  onClick={analyzeWithAI}
                  disabled={aiLoading}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-mono uppercase tracking-wide text-xs font-bold rounded-xl shadow flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-50"
                >
                  {aiLoading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> KI analysiert Mahlzeit...
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} /> Nährwerte mit KI ermitteln
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* TAB 3: BARCODE */}
          {tab === 'barcode' && (
            <div className="space-y-4">
              {/* Scanner Viewport */}
              {scannerActive ? (
                <div className="space-y-2">
                  <div id="barcode-reader" className="w-full rounded-xl overflow-hidden border border-stone-200" />
                  <button
                    onClick={stopScanner}
                    className="w-full py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-lg text-xs font-mono font-semibold"
                  >
                    Kamera beenden
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={startScanner}
                    className="flex-1 py-3 bg-stone-900 hover:bg-stone-800 text-white rounded-xl font-mono uppercase text-xs font-semibold flex items-center justify-center gap-2 shadow"
                  >
                    <Camera size={16} /> Barcode mit Kamera scannen
                  </button>
                </div>
              )}

              {/* Manual Barcode Input */}
              <div>
                <label className={labelCls}>Oder Barcode (EAN) eingeben</label>
                <div className="flex gap-2 mt-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="z.B. 4008400401829"
                    value={barcodeInput}
                    onChange={e => setBarcodeInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && lookupBarcode(barcodeInput)}
                    className={inputCls}
                  />
                  <button
                    onClick={() => lookupBarcode(barcodeInput)}
                    disabled={barcodeLoading || !barcodeInput.trim()}
                    className="px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-mono font-semibold disabled:opacity-40"
                  >
                    {barcodeLoading ? <Loader2 size={16} className="animate-spin" /> : 'Suchen'}
                  </button>
                </div>
              </div>

              {barcodeError && (
                <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{barcodeError}</span>
                </div>
              )}

              {/* Scanned Product Info */}
              {scannedProduct && (
                <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 space-y-3">
                  <div className="flex items-center gap-3">
                    {scannedProduct.imageUrl && (
                      <img src={scannedProduct.imageUrl} alt="" className="w-12 h-12 object-contain bg-white rounded-lg border border-emerald-100" />
                    )}
                    <div>
                      <div className="font-bold text-sm text-stone-900">{scannedProduct.name}</div>
                      <div className="text-xs text-stone-500 font-mono">
                        {scannedProduct.per100g.kcal} kcal / 100g
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className={labelCls}>Menge in Gramm</label>
                    <input
                      type="number"
                      value={portionGrams}
                      onChange={e => handlePortionChange(e.target.value)}
                      placeholder="100"
                      className={inputCls + " mt-1"}
                    />
                  </div>

                  <div className="text-xs font-mono font-bold text-stone-800 flex justify-between pt-1 border-t border-emerald-200">
                    <span>Ergebnis:</span>
                    <span>{kcal} kcal ({protein}g E · {carbs}g K · {fat}g F)</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {tab !== 'ai_day' && tab !== 'ai_text' ? (
          <>
            <label className="flex items-start gap-2 px-5 py-3 text-xs text-emerald-900 border-t border-stone-100">
              <input type="checkbox" checked={isVegetable} onChange={event => setIsVegetable(event.target.checked)} />
              Dieser Eintrag ist eine Gemüseportion
            </label>

            {/* Footer Actions */}
            <div className="px-5 py-4 border-t border-stone-200 bg-stone-50 flex items-center justify-end gap-2">
              <button
                onClick={onClose}
                className="px-4 py-2 text-stone-600 hover:text-stone-900 text-xs font-mono uppercase font-semibold"
              >
                Abbrechen
              </button>
              <button
                onClick={handleSave}
                disabled={!name.trim() || Number(kcal) < 0}
                className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-mono uppercase tracking-wide font-bold shadow disabled:opacity-40"
              >
                Mahlzeit eintragen
              </button>
            </div>
          </>
        ) : (
          <div className="px-5 py-3 border-t border-stone-200 bg-stone-50 flex items-center justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 text-stone-600 hover:text-stone-900 text-xs font-mono uppercase font-semibold"
            >
              Schließen
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------- Burned Calories Modal ---------------------------------- */
function BurnedCaloriesModal({ currentBurned, onClose, onSave }) {
  const [val, setVal] = useState(currentBurned || '');

  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
        <h3 className="font-bold text-stone-900 text-base">Verbrannte Kalorien anpassen</h3>

        <div>
          <label className={labelCls}>Aktivitätskalorien (kcal)</label>
          <input
            type="number"
            autoFocus
            value={val}
            onChange={e => setVal(e.target.value)}
            placeholder="z.B. 250"
            className={inputCls + " mt-1 font-mono text-lg font-bold"}
          />
        </div>

        <div className="flex gap-2 pt-2">
          <button
            onClick={onClose}
            className="flex-1 py-2 text-stone-600 hover:bg-stone-100 rounded-lg text-xs font-mono uppercase font-semibold"
          >
            Abbrechen
          </button>
          <button
            onClick={() => onSave(Math.max(0, Number(val) || 0))}
            className="flex-1 py-2 bg-stone-900 text-white rounded-lg text-xs font-mono uppercase font-semibold"
          >
            Speichern
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Weight Tracker Card (Gewichtsverlauf) ---------------------------------- */
function WeightTrackerCard({ weightLogs = [], selectedDate, targetWeightKg, onSaveWeight, onDeleteWeight }) {
  const [expanded, setExpanded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [dateInput, setDateInput] = useState(selectedDate || todayKey());
  const [weightInput, setWeightInput] = useState('');
  const [noteInput, setNoteInput] = useState('');

  useEffect(() => {
    setDateInput(selectedDate || todayKey());
  }, [selectedDate]);

  const sorted = useMemo(() => sortWeightLogs(weightLogs), [weightLogs]);
  const stats = useMemo(() => getWeightStats(sorted, targetWeightKg), [sorted, targetWeightKg]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const num = Number(String(weightInput).replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0 || num > 400) return;
    await onSaveWeight({ date: dateInput, weightKg: num, note: noteInput });
    setWeightInput('');
    setNoteInput('');
    setShowForm(false);
  };

  // Kompaktes SVG-Linienchart (letzte 20 Einträge)
  const chartPoints = useMemo(() => {
    const recent = sorted.slice(-20);
    if (recent.length < 2) return null;
    const weights = recent.map(e => e.weightKg);
    const minW = Math.min(...weights);
    const maxW = Math.max(...weights);
    const span = Math.max(0.5, maxW - minW);
    const w = 280;
    const h = 64;
    const padX = 8;
    const padY = 8;
    const coords = recent.map((e, i) => {
      const x = padX + (i / (recent.length - 1)) * (w - padX * 2);
      const y = h - padY - ((e.weightKg - minW) / span) * (h - padY * 2);
      return { x, y, ...e };
    });
    const polyline = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    return { w, h, coords, polyline, minW, maxW };
  }, [sorted]);

  return (
    <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-stone-100 text-stone-700 flex items-center justify-center">
            <Scale size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-stone-900">Gewichtsverlauf</h3>
            {stats.latest ? (
              <div className="flex items-center gap-2 text-xs text-stone-500 font-mono">
                <strong className="text-stone-900 text-sm">
                  {stats.latest.weightKg.toFixed(1).replace('.', ',')} kg
                </strong>
                {stats.deltaTotal !== null && stats.count >= 2 && (
                  <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${stats.deltaTotal <= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {stats.deltaTotal <= 0 ? <TrendingDown size={12} /> : <TrendingUp size={12} />}
                    {stats.deltaTotal > 0 ? '+' : ''}{stats.deltaTotal.toFixed(1).replace('.', ',')} kg
                  </span>
                )}
                {stats.toTarget !== null && (
                  <span className="text-[11px] text-stone-400">
                    (Ziel: {Number(targetWeightKg).toFixed(1).replace('.', ',')} kg)
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-stone-400">Noch kein Gewicht protokolliert</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowForm(v => !v)}
            className="px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-mono font-semibold flex items-center gap-1"
          >
            <Plus size={13} /> Eintragen
          </button>
          {sorted.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded(v => !v)}
              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-800 hover:bg-stone-100"
              title="Verlauf anzeigen"
            >
              {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="p-3 bg-stone-50 rounded-xl border border-stone-200 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls}>Datum</label>
              <input
                type="date"
                value={dateInput}
                onChange={e => setDateInput(e.target.value)}
                required
                className={inputCls + " mt-1 text-xs font-mono"}
              />
            </div>
            <div>
              <label className={labelCls}>Gewicht (kg)</label>
              <input
                type="text"
                inputMode="decimal"
                value={weightInput}
                onChange={e => setWeightInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder={stats.latest ? String(stats.latest.weightKg) : '75,0'}
                required
                className={inputCls + " mt-1 text-xs font-mono font-bold"}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Notiz (optional)</label>
            <input
              type="text"
              value={noteInput}
              onChange={e => setNoteInput(e.target.value)}
              placeholder="z. B. morgens nüchtern"
              className={inputCls + " mt-1 text-xs"}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs font-mono text-stone-500">
              Abbrechen
            </button>
            <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-mono font-semibold">
              Speichern
            </button>
          </div>
        </form>
      )}

      {chartPoints && (
        <div className="pt-1">
          <svg viewBox={`0 0 ${chartPoints.w} ${chartPoints.h}`} className="w-full h-16 overflow-visible">
            <polyline
              fill="none"
              stroke="#059669"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={chartPoints.polyline}
            />
            {chartPoints.coords.map(pt => (
              <circle key={pt.date} cx={pt.x} cy={pt.y} r="2.8" fill="#059669">
                <title>{pt.date}: {pt.weightKg} kg</title>
              </circle>
            ))}
          </svg>
          <div className="flex justify-between text-[10px] font-mono text-stone-400 mt-0.5">
            <span>Min: {stats.min.toFixed(1).replace('.', ',')} kg</span>
            <span>{stats.count} Einträge</span>
            <span>Max: {stats.max.toFixed(1).replace('.', ',')} kg</span>
          </div>
        </div>
      )}

      {expanded && sorted.length > 0 && (
        <div className="border-t border-stone-100 pt-2 divide-y divide-stone-100 max-h-48 overflow-y-auto">
          {[...sorted].reverse().map(entry => (
            <div key={entry.date} className="py-1.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-stone-400">{entry.date}</span>
                <span className="font-mono font-bold text-stone-900">{entry.weightKg.toFixed(1).replace('.', ',')} kg</span>
                {entry.note && <span className="text-stone-500 truncate">· {entry.note}</span>}
              </div>
              <button
                type="button"
                onClick={() => onDeleteWeight(entry.date)}
                className="text-stone-300 hover:text-rose-600 p-1"
                title="Eintrag löschen"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
