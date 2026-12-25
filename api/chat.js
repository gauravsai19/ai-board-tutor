export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const apiKey =
    (typeof req.headers["x-gemini-api-key"] === "string" &&
      req.headers["x-gemini-api-key"].trim()) ||
    process.env.GEMINI_API_KEY;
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
    const prompt = `You are AI Board Tutor explaining on a green chalkboard in ${body.language || "English"}. Question: ${question}. Respond ONLY with valid JSON: {"title":"Short title","steps":[{"title":"Step 1","speech":"Plain spoken explanation","boardText":"Short note","svgLayer":""}]}`;
    const model =
      Array.isArray(body.models) && body.models[0]
        ? body.models[0]
        : "gemini-2.5-flash";
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      return res.status(r.status).json({ error: data?.error?.message || "Gemini failed" });
    }
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Proxy error" });
  }
}
