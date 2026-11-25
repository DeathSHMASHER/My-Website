const mongoose = require('mongoose');

const suspicionLogSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    accountType: {
        type: String,
        enum: ['guest', 'unverified_user'],
        required: true,
        default: 'guest',
    },
    reportedId: { type: String, required: true },
    name: { type: String, default: '' },
    email: { type: String, default: '' },
    organization: { type: String, default: '' },
    source: {
        type: String,
        enum: ['contact_verification', 'contact_form', 'chatbot'],
        required: true,
    },
    reason: { type: String, required: true },
    severity: { type: String, enum: ['medium', 'high'], default: 'medium' },
    searchFindings: { type: String, default: '' },
    conversation: [
        {
            role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
            content: { type: String, required: true },
            timestamp: { type: Date, default: Date.now },
        }
    ],
    ipAddress: { type: String, default: '' },
    mailSent: { type: Boolean, default: false },
    resolved: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('SuspicionLog', suspicionLogSchema);
