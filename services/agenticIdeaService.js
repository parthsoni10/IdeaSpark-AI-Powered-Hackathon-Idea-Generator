const { GoogleGenerativeAI } = require("@google/generative-ai");
const Groq = require("groq-sdk");
const Project = require("../models/project");

// Gemini: creative tasks (generation, refinement)
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");
const GEMINI_MODEL = "gemini-2.5-flash";

// Groq: evaluation task (lower cost, free tier friendly)
let groqClient = null;
function getGroq() {
    if (!groqClient && process.env.GROQ_API_KEY) {
        groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
    }
    return groqClient;
}
const GROQ_MODEL = "llama-3.1-8b-instant";

function normalizeKey(str) {
    return String(str || "").trim().toLowerCase();
}

function normalizePrompt(str) {
    return String(str || "").trim();
}

/**
 * Parse JSON from LLM response, handling markdown code blocks.
 */
function parseJson(text) {
    const cleaned = String(text || "")
        .replace(/```json\s*/gi, "")
        .replace(/```\s*/g, "")
        .trim();
    return JSON.parse(cleaned);
}

/**
 * Stage 1: Creative Generator (GEMINI) - Produce a bold, innovative hackathon idea.
 */
async function generateIdea(params) {
    const { userPrompt, stack, duration, difficulty } = params;
    const p = normalizePrompt(userPrompt);
    const s = normalizeKey(stack);
    const d = normalizeKey(duration);
    const diff = normalizeKey(difficulty);

    const prompt = `You are a Creative Generator for hackathon ideas. Generate ONE bold, innovative, realistically buildable idea.

Input: Prompt="${p}", Stack="${s}", Duration="${d}", Difficulty="${diff}"

Rules: Avoid generic CRUD apps, basic chatbots, overused concepts. Be original and precise. Output ONLY valid JSON, no markdown or extra text.

Format:
{
  "idea_title": "string",
  "problem_statement": "string",
  "proposed_solution": "string",
  "key_features": ["f1","f2","f3"],
  "target_users": "string",
  "tech_stack": ["tech1","tech2"]
}`;

    const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return parseJson(text);
}

/**
 * Fast Judge evaluation for Classic mode (parallel scoring).
 * Returns { novelty, feasibility, impact, overall, hackathon_readiness, reason }.
 */
async function evaluateIdeaForJudge(idea) {
    const ideaStr = JSON.stringify({
        idea_title: idea.title || idea.idea_title,
        problem_statement: idea.problem_statement,
        solution_summary: idea.solution_summary || idea.description,
        key_features: idea.key_features || idea.features,
        tech_stack: idea.tech_stack,
    }, null, 2);
    const prompt = `Score this hackathon idea. Output ONLY valid JSON:
{"novelty":1-10,"feasibility":1-10,"impact":1-10,"overall":1-10,"hackathon_readiness":1-10,"reason":"one sentence why it stands out"}

Idea:
${ideaStr}`;

    const groq = getGroq();
    if (groq) {
        try {
            const completion = await groq.chat.completions.create({
                model: GROQ_MODEL,
                messages: [{ role: "user", content: prompt }],
                temperature: 0.1,
                max_tokens: 256,
            });
            const text = completion.choices?.[0]?.message?.content || "";
            if (text) return parseJson(text);
        } catch (err) {
            console.warn("Groq judge failed:", err.message);
        }
    }

    const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return parseJson(text);
}

/**
 * Stage 2: Critical Evaluator (GROQ) - Score and critique the idea.
 * Falls back to Gemini if GROQ_API_KEY is missing or request fails.
 */
async function evaluateIdea(idea) {
    const ideaStr = JSON.stringify(idea, null, 2);
    const prompt = `You are a Critical Evaluator. Score this hackathon idea strictly. Be analytical and minimal.

Idea:
${ideaStr}

Output ONLY valid JSON:
{
  "novelty_score": 1-10,
  "feasibility_score": 1-10,
  "impact_score": 1-10,
  "overall_score": 1-10,
  "strengths": ["s1","s2"],
  "weaknesses": ["w1","w2"],
  "improvement_suggestions": ["i1","i2"],
  "final_verdict": "one sentence"
}`;

    const groq = getGroq();
    if (groq) {
        try {
            const completion = await groq.chat.completions.create({
                model: GROQ_MODEL,
                messages: [{ role: "user", content: prompt }],
                temperature: 0.2,
                max_tokens: 1024,
            });
            const text = completion.choices?.[0]?.message?.content || "";
            if (text) return parseJson(text);
        } catch (err) {
            console.warn("Groq evaluation failed, falling back to Gemini:", err.message);
        }
    }

    const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return parseJson(text);
}

/**
 * Refine idea based on evaluation feedback (GEMINI) - one pass only.
 */
async function refineIdea(originalIdea, evaluation) {
    const suggestions = (evaluation.improvement_suggestions || []).join("; ");

    const prompt = `Refine this hackathon idea using the suggestions. Keep the same structure. Output ONLY valid JSON.

Original:
${JSON.stringify(originalIdea, null, 2)}

Suggestions: ${suggestions}

Output the refined idea in same format:
{
  "idea_title": "string",
  "problem_statement": "string",
  "proposed_solution": "string",
  "key_features": ["f1","f2"],
  "target_users": "string",
  "tech_stack": ["tech1","tech2"]
}`;

    const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return parseJson(text);
}

