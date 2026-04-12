const mongoose = require("mongoose");

// Database Connection
mongoose.connect("mongodb://127.0.0.1:27017/ideaGenerator")
    .then(() => console.log("Connected to MongoDB"))
    .catch(err => console.log("Mongo Error", err));

const projectSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Store inputs to use as search keys
    userPrompt: { type: String, required: true }, 
    stack: { type: String, required: true },
    duration: { type: String, required: true },
    difficulty: { type: String, required: true },
    agentic: { type: Boolean, default: false },
    judgeMode: { type: Boolean, default: false },

    // Store the AI results as an array of objects
    ideas: [{
        idea_id: String,
        title: String,
        description: String,
        features: [String],
        problem_statement: String,
        target_users: String,
        tech_stack: [String],
        solution_summary: String,
        recommended: { type: Boolean, default: false },
        recommended_reason: String,
        judge_scores: {
            novelty: Number,
            feasibility: Number,
            impact: Number,
            overall: Number,
            hackathon_readiness: Number
        },
        timestamp: String,
        evaluation: {
            novelty_score: Number,
            feasibility_score: Number,
            impact_score: Number,
            overall_score: Number,
            strengths: [String],
            weaknesses: [String],
            improvement_suggestions: [String],
            final_verdict: String
        },
        ppt_slides: Object
    }],

    createdAt: { type: Date, default: Date.now }
});

// Create an index for faster searching
projectSchema.index({ userId: 1, userPrompt: 1, stack: 1, duration: 1, difficulty: 1 });

module.exports = mongoose.model("Project", projectSchema);
