const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';

const getBaseUrl = () => (process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, '');
const getChatKey = () => process.env.NVIDIA_API_KEY || '';
const getPiiKey = () => process.env.NVIDIA_PII_API_KEY || process.env.NVIDIA_API_KEY || '';

const postJson = async (url, apiKey, payload, fetchFn = fetch, timeoutMs = 8000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`NVIDIA API HTTP ${res.status}${txt ? `: ${txt.slice(0, 180)}` : ''}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Scan public page visible text for exposed PII, secrets, or keys using fastino/gliner2-pii.
 * Strictly filters entities against actual substrings in visibleText to prevent hallucinations.
 */
const scanPagePiiWithGliner2 = async (visibleText, deps = {}) => {
  const apiKey = deps.piiApiKey || getPiiKey();
  const textSnippet = String(visibleText || '').replace(/\s+/g, ' ').trim().slice(0, 2500);

  if (!apiKey) {
    return { checked: false, reason: 'NVIDIA PII API key is not configured', entities: [] };
  }
  if (!textSnippet) {
    return { checked: false, reason: 'No visible page text to analyze', entities: [] };
  }

  try {
    const labels = ['email', 'phone_number'];
    const data = await postJson(
      `${getBaseUrl()}/chat/completions`,
      apiKey,
      {
        model: 'fastino/gliner2-pii',
        messages: [{ role: 'user', content: textSnippet }],
        labels,
        threshold: 0.4,
      },
      deps.fetchFn,
      deps.timeoutMs || 8000,
    );

    const rawContent = data?.choices?.[0]?.message?.content;
    if (!rawContent) {
      return { checked: true, entities: [], summary: 'No exposed PII detected' };
    }

    let parsed = rawContent;
    if (typeof rawContent === 'string') {
      try {
        parsed = JSON.parse(rawContent);
      } catch {
        parsed = {};
      }
    }

    const lowerText = textSnippet.toLowerCase();
    const verifiedEntities = [];
    const seen = new Set();

    const recordItem = (label, rawVal) => {
      const val = String(rawVal || '').trim();
      if (!val || val.length < 3) return;
      // Anti-hallucination guard: verify the extracted string actually appears in the scanned page text
      if (!lowerText.includes(val.toLowerCase())) return;
      const key = `${label}:${val.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      verifiedEntities.push({ label: String(label).toLowerCase(), value: val.slice(0, 120) });
    };

    const entityList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.entities)
        ? parsed.entities
        : null;

    if (entityList) {
      for (const item of entityList) {
        if (item && typeof item === 'object') {
          recordItem(item.label || item.entity || 'pii', item.text || item.value);
        }
      }
    } else if (parsed && typeof parsed === 'object') {
      const source = parsed.entities && typeof parsed.entities === 'object' ? parsed.entities : parsed;
      for (const [label, list] of Object.entries(source)) {
        if (Array.isArray(list)) {
          for (const val of list) {
            recordItem(label, typeof val === 'object' ? val.text || val.value : val);
          }
        }
      }
    }

    // Also scan visible text deterministically for high-risk hardcoded API token patterns
    const tokenPatterns = /\b(?:AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sk_live_[A-Za-z0-9]{16,}|nvapi-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z\-_]{25,})\b/g;
    const tokenHits = textSnippet.match(tokenPatterns) || [];
    for (const tok of tokenHits) {
      recordItem('api_key', tok);
    }

    return {
      checked: true,
      entities: verifiedEntities,
      summary: verifiedEntities.length === 0
        ? 'No exposed PII or credentials detected in public page text'
        : `Detected ${verifiedEntities.length} verified entity/entities in public text`,
    };
  } catch (err) {
    return { checked: false, reason: err.message, entities: [] };
  }
};

/**
 * Use nvidia/nemotron-3.5-decision-8b (/v1/systemone) to verify whether a candidate issue is genuine
 * given ONLY the measured facts (anti-false-positive gate).
 */
const verifyIssueDecisionWithNemotron = async (factsSummary, deps = {}) => {
  const apiKey = deps.apiKey || getChatKey();
  if (!apiKey) {
    return { checked: false, hasConfirmedDefect: null, reason: 'NVIDIA API key is not configured' };
  }

  try {
    const data = await postJson(
      `${getBaseUrl()}/systemone`,
      apiKey,
      {
        model: 'nvidia/nemotron-3.5-decision-8b',
        state: String(factsSummary || '').slice(0, 3000),
        questions: {
          has_genuine_website_issue: {
            type: 'noul',
            instructions: 'Based ONLY on the observed HTTP, TLS, HTML, and link measurements above, does this website have a genuine reliability, broken-resource, or broken-security issue that affects visitors or breaks functionality?',
            criteria: {
              true: 'Observed HTTP 4xx/5xx error, unreachable host, invalid/expired TLS certificate, broken links, missing page title/viewport, mixed http:// asset, exposed credential, or actively broken header config.',
              false: 'Site loaded cleanly (HTTP 2xx/3xx), valid TLS, valid HTML essentials, working links, and only optional best-practice hardening headers or informational items are absent.',
            },
          },
        },
      },
      deps.fetchFn,
      deps.timeoutMs || 8000,
    );

    const ans = data?.answers?.has_genuine_website_issue;
    let hasConfirmedDefect = null;
    if (typeof ans?.value === 'boolean') {
      hasConfirmedDefect = ans.value;
    } else if (typeof ans?.probabilities?.yes === 'number') {
      hasConfirmedDefect = ans.probabilities.yes >= 0.5;
    }
    return {
      checked: true,
      hasConfirmedDefect,
      raw: data,
    };
  } catch (err) {
    return { checked: false, hasConfirmedDefect: null, reason: err.message };
  }
};

