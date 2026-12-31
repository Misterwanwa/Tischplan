import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMarkdownWithWebxtract,
  buildRecipeExtractionPrompt,
  extractRecipeWithAiFallback,
} from '../src/modules/recipeExtractor.js';

const SAMPLE_RECIPE_HTML = `<!doctype html>
<html lang="de">
<head>
  <title>Cremige Tomatenpasta – Mein Foodblog</title>
  <meta property="og:image" content="https://example.org/images/tomatenpasta.jpg" />
</head>
<body>
  <header>
    <nav>
      <a href="/">Startseite</a>
      <a href="/rezepte">Alle Rezepte</a>
      <a href="/newsletter">Newsletter</a>
    </nav>
  </header>
  <aside class="sidebar">
    <h3>Beliebte Rezepte</h3>
    <ul>
      <li>Schokokuchen mit Kirschen</li>
      <li>Kürbissuppe klassisch</li>
    </ul>
  </aside>
  <main>
    <article>
      <h1>Cremige Tomatenpasta</h1>
      <p>Dieses schnelle Feierabendgericht steht in 20 Minuten auf dem Tisch und schmeckt wunderbar aromatisch.</p>
      <h2>Zutaten</h2>
      <ul>
        <li>250 g Rigatoni</li>
        <li>400 g stückige Tomaten</li>
        <li>150 ml Sahne</li>
        <li>2 Knoblauchzehen</li>
        <li>1 EL Olivenöl</li>
      </ul>
      <h2>Zubereitung</h2>
      <ol>
        <li>Nudeln in reichlich Salzwasser al dente kochen.</li>
        <li>Knoblauch fein hacken und in Olivenöl kurz andünsten.</li>
        <li>Tomaten und Sahne zugeben, 8 Minuten köcheln lassen und mit den Nudeln vermengen.</li>
      </ol>
    </article>
  </main>
  <footer>
    <p>Impressum · Datenschutz · Cookie-Einstellungen</p>
  </footer>
</body>
</html>`;

test('extractMarkdownWithWebxtract extrahiert sauberes Markdown ohne Nav/Sidebar-Ballast', async () => {
  const res = await extractMarkdownWithWebxtract(
    SAMPLE_RECIPE_HTML,
    'https://example.org/rezepte/tomatenpasta'
  );

  assert.ok(res, 'webxtract sollte ein Ergebnis liefern');
  assert.ok(res.markdown.includes('250 g Rigatoni'), 'Zutaten sollten im Markdown enthalten sein');
  assert.ok(res.markdown.includes('al dente kochen'), 'Zubereitung sollte im Markdown enthalten sein');
  assert.ok(!res.markdown.includes('Schokokuchen mit Kirschen'), 'Sidebar-Rezepte sollten entfernt sein');
  assert.equal(res.image, 'https://example.org/images/tomatenpasta.jpg');
});

test('extractRecipeWithAiFallback nutzt zuerst webxtract-Markdown und übernimmt Foto/URL', async () => {
  const prompts = [];
  const fakeCallAI = async (prompt) => {
    prompts.push(prompt);
    return {
      title: 'Cremige Tomatenpasta',
      servings: 2,
      ingredients: ['250 g Rigatoni', '400 g stückige Tomaten'],
      steps: ['Nudeln kochen', 'Sauce zubereiten'],
    };
  };

  let domFallbackCalled = false;
  const result = await extractRecipeWithAiFallback({
    html: SAMPLE_RECIPE_HTML,
    url: 'https://example.org/rezepte/tomatenpasta',
    scraped: { title: 'Cremige Tomatenpasta', photo: null },
    callAI: fakeCallAI,
    recipeJsonSchema: '{"title":"..."}',
    extractCleanText: () => {
      domFallbackCalled = true;
      return 'Fallback Text';
    },
  });

  assert.equal(result?.method, 'webxtract-ai');
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].includes('Markdown-Inhalt der Webseite'));
  assert.equal(result.recipe.sourceUrl, 'https://example.org/rezepte/tomatenpasta');
  assert.equal(result.recipe.photo, 'https://example.org/images/tomatenpasta.jpg');
  assert.equal(domFallbackCalled, false, 'DOM-Fallback darf bei erfolgreichem webxtract-Treffer nicht laufen');
});

test('extractRecipeWithAiFallback fällt auf DOM-Text zurück, wenn webxtract keine Zutaten liefert', async () => {
  const calls = [];
  const fakeCallAI = async (prompt) => {
    calls.push(prompt);
    if (prompt.includes('Markdown-Inhalt der Webseite')) {
      // Simuliert Foodblog, bei dem webxtract nur die Story ohne Rezept-Box behalten hat
      return { title: 'Omas Geschichte', servings: 4, ingredients: [], steps: [] };
    }
    return {
      title: 'Omas Apfelkuchen',
      servings: 8,
      ingredients: ['3 Äpfel', '200 g Mehl'],
      steps: ['Äpfel schneiden', '40 Minuten backen'],
    };
  };

  const result = await extractRecipeWithAiFallback({
    html: '<html><body><p>Lange Geschichte über den Urlaub in den Bergen und wie toll das Wetter damals gewesen ist.</p></body></html>',
    doc: { fake: true },
    url: 'https://example.org/apfelkuchen',
    scraped: { photo: 'https://example.org/apfel.jpg' },
    callAI: fakeCallAI,
    recipeJsonSchema: '{"title":"..."}',
    extractCleanText: () => 'Omas Apfelkuchen Zutaten: 3 Äpfel, 200 g Mehl. Zubereitung: Äpfel schneiden und 40 Minuten im Ofen backen.',
    webxtractFn: async () => ({
      markdown: 'Lange Geschichte über den Urlaub in den Bergen und wie toll das Wetter damals gewesen ist, ganz ohne Rezept.',
      title: 'Omas Geschichte',
      image: null,
      isArticle: true,
    }),
  });

  assert.equal(result?.method, 'dom-ai');
  assert.equal(calls.length, 2);
  assert.equal(result.recipe.title, 'Omas Apfelkuchen');
  assert.equal(result.recipe.photo, 'https://example.org/apfel.jpg');
});

test('buildRecipeExtractionPrompt begrenzt überlangen Inhalt auf 18000 Zeichen', () => {
  const longText = 'A'.repeat(25000);
  const prompt = buildRecipeExtractionPrompt({
    content: longText,
    url: 'https://example.org/long',
    format: 'markdown',
    recipeJsonSchema: '{}',
  });
  assert.ok(prompt.length < 19000);
});
