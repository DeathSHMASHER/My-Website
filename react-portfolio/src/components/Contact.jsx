import { useState, useEffect } from 'react';
import { ShieldCheck, Sparkles, AlertTriangle, MailCheck, Lock, Send, RefreshCw } from 'lucide-react';
import { API_URL } from '../config';

const Contact = ({ loggedInUser }) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');

    // Verification state: 'idle' | 'verifying' | 'token_pending' | 'verified'
    const [verifyPhase, setVerifyPhase] = useState('idle');
    const [canBypassToken, setCanBypassToken] = useState(false);
    const [sessionId, setSessionId] = useState(null);
    const [tokenInput, setTokenInput] = useState('');
    const [contactProofToken, setContactProofToken] = useState(null);

    const [orgName, setOrgName] = useState('');
    const [searchSummary, setSearchSummary] = useState('');
    const [welcomeMessage, setWelcomeMessage] = useState('');

    // Altis suspicion challenge state
    const [isSuspicious, setIsSuspicious] = useState(false);
    const [suspicionQuestion, setSuspicionQuestion] = useState('');
    const [suspicionAnswer, setSuspicionAnswer] = useState('');
    const [altisNote, setAltisNote] = useState('');
    const [submittingExplanation, setSubmittingExplanation] = useState(false);

    const [verifyError, setVerifyError] = useState('');
    const [confirmingToken, setConfirmingToken] = useState(false);

    const [btnText, setBtnText] = useState('Send Message');
    const [btnStyle, setBtnStyle] = useState({});
    const [sendingMessage, setSendingMessage] = useState(false);

    // Check if logged-in user is already admin-verified for direct messaging
    useEffect(() => {
        let cancelled = false;
        const checkBypassStatus = async () => {
            if (!loggedInUser?.token) {
                setCanBypassToken(false);
                if (verifyPhase === 'verified' && !contactProofToken) {
                    setVerifyPhase('idle');
                    setWelcomeMessage('');
                }
                return;
            }
            try {
                const res = await fetch(`${API_URL}/contact/status`, {
                    headers: { 'Authorization': `Bearer ${loggedInUser.token}` }
                });
                const data = await res.json();
                if (!cancelled && res.ok && data.canBypassToken) {
                    setCanBypassToken(true);
                    setVerifyPhase('verified');
                    setName(prev => prev || data.name || loggedInUser.name || '');
                    setEmail(prev => prev || data.email || loggedInUser.email || '');
                    setWelcomeMessage(`Welcome back, ${data.name || loggedInUser.name}! Your account is verified by Admin—you can send messages directly without a token.`);
                    setVerifyError('');
                } else if (!cancelled) {
                    setCanBypassToken(false);
                }
            } catch {
                if (!cancelled) setCanBypassToken(false);
            }
        };
        checkBypassStatus();
        return () => { cancelled = true; };
    }, [loggedInUser]);

    const handleResetVerification = () => {
        if (canBypassToken) return;
        setVerifyPhase('idle');
        setSessionId(null);
        setTokenInput('');
        setContactProofToken(null);
        setOrgName('');
        setSearchSummary('');
        setWelcomeMessage('');
        setIsSuspicious(false);
        setSuspicionQuestion('');
        setSuspicionAnswer('');
        setAltisNote('');
        setVerifyError('');
    };

    const handleRequestVerification = async () => {
        setVerifyError('');
        setAltisNote('');
        if (!name.trim() || !email.trim()) {
            setVerifyError('Please enter both your real name and official/workspace or name-matched personal email ID.');
            return;
        }

        setVerifyPhase('verifying');
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (loggedInUser?.token) headers['Authorization'] = `Bearer ${loggedInUser.token}`;

            const res = await fetch(`${API_URL}/contact/request-verification`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ name: name.trim(), email: email.trim() }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setVerifyPhase('idle');
                setVerifyError(data.error || 'Could not verify this email ID.');
                return;
            }

            if (data.alreadyVerified) {
                setCanBypassToken(true);
                setVerifyPhase('verified');
                setWelcomeMessage(data.welcomeMessage || `Welcome back, ${name.trim()}!`);
                return;
            }

            setSessionId(data.sessionId);
            setOrgName(data.organizationName || '');
            setSearchSummary(data.searchSummary || '');
            setIsSuspicious(Boolean(data.suspicious));
            setSuspicionQuestion(data.followUpQuestion || '');
            setAltisNote(data.message || '');
            setVerifyPhase('token_pending');
        } catch (err) {
            setVerifyPhase('idle');
            setVerifyError('Network error while connecting to Altis verification.');
        }
    };

    const handleSubmitSuspicionAnswer = async () => {
        if (!suspicionAnswer.trim() || !sessionId) return;
        setSubmittingExplanation(true);
        setVerifyError('');
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (loggedInUser?.token) headers['Authorization'] = `Bearer ${loggedInUser.token}`;

            const res = await fetch(`${API_URL}/contact/respond-suspicion`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ sessionId, answer: suspicionAnswer.trim() }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setVerifyError(data.error || 'Could not process your response.');
            } else {
                setAltisNote(data.reply || '');
                setIsSuspicious(Boolean(data.stillSuspicious));
                if (data.cleared) {
                    setSuspicionQuestion('');
                }
            }
        } catch {
            setVerifyError('Failed to send explanation to Altis.');
        } finally {
            setSubmittingExplanation(false);
        }
    };

    const handleConfirmToken = async () => {
        if (!tokenInput.trim() || !sessionId) {
            setVerifyError('Please enter the 6-digit unique number sent to your email.');
            return;
        }
        setConfirmingToken(true);
        setVerifyError('');
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (loggedInUser?.token) headers['Authorization'] = `Bearer ${loggedInUser.token}`;

            const res = await fetch(`${API_URL}/contact/verify-token`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ sessionId, token: tokenInput.trim() }),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setVerifyError(data.error || 'Token verification failed.');
                return;
            }

            setContactProofToken(data.contactProofToken);
            setOrgName(data.organizationName || orgName);
            setWelcomeMessage(data.welcomeMessage || `Welcome, ${name.trim()}!`);
            setVerifyPhase('verified');
        } catch {
            setVerifyError('Network error while confirming token.');
        } finally {
            setConfirmingToken(false);
        }
    };

    const canSendMessage = verifyPhase === 'verified' && (canBypassToken || Boolean(contactProofToken));

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!canSendMessage || sendingMessage) return;

        setSendingMessage(true);
        setBtnText('Sending...');
        setBtnStyle({});
        setVerifyError('');

        try {
            const headers = { 'Content-Type': 'application/json' };
            if (loggedInUser?.token) headers['Authorization'] = `Bearer ${loggedInUser.token}`;

            const response = await fetch(`${API_URL}/contact`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    name: name.trim(),
                    email: email.trim(),
                    message: message.trim(),
                    contactProofToken,
                }),
            });

            const data = await response.json().catch(() => ({}));

            if (response.ok) {
                setBtnText('Message Sent! \u2713');
                setBtnStyle({ background: 'linear-gradient(135deg,#10b981,#059669)' });
                setMessage('');
                setTimeout(() => {
                    setBtnText('Send Message');
                    setBtnStyle({});
                }, 3000);
            } else {
                setBtnText(data.error || 'Error Sending!');
                setBtnStyle({ background: 'linear-gradient(135deg,#ef4444,#dc2626)' });
                setTimeout(() => {
                    setBtnText('Send Message');
                    setBtnStyle({});
                }, 4000);
            }
        } catch (error) {
            console.error('Contact form error:', error);
            setBtnText('Network Error!');
            setBtnStyle({ background: 'linear-gradient(135deg,#ef4444,#dc2626)' });
            setTimeout(() => {
                setBtnText('Send Message');
                setBtnStyle({});
            }, 3000);
        } finally {
            setSendingMessage(false);
        }
    };

    return (
        <section id="contact">
            <div className="container">
                <div className="section-header reveal">
                    <div className="section-label">Get In Touch</div>
                    <h2 className="section-title">Let's <span className="gradient-text">Connect</span></h2>
                    <p className="section-desc">Protected by Altis Identity Sentinel — verify your official workspace ID or a personal email containing your real name (Admin-verified accounts message directly).</p>
                </div>
                <div className="contact-grid">
                    <div className="contact-info reveal">
                        <h3>Let's build something <span className="gradient-text">amazing</span> together</h3>
                        <p>Whether you have a visionary project, a complex challenge, or an opportunity to redefine digital boundaries &mdash; my console is open.</p>
                        <div className="contact-links">
                            <a href="mailto:shahriyartaufik@gmail.com" className="contact-link liquid-glass liquid-glass-continuous" style={{ '--shimmer-delay': '0s' }}>
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                </svg>
                                <div>
                                    <div className="cl-label">Email</div>
                                    <div className="cl-value">shahriyartaufik@gmail.com</div>
                                </div>
                            </a>
                            <a href="https://www.linkedin.com/in/shahriyar-taufik-19662b287/" target="_blank" rel="noopener noreferrer" className="contact-link liquid-glass liquid-glass-continuous" style={{ '--shimmer-delay': '1s' }}>
                                <svg fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                                </svg>
                                <div>
                                    <div className="cl-label">LinkedIn</div>
                                    <div className="cl-value">Shahriyar Taufik</div>
                                </div>
                            </a>
                            <a href="https://github.com/DeathSHMASHER" target="_blank" rel="noopener noreferrer" className="contact-link liquid-glass liquid-glass-continuous" style={{ '--shimmer-delay': '2s' }}>
                                <svg fill="currentColor" viewBox="0 0 24 24">
                                    <path fillRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.074 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.026 2.747-1.026.546 1.379.201 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.001 10.001 0 0022 12.017C22 6.484 17.522 2 12 2Z" clipRule="evenodd" />
                                </svg>
                                <div>
                                    <div className="cl-label">GitHub</div>
                                    <div className="cl-value">DeathSHMASHER</div>
                                </div>
                            </a>
                        </div>
                    </div>

                    <div className="contact-form liquid-glass reveal reveal-delay-1">
                        <form id="contactForm" onSubmit={handleSubmit}>
                            <div className="form-group">
                                <label htmlFor="name">Your Name</label>
                                <input
                                    type="text"
                                    id="name"
                                    placeholder="Your Full Name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    disabled={verifyPhase === 'verifying' || (verifyPhase === 'verified' && !canBypassToken)}
                                    required
                                />
                            </div>

                            <div className="form-group">
                                <label htmlFor="email">Official or Name-Matched Personal Email ID</label>
                                <input
                                    type="email"
                                    id="email"
                                    placeholder="firstname.lastname@gmail.com or name@company.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    disabled={verifyPhase === 'verifying' || verifyPhase === 'token_pending' || (verifyPhase === 'verified' && !canBypassToken)}
                                    required
                                />
                                {!canBypassToken && verifyPhase === 'idle' && (
                                    <small style={{ display: 'block', marginTop: '6px', fontSize: '0.76rem', color: 'var(--text2)' }}>
                                        Use your official workspace/organization email, or a personal email (Gmail, Yahoo, Outlook, etc.) that has your real name on it.
                                    </small>
                                )}
                            </div>

                            {/* Step 1: Verify ID Trigger */}
                            {verifyPhase === 'idle' && (
                                <button
                                    type="button"
                                    onClick={handleRequestVerification}
                                    className="btn btn-outline"
                                    style={{ width: '100%', justifyContent: 'center', marginBottom: '16px', gap: '8px', borderColor: 'rgba(0, 240, 255, 0.45)', color: '#00F0FF' }}
                                >
                                    <Sparkles size={16} />
                                    Verify Identity with Altis & Send Token
                                </button>
                            )}

                            {/* Buffering State: Altis searching & verifying */}
                            {verifyPhase === 'verifying' && (
                                <div className="altis-verify-buffering" style={{
                                    padding: '16px',
                                    borderRadius: '14px',
                                    background: 'rgba(0, 240, 255, 0.08)',
                                    border: '1px solid rgba(0, 240, 255, 0.3)',
                                    marginBottom: '16px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '12px'
                                }}>
                                    <RefreshCw size={20} className="spin" style={{ color: '#00F0FF', flexShrink: 0 }} />
                                    <div>
                                        <div style={{ fontWeight: 600, color: '#fff', fontSize: '0.9rem' }}>Your identity is being verified by Altis...</div>
                                        <div style={{ color: '#94a3b8', fontSize: '0.78rem', marginTop: '2px' }}>
                                            Researching your identity{email.includes('@') ? ` (${email.split('@')[1]})` : ''} over the internet & generating your unique token.
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Step 2: Token Entry & Optional Suspicion Follow-up */}
                            {verifyPhase === 'token_pending' && (
                                <div style={{
                                    padding: '16px',
                                    borderRadius: '14px',
                                    background: isSuspicious ? 'rgba(244, 63, 94, 0.08)' : 'rgba(123, 115, 255, 0.08)',
                                    border: isSuspicious ? '1px solid rgba(244, 63, 94, 0.4)' : '1px solid rgba(0, 240, 255, 0.3)',
                                    marginBottom: '16px'
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '0.86rem', color: isSuspicious ? '#fda4af' : '#00F0FF' }}>
                                            {isSuspicious ? <AlertTriangle size={15} /> : <MailCheck size={15} />}
                                            {isSuspicious ? 'Altis Security Follow-Up Required' : `Altis Check: ${orgName || 'Workspace Verified'}`}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleResetVerification}
                                            style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '0.75rem', cursor: 'pointer', textDecoration: 'underline' }}
                                        >
                                            Change Email
                                        </button>
                                    </div>

                                    {searchSummary && (
                                        <p style={{ fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '10px', lineHeight: 1.45 }}>
                                            {searchSummary}
                                        </p>
                                    )}

                                    {altisNote && (
                                        <p style={{ fontSize: '0.8rem', color: '#67e8f9', marginBottom: '10px', lineHeight: 1.45 }}>
                                            {altisNote}
                                        </p>
                                    )}

                                    {isSuspicious && suspicionQuestion && (
                                        <div style={{ marginBottom: '12px', padding: '10px', borderRadius: '10px', background: 'rgba(0,0,0,0.28)' }}>
                                            <div style={{ fontSize: '0.82rem', color: '#fecdd3', fontWeight: 600, marginBottom: '8px' }}>
                                                Altis asks: "{suspicionQuestion}"
                                            </div>
                                            <div style={{ display: 'flex', gap: '8px' }}>
                                                <input
                                                    type="text"
                                                    placeholder="Reply to Altis to clarify..."
                                                    value={suspicionAnswer}
                                                    onChange={(e) => setSuspicionAnswer(e.target.value)}
                                                    style={{ flex: 1, padding: '8px 12px', fontSize: '0.85rem' }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={handleSubmitSuspicionAnswer}
                                                    disabled={submittingExplanation}
                                                    className="btn btn-primary"
                                                    style={{ padding: '8px 14px', fontSize: '0.82rem' }}
                                                >
                                                    {submittingExplanation ? 'Checking...' : 'Answer'}
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            placeholder="Enter 6-digit mailed token"
                                            value={tokenInput}
                                            onChange={(e) => setTokenInput(e.target.value)}
                                            disabled={isSuspicious}
                                            style={{ flex: 1, letterSpacing: '3px', fontWeight: 600 }}
                                        />
                                        <button
                                            type="button"
                                            onClick={handleConfirmToken}
                                            disabled={confirmingToken || isSuspicious}
                                            className="btn btn-primary"
                                            style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}
                                        >
                                            {confirmingToken ? 'Checking...' : 'Confirm Token'}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Step 3: Verified Welcome Banner */}
                            {verifyPhase === 'verified' && welcomeMessage && (
                                <div style={{
                                    padding: '12px 14px',
                                    borderRadius: '12px',
                                    background: 'rgba(16, 185, 129, 0.12)',
                                    border: '1px solid rgba(16, 185, 129, 0.4)',
                                    color: '#6ee7b7',
                                    fontSize: '0.84rem',
                                    marginBottom: '16px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '10px'
                                }}>
                                    <ShieldCheck size={18} style={{ flexShrink: 0, color: '#34d399' }} />
                                    <span>{welcomeMessage}</span>
                                </div>
                            )}

                            {verifyError && (
                                <div style={{
                                    padding: '10px 12px',
                                    borderRadius: '10px',
                                    background: 'rgba(239, 68, 68, 0.14)',
                                    border: '1px solid rgba(239, 68, 68, 0.4)',
                                    color: '#fca5a5',
                                    fontSize: '0.82rem',
                                    marginBottom: '14px'
                                }}>
                                    {verifyError}
                                </div>
                            )}

                            <div className="form-group">
                                <label htmlFor="message">Message</label>
                                    <textarea
                                    id="message"
                                    placeholder={canSendMessage ? 'Tell me about your project or inquiry...' : 'Verify your email identity with Altis above to unlock messaging...'}
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    disabled={!canSendMessage}
                                    required
                                ></textarea>
                            </div>

                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={!canSendMessage || sendingMessage}
                                style={{
                                    width: '100%',
                                    justifyContent: 'center',
                                    gap: '8px',
                                    opacity: canSendMessage ? 1 : 0.48,
                                    cursor: canSendMessage ? 'pointer' : 'not-allowed',
                                    ...btnStyle,
                                }}
                            >
                                {canSendMessage ? <Send size={16} /> : <Lock size={16} />}
                                {canSendMessage ? btnText : 'Verify Identity to Unlock Send Message'}
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default Contact;
