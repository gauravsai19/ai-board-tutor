export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Missing GEMINI_API_KEY in Vercel" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const prompt = typeof body.message === "string" ? body.message.trim() : "";

    if (!prompt && rawHistory.length === 0) {
      return res.status(400).json({ error: "Empty message" });
    }

    // Keep only valid alternating turns so Gemini never rejects turn 2+
    const contents = [];
    for (const turn of rawHistory.slice(-10)) {
      const role = turn?.role === "model" ? "model" : "user";
      const text =
        typeof turn?.text === "string"
          ? turn.text
          : turn?.parts?.[0]?.text || "";
      if (!text.trim()) continue;
      if (contents.length === 0 && role !== "user") continue;
      if (contents[contents.length - 1]?.role === role) continue;
      contents.push({ role, parts: [{ text }] });
    }

    if (prompt) {
      if (contents.length > 0 && contents[contents.length - 1].role === "user") {
        contents[contents.length - 1].parts[0].text += `\n${prompt}`;
      } else {
        contents.push({ role: "user", parts: [{ text: prompt }] });
      }
    }

    const systemInstruction =
      typeof body.systemInstruction === "string" && body.systemInstruction.trim()
        ? body.systemInstruction.trim()
        : "You are AI Board Tutor, a clear, encouraging Physics and STEM teacher. Explain step by step and keep formulas clean.";

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Gemini request failed",
        retryable: response.status === 429 || response.status >= 500,
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || "")
        .join("")
        .trim() || "No response text returned.";

    return res.status(200).json({ reply, text: reply });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Proxy error",
      retryable: true,
    });
  }
}import ncertSample from '../data/ncert-sample.json' with { type: 'json' };

const ACCESS_CODES = {
  VSPK12: {
    code: 'VSPK12',
    institute: 'VSPK International School',
    bookId: 'ncert-class12-phy',
    subject: 'Physics (Class 12)',
    welcomeMessage: 'Welcome to VSPK International School',
    minutesRemaining: 60
  },
  ANANDI01: {
    code: 'ANANDI01',
    institute: 'Anandi Institute',
    bookId: 'anandi-jee-phy-2027',
    subject: 'Physics',
    welcomeMessage: 'Welcome to Anandi Institute',
    minutesRemaining: 45
  },
  'EASZZE-DEMO': {
    code: 'EASZZE-DEMO',
    institute: 'Easzze Partner Demo',
    bookId: 'ncert-class12-phy',
    subject: 'Physics & Math',
    welcomeMessage: 'Welcome to Easzze Partner Demo',
    minutesRemaining: 60
  }
};

function resolveInstitute(rawCode) {
  const normalized = String(rawCode || '').trim().toUpperCase();
  return ACCESS_CODES[normalized] || null;
}

function normalizeQuestionNo(rawQ) {
  const cleaned = String(rawQ || '').trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('Q') ? cleaned : `Q${cleaned}`;
}

function findBookQuestion(selectedBook, pageNumber, questionNumber) {
  const page = Number(String(pageNumber || '').trim());
  const qNo = normalizeQuestionNo(questionNumber);
  if (!page || !qNo) return null;

  const isNcert = /n\.?\s*c\.?\s*e\.?\s*r\.?\s*t/i.test(String(selectedBook || ''));
  if (!isNcert) return null;

  return (
    ncertSample.find(
      (item) =>
        item.book_id === 'ncert-class12-phy' &&
        item.page === page &&
        String(item.question_no).toUpperCase() === qNo
    ) || null
  );
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    const headerOverride = request.headers.get('x-gemini-api-key');
    const apiKey = (headerOverride || process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: { message: 'Missing GEMINI_API_KEY in Vercel' } }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    try {
      const body = await request.json();
      const instituteProfile = resolveInstitute(body.accessCode);
      if (!instituteProfile) {
        return new Response(
          JSON.stringify({ error: { message: 'Please enter your code.' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const models = Array.isArray(body.models) && body.models.length
        ? body.models
        : ['gemini-2.5-flash'];

      const selectedBook = String(body.selectedBook || '').trim();
      const matchedQuestion = findBookQuestion(selectedBook, body.pageNumber, body.questionNumber);

      let bookContext = selectedBook
        ? `Selected doubt source: ${selectedBook}.`
        : '';

      if (matchedQuestion) {
        bookContext += `\nMatched Book Record:\n- Book: ${matchedQuestion.book_name}\n- Chapter: ${matchedQuestion.chapter}\n- Page: ${matchedQuestion.page}\n- Question: ${matchedQuestion.question_no}\n- Exact Question Text: "${matchedQuestion.question_text}"\nSolve this exact question step by step on the chalkboard and cite Page ${matchedQuestion.page}, ${matchedQuestion.question_no}.`;
      } else if (body.pageNumber || body.questionNumber) {
        bookContext += `\nRequested Page: ${body.pageNumber || 'not specified'}, Question: ${body.questionNumber || 'not specified'}. This exact item was not found in the local sample index yet—acknowledge that honestly and ask the student to share the question text, or solve based on what they typed.`;
      }

      const instituteGuardrail = `Active student session: ${instituteProfile.institute} (Code: ${instituteProfile.code}, Book ID: ${instituteProfile.bookId}, Subject: ${instituteProfile.subject}).\n${bookContext}`.trim();
      const baseSystemPrompt = body.systemInstruction?.parts?.[0]?.text || body.systemPrompt || '';
      const systemInstruction = {
        parts: [{ text: `${instituteGuardrail}\n\n${baseSystemPrompt}`.trim() }]
      };

      const contents = matchedQuestion
        ? [
            {
              parts: [
                {
                  text: `Solve ${matchedQuestion.book_name} Page ${matchedQuestion.page}, ${matchedQuestion.question_no}: "${matchedQuestion.question_text}". Student note: ${body.question || 'Explain step by step.'}`
                }
              ]
            }
          ]
        : body.contents || [{ parts: [{ text: body.question || '' }] }];

      const payload = {
        contents,
        systemInstruction,
        generationConfig: body.generationConfig || { responseMimeType: 'application/json' }
      };

      const errors = [];
      for (const model of models) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        errors.push(`${model}: ${res.status} ${data?.error?.message || res.statusText}`);
      }

      return new Response(
        JSON.stringify({ error: { message: errors.join(' | ') } }),
        { status: 502, headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      return new Response(
        JSON.stringify({ error: { message: error.message } }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }
};
