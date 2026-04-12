const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
});

const chatSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    ideaTitle: { type: String, required: true },
    sessionId: { type: String, required: true, default: "default" },
    ideaType: { type: String, enum: ["agentic", "classic"], default: "classic" },
    messages: [messageSchema],
    updatedAt: { type: Date, default: Date.now }
});

chatSchema.index({ userId: 1, ideaTitle: 1, sessionId: 1 }, { unique: true });

module.exports = mongoose.model("Chat", chatSchema);
