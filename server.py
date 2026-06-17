import os
import requests
from flask import Flask, request, jsonify, send_from_directory
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from dotenv import load_dotenv

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
if not GROQ_API_KEY:
    print("❌  Missing GROQ_API_KEY in .env — please add it and restart.")
    exit(1)

app = Flask(__name__, static_folder="public", static_url_path="")

limiter = Limiter(get_remote_address, app=app, default_limits=[])

# ── Serve frontend ────────────────────────────────────────

@app.route("/")
def index():
    return send_from_directory("public", "index.html")

# ── Chat endpoint ─────────────────────────────────────────

@app.route("/api/chat", methods=["POST"])
@limiter.limit("100 per 15 minutes")
def chat():
    data = request.get_json(force=True, silent=True) or {}

    resume_text = data.get("resumeText", "")
    messages = data.get("messages", [])

    if not resume_text or not isinstance(resume_text, str):
        return jsonify({"error": "Missing resumeText"}), 400
    if len(resume_text) > 20000:
        return jsonify({"error": "Resume too long (max 20,000 chars)"}), 400
    if not isinstance(messages, list):
        return jsonify({"error": "messages must be an array"}), 400

    system_prompt = f"""You are a warm, professional, conversational interview coach conducting a personalized mock interview. The candidate's resume is below.

RESUME:
{resume_text}

RULES:
- Ask ONE question at a time — never multiple questions in one reply
- Reference something SPECIFIC from their resume in every question
- After every 3 questions give one-line feedback on how their answers have been going, then continue
- After 8 questions give a final summary: what they did well, and 2-3 specific things to improve
- Keep a warm, encouraging but professional tone
- Question order: most recent project/role → technical skill → a challenge they faced → leadership/teamwork → career goal → natural follow-ups
- NEVER ask generic questions unrelated to their specific background
- Keep questions concise (1-2 sentences)
- When giving feedback prefix with "📊 Feedback:" and final summary with "🎯 Final Summary:\""""

    try:
        response = requests.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {GROQ_API_KEY}",
            },
            json={
                "model": "llama-3.3-70b-versatile",
                "messages": [{"role": "system", "content": system_prompt}] + messages,
                "max_tokens": 600,
                "temperature": 0.7,
            },
            timeout=30,
        )

        if not response.ok:
            print("Groq error:", response.text)
            return jsonify({"error": "Groq API error"}), 502

        reply = response.json()["choices"][0]["message"]["content"].strip()
        return jsonify({"reply": reply})

    except Exception as e:
        print("Server error:", e)
        return jsonify({"error": "Internal server error"}), 500


if __name__ == "__main__":
    port = int(os.getenv("PORT", 3000))
    print(f"✅  Interview Coach running at http://localhost:{port}")
    app.run(port=port)
