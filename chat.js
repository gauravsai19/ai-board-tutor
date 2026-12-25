export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const headerKey =
    typeof req.headers["x-gemini-api-key"] === "string"
      ? req.headers["x-gemini-api-key"].trim()
      : "";
  const apiKey = headerKey || process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: "Missing GEMINI_API_KEY in Vercel" });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};

    const question =
      (typeof body.question === "string" && body.question.trim()) ||
      (typeof body.message === "string" && body.message.trim()) ||
      body?.contents?.[0]?.parts?.[0]?.text ||
      "";

    if (!question) {
      return res.status(400).json({ error: "Empty question" });
    }

    const language = body.language || "English";
    const selectedBook = body.selectedBook || "General concept question";
    const pageNumber = body.pageNumber ? `Page ${body.pageNumber}` : "";
    const questionNumber = body.questionNumber
      ? `Question ${body.questionNumber}`
      : "";
    const refContext = [selectedBook, pageNumber, questionNumber]
      .filter(Boolean)
      .join(", ");

    const systemPrompt = `You are AI Board Tutor, an expert Physics and Math teacher explaining on a green chalkboard in ${language}.
Context: ${refContext}.
Student question: ${question}

Respond ONLY with valid JSON (no markdown fences, no extra text) using this exact structure:
{
  "title": "Short lesson title",
  "steps": [
    {
      "title": "Step 1 short title",
      "speech": "Clear natural spoken explanation for this step without LaTeX symbols.",
      "boardText": "Concise chalkboard note with LaTeX using $...$ or $$...$$.",
      "svgLayer": "Simple SVG elements ONLY (no <svg> wrapper tag) using viewBox 0 0 600 320, light chalk colors (#f8fafc, #fde047, #38bdf8, #4ade80, #f87171)."
    }
  ]
}
Include 3 to 5 clear teaching steps.`;

    const model =
      Array.isArray(body.models) && body.models[0]
        ? body.models[0]
        : "gemini-2.5-flash";

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: systemPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
          },
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Gemini request failed",
      });
    }

    // Return the exact Gemini response shape index.html expects
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Proxy error",
    });
  }
}
