require("dotenv").config();
const express = require('express');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const app = express();  
const path = require("path");
const Project = require("./models/project");
const Chat = require("./models/chat");
const User = require("./models/user");
const { getCachedIdeas, generateIdeas } = require("./services/ideaService");
const { runAgenticGeneration, getCachedAgenticIdea, evaluateIdeaForDiscuss } = require("./services/agenticIdeaService");
const { getChatResponse, getChatHistory, getUserChatSessions } = require("./services/chatService");
const { getBuildContent } = require("./services/buildService");

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Central MongoDB URL for both app data and session store
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/ideaGenerator";

app.use(session({
    secret: process.env.SESSION_SECRET || 'your-secret-key-change-in-production',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
        mongoUrl: MONGO_URI,
        collectionName: 'sessions',
        ttl: 24 * 60 * 60, // seconds
        autoRemove: 'native'
    }),
    cookie: {
        secure: false, // set true only if you serve over HTTPS with proper proxy settings
        maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
}));

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "/views"));
app.listen(3000, () => { console.log(`App listening at http://localhost:3000`); });

// Middleware to check if user is authenticated
const requireAuth = (req, res, next) => {
    if (req.session && req.session.userId) {
        next();
    } else {
        res.redirect('/login');
    }
};

// Public routes
app.get("/", (req, res) => {
    if (req.session && req.session.userId) {
        res.redirect('/home');
    } else {
        res.redirect('/login');
    }
});

app.get("/login", (req, res) => {
    if (req.session && req.session.userId) {
        res.redirect('/home');
    } else {
        res.render("login.ejs", { error: null });
    }
});

app.get("/signup", (req, res) => {
    if (req.session && req.session.userId) {
        res.redirect('/home');
    } else {
        res.render("signup.ejs", { error: null });
    }
});

