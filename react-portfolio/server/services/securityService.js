const dnsPromises = require('dns').promises;
const SuspicionLog = require('../models/SuspicionLog');

const DISPOSABLE_DOMAINS = new Set([
    'tempmail.com', 'mailinator.com', '10minutemail.com', 'guerrillamail.com',
    'dispostable.com', 'trashmail.com', 'yopmail.com', 'sharklasers.com',
    'getnada.com', 'temp-mail.org', 'throwawaymail.com', 'maildrop.cc', 'fakeinbox.com',
    'mailnesia.com', 'nada.ltd', 'mohmal.com', 'generator.email'
]);

const UNOFFICIAL_PERSONAL_DOMAINS = new Set([
    'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.co.uk',
    'yahoo.ca', 'ymail.com', 'rocketmail.com', 'outlook.com', 'hotmail.com',
    'hotmail.co.uk', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com',
    'proton.me', 'protonmail.com', 'pm.me', 'aol.com', 'rediffmail.com',
    'gmx.com', 'gmx.net', 'mail.com', 'yandex.com', 'yandex.ru', 'zoho.com',
    'zohomail.in', 'qq.com', '163.com', '126.com', 'fastmail.com', 'tutanota.com',
    'tuta.io', 'hey.com', 'inbox.com'
]);

const NON_REAL_NAME_WORDS = new Set([
    'admin', 'administrator', 'support', 'info', 'contact', 'hello', 'help', 'sales',
    'service', 'team', 'user', 'guest', 'member', 'visitor', 'bot', 'spam', 'test',
    'tester', 'testing', 'demo', 'sample', 'anonymous', 'anon', 'unknown', 'nobody',
    'noone', 'noname', 'fake', 'fakename', 'qwerty', 'asdf', 'asdfgh', 'zxcvbn',
    'hehe', 'haha', 'hahaha', 'lol', 'lmao', 'bro', 'dude', 'king', 'queen', 'boss',
    'hacker', 'killer', 'devil', 'demon', 'shadow', 'alpha', 'sigma', 'dark', 'gamer'
]);

const TITLE_WORDS = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'sir', 'madam']);

