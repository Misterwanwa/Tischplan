// Rezept-Extraktion mit webxtract (lazy-loaded) als vorgelagertem Markdown-Filter für den KI-Fallback.
// Stage 1–3 (JSON-LD, Microdata/Selektoren, DOM-Heuristik) bleiben davor und greifen zuerst.

const MAX_WEBXTRACT_HTML_BYTES = 9 * 1024 * 1024; // Webxtract-Limit liegt bei 10 MiB
const MIN_CONTENT_LENGTH = 80;
const MAX_PROMPT_CHARS = 18000;

let webxtractModulePromise = null;

async function loadWebxtract() {
  if (!webxtractModulePromise) {
    webxtractModulePromise = import('webxtract').catch((err) => {
      webxtractModulePromise = null;
      throw err;
    });
  }
  return webxtractModulePromise;
}

/**
 * Extrahiert Hauptinhalt als sauberes Markdown + Basismetadaten aus rohem HTML via webxtract.
 * Lädt das ~100 KB Bundle erst bei Bedarf (lazy import).
 */
export async function extractMarkdownWithWebxtract(html, url = '', options = {}) {
  if (!html || typeof html !== 'string' || html.trim().length < MIN_CONTENT_LENGTH) {
    return null;
  }
  if (html.length > MAX_WEBXTRACT_HTML_BYTES) {
    return null;
  }

  try {
    const loader = options.loadWebxtractFn || loadWebxtract;
    const mod = await loader();
    const extractFn = mod?.extract || mod?.default?.extract;
    if (typeof extractFn !== 'function') {
      return null;
    }

    const extractOpts = { formats: ['markdown'] };
    if (url && /^https?:\/\//i.test(url)) {
      extractOpts.url = url;
    }

    const res = await extractFn(html, extractOpts);
    if (!res) return null;

    const markdown = typeof res.markdown === 'string' ? res.markdown.trim() : '';
    const title = typeof res.title === 'string' ? res.title.trim() : '';
    const image = typeof res.image === 'string' ? res.image.trim() : '';

    if (!markdown && !title && !image) {
      return null;
    }

    return {
      markdown,
      title: title || null,
      image: image || null,
      isArticle: Boolean(res.isArticle),
    };
  } catch (err) {
    console.warn('[recipeExtractor] webxtract fehlgeschlagen, nutze DOM-Fallback:', err?.message || err);
    return null;
  }
}

/**
 * Baut den einheitlichen KI-Prompt für die strukturierte Rezept-Extraktion.
 */
export function buildRecipeExtractionPrompt({ content, url, format = 'text', recipeJsonSchema }) {
  const sourceLabel = format === 'markdown'
    ? 'bereinigten Markdown-Inhalt'
    : 'Originaltext';

  return `Du bist ein präziser Daten-Extraktor für Kochrezepte. Extrahiere das Rezept AUSSCHLIESSLICH aus dem folgenden ${sourceLabel} der Webseite (${url}).
STRIKTE REGELN:
1. Erfinde KEINE Zutaten oder Schritte. Verwende ausschließlich die im Text genannten Zutaten und Arbeitsschritte.
2. Wenn keine Zutaten im Text stehen, setze "ingredients": [].
3. Wenn keine Zubereitungsschritte im Text stehen, setze "steps": [].
4. Nimm keinesfalls Rezepte aus deinem Allgemeinwissen an!

${format === 'markdown' ? 'Markdown-Inhalt der Webseite' : 'Originaltext der Webseite'}:
${(content || '').slice(0, MAX_PROMPT_CHARS)}

Antworte AUSSCHLIESSLICH mit JSON im Format: ${recipeJsonSchema}. Halte "steps" kurz (max. 8 Schritte). "nutrition" = Schätzung pro Portion falls angegeben.`;
}

function hasRecipeContent(result) {
  return Boolean(
    result && (
      (Array.isArray(result.ingredients) && result.ingredients.length > 0) ||
      (Array.isArray(result.steps) && result.steps.length > 0)
    )
  );
}

function enrichAiRecipe(aiResult, { url, scraped, wxResult }) {
  const enriched = { ...aiResult, sourceUrl: url };
  if (!enriched.photo) {
    enriched.photo = scraped?.photo || wxResult?.image || null;
  }
  if (!enriched.title && (wxResult?.title || scraped?.title)) {
    enriched.title = wxResult?.title || scraped?.title;
  }
  return enriched;
}

/**
 * Zweistufiger KI-Fallback für HTML-Seiten ohne strukturiertes Recipe-Schema:
 * 1. Fallback A: webxtract (HTML -> sauberes Markdown) -> KI
 * 2. Fallback B: klassisches DOM-Text-Cleaning -> KI (falls webxtract nichts Brauchbares
 *    liefert oder auf einem Foodblog die Rezept-Box abschneidet)
 */
export async function extractRecipeWithAiFallback({
  html = '',
  doc = null,
  url = '',
  scraped = null,
  callAI,
  recipeJsonSchema,
  extractCleanText,
  webxtractFn = extractMarkdownWithWebxtract,
}) {
  if (typeof callAI !== 'function') {
    return null;
  }

  let wxResult = null;

  // Fallback A: webxtract -> Markdown -> KI
  if (html && html.length >= MIN_CONTENT_LENGTH) {
    wxResult = await webxtractFn(html, url);
    if (wxResult?.markdown && wxResult.markdown.length >= MIN_CONTENT_LENGTH) {
      try {
        const prompt = buildRecipeExtractionPrompt({
          content: wxResult.markdown,
          url,
          format: 'markdown',
          recipeJsonSchema,
        });
        const aiResult = await callAI(prompt, false);
        if (hasRecipeContent(aiResult)) {
          return {
            recipe: enrichAiRecipe(aiResult, { url, scraped, wxResult }),
            method: 'webxtract-ai',
          };
        }
      } catch (err) {
        console.warn('[recipeExtractor] KI-Extraktion mit webxtract-Markdown fehlgeschlagen:', err?.message || err);
      }
    }
  }

  // Fallback B: DOM-Text-Cleaning -> KI
  if (typeof extractCleanText === 'function') {
    try {
      let targetDoc = doc;
      if (!targetDoc && html && typeof DOMParser !== 'undefined') {
        const parser = new DOMParser();
        targetDoc = parser.parseFromString(html, 'text/html');
      }

      const cleanText = targetDoc ? extractCleanText(targetDoc) : '';
      if (cleanText && cleanText.length >= MIN_CONTENT_LENGTH) {
        const prompt = buildRecipeExtractionPrompt({
          content: cleanText,
          url,
          format: 'text',
          recipeJsonSchema,
        });
        const aiResult = await callAI(prompt, false);
        if (hasRecipeContent(aiResult)) {
          return {
            recipe: enrichAiRecipe(aiResult, { url, scraped, wxResult }),
            method: 'dom-ai',
          };
        }
      }
    } catch (err) {
      console.warn('[recipeExtractor] KI-Extraktion mit DOM-Text fehlgeschlagen:', err?.message || err);
    }
  }

  return null;
}