// Authentication routes
app.post("/api/signup", async (req, res) => {
    try {
        const { name, email, password } = req.body;
        
        if (!name || !email || !password) {
            return res.status(400).json({ error: "All fields are required" });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ error: "Email already registered" });
        }

        const user = await User.create({ name, email, password });
        req.session.userId = user._id;
        req.session.userName = user.name;
        
        res.status(201).json({ message: "Account created successfully" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;
        
        if (!email || !password) {
            return res.status(400).json({ error: "Email and password are required" });
        }

        const user = await User.findOne({ email });
        if (!user || user.password !== password) {
            return res.status(401).json({ error: "Invalid email or password" });
        }

        req.session.userId = user._id;
        req.session.userName = user.name;
        
        res.status(200).json({ message: "Login successful" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post("/api/logout", (req, res) => {
    req.session.destroy();
    res.status(200).json({ message: "Logged out successfully" });
});

// Protected routes
app.get("/home", requireAuth, (req, res) => {
    res.render("home.ejs", { userName: req.session.userName });
});

app.get('/idea/:idea', requireAuth, (req, res) => {
    const ideaTitle = req.params.idea;
    res.render("idea.ejs", { ideaTitle, userName: req.session.userName });
});

app.get('/idea/:idea/build', requireAuth, (req, res) => {
    const ideaTitle = req.params.idea;
    const encodedIdeaTitle = encodeURIComponent(ideaTitle);
    res.render("build.ejs", { ideaTitle, encodedIdeaTitle, userName: req.session.userName });
});

app.post("/api/build", requireAuth, async (req, res) => {
    try {
        const { ideaTitle, option, userMessage } = req.body;
        if (!ideaTitle || !option) {
            return res.status(400).json({ error: "ideaTitle and option are required. Option must be: create_code, presentation, or database." });
        }
        const result = await getBuildContent(ideaTitle, option, userMessage || "", req.session.userId);
        res.status(200).json(result);
    } catch (err) {
        res.status(500).json({ error: err.message || "Build request failed." });
    }
});

app.get('/chat-history', requireAuth, async (req, res) => {
    try {
        const sessions = await getUserChatSessions(req.session.userId);
        res.render("chat-history.ejs", { userName: req.session.userName, chatSessions: sessions });
    } catch (err) {
        res.render("chat-history.ejs", { userName: req.session.userName, chatSessions: [] });
    }
});

// Idea cache: return cached ideas if same prompt/stack/duration/difficulty
app.get("/api/ideas", requireAuth, async (req, res) => {
    try {
        const { userPrompt, stack, duration, difficulty } = req.query;
        if (!userPrompt) {
            return res.status(400).json({ error: "userPrompt is required" });
        }
        const ideas = await getCachedIdeas({
            userPrompt: userPrompt || "",
            stack: stack || "",
            duration: duration || "",
            difficulty: difficulty || "",
            userId: req.session.userId
        });
        if (!ideas || ideas.length === 0) {
            return res.status(404).json({ cached: false, ideas: null });
        }
        res.status(200).json({ cached: true, ideas });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Agentic idea generation (two-stage: generate + evaluate + optional refine)
app.post("/api/generate-ideas-agentic", requireAuth, async (req, res) => {
    try {
        const { userPrompt, stack, duration, difficulty } = req.body;
        if (!userPrompt || typeof userPrompt !== "string" || !userPrompt.trim()) {
            return res.status(400).json({ error: "userPrompt is required" });
        }
        const p = String(userPrompt || "").trim();
        const s = String(stack || "").trim();
        const d = String(duration || "").trim();
        const diff = String(difficulty || "").trim();

        const cached = await getCachedAgenticIdea({
            userId: req.session.userId,
            userPrompt: p,
            stack: s,
            duration: d,
            difficulty: diff,
        });
        if (cached) {
            return res.status(200).json({ ...cached, cached: true });
        }

        const sendProgress = (_status) => { /* server-side log if needed */ };
        const result = await runAgenticGeneration(
            { userId: req.session.userId, userPrompt: p, stack: s, duration: d, difficulty: diff },
            sendProgress
        );
        res.status(200).json({ ...result, cached: false });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Generate ideas on server (Classic mode)
app.post("/api/generate-ideas", requireAuth, async (req, res) => {
    try {
        const { userPrompt, stack, duration, difficulty } = req.body;
        if (!userPrompt || typeof userPrompt !== "string" || !userPrompt.trim()) {
            return res.status(400).json({ error: "userPrompt is required" });
        }
        const p = String(userPrompt || "").trim();
        const s = String(stack || "").trim();
        const d = String(duration || "").trim();
        const diff = String(difficulty || "").trim();

        let ideas = await getCachedIdeas({ 
            userPrompt: p, 
            stack: s, 
            duration: d, 
            difficulty: diff,
            userId: req.session.userId,
        });
        let cached = true;
        if (!ideas || ideas.length === 0) {
            ideas = await generateIdeas({ 
                userPrompt: p, 
                stack: s, 
                duration: d, 
                difficulty: diff,
                userId: req.session.userId,
            });
            cached = false;
        }
        res.status(200).json({ cached, ideas });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Route to save generated ideas
app.post("/api/save-ideas", requireAuth, async (req, res) => {
    try {
        const { ideas, stack, difficulty, userPrompt, duration } = req.body;
        if (!ideas || !Array.isArray(ideas)) {
            return res.status(400).json({ error: "ideas array is required" });
        }
        const p = (userPrompt != null && duration != null) ? String(userPrompt).trim() : null;
        const d = (duration != null) ? String(duration).trim() : null;
        if (p !== null && d !== null && stack != null && difficulty != null) {
            await Project.create({
                userPrompt: p,
                stack: String(stack).trim(),
                duration: d,
                difficulty: String(difficulty).trim(),
                ideas,
                userId: req.session.userId
            });
            return res.status(200).json({ message: "Success", cached: false });
        }
        res.status(200).json({ message: "Success" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get user's chat sessions for history
app.get("/api/chat-sessions", requireAuth, async (req, res) => {
    try {
        const sessions = await getUserChatSessions(req.session.userId);
        res.status(200).json({ sessions });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Chat: get history for an idea
app.get("/api/chat/:ideaTitle", requireAuth, async (req, res) => {
    try {
        const ideaTitle = decodeURIComponent(req.params.ideaTitle || "").trim();
        const sessionId = (req.query.sessionId || "default").trim() || "default";
        const messages = await getChatHistory(req.session.userId, ideaTitle, sessionId);
        res.status(200).json({ messages });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Judge Mode: evaluate idea (called from discuss page)
app.post("/api/evaluate-idea", requireAuth, async (req, res) => {
    try {
        const { ideaTitle, ideaData } = req.body;
        if (!ideaTitle || typeof ideaTitle !== "string" || !ideaTitle.trim()) {
            return res.status(400).json({ error: "ideaTitle is required" });
        }
        const data = ideaData || {};
        const merged = { title: ideaTitle.trim(), idea_title: ideaTitle.trim(), ...data };
        const evaluation = await evaluateIdeaForDiscuss(merged);
        res.status(200).json({ evaluation });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Chat: send message, get AI response
app.post("/api/chat", requireAuth, async (req, res) => {
    try {
        const { ideaTitle, userMessage, sessionId = "default", ideaType = "classic", recommendedReason } = req.body;
        const sess = String(sessionId || "default").trim() || "default";
        if (!ideaTitle || !userMessage) {
            return res.status(400).json({ error: "ideaTitle and userMessage are required" });
        }
        const response = await getChatResponse(
            req.session.userId,
            ideaTitle,
            userMessage,
            sess,
            ideaType,
            recommendedReason
        );
        res.status(200).json({ reply: response.reply, cached: response.cached });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