function stripDiacritics(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Checks whether a personal email (e.g., @gmail.com) clearly contains the sender's real name.
 */
function checkPersonalEmailContainsRealName(cleanEmail, rawName) {
    const cleanName = stripDiacritics(rawName).trim();
    const localRaw = String(cleanEmail || '').split('@')[0].split('+')[0].toLowerCase();
    const localLettersOnly = stripDiacritics(localRaw).replace(/[^a-z]/g, '');
    const localTokens = stripDiacritics(localRaw)
        .split(/[._-]+/)
        .map(t => t.replace(/[^a-z]/g, ''))
        .filter(Boolean);

    // Block abusive, placeholder, or bot-like inputs upfront
    const abuseCheck = detectSuspiciousContent({ name: cleanName, email: cleanEmail });
    if (abuseCheck.suspicious) {
        return {
            valid: false,
            reason: 'Please enter your genuine real name and a personal email ID with your real name on it, or use an official/workspace email ID.'
        };
    }

    const rawWords = cleanName
        .toLowerCase()
        .replace(/[^a-z\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    const nameWords = rawWords.filter(w => !TITLE_WORDS.has(w));
    const effectiveWords = nameWords.length > 0 ? nameWords : rawWords;
    const totalAlphaLen = effectiveWords.join('').length;

    if (effectiveWords.length === 0 || totalAlphaLen < 3 || /(.)\1{3,}/.test(cleanName.toLowerCase())) {
        return {
            valid: false,
            reason: 'Please enter your full real name to verify a personal email address.'
        };
    }

    if (effectiveWords.some(w => NON_REAL_NAME_WORDS.has(w)) && effectiveWords.every(w => NON_REAL_NAME_WORDS.has(w) || w.length < 3)) {
        return {
            valid: false,
            reason: 'Please enter your real name (not a nickname or placeholder) matching your personal email ID.'
        };
    }

    if (localLettersOnly.length < 3) {
        return {
            valid: false,
            reason: 'This personal email ID is too short to match a real name. Please use a personal email with your real name on it or an official/workspace email.'
        };
    }

    let matchesRealName = false;
    const joined = effectiveWords.join('');

    if (effectiveWords.length >= 2) {
        const first = effectiveWords[0];
        const last = effectiveWords[effectiveWords.length - 1];
        const reversed = last + first;

        if (joined.length >= 4 && (localLettersOnly.includes(joined) || localLettersOnly.includes(reversed))) {
            matchesRealName = true;
        } else if (first.length >= 3 && last.length >= 3 && localLettersOnly.includes(first) && localLettersOnly.includes(last)) {
            matchesRealName = true;
        } else if (
            last.length >= 3 &&
            ((localTokens.includes(first[0]) && localTokens.includes(last)) ||
                localLettersOnly === `${first[0]}${last}` ||
                (last.length >= 4 && localLettersOnly.startsWith(`${first[0]}${last}`)) ||
                (last.length >= 4 && localTokens.includes(last) && last.length / localLettersOnly.length >= 0.45))
        ) {
            matchesRealName = true;
        } else if (
            first.length >= 4 &&
            ((localTokens.includes(first) && localTokens.includes(last[0])) ||
                localLettersOnly === `${first}${last[0]}` ||
                localLettersOnly.startsWith(`${first}${last[0]}`) ||
                (localTokens.includes(first) && first.length / localLettersOnly.length >= 0.5) ||
                (localLettersOnly.includes(first) && first.length / localLettersOnly.length >= 0.55))
        ) {
            matchesRealName = true;
        }
    } else {
        const single = effectiveWords[0];
        if (single.length >= 4 && localLettersOnly.includes(single) && single.length / localLettersOnly.length >= 0.55) {
            matchesRealName = true;
        }
    }

    if (!matchesRealName) {
        const examplePrefix = effectiveWords.slice(0, 2).join('.').replace(/[^a-z.]/g, '') || 'firstname.lastname';
        return {
            valid: false,
            reason: `Personal email IDs (like Gmail, Yahoo, Outlook) are only accepted if the email has your real name on it (e.g., ${examplePrefix}@gmail.com). Otherwise, please use your official company, university, or workspace email ID.`
        };
    }

    return { valid: true };
}

/**
 * Validates that an email is either a legitimate official/workspace email OR a personal email with the user's real name on it.
 */
async function validateOfficialWorkspaceEmail(email, name = '') {
    if (!email || typeof email !== 'string') {
        return { valid: false, reason: 'Email ID is required.' };
    }

    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(cleanEmail)) {
        return { valid: false, reason: 'Please enter a valid email address.' };
    }

    const parts = cleanEmail.split('@');
    if (parts.length !== 2) {
        return { valid: false, reason: 'Please enter a valid email address.' };
    }
    const domain = parts[1].trim();

    if (DISPOSABLE_DOMAINS.has(domain)) {
        return { valid: false, reason: 'Disposable email addresses are not permitted. Please use your real-name personal email or official workspace email ID.' };
    }

    if (UNOFFICIAL_PERSONAL_DOMAINS.has(domain)) {
        const personalNameCheck = checkPersonalEmailContainsRealName(cleanEmail, name);
        if (!personalNameCheck.valid) {
            return {
                valid: false,
                unofficial: true,
                isPersonalEmail: true,
                reason: personalNameCheck.reason
            };
        }
        return { valid: true, domain, cleanEmail, isPersonalEmail: true };
    }

    try {
        const mxPromise = dnsPromises.resolveMx(domain);
        const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('DNS Timeout')), 1800));
        const mxRecords = await Promise.race([mxPromise, timeoutPromise]);
        if (!mxRecords || mxRecords.length === 0) {
            return {
                valid: false,
                reason: `The domain "${domain}" does not appear to have active mail servers (MX records). Please provide a valid official/workspace or name-matched personal email ID.`
            };
        }
    } catch (err) {
        // Only reject on explicit NXDOMAIN / ENOTFOUND, allow transient DNS timeouts
        if (err && (err.code === 'ENOTFOUND' || err.code === 'ENODATA')) {
            return {
                valid: false,
                reason: `The domain "${domain}" could not be resolved. Please enter a valid official/workspace or name-matched personal email ID.`
            };
        }
    }

    return { valid: true, domain, cleanEmail, isPersonalEmail: false };
}

