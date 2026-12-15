// The model: one function that asks Gemini for JSON. Everything around it is the harness.
// The key lives in .env.local (GEMINI_API_KEY) and is only ever used on the server.
import { GoogleGenAI } from '@google/genai'

export const MODEL = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash'
let client: GoogleGenAI | null = null

export function geminiReady() {
  return !!process.env.GEMINI_API_KEY
}

/** Ask Gemini and get JSON back, shaped by `schema`. Throws on timeout or a bad answer. */
export async function askGeminiJSON<T>(prompt: string, schema: object, timeoutMs = 15_000): Promise<T> {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set (add it to .env.local)')
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  const call = client.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.2 },
  })
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Gemini timed out after ${timeoutMs} ms`)), timeoutMs))
  const res = await Promise.race([call, timeout])
  const text = res.text ?? ''
  return JSON.parse(text) as T
}
