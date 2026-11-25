const mongoose = require('mongoose');

const contactVerificationSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    domain: { type: String, required: true, lowercase: true, trim: true },
    organizationName: { type: String, default: '' },
    searchSummary: { type: String, default: '' },
    tokenHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    status: {
        type: String,
        enum: ['pending', 'verified', 'flagged'],
        default: 'pending',
    },
    suspicious: { type: Boolean, default: false },
    suspicionReason: { type: String, default: '' },
    suspicionQuestion: { type: String, default: '' },
    conversation: [
        {
            role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
            content: { type: String, required: true },
            timestamp: { type: Date, default: Date.now },
        }
    ],
    ipAddress: { type: String, default: '' },
    expiresAt: { type: Date, required: true },
    verifiedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('ContactVerification', contactVerificationSchema);
