const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    username: { type: String, required: true, unique: true, lowercase: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phone: { type: String, default: '' },
    password: { type: String, default: '' },
    isVerified: { type: Boolean, default: false },
    emailVerified: { type: Boolean, default: false },
    contactVerified: { type: Boolean, default: false },
    contactVerifiedAt: { type: Date, default: null },
    contactVerifiedBy: { type: String, default: '' },
    otp: { type: String, default: null },
    otpExpiry: { type: Date, default: null },
    otpAttempts: { type: Number, default: 0 },
    resetToken: { type: String, default: null },
    resetTokenExpiry: { type: Date, default: null },
    lastLogin: { type: Date, default: null },
    lastChatSummary: { type: String, default: '' },
    lastUserQuery: { type: String, default: '' },
    lastAiResponse: { type: String, default: '' },
    lastInteractionAt: { type: Date, default: null },
    deepThinkBatch: { type: Number, default: 1 },
    deepThinkQueriesUsedInBatch: { type: Number, default: 0 },
    deepThinkCooldownUntil: { type: Date, default: null },
    deepThinkCycleStart: { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);