/**
 * Build PPT-ready slide structure from final idea + evaluation.
 */
function buildPptSlides(idea, evaluation) {
    return {
        title: idea.idea_title || idea.title,
        problem: idea.problem_statement || "",
        solution: idea.proposed_solution || "",
        key_features: idea.key_features || idea.features || [],
        tech_stack: idea.tech_stack || [],
        innovation_impact: {
            strengths: evaluation?.strengths || [],
            impact_score: evaluation?.impact_score || 0,
        },
        future_scope: evaluation?.improvement_suggestions?.slice(0, 3) || [],
    };
}

/**
 * Return cached agentic result for same params, or null if none.
 */
async function getCachedAgenticIdea({ userId, userPrompt, stack, duration, difficulty }) {
    const p = normalizePrompt(userPrompt);
    const s = normalizeKey(stack);
    const d = normalizeKey(duration);
    const diff = normalizeKey(difficulty);

    const doc = await Project.findOne({
        userId,
        userPrompt: p,
        stack: s,
        duration: d,
        difficulty: diff,
        agentic: true,
        "ideas.0.evaluation": { $exists: true },
    })
        .lean()
        .select("ideas");

    const idea = doc?.ideas?.[0];
    if (!idea || !idea.evaluation) return null;

    return {
        idea: {
            idea_title: idea.title || idea.idea_title,
            problem_statement: idea.problem_statement,
            proposed_solution: idea.description || idea.proposed_solution,
            key_features: idea.features || idea.key_features || [],
            target_users: idea.target_users,
            tech_stack: idea.tech_stack || [],
        },
        evaluation: idea.evaluation,
        ppt_slides: idea.ppt_slides || {},
    };
}

/**
 * Main agentic flow: Generate (Gemini) → Evaluate (Groq) → (Refine if score < 7, Gemini) → Return.
 * @param {Object} params - { userPrompt, stack, duration, difficulty, userId }
 * @param {Function} onProgress - Optional callback(status: string) for UI progress
 */
async function runAgenticGeneration(params, onProgress = () => {}) {
    const { userId, userPrompt, stack, duration, difficulty } = params;

    if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is not set in .env");
    }

    onProgress("Generating core idea…");

    let idea = await generateIdea({ userPrompt, stack, duration, difficulty });

    onProgress("Switching to evaluator…");
    let evaluation = await evaluateIdea(idea);

    const overallScore = parseInt(evaluation.overall_score, 10) || 0;

    if (overallScore < 7) {
        onProgress("Refining idea based on critique…");
        idea = await refineIdea(idea, evaluation);
        onProgress("Re-evaluating refined idea…");
        evaluation = await evaluateIdea(idea);
    }

    onProgress("Finalizing agent-approved idea…");

    const pptSlides = buildPptSlides(idea, evaluation);

    const ideaId = "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    const result = {
        idea_id: ideaId,
        idea: {
            idea_title: idea.idea_title || idea.title,
            problem_statement: idea.problem_statement,
            proposed_solution: idea.proposed_solution,
            solution_summary: idea.proposed_solution,
            key_features: idea.key_features || idea.features || [],
            target_users: idea.target_users,
            tech_stack: idea.tech_stack || [],
            recommended: true,
            recommended_reason: evaluation.final_verdict || "",
            timestamp: new Date().toISOString(),
        },
        evaluation: {
            novelty_score: evaluation.novelty_score,
            feasibility_score: evaluation.feasibility_score,
            impact_score: evaluation.impact_score,
            overall_score: evaluation.overall_score,
            strengths: evaluation.strengths || [],
            weaknesses: evaluation.weaknesses || [],
            improvement_suggestions: evaluation.improvement_suggestions || [],
            final_verdict: evaluation.final_verdict || "",
        },
        ppt_slides: pptSlides,
    };

    const p = normalizePrompt(userPrompt);
    const s = normalizeKey(stack);
    const d = normalizeKey(duration);
    const diff = normalizeKey(difficulty);

    await Project.create({
        userId,
        userPrompt: p,
        stack: s,
        duration: d,
        difficulty: diff,
        agentic: true,
        ideas: [{
            idea_id: ideaId,
            title: result.idea.idea_title,
            description: result.idea.proposed_solution,
            features: result.idea.key_features,
            problem_statement: result.idea.problem_statement,
            target_users: result.idea.target_users,
            tech_stack: result.idea.tech_stack,
            solution_summary: result.idea.proposed_solution,
            recommended: true,
            recommended_reason: result.idea.recommended_reason,
            timestamp: result.idea.timestamp,
            evaluation: result.evaluation,
            ppt_slides: result.ppt_slides,
        }],
    });

    return result;
}

/**
 * Evaluate a single idea for Judge Mode (discuss page).
 * Accepts idea object with title + optional details.
 */
async function evaluateIdeaForDiscuss(ideaData) {
    const idea = {
        idea_title: ideaData.title || ideaData.idea_title,
        problem_statement: ideaData.problem_statement || "",
        proposed_solution: ideaData.solution_summary || ideaData.description || ideaData.proposed_solution || "",
        key_features: ideaData.key_features || ideaData.features || [],
        tech_stack: ideaData.tech_stack || [],
        target_users: ideaData.target_users || "",
    };
    return evaluateIdea(idea);
}

module.exports = { runAgenticGeneration, getCachedAgenticIdea, generateIdea, evaluateIdea, evaluateIdeaForJudge, evaluateIdeaForDiscuss };
