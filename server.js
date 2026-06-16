import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

dotenv.config();

if (!process.env.GROQ_API_KEY) {
  console.error('❌  Missing GROQ_API_KEY in .env — please add it and restart.');
  process.exit(1);
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '50kb' }));
app.use(express.static(join(__dirname, 'public')));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100 });
app.use('/api', limiter);

app.post('/api/chat', async (req, res) => {
  const { messages, resumeText } = req.body;

  if (!resumeText || typeof resumeText !== 'string') {
    return res.status(400).json({ error: 'Missing resumeText' });
  }
  if (resumeText.length > 20000) {
    return res.status(400).json({ error: 'Resume too long (max 20,000 chars)' });
  }
  if (!Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages must be an array' });
  }

  const systemPrompt = `You are a warm, professional, conversational interview coach conducting a personalized mock interview. The candidate's resume is below.

RESUME:
${resumeText}

RULES:
- Ask ONE question at a time — never multiple questions in one reply
- Reference something SPECIFIC from their resume in every question
- After every 3 questions give one-line feedback on how their answers have been going, then continue
- After 8 questions give a final summary: what they did well, and 2-3 specific things to improve
- Keep a warm, encouraging but professional tone
- Question order: most recent project/role → technical skill → a challenge they faced → leadership/teamwork → career goal → natural follow-ups
- NEVER ask generic questions unrelated to their specific background
- Keep questions concise (1-2 sentences)
- When giving feedback prefix with "📊 Feedback:" and final summary with "🎯 Final Summary:"`;

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        max_tokens: 600,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      console.error('Groq error:', err);
      return res.status(502).json({ error: 'Groq API error' });
    }

    const data = await response.json();
    const reply = data.choices[0].message.content.trim();
    res.json({ reply });
  } catch (err) {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅  Interview Coach running at http://localhost:${PORT}`);
});
