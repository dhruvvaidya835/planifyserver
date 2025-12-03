// server/routes/generate.js
import express from "express";
import fetch from "node-fetch";
import dotenv from "dotenv";
dotenv.config();

const router = express.Router();

/* ------------------------------------------
   NEW: MULTILINE MERMAID ALLOWED
------------------------------------------ */
function buildPrompt(data) {
  return `
STRICT INSTRUCTIONS:
Respond ONLY with valid JSON. No markdown. No backticks. No explanations.

REQUIRED JSON STRUCTURE:
{
  "summary": "",
  "gantt": "",
  "waterfall": "",
  "tasks": []
}

-----------------------------------------
CRITICAL HARD RULES (NO EXCEPTIONS)
-----------------------------------------
1) Use ONLY the modules provided by the user.
2) DO NOT create ANY extra modules or tasks.
3) DO NOT rename modules unless shortening very long names.
4) The NUMBER OF TASKS must be EXACTLY equal to the number of modules typed.
5) If the user typed 4 modules → you MUST output EXACTLY 4 tasks.
6) NO modules like "Authentication", "Login", "Init", "Setup" unless user typed those EXACT words.

-----------------------------------------
USER MODULES (STRICT ORDER — DO NOT CHANGE):
${data.features}

You MUST generate tasks in EXACT this order.
No reordering. No inserting. No removing.

-----------------------------------------
SHORT NAME RULE (to avoid overflow)
-----------------------------------------
- If module name > 15 characters → shorten it.
Examples:
  "User Authentication System" → "Authentication"
  "Order Tracking Dashboard" → "OrderTrack"
- Otherwise keep exact name.

-----------------------------------------
MEMBER ASSIGNMENT RULES
-----------------------------------------
Members: ${data.members}
Assign tasks in ROUND-ROBIN order:
Task1 → Member1
Task2 → Member2
Task3 → Member3
Task4 → Member1
...

-----------------------------------------
REAL TIMELINE RULES
-----------------------------------------
Project starts on: ${data.startDate}
Project ends on: ${data.endDate}

STRICT:
1) T1.start = startDate
2) T(n).start = day AFTER T(n-1) ENDS
3) ALL tasks MUST finish on or before endDate.
4) If durations exceed time available → compress durations fairly (minimum = 1 day)

-----------------------------------------
REALISTIC DURATION RULES
-----------------------------------------
Duration logic based on module name length:
- < 10 chars → 3–4 days
- 10–20 chars → 4–6 days
- > 20 chars → 6–8 days

-----------------------------------------
GANTT CHART RULES (STRICT FORMAT)
-----------------------------------------
Gantt MUST be a valid MULTILINE Mermaid block:

%%{init: {'theme':'default','gantt':{'barHeight':20,'barGap':6,'fontSize':12}}}%%
gantt
  dateFormat  YYYY-MM-DD
  title ${data.projectName} Timeline
  section Modules
    <ShortName> (<AssignedMember>) :T1, YYYY-MM-DD, 4d
    <ShortName> (<AssignedMember>) :T2, after T1, 5d

RULES:
- Use REAL dates based on timeline.
- Use EXACT task IDs (T1, T2, T3 ...).
- Include ONLY tasks from user modules.
- NO invented tasks.

-----------------------------------------
WATERFALL RULES
-----------------------------------------
flowchart TD
  A[Module1] --> B[Module2] --> C[Module3]

STRICT RULES:
- Use EXACT modules typed by user.
- EXACT same order.
- No extra nodes.

-----------------------------------------
TASKS ARRAY FORMAT
-----------------------------------------
Each task must be:

{
  "id": "T#",
  "name": "<Shortened module name>",
  "assignedTo": "<Member name>",
  "start": "YYYY-MM-DD",
  "duration": number,
  "dependsOn": [] or ["T#"]
}

-----------------------------------------
USER INPUT FOR CONTEXT:
${JSON.stringify(data)}
`;
}




/* ------------------------------------------
   CALL GROQ API
------------------------------------------ */
async function callGroq(prompt) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY missing");

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "llama-3.1-8b-instant",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 3000
    })
  });

  const data = await response.json();

  if (!data?.choices?.[0]?.message?.content) {
    console.error("Groq Error:", data);
    throw new Error("Invalid AI response");
  }

  let text = data.choices[0].message.content;

  // Remove code fences
  text = text.replace(/```json/g, "").replace(/```/g, "").trim();

  // DO NOT REMOVE newlines — Mermaid needs them
  // Only remove Windows CR
  text = text.replace(/\r/g, "");

  try {
    return JSON.parse(text);
  } catch (err) {
    console.error("\n❌ JSON PARSE FAILED — AI OUTPUT:\n", text, "\n");
    throw new Error("Failed to parse AI JSON");
  }
}

/* ------------------------------------------
   ROUTE
------------------------------------------ */
router.post("/generate", async (req, res) => {
  try {
    const prompt = buildPrompt(req.body);
    const result = await callGroq(prompt);
    res.json(result);
  } catch (err) {
    console.error("AI Error:", err);
    res.status(500).json({ error: "AI failed" });
  }
});

export default router;