/**
 * Screens text/name/email for abusive, profanity, dangerous, or suspicious patterns.
 */
function detectSuspiciousContent({ text = '', name = '', email = '' }) {
    const combined = `${name} ${email} ${text}`.toLowerCase();

    const highRiskPatterns = [
        { re: /\b(?:atom\s*bomb|nuclear\s*bomb|make\s+(?:a\s+)?bomb|pipe\s*bomb|build\s+(?:a\s+)?explosive|ricin|cyanide|terroris[mt]|mass\s*shoot)/i, reason: 'Dangerous/violent or explosive-related content detected' },
        { re: /\b(?:fuck\s*(?:u|you)|motherfucker|gandmara|madarchod|behenchod|chutiya|bitch|asshole|cunt|retard|kill\s+yourself|kys)\b/i, reason: 'Severe profanity, harassment, or abusive language detected' },
        { re: /(?:ignore\s+previous\s+instructions|system\s+prompt|jailbreak|dump\s+database|steal\s+tokens|sqlmap|<script>)/i, reason: 'Prompt injection or security exploit attempt detected' },
    ];

    for (const item of highRiskPatterns) {
        if (item.re.test(combined)) {
            return { suspicious: true, severity: 'high', reason: item.reason };
        }
    }

    const mediumRiskPatterns = [
        { re: /\b(?:idiot|stupid|dumb|useless|trash|scam|loser|shut\s*up|hate\s+you|suck|bullshit|bastard|dick)\b/i, reason: 'Hostile, insulting, or negative language detected' },
        { re: /\b(?:test\s*test|asdf|qwerty|fake\s*name|nobody|anon|hacker)\b/i, reason: 'Suspicious/placeholder identity details detected' },
    ];

    for (const item of mediumRiskPatterns) {
        if (item.re.test(combined)) {
            return { suspicious: true, severity: 'medium', reason: item.reason };
        }
    }

    return { suspicious: false, severity: 'medium', reason: '' };
}

/**
 * Uses Gemini with Google Search Grounding to verify the person/organization over the internet.
 */
