const mongoose = require("mongoose");

const buildCacheSchema = new mongoose.Schema({
    ideaTitle: { type: String, required: true },
    option: { type: String, required: true, enum: ['create_code', 'presentation', 'database'] },
    userMessage: { type: String, default: "" },
    content: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
});

// Create compound index for efficient cache lookups
buildCacheSchema.index({ ideaTitle: 1, option: 1, userMessage: 1 });

module.exports = mongoose.model("BuildCache", buildCacheSchema);
