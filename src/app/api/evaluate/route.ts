import { NextRequest, NextResponse } from "next/server";

const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const MODEL = "llama3.1:8b";

export async function POST(request: NextRequest) {
  let body: { attempt?: string; reference?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON in request body" },
      { status: 400 },
    );
  }

  const { attempt, reference } = body;

  if (!attempt || !reference) {
    return NextResponse.json(
      { error: "Both 'attempt' and 'reference' fields are required." },
      { status: 400 },
    );
  }

  const prompt = `You are an English listening dictation coach. A student listened to an audio clip and tried to write down what they heard.

Reference (correct transcript):
"${reference}"

Student's attempt:
"${attempt}"

Give brief, helpful feedback in 2-3 sentences. Point out specific words or phrases the student missed or got wrong. If the attempt is close, encourage them. If there are common English listening pitfalls (contractions, linking sounds, reduced vowels), mention them. Reply in English only.`;

  try {
    const res = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        prompt,
        stream: false,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("[POST /api/evaluate] Ollama error:", res.status, text);
      return NextResponse.json(
        { error: "Failed to get evaluation from LLM." },
        { status: 502 },
      );
    }

    const data: { response?: string } = await res.json();
    return NextResponse.json({ feedback: data.response ?? "" });
  } catch (err) {
    console.error("[POST /api/evaluate] Network error:", err);
    return NextResponse.json(
      { error: "Could not connect to Ollama. Is the server running?" },
      { status: 502 },
    );
  }
}