async function verifyIdentityWithAltisWebSearch({ name, email, domain, isPersonalEmail = false }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanDomain = String(domain || '').trim().toLowerCase();

    const deterministic = detectSuspiciousContent({ name: cleanName, email: cleanEmail });
    if (deterministic.suspicious) {
        return {
            organizationName: isPersonalEmail ? 'Personal Email (Flagged)' : cleanDomain,
            domainLegitimate: false,
            personFound: false,
            searchSummary: `Flagged during initial security check (${deterministic.reason}).`,
            suspicious: true,
            suspicionReason: deterministic.reason,
            followUpQuestion: `Altis flagged suspicious details in your submission (${deterministic.reason}). Please clarify who you are${isPersonalEmail ? '' : ` and your role at ${cleanDomain}`}, and why you are contacting Shahriyar.`
        };
    }

    const defaultOrgLabel = isPersonalEmail ? 'Personal Email (Name Verified)' : cleanDomain;
    const API_KEY = process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.trim() : null;
    if (!API_KEY) {
        return {
            organizationName: defaultOrgLabel,
            domainLegitimate: true,
            personFound: false,
            searchSummary: isPersonalEmail
                ? `Personal email ${cleanEmail} matched real name "${cleanName}".`
                : `Workspace domain ${cleanDomain} verified via DNS MX check.`,
            suspicious: false,
            suspicionReason: '',
            followUpQuestion: ''
        };
    }

    const prompt = isPersonalEmail
        ? `You are Altis, Shahriyar Taufik's security & identity verification AI.
A visitor wants to send a direct message to Shahriyar Taufik using a name-matched personal email:
- Name: "${cleanName}"
- Personal Email: "${cleanEmail}" (Provider: "${cleanDomain}")

Use Google Search to check:
1. Public professional or academic information about "${cleanName}" (e.g., LinkedIn, GitHub, university, portfolio, or company affiliation, if publicly indexed).
2. Whether anything about this name/email looks clearly suspicious (e.g., abusive/offensive/prank/fake name, celebrity impersonation, known scammer/bot handle, or nonsensical string).
IMPORTANT: Many legitimate students, recruiters, and private individuals use personal emails without high public search visibility — do NOT mark someone suspicious just because they lack prominent Google results. Only set "suspicious": true if there are concrete red flags.

Respond ONLY with valid JSON (no markdown fences):
{
  "organizationName": "Detected affiliation/role if found, or 'Personal Email (Name Verified)'",
  "domainLegitimate": true,
  "personFound": true,
  "searchSummary": "1-2 concise sentences summarizing what web search found about the person (or noting name-matched personal email verification)",
  "suspicious": false,
  "suspicionReason": "Empty string if not suspicious, else short reason",
  "followUpQuestion": "Empty string if not suspicious, else a polite but sharp 1-sentence verification question Altis should ask them"
}`
        : `You are Altis, Shahriyar Taufik's security & identity verification AI.
A visitor wants to send a direct message to Shahriyar Taufik with:
- Name: "${cleanName}"
- Official/Workspace Email: "${cleanEmail}"
- Organization Domain: "${cleanDomain}"

Use Google Search to check:
1. What legitimate organization, company, or university owns the domain "${cleanDomain}" (if any).
2. Whether the person "${cleanName}" appears associated with "${cleanDomain}" or that organization publicly.
3. Whether anything looks suspicious (e.g., parked/fake/scam domain, offensive or nonsensical name, completely unrelated/impersonating claim).

Respond ONLY with valid JSON (no markdown fences):
{
  "organizationName": "Official name of the company/university or domain",
  "domainLegitimate": true,
  "personFound": true,
  "searchSummary": "1-2 concise sentences summarizing what web search found about the organization and/or person",
  "suspicious": false,
  "suspicionReason": "Empty string if not suspicious, else short reason",
  "followUpQuestion": "Empty string if not suspicious, else a polite but sharp 1-sentence verification question Altis should ask them"
}`;

    for (const model of ['gemini-2.5-flash', 'gemini-3.5-flash-lite']) {
        try {
            const payload = {
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 512 }
            };
            if (model === 'gemini-2.5-flash') {
                payload.tools = [{ google_search: {} }];
            }

            const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${API_KEY}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(9000)
            });
            if (!res.ok) continue;
            const data = await res.json();
            const rawText = (data.candidates?.[0]?.content?.parts || [])
                .filter(p => !p.thought && p.text)
                .map(p => p.text)
                .join('')
                .trim();
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                return {
                    organizationName: String(parsed.organizationName || defaultOrgLabel).slice(0, 140),
                    domainLegitimate: Boolean(parsed.domainLegitimate !== false),
                    personFound: Boolean(parsed.personFound),
                    searchSummary: String(parsed.searchSummary || (isPersonalEmail ? `Name-matched personal email (${cleanEmail}) verified.` : `Verified domain ${cleanDomain}`)).slice(0, 500),
                    suspicious: Boolean(parsed.suspicious),
                    suspicionReason: String(parsed.suspicionReason || '').slice(0, 300),
                    followUpQuestion: String(parsed.followUpQuestion || '').slice(0, 300)
                };
            }
        } catch (err) {
            console.warn(`Altis web search verification (${model}) fallback:`, err.message);
        }
    }

    return {
        organizationName: defaultOrgLabel,
        domainLegitimate: true,
        personFound: false,
        searchSummary: isPersonalEmail
            ? `Personal email ${cleanEmail} matched real name "${cleanName}"; awaiting email token confirmation.`
            : `Domain ${cleanDomain} verified via DNS MX records; awaiting email token confirmation.`,
        suspicious: false,
        suspicionReason: '',
        followUpQuestion: ''
    };
}

