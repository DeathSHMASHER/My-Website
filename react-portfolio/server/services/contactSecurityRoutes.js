const mongoose = require('mongoose');
const User = require('../models/User');
const ContactMessage = require('../models/ContactMessage');
const ContactVerification = require('../models/ContactVerification');
const SuspicionLog = require('../models/SuspicionLog');
const {
    validateOfficialWorkspaceEmail,
    detectSuspiciousContent,
    verifyIdentityWithAltisWebSearch,
    evaluateSuspicionExplanation,
    recordSuspicionAndAlert,
} = require('./securityService');

/**
 * Registers protected contact verification, contact submission, and admin suspicion/user-verify routes.
 */
function registerContactAndSecurityRoutes({
    target,
    prefix = '',
    optionalAuth,
    requireAdmin,
    contactLimiter,
    sendMailHelper,
    jwt,
    JWT_SECRET,
    generateOTP,
    hashData,
}) {
    const p = (path) => `${prefix}${path}`;

    const isAccountVerifiedSender = async (reqUser) => {
        if (!reqUser) return { verified: false, userDoc: null };
        if (reqUser.isAdmin) return { verified: true, userDoc: reqUser };
        if (reqUser.id && mongoose.Types.ObjectId.isValid(reqUser.id)) {
            const doc = await User.findById(reqUser.id).lean();
            if (doc && doc.contactVerified) {
                return { verified: true, userDoc: doc };
            }
            return { verified: false, userDoc: doc };
        }
        return { verified: false, userDoc: null };
    };

    const getReqIp = (req) =>
        (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || req.socket?.remoteAddress || '';

    // 1. Check if current logged-in user is already admin-verified for direct messaging
    target.get(p('/contact/status'), optionalAuth, async (req, res) => {
        try {
            const { verified, userDoc } = await isAccountVerifiedSender(req.user);
            if (verified) {
                return res.json({
                    canBypassToken: true,
                    name: userDoc?.name || req.user?.name || '',
                    email: userDoc?.email || req.user?.email || '',
                });
            }
            return res.json({ canBypassToken: false });
        } catch (err) {
            return res.json({ canBypassToken: false });
        }
    });

    // 2. Request Altis Identity Verification + Official Workspace Token
    target.post(p('/contact/request-verification'), contactLimiter, optionalAuth, async (req, res) => {
        try {
            const { name, email } = req.body;
            const cleanName = String(name || '').trim().slice(0, 100);
            const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 150);

            if (!cleanName || cleanName.length < 2) {
                return res.status(400).json({ error: 'Please enter your full name.' });
            }

            // If logged-in user is already admin-verified, no token needed
            const { verified, userDoc } = await isAccountVerifiedSender(req.user);
            if (verified) {
                return res.json({
                    alreadyVerified: true,
                    welcomeMessage: `Welcome back, ${userDoc?.name || cleanName}! Your account is verified by Admin—you can send your message directly without a token.`
                });
            }

            // Accept official/workspace IDs OR personal emails containing the sender's real name
            const emailCheck = await validateOfficialWorkspaceEmail(cleanEmail, cleanName);
            if (!emailCheck.valid) {
                return res.status(400).json({
                    error: emailCheck.reason,
                    unofficialEmail: Boolean(emailCheck.unofficial),
                });
            }

            // Also check if this email belongs to an admin-verified registered user
            const existingVerifiedUser = await User.findOne({
                email: cleanEmail,
                isVerified: true,
                contactVerified: true,
            }).lean();
            if (existingVerifiedUser && req.user && String(req.user.email || '').toLowerCase() === cleanEmail) {
                return res.json({
                    alreadyVerified: true,
                    welcomeMessage: `Welcome back, ${existingVerifiedUser.name}! Your account is verified by Admin.`
                });
            }

            // Run Altis Web Search & Identity Evaluation
            const searchResult = await verifyIdentityWithAltisWebSearch({
                name: cleanName,
                email: cleanEmail,
                domain: emailCheck.domain,
                isPersonalEmail: Boolean(emailCheck.isPersonalEmail),
            });

            const uniqueNumber = generateOTP(); // 6-digit cryptographically random number
            const ipAddress = getReqIp(req);

            const initialConversation = [
                {
                    role: 'system',
                    content: emailCheck.isPersonalEmail
                        ? `Identity check started for ${cleanName} <${cleanEmail}> (Personal email matched to real name; provider: ${emailCheck.domain}).`
                        : `Identity check started for ${cleanName} <${cleanEmail}> (Domain: ${emailCheck.domain}).`,
                    timestamp: new Date(),
                },
                {
                    role: 'assistant',
                    content: searchResult.suspicious
                        ? `${searchResult.searchSummary} ${searchResult.followUpQuestion}`
                        : (emailCheck.isPersonalEmail
                            ? `Real-name personal email verified (${cleanEmail}). ${searchResult.searchSummary} A unique 6-digit verification number has been sent to ${cleanEmail}.`
                            : `Organization verified: ${searchResult.organizationName}. ${searchResult.searchSummary} A unique 6-digit verification number has been sent to ${cleanEmail}.`),
                    timestamp: new Date(),
                }
            ];

            const verificationDoc = new ContactVerification({
                name: cleanName,
                email: cleanEmail,
                domain: emailCheck.domain,
                organizationName: searchResult.organizationName,
                searchSummary: searchResult.searchSummary,
                tokenHash: hashData(uniqueNumber),
                status: searchResult.suspicious ? 'flagged' : 'pending',
                suspicious: searchResult.suspicious,
                suspicionReason: searchResult.suspicionReason || '',
                suspicionQuestion: searchResult.followUpQuestion || '',
                conversation: initialConversation,
                ipAddress,
                expiresAt: new Date(Date.now() + 15 * 60 * 1000),
            });
            await verificationDoc.save();

            // Send unique number to user's verified email
            await sendMailHelper({
                to: cleanEmail,
                subject: `🔐 Altis Identity Verification Token: ${uniqueNumber}`,
                fromName: 'Altis Identity Sentinel',
                html: `
                    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:520px;margin:0 auto;background:linear-gradient(135deg,#0a0a1e 0%,#151636 100%);border-radius:16px;padding:34px;color:#fff;border:1px solid rgba(0,240,255,0.28);">
                        <h2 style="margin:0 0 8px;color:#00F0FF;">Altis Identity Verification</h2>
                        <p style="color:#cbd5e1;font-size:14px;margin:0 0 22px;">Hello <strong>${cleanName}</strong>, use this unique identity number to confirm your email (<strong>${cleanEmail}</strong>) and message Shahriyar Taufik:</p>
                        <div style="background:rgba(0,240,255,0.08);border:1px solid rgba(0,240,255,0.35);border-radius:12px;padding:22px;text-align:center;margin-bottom:20px;">
                            <div style="font-size:12px;text-transform:uppercase;letter-spacing:2px;color:#7dd3fc;margin-bottom:8px;">Unique Identity Token</div>
                            <div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#fff;">${uniqueNumber}</div>
                        </div>
                        <p style="color:#94a3b8;font-size:12px;margin:0;">This number expires in 15 minutes. If you did not request to contact Shahriyar Taufik, please ignore this email.</p>
                    </div>
                `,
            });

            // If suspicious during web check, immediately record in Suspicion Memory & email Shahriyar
            if (searchResult.suspicious) {
                await recordSuspicionAndAlert({
                    userId: req.user?.id || null,
                    accountType: req.user ? 'unverified_user' : 'guest',
                    reportedId: cleanEmail,
                    name: cleanName,
                    email: cleanEmail,
                    organization: searchResult.organizationName,
                    source: 'contact_verification',
                    reason: searchResult.suspicionReason || 'Suspicious identity flagged by Altis web check',
                    severity: 'high',
                    searchFindings: searchResult.searchSummary,
                    conversation: initialConversation,
                    ipAddress,
                    sendMailHelper,
                });
            }

            return res.json({
                sessionId: verificationDoc._id,
                organizationName: searchResult.organizationName,
                searchSummary: searchResult.searchSummary,
                isPersonalEmail: Boolean(emailCheck.isPersonalEmail),
                suspicious: searchResult.suspicious,
                followUpQuestion: searchResult.followUpQuestion,
                message: searchResult.suspicious
                    ? `Altis noticed something unusual and sent a verification question + unique number to ${cleanEmail}.`
                    : (emailCheck.isPersonalEmail
                        ? `Altis verified your name-matched personal email (${cleanEmail}) and emailed a unique 6-digit number.`
                        : `Altis verified your workspace (${searchResult.organizationName}) and emailed a unique 6-digit number to ${cleanEmail}.`),
            });
        } catch (error) {
            console.error('Request Contact Verification Error:', error);
            return res.status(500).json({ error: 'Verification failed: ' + error.message });
        }
    });

    // 3. Handle User Response to Altis Suspicion Follow-up Question
    target.post(p('/contact/respond-suspicion'), contactLimiter, optionalAuth, async (req, res) => {
        try {
            const { sessionId, answer } = req.body;
            if (!sessionId || !answer || !String(answer).trim()) {
                return res.status(400).json({ error: 'Please provide an answer for Altis.' });
            }

            const doc = await ContactVerification.findById(sessionId);
            if (!doc || doc.expiresAt < new Date()) {
                return res.status(404).json({ error: 'Verification session expired. Please request a new token.' });
            }

            const cleanAnswer = String(answer).trim().slice(0, 1000);
            doc.conversation.push({ role: 'user', content: cleanAnswer, timestamp: new Date() });

            const evalResult = await evaluateSuspicionExplanation({
                name: doc.name,
                email: doc.email,
                organization: doc.organizationName,
                suspicionReason: doc.suspicionReason,
                question: doc.suspicionQuestion,
                answer: cleanAnswer,
            });

            doc.conversation.push({ role: 'assistant', content: evalResult.reply, timestamp: new Date() });
            doc.suspicious = evalResult.stillSuspicious;
            if (evalResult.stillSuspicious) {
                doc.suspicionReason = evalResult.reason || doc.suspicionReason;
            }
            await doc.save();

            // Record updated conversation to Suspicion Memory & alert Shahriyar
            await recordSuspicionAndAlert({
                userId: req.user?.id || null,
                accountType: req.user ? 'unverified_user' : 'guest',
                reportedId: doc.email,
                name: doc.name,
                email: doc.email,
                organization: doc.organizationName,
                source: 'contact_verification',
                reason: evalResult.stillSuspicious
                    ? `Suspicion persisted after Altis follow-up: ${evalResult.reason}`
                    : `Clarification logged for flagged verification (${doc.suspicionReason})`,
                severity: evalResult.stillSuspicious ? 'high' : 'medium',
                searchFindings: doc.searchSummary,
                conversation: doc.conversation,
                ipAddress: doc.ipAddress || getReqIp(req),
                sendMailHelper,
            });

            return res.json({
                cleared: evalResult.cleared,
                stillSuspicious: evalResult.stillSuspicious,
                reply: evalResult.reply,
            });
        } catch (error) {
            console.error('Respond Suspicion Error:', error);
            return res.status(500).json({ error: 'Failed to process verification response.' });
        }
    });

    // 4. Confirm Mailed Unique Number & Welcome User
    target.post(p('/contact/verify-token'), contactLimiter, optionalAuth, async (req, res) => {
        try {
            const { sessionId, token } = req.body;
            const cleanToken = String(token || '').trim();

            if (!sessionId || !cleanToken) {
                return res.status(400).json({ error: 'Please enter the unique number sent to your official email.' });
            }

            const doc = await ContactVerification.findById(sessionId);
            if (!doc) {
                return res.status(404).json({ error: 'Verification session not found. Please start verification again.' });
            }

            if (doc.expiresAt < new Date()) {
                return res.status(400).json({ error: 'Verification token expired. Please request a new unique number.' });
            }

            if (doc.attempts >= 5) {
                return res.status(429).json({ error: 'Too many incorrect token attempts. Please request a new verification session.' });
            }

            if (doc.suspicious) {
                return res.status(403).json({
                    error: 'Please answer Altis’s security verification question first before confirming your token.'
                });
            }

            if (hashData(cleanToken) !== doc.tokenHash) {
                doc.attempts += 1;
                doc.conversation.push({
                    role: 'system',
                    content: `Token mismatch attempt #${doc.attempts} (entered: "${cleanToken.slice(0, 20)}")`,
                    timestamp: new Date(),
                });
                await doc.save();

                if (doc.attempts >= 2) {
                    await recordSuspicionAndAlert({
                        userId: req.user?.id || null,
                        accountType: req.user ? 'unverified_user' : 'guest',
                        reportedId: doc.email,
                        name: doc.name,
                        email: doc.email,
                        organization: doc.organizationName,
                        source: 'contact_verification',
                        reason: `Repeated unique identity token mismatch (${doc.attempts} failed attempts)`,
                        severity: 'medium',
                        searchFindings: doc.searchSummary,
                        conversation: doc.conversation,
                        ipAddress: doc.ipAddress || getReqIp(req),
                        sendMailHelper,
                    });
                }

                return res.status(400).json({
                    error: `Token does not match the unique number sent to ${doc.email}. (${5 - doc.attempts} attempts left)`
                });
            }

            doc.status = 'verified';
            doc.verifiedAt = new Date();
            const orgSuffix = doc.organizationName && doc.organizationName !== 'Personal Email (Name Verified)'
                ? ` (${doc.organizationName})`
                : '';
            const welcomeMessage = `Welcome, ${doc.name}! Altis has confirmed your identity${orgSuffix}. The Send Message button is now unlocked.`;
            doc.conversation.push({ role: 'assistant', content: welcomeMessage, timestamp: new Date() });
            await doc.save();

            const contactProofToken = jwt.sign(
                {
                    purpose: 'contact_send',
                    verificationId: String(doc._id),
                    email: doc.email,
                    name: doc.name,
                    organization: doc.organizationName,
                },
                JWT_SECRET,
                { expiresIn: '30m' }
            );

            return res.json({
                verified: true,
                contactProofToken,
                welcomeMessage,
                organizationName: doc.organizationName,
            });
        } catch (error) {
            console.error('Verify Contact Token Error:', error);
            return res.status(500).json({ error: 'Token verification failed.' });
        }
    });

    // 5. Protected Contact Form Submission
    target.post(p('/contact'), contactLimiter, optionalAuth, async (req, res) => {
        try {
            const { name, email, message, contactProofToken } = req.body;
            const cleanName = String(name || '').trim().slice(0, 100);
            const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 150);
            const cleanMessage = String(message || '').trim().slice(0, 5000);

            if (!cleanName || !cleanEmail || !cleanMessage) {
                return res.status(400).json({ error: 'All fields are required.' });
            }

            // Check if user is an already Admin-verified account (no token required)
            const { verified: isAccountAdminVerified, userDoc } = await isAccountVerifiedSender(req.user);

            let verifiedSenderOrg = '';
            let verifiedMethod = 'admin_verified_account';

            if (!isAccountAdminVerified) {
                // Non-verified accounts and guests MUST present a verified token proof
                if (!contactProofToken) {
                    return res.status(403).json({
                        error: 'Please verify your official/workspace email with the unique Altis token before sending a message.'
                    });
                }

                let decodedProof;
                try {
                    decodedProof = jwt.verify(contactProofToken, JWT_SECRET);
                } catch {
                    return res.status(403).json({
                        error: 'Your identity verification expired. Please re-verify your official email token.'
                    });
                }

                if (decodedProof.purpose !== 'contact_send' || decodedProof.email !== cleanEmail) {
                    return res.status(403).json({
                        error: 'Verification token does not match the email address provided.'
                    });
                }

                const vDoc = await ContactVerification.findById(decodedProof.verificationId).lean();
                if (!vDoc || vDoc.status !== 'verified') {
                    return res.status(403).json({ error: 'Identity verification is incomplete.' });
                }

                verifiedSenderOrg = vDoc.organizationName || '';
                verifiedMethod = 'altis_token';
            }

            // Screen message content for abuse/harmful intent (for non-verified/guest accounts)
            if (!isAccountAdminVerified) {
                const contentCheck = detectSuspiciousContent({
                    text: cleanMessage,
                    name: cleanName,
                    email: cleanEmail,
                });
                if (contentCheck.suspicious) {
                    await recordSuspicionAndAlert({
                        userId: req.user?.id || null,
                        accountType: req.user ? 'unverified_user' : 'guest',
                        reportedId: cleanEmail,
                        name: cleanName,
                        email: cleanEmail,
                        organization: verifiedSenderOrg,
                        source: 'contact_form',
                        reason: `Blocked abusive/suspicious contact message: ${contentCheck.reason}`,
                        severity: contentCheck.severity,
                        conversation: [{ role: 'user', content: cleanMessage, timestamp: new Date() }],
                        ipAddress: getReqIp(req),
                        sendMailHelper,
                    });
                    return res.status(403).json({
                        error: 'Message blocked by Altis Security due to inappropriate or suspicious content. This incident has been logged and reported.'
                    });
                }
            }

            const contactMsg = new ContactMessage({
                name: cleanName,
                email: cleanEmail,
                message: cleanMessage,
                organization: verifiedSenderOrg,
                verificationMethod: verifiedMethod,
                verifiedByAdminAccount: Boolean(isAccountAdminVerified && !req.user?.isAdmin ? userDoc?.contactVerified : isAccountAdminVerified),
            });
            await contactMsg.save();

            try {
                const recipientEmail = process.env.ADMIN_NOTIFY_EMAIL || 'shahriyartaufik@gmail.com';
                await sendMailHelper({
                    to: recipientEmail,
                    subject: `New Verified Portfolio Message from ${cleanName}${verifiedSenderOrg ? ` (${verifiedSenderOrg})` : ''}`,
                    replyTo: cleanEmail,
                    fromName: `${cleanName} (Verified)`,
                    html: `
                        <div style="font-family: 'Segoe UI', Arial, sans-serif; padding: 20px; max-width: 600px; background: #0a0a1e; color: #fff; border-radius: 12px; border: 1px solid rgba(0,240,255,0.22);">
                            <h2 style="color: #00F0FF; margin-top: 0;">New Verified Contact Message</h2>
                            <p style="color: #ccc;"><strong>Name:</strong> ${cleanName}</p>
                            <p style="color: #ccc;"><strong>Email:</strong> ${cleanEmail}</p>
                            ${verifiedSenderOrg ? `<p style="color: #ccc;"><strong>Organization:</strong> ${verifiedSenderOrg}</p>` : ''}
                            <p style="color: #34d399; font-size: 12px;"><strong>Verification:</strong> ${isAccountAdminVerified ? 'Admin-Verified Account' : 'Altis Official ID + Token Verified'}</p>
                            <div style="background: rgba(255,255,255,0.05); padding: 20px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1); margin-top: 16px;">
                                <p style="margin: 0; white-space: pre-wrap; color: #fff;">${cleanMessage}</p>
                            </div>
                        </div>
                    `,
                });
            } catch (emailErr) {
                console.error('Contact Email Notification Error:', emailErr.message);
            }

            return res.json({ message: 'Message sent successfully' });
        } catch (error) {
            console.error('Contact Form Error:', error);
            return res.status(500).json({ error: 'Failed to send message: ' + error.message });
        }
    });

    // 6. Admin: Verify or revoke direct-messaging permission for a registered user
    target.patch(p('/admin/users/:userId/contact-verify'), requireAdmin, async (req, res) => {
        try {
            const user = await User.findById(req.params.userId);
            if (!user) return res.status(404).json({ error: 'User not found' });

            const nextState = typeof req.body?.verified === 'boolean' ? req.body.verified : !user.contactVerified;
            user.contactVerified = nextState;
            user.contactVerifiedAt = nextState ? new Date() : null;
            user.contactVerifiedBy = nextState ? (req.user?.email || 'admin') : '';
            await user.save();

            return res.json({
                message: nextState
                    ? `${user.name} is now verified for direct messaging without tokens.`
                    : `Direct messaging verification revoked for ${user.name}.`,
                contactVerified: user.contactVerified,
                contactVerifiedAt: user.contactVerifiedAt,
            });
        } catch (error) {
            console.error('Admin Verify User Error:', error);
            return res.status(500).json({ error: 'Failed to update user verification status' });
        }
    });

    // 7. Admin: Suspicion Memory & Security Logs (Non-verified & Guest accounts)
    target.get(p('/admin/suspicion-logs'), requireAdmin, async (req, res) => {
        try {
            const logs = await SuspicionLog.find().sort({ createdAt: -1 }).limit(200);
            return res.json({ logs, totalLogs: logs.length });
        } catch (error) {
            console.error('Admin Suspicion Logs Error:', error);
            return res.status(500).json({ error: 'Failed to fetch suspicion logs' });
        }
    });

    target.patch(p('/admin/suspicion-logs/:id/resolve'), requireAdmin, async (req, res) => {
        try {
            const log = await SuspicionLog.findByIdAndUpdate(
                req.params.id,
                { $set: { resolved: true, updatedAt: new Date() } },
                { new: true }
            );
            if (!log) return res.status(404).json({ error: 'Suspicion log not found' });
            return res.json({ message: 'Suspicion log marked resolved', log });
        } catch (error) {
            return res.status(500).json({ error: 'Failed to update suspicion log' });
        }
    });

    target.delete(p('/admin/suspicion-logs/:id'), requireAdmin, async (req, res) => {
        try {
            const result = await SuspicionLog.findByIdAndDelete(req.params.id);
            if (!result) return res.status(404).json({ error: 'Suspicion log not found' });
            return res.json({ message: 'Suspicion log deleted' });
        } catch (error) {
            return res.status(500).json({ error: 'Failed to delete suspicion log' });
        }
    });
}

module.exports = { registerContactAndSecurityRoutes };
