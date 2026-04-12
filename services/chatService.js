const { GoogleGenerativeAI } = require("@google/generative-ai");
const Chat = require("../models/chat");
const ResponseCache = require("../models/responseCache");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

function normalizeForCache(str) {
    return str.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Get chat history for an idea + session + user.
 */
async function getChatHistory(userId, ideaTitle, sessionId) {
    const normTitle = String(ideaTitle || "").trim();
    const sess = String(sessionId || "default").trim() || "default";
    const chat = await Chat.findOne(
        { userId, ideaTitle: normTitle, sessionId: sess },
        { messages: 1 }
    ).lean();
    return (chat && chat.messages) ? chat.messages : [];
}

/**
 * Get all chat sessions for a user with their latest messages
 */
async function getUserChatSessions(userId) {
    try {
        const chats = await Chat.find({ userId })
            .sort({ updatedAt: -1 })
            .select('ideaTitle sessionId ideaType messages updatedAt')
            .lean();
        
        return chats.map(chat => ({
            ideaTitle: chat.ideaTitle,
            sessionId: chat.sessionId,
            ideaType: chat.ideaType || "classic",
            lastMessage: chat.messages && chat.messages.length > 0 
                ? chat.messages[chat.messages.length - 1].content 
                : '',
            messageCount: chat.messages ? chat.messages.length : 0,
            updatedAt: chat.updatedAt
        }));
    } catch (err) {
        console.error("Error fetching user chat sessions:", err);
        return [];
    }
}

// Use stable model first; gemini-2.0-flash is newer and often returns "model overload" on free tier
const MODELS = ["gemini-2.5-flash"];
const RETRY_DELAY_MS = 3000;
const MAX_RETRIES = 2;

async function callGeminiWithRetry(prompt) {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is not set. Add it to .env for server-side chat.");
    }
    let lastError;
    for (const modelName of MODELS) {
        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
            try {
                const model = genAI.getGenerativeModel({ model: modelName });
                const result = await model.generateContent(prompt);
                const response = result.response;
                return response.text();
            } catch (err) {
                lastError = err;
                const isOverload = /overload|429|resource.?exhausted/i.test(String(err.message || err));
                if (isOverload && attempt < MAX_RETRIES) {
                    await new Promise(r => setTimeout(r, RETRY_DELAY_MS));
                } else {
                    break;
                }
            }
        }
    }
    throw lastError;
}

/**
 * Get AI response: check cache first; on miss call Gemini, cache and store in chat.
 */
async function getChatResponse(userId, ideaTitle, userMessage, sessionId, ideaType = "classic", recommendedReason = "") {
    const normTitle = String(ideaTitle || "").trim();
    const normMessage = normalizeForCache(userMessage);
    const cached = await ResponseCache.findOne({
        ideaTitle: normTitle,
        userMessage: normMessage
    }).lean();

    if (cached) {
        await appendToChat(userId, normTitle, sessionId, "user", userMessage, ideaType);
        await appendToChat(userId, normTitle, sessionId, "assistant", cached.assistantResponse, ideaType);
        return { reply: cached.assistantResponse, cached: true };
    }

    const recContext = recommendedReason && recommendedReason.trim()
        ? `\nThis idea was RECOMMENDED by evaluation. Reason: "${String(recommendedReason).trim()}". When relevant, explain why it stands out, trade-offs considered, and why judges would prefer it.\n`
        : "";
    const prompt = `You are a Senior Technical Architect specializing in hackathon development.

Project Context: "${normTitle}"${recContext}

User Inquiry: "${userMessage}"

Task:
1. If the inquiry is not related to hackathon projects or technical development, respond ONLY with: "I am designed to assist with hackathon projects and their development only."
2. Otherwise provide expert technical advice. Use Markdown for formatting (bold, headers, code blocks). Adapt structure to the question (logic, implementation, scaling).
3. Keep advice practical for hackathon duration and complexity.`;

    await appendToChat(userId, normTitle, sessionId, "user", userMessage, ideaType);

    try {
        const reply = await callGeminiWithRetry(prompt);

        await ResponseCache.findOneAndUpdate(
            { ideaTitle: normTitle, userMessage: normMessage },
            { $set: { ideaTitle: normTitle, userMessage: normMessage, assistantResponse: reply } },
            { upsert: true }
        );

        await appendToChat(userId, normTitle, sessionId, "assistant", reply, ideaType);
        return { reply, cached: false };
    } catch (err) {
        const fallbackReply = "Sorry, the model is overloaded or temporarily unavailable. Please try again in a minute.";
        await appendToChat(userId, normTitle, sessionId, "assistant", fallbackReply, ideaType);
        return { reply: fallbackReply, cached: false };
    }
}

async function appendToChat(userId, ideaTitle, sessionId, role, content, ideaType = "classic") {
    const normTitle = String(ideaTitle || "").trim();
    const sess = String(sessionId || "default").trim() || "default";
    const update = {
        $push: { messages: { role, content } },
        $set: { updatedAt: new Date() }
    };
    const opts = { upsert: true };
    const existing = await Chat.findOne({ userId, ideaTitle: normTitle, sessionId: sess }).lean();
    if (!existing) {
        update.$setOnInsert = { ideaType: ["agentic", "classic"].includes(ideaType) ? ideaType : "classic" };
    }
    await Chat.findOneAndUpdate(
        { userId, ideaTitle: normTitle, sessionId: sess },
        update,
        opts
    );
}

module.exports = { getChatResponse, getChatHistory, getUserChatSessions };
