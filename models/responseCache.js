const mongoose = require("mongoose");

const responseCacheSchema = new mongoose.Schema({
    ideaTitle: { type: String, required: true },
    userMessage: { type: String, required: true },
    assistantResponse: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
});

responseCacheSchema.index({ ideaTitle: 1, userMessage: 1 }, { unique: true });

module.exports = mongoose.model("ResponseCache", responseCacheSchema);
