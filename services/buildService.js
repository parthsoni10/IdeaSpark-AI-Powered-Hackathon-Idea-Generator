const { GoogleGenerativeAI } = require("@google/generative-ai");
const BuildCache = require("../models/buildCache");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");
const MODELS = ["gemini-2.5-flash"];
const RETRY_DELAY_MS = 3000;
const MAX_RETRIES = 2;

// In-memory cache to prevent repeated DB/API calls during app uptime.
// Note: This is per-process; it resets on server restart and won't be shared across instances.
const MEMORY_CACHE_TTL_MS = Number(process.env.BUILD_MEMORY_CACHE_TTL_MS || 15 * 60 * 1000); // 15 minutes
const MEMORY_CACHE_MAX_ENTRIES = Number(process.env.BUILD_MEMORY_CACHE_MAX || 250);
/**
 * key => { expiresAt:number, value?:{content:string,cached:boolean,cacheSource:string}, promise?:Promise<...> }
 */
const memoryCache = new Map();

function normalizeForCache(str) {
    return String(str || "").trim().toLowerCase();
}

function buildMemoryKey({ ideaTitle, option, userMessage, userId }) {
    // Include userId to avoid cross-user leakage in memory (even if content is similar).
    const uid = userId ? String(userId) : "anon";
    return [
        normalizeForCache(uid),
        normalizeForCache(ideaTitle),
        normalizeForCache(option),
        normalizeForCache(userMessage)
    ].join("::");
}

function memoryCacheGet(key) {
    const entry = memoryCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
        memoryCache.delete(key);
        return null;
    }
    if (entry.value) return entry.value;
    return entry.promise || null;
}

function memoryCacheSetValue(key, value) {
    // Simple pruning: if we exceed max entries, remove the oldest inserted key.
    // Map preserves insertion order.
    if (memoryCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey) memoryCache.delete(oldestKey);
    }
    memoryCache.set(key, { value, expiresAt: Date.now() + MEMORY_CACHE_TTL_MS });
}

function memoryCacheSetPromise(key, promise) {
    if (memoryCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey) memoryCache.delete(oldestKey);
    }
    memoryCache.set(key, { promise, expiresAt: Date.now() + MEMORY_CACHE_TTL_MS });
}

async function callGemini(prompt) {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is not set.");
    }
    let lastError;
    for (const modelName of MODELS) {
        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
            try {
                const model = genAI.getGenerativeModel({ model: modelName });
                const result = await model.generateContent(prompt);
                return result.response.text();
            } catch (err) {
                lastError = err;
                const isOverload = /overload|429|resource.?exhausted/i.test(String(err.message || ""));
                if (isOverload && attempt < MAX_RETRIES) {
                    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
                } else break;
            }
        }
    }
    throw lastError;
}

const OPTION_PROMPTS = {
    create_code: `You are an expert hackathon developer. For the given project idea, generate practical, production-ready code that the user can use directly.
Include:
1. Clear file structure (e.g. which files to create)
2. Full code snippets with proper syntax (us markdown code blocks with language)
3. Setup/run instructions
4. Key dependencies
If the user added specific requirements (tech stack, language, framework), follow them exactly. Otherwise choose a sensible modern stack. Keep the code concise but complete enough to run.`,

    presentation: `You are an expert at creating hackathon pitch and demo presentations. For the given project idea, create a presentation outline/slides content.
Include:
1. Slide-by-slide content (title + bullet points or speaker notes for each slide)
2. Suggested number of slides (typically 5–10)
3. Key messages: problem, solution, tech, demo, team/call-to-action
If the user asked for a specific format (e.g. "5 slides only", "focus on demo"), follow that. Use clear headings and bullets.`,

    database: `You are an expert database architect. For the given project idea, design a clear and scalable database schema.
Include:
1. Entity names and short descriptions
2. Attributes/columns for each entity with data types
3. Primary keys and foreign key relationships
4. Optional: sample indexes, constraints, or short ER description
If the user specified a database (e.g. MongoDB, PostgreSQL, Firebase), tailor the schema and naming to that. Otherwise suggest a suitable DB and justify briefly. Use markdown (headers, lists, code blocks for schema if helpful).`
};

/**
 * Single API: option is 'create_code' | 'presentation' | 'database', userMessage is optional specs.
 * Returns { content: string, cached: boolean, cacheSource?: 'memory'|'db'|'api' } or throws.
 */
async function getBuildContent(ideaTitle, option, userMessage, userId) {
    const title = String(ideaTitle || "").trim();
    const opt = String(option || "").trim().toLowerCase();
    const specs = String(userMessage || "").trim();

    const validOptions = ["create_code", "presentation", "database"];
    if (!validOptions.includes(opt)) {
        throw new Error("Invalid option. Use create_code, presentation, or database.");
    }

    // Memory cache check first (fastest)
    const memoryKey = buildMemoryKey({
        ideaTitle: title,
        option: opt,
        userMessage: specs,
        userId
    });
    const memHit = memoryCacheGet(memoryKey);
    if (memHit) {
        if (typeof memHit.then === "function") {
            return await memHit;
        }
        return { ...memHit, cached: true, cacheSource: "memory" };
    }

    // Check cache first
    const normalizedTitle = normalizeForCache(title);
    const normalizedSpecs = normalizeForCache(specs);

    const cached = await BuildCache.findOne({
        ideaTitle: normalizedTitle,
        option: opt,
        userMessage: normalizedSpecs
    }).lean();

    if (cached) {
        const value = { content: cached.content, cached: true, cacheSource: "db" };
        memoryCacheSetValue(memoryKey, value);
        return value;
    }

    // Cache miss - generate new content (dedupe concurrent identical requests)
    const generationPromise = (async () => {
        const systemPart = OPTION_PROMPTS[opt];
        const specsPart = specs
            ? `\n\nUser's specific requirements or specifications:\n"${specs}"\n\nApply these specifications in your response.`
            : "";

        const prompt = `${systemPart}

Project / Idea: "${title}"
${specsPart}

Respond with the full content. Use Markdown for formatting (headers, code blocks, lists).`;

        const content = await callGemini(prompt);

        // Save to DB cache (best-effort)
        try {
            await BuildCache.create({
                ideaTitle: normalizedTitle,
                option: opt,
                userMessage: normalizedSpecs,
                content
            });
        } catch (cacheErr) {
            // If cache save fails, log but don't fail the request
            console.error("Failed to save to BuildCache:", cacheErr.message);
        }

        const value = { content, cached: false, cacheSource: "api" };
        memoryCacheSetValue(memoryKey, value);
        return value;
    })();

    memoryCacheSetPromise(memoryKey, generationPromise);
    try {
        return await generationPromise;
    } catch (err) {
        // On failure, don't keep a failing promise in cache.
        memoryCache.delete(memoryKey);
        throw err;
    }
}

module.exports = { getBuildContent };