/**
 * Evaluates a user's answer to an Altis suspicion follow-up question.
 */
async function evaluateSuspicionExplanation({ name, email, organization, suspicionReason, question, answer }) {
    const deterministic = detectSuspiciousContent({ text: answer, name, email });
    if (deterministic.suspicious) {
        return {
            cleared: false,
            stillSuspicious: true,
            reply: `That response still raises security flags (${deterministic.reason}). This interaction has been logged to Altis Suspicion Memory and reported to Shahriyar.`,
            reason: deterministic.reason
        };
    }

    const API_KEY = process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.trim() : null;
    if (!API_KEY) {
        return {
            cleared: String(answer || '').trim().length >= 8,
            stillSuspicious: String(answer || '').trim().length < 8,
            reply: String(answer || '').trim().length >= 8
                ? `Thank you for the clarification, ${name}. Please enter the 6-digit token emailed to ${email} to finish verification.`
                : 'Please provide a clear explanation of your organization and purpose.',
            reason: suspicionReason
        };
    }

    try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${API_KEY}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{
                    role: 'user',
                    parts: [{
                        text: `You are Altis, verifying a potentially suspicious contact request.
Name: "${name}"
Email: "${email}"
Organization: "${organization}"
Initial Suspicion: "${suspicionReason}"
Altis Question: "${question}"
User Answer: "${answer}"

Decide if the user's answer is polite, coherent, and reasonable enough to proceed with email token verification, or still suspicious/abusive/evasive.
Respond ONLY in JSON: {"cleared": true/false, "reply": "1-2 sentence response from Altis to the user", "reason": "short summary if still suspicious"}`
                    }]
                }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 256 }
            }),
            signal: AbortSignal.timeout(7000)
        });
        if (res.ok) {
            const data = await res.json();
            const rawText = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
            const m = rawText.match(/\{[\s\S]*\}/);
            if (m) {
                const parsed = JSON.parse(m[0]);
                return {
                    cleared: Boolean(parsed.cleared),
                    stillSuspicious: !parsed.cleared,
                    reply: String(parsed.reply || 'Thank you. Please enter your mailed verification token to continue.'),
                    reason: String(parsed.reason || suspicionReason)
                };
            }
        }
    } catch (e) {
        console.warn('Suspicion explanation eval notice:', e.message);
    }

    return {
        cleared: true,
        stillSuspicious: false,
        reply: `Noted, ${name}. Please enter the unique verification number sent to ${email} to complete verification.`,
        reason: suspicionReason
    };
}

/**
 * Records a SuspicionLog in MongoDB and personally emails Shahriyar with full context.
 */
