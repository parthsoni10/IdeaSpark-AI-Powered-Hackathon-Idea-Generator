const { GoogleGenerativeAI } = require("@google/generative-ai");
const Project = require("../models/project");

function normalizeKey(str) {
    return String(str || "").trim().toLowerCase();
}
function normalizePrompt(str) {
    return String(str || "").trim();
}

function shortId() {
    return "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

/**
 * Return cached ideas for the given params, or null if none.
 */
async function getCachedIdeas({ userId, userPrompt, stack, duration, difficulty }) {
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
        agentic: { $ne: true },
        $expr: { $gte: [{ $size: "$ideas" }, 1] },
    }).lean().select("ideas");
    return (doc && doc.ideas && doc.ideas.length) ? doc.ideas : null;
}

/**
 * Generate 4 ideas in single pass. When judgeMode: evaluate all in parallel, tag Recommended.
 */
async function generateIdeas({ userId, userPrompt, stack, duration, difficulty }) {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is not set in .env");
    }
    const p = normalizePrompt(userPrompt);
    const s = normalizeKey(stack);
    const d = normalizeKey(duration);
    const diff = normalizeKey(difficulty);

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const modelNames = ["gemini-2.5-flash"];
    let text = null;
    for (const modelName of modelNames) {
        try {
            const model = genAI.getGenerativeModel({ model: modelName });
            const fullPrompt = `You are an AI Hackathon Project Architect. Generate 4 bold, innovative ideas in ONE concise pass.

Prompt: "${p}"
Stack: "${s}"
Duration: "${d}"
Difficulty: "${diff}"

Output ONLY valid JSON array. Each object:
{"idea_title": "string", "problem_statement": "string", "solution_summary": "string", "key_features": ["f1","f2"], "tech_stack": ["t1","t2"]}

Avoid generic CRUD/chatbots. Be original and compact.`;

            const result = await model.generateContent(fullPrompt);
            text = result.response.text();
            break;
        } catch (err) {
            if (modelNames.indexOf(modelName) < modelNames.length - 1) continue;
            throw err;
        }
    }
    if (!text) throw new Error("Failed to generate ideas");
    const cleanedText = text.replace(/```json/g, "").replace(/```/g, "").trim();
    let ideas = JSON.parse(cleanedText);

    const ts = new Date().toISOString();
    ideas = ideas.map((idea) => ({
        idea_id: shortId(),
        title: idea.idea_title || idea.title,
        description: idea.solution_summary || idea.description,
        problem_statement: idea.problem_statement || "",
        solution_summary: idea.solution_summary || idea.description || "",
        features: idea.key_features || idea.features || [],
        key_features: idea.key_features || idea.features || [],
        tech_stack: idea.tech_stack || [],
        target_users: idea.target_users || "",
        timestamp: ts,
    }));

    await Project.create({
        userId,
        userPrompt: p,
        stack: s,
        duration: d,
        difficulty: diff,
        ideas
    });

    return ideas;
}

module.exports = { getCachedIdeas, generateIdeas };