/**
 * Use nvidia/nemotron-3.5-bolt-e4b to produce a concise, grounded plain-English diagnosis
 * and actionable fix guidance ONLY for verified issues, or confirm "No issue".
 */
const summarizeVerifiedFindingsWithBolt = async ({ url, httpStatusCode, verdict, issues, warnings }, deps = {}) => {
  const apiKey = deps.apiKey || getChatKey();
  if (!apiKey) {
    return { checked: false, explanation: null, reason: 'NVIDIA API key is not configured' };
  }

  try {
    const promptPayload = {
      url,
      httpStatusCode,
      verdict,
      confirmedIssues: (issues || []).map((c) => ({ title: c.title, observed: c.observed, evidence: c.evidence, fix: c.fix })),
      warnings: (warnings || []).map((c) => ({ title: c.title, observed: c.observed, evidence: c.evidence, fix: c.fix })),
    };

    const data = await postJson(
      `${getBaseUrl()}/chat/completions`,
      apiKey,
      {
        model: 'nvidia/nemotron-3.5-bolt-e4b',
        messages: [
          {
            role: 'system',
            content:
              'You are a strict, evidence-based website diagnostician. Only report issues that appear in confirmedIssues or warnings. If both arrays are empty, respond with JSON {"status":"No issue","summary":"No issues detected. Everything checked is working properly.","steps":[]}. Never invent new problems.',
          },
          {
            role: 'user',
            content: `Summarize these verified measurements as strict JSON with keys status, summary, steps (array of strings max 5): ${JSON.stringify(promptPayload)}`,
          },
        ],
        temperature: 0.1,
        top_p: 0.95,
        max_tokens: 512,
        seed: 42,
        stream: false,
      },
      deps.fetchFn,
      deps.timeoutMs || 8000,
    );

    const content = String(data?.choices?.[0]?.message?.content || '').trim();
    const jsonMatch = /\{[\s\S]*\}/.exec(content);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      // Strict anti-hallucination override: if verified issues === 0 and warnings === 0, never emit fabricated defect text
      if ((issues || []).length === 0 && (warnings || []).length === 0) {
        return {
          checked: true,
          status: 'No issue',
          summary: 'No issues detected. All completed checks passed with verified measurements.',
          steps: [],
        };
      }
      return {
        checked: true,
        status: parsed.status || verdict,
        summary: String(parsed.summary || '').slice(0, 600),
        steps: Array.isArray(parsed.steps) ? parsed.steps.slice(0, 5).map((s) => String(s)) : [],
      };
    }

    return { checked: false, explanation: null, reason: 'Unstructured response from Bolt model' };
  } catch (err) {
    return { checked: false, explanation: null, reason: err.message };
  }
};

/**
 * Use nvidia/nemotron-3.5-super-vl-120b-a12b to inspect a public visual image/screenshot URL
 * when explicitly supplied (reads process.env.NVIDIA_API_KEY only).
 */
const inspectVisualWithSuperVl = async (imageUrl, question = 'Check this website screenshot for visible error banners, broken layout, or visual defects.', deps = {}) => {
  const apiKey = deps.apiKey || getChatKey();
  if (!apiKey || !imageUrl) {
    return { checked: false, summary: null };
  }

  try {
    const data = await postJson(
      `${getBaseUrl()}/chat/completions`,
      apiKey,
      {
        model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: question },
              { type: 'image_url', image_url: { url: imageUrl } },
            ],
          },
        ],
        temperature: 0.2,
        top_p: 0.95,
        max_tokens: 1024,
        seed: 42,
        stream: false,
      },
      deps.fetchFn,
      deps.timeoutMs || 10000,
    );

    const answer = data?.choices?.[0]?.message?.content;
    return { checked: Boolean(answer), summary: answer ? String(answer).slice(0, 800) : null };
  } catch (err) {
    return { checked: false, summary: null, reason: err.message };
  }
};

module.exports = {
  scanPagePiiWithGliner2,
  verifyIssueDecisionWithNemotron,
  summarizeVerifiedFindingsWithBolt,
  inspectVisualWithSuperVl,
};