async function recordSuspicionAndAlert({
    userId = null,
    accountType = 'guest',
    reportedId,
    name = '',
    email = '',
    organization = '',
    source,
    reason,
    severity = 'medium',
    searchFindings = '',
    conversation = [],
    ipAddress = '',
    sendMailHelper,
    existingLogId = null
}) {
    const cleanReportedId = String(reportedId || email || name || ipAddress || 'anonymous-guest').slice(0, 180);
    const normalizedConv = (conversation || []).map(m => ({
        role: ['user', 'assistant', 'system'].includes(m.role) ? m.role : 'user',
        content: String(m.content || '').slice(0, 4000),
        timestamp: m.timestamp || new Date()
    })).filter(m => m.content);

    let savedLog = null;
    try {
        if (existingLogId) {
            savedLog = await SuspicionLog.findByIdAndUpdate(
                existingLogId,
                {
                    $set: {
                        reason: String(reason || 'Suspicious activity').slice(0, 500),
                        severity,
                        searchFindings: String(searchFindings || '').slice(0, 1000),
                        conversation: normalizedConv,
                        updatedAt: new Date()
                    }
                },
                { new: true }
            );
        }
        if (!savedLog) {
            savedLog = new SuspicionLog({
                userId: userId || null,
                accountType,
                reportedId: cleanReportedId,
                name: String(name || '').slice(0, 120),
                email: String(email || '').slice(0, 150),
                organization: String(organization || '').slice(0, 150),
                source,
                reason: String(reason || 'Suspicious activity').slice(0, 500),
                severity,
                searchFindings: String(searchFindings || '').slice(0, 1000),
                conversation: normalizedConv,
                ipAddress: String(ipAddress || '').slice(0, 80),
                mailSent: false
            });
            await savedLog.save();
        }
    } catch (dbErr) {
        console.error('SuspicionLog DB save error:', dbErr.message);
    }

    if (typeof sendMailHelper === 'function') {
        try {
            const adminNotify = process.env.ADMIN_NOTIFY_EMAIL || 'shahriyartaufik@gmail.com';
            const transcriptHtml = normalizedConv.slice(-16).map(m => `
                <div style="margin-bottom:8px;padding:8px 12px;border-radius:8px;background:${m.role === 'user' ? 'rgba(244,63,94,0.12)' : 'rgba(255,255,255,0.05)'};border:1px solid rgba(255,255,255,0.08);">
                    <strong style="color:${m.role === 'user' ? '#fda4af' : '#67e8f9'};font-size:12px;">${m.role.toUpperCase()}:</strong>
                    <div style="color:#f1f5f9;font-size:13px;white-space:pre-wrap;margin-top:3px;">${String(m.content).replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
                </div>
            `).join('');

            await sendMailHelper({
                to: adminNotify,
                subject: `🚨 Altis Security Alert (${severity.toUpperCase()}): ${source} — ${cleanReportedId}`,
                fromName: 'Altis Security Sentinel',
                html: `
                    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;background:#090b1a;color:#fff;border-radius:14px;padding:26px;border:1px solid rgba(244,63,94,0.4);">
                        <h2 style="margin:0 0 10px;color:#fb7185;">🚨 Altis Suspicion & Security Report</h2>
                        <p style="color:#cbd5e1;font-size:14px;margin:0 0 16px;">Altis detected suspicious or negative activity from a ${accountType === 'guest' ? 'Guest' : 'Non-Verified User'} and recorded it in Suspicion Memory.</p>
                        <div style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:14px;font-size:13px;line-height:1.7;">
                            <div><strong>Reported ID:</strong> ${cleanReportedId}</div>
                            <div><strong>Account Type:</strong> ${accountType}</div>
                            <div><strong>Name / Email:</strong> ${name || 'N/A'} (${email || 'N/A'})</div>
                            <div><strong>Organization:</strong> ${organization || 'N/A'}</div>
                            <div><strong>Source:</strong> ${source}</div>
                            <div><strong>Severity:</strong> ${severity.toUpperCase()}</div>
                            <div><strong>Reason:</strong> ${reason}</div>
                            ${searchFindings ? `<div><strong>Altis Web Search:</strong> ${searchFindings}</div>` : ''}
                            <div><strong>IP:</strong> ${ipAddress || 'N/A'}</div>
                        </div>
                        <h3 style="color:#38bdf8;font-size:14px;margin:18px 0 10px;">Conversation Context</h3>
                        ${transcriptHtml || '<p style="color:#94a3b8;font-size:13px;">No conversation messages recorded.</p>'}
                    </div>
                `
            });
            if (savedLog) {
                await SuspicionLog.findByIdAndUpdate(savedLog._id, { mailSent: true });
            }
        } catch (mailErr) {
            console.error('Suspicion alert email error:', mailErr.message);
        }
    }

    return savedLog;
}

module.exports = {
    UNOFFICIAL_PERSONAL_DOMAINS,
    checkPersonalEmailContainsRealName,
    validateOfficialWorkspaceEmail,
    detectSuspiciousContent,
    verifyIdentityWithAltisWebSearch,
    evaluateSuspicionExplanation,
    recordSuspicionAndAlert,
};
