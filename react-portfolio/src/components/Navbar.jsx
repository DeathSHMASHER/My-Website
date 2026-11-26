import { useState, useEffect, useRef } from 'react';
import { Menu, X } from 'lucide-react';

const Navbar = ({ loggedInUser, onLogout, onLoginClick }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [activeSection, setActiveSection] = useState('hero');
    const [hoveredSection, setHoveredSection] = useState(null);
    const [indicatorStyle, setIndicatorStyle] = useState({ opacity: 0, left: 0, width: 0, scaleX: 1, scaleY: 1, isMoving: false });
    const [isClicking, setIsClicking] = useState(false);
    const [isChatActive, setIsChatActive] = useState(false);
    const [isPointerInPill, setIsPointerInPill] = useState(false);
    const moveTimeoutRef = useRef(null);
    const prevTargetRef = useRef(null);
    const targetIdRef = useRef('hero');
    const navLinksRef = useRef(null);

    const handleGlassPointerMove = (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        e.currentTarget.style.setProperty('--liquid-x', `${x.toFixed(1)}%`);
        e.currentTarget.style.setProperty('--liquid-y', `${y.toFixed(1)}%`);
    };

    const handleGlassPointerLeave = (e) => {
        e.currentTarget.style.removeProperty('--liquid-x');
        e.currentTarget.style.removeProperty('--liquid-y');
    };

    useEffect(() => {
        const handleChatState = (e) => {
            if (e && e.detail) {
                setIsChatActive(Boolean(e.detail.isOpen));
            }
        };
        window.addEventListener('chatbotStateChange', handleChatState);
        return () => window.removeEventListener('chatbotStateChange', handleChatState);
    }, []);

    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 50);

            // ScrollSpy logic - if near top, always default to Home ('hero')
            if (window.scrollY < 150) {
                setActiveSection('hero');
                return;
            }

            const sections = document.querySelectorAll('section');
            let current = 'hero';
            sections.forEach((section) => {
                const sectionTop = section.offsetTop;
                if (window.scrollY >= sectionTop - 150) {
                    current = section.getAttribute('id') || '';
                }
            });
            if (current) {
                setActiveSection(current);
            }
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        const targetId = hoveredSection || activeSection || 'hero';
        targetIdRef.current = targetId;

        const rafId = requestAnimationFrame(() => {
            if (window.innerWidth <= 768) {
                setIndicatorStyle(prev => ({ ...prev, opacity: 0 }));
                return;
            }

            const navList = navLinksRef.current;
            const targetLink = navList
                ? navList.querySelector(`a[href="#${targetId}"]`)
                : document.querySelector(`.nav-links a[href="#${targetId}"]`);

            if (!targetLink) {
                setIndicatorStyle(prev => ({ ...prev, opacity: 0 }));
                return;
            }

            const parent = targetLink.closest('li');
            if (!parent) return;

            const nextLeft = parent.offsetLeft;
            const nextWidth = parent.offsetWidth;
            const isTabSwitch = prevTargetRef.current !== null && prevTargetRef.current !== targetId;
            prevTargetRef.current = targetId;

            if (!isTabSwitch) {
                setIndicatorStyle(prev => ({
                    ...prev,
                    opacity: 1,
                    left: nextLeft,
                    width: nextWidth,
                }));
                return;
            }

            setIndicatorStyle(prev => {
                const distance = prev.opacity ? Math.abs(prev.left - nextLeft) : 0;
                // Visible Apple Liquid Glass swell while sliding across tabs, then shrink to rest
                const stretchX = Math.min(1.30, 1.16 + distance / 1200);
                const swellY = 1.34;

                return {
                    opacity: 1,
                    left: nextLeft,
                    width: nextWidth,
                    scaleX: stretchX,
                    scaleY: swellY,
                    isMoving: true
                };
            });

            if (moveTimeoutRef.current) clearTimeout(moveTimeoutRef.current);
            moveTimeoutRef.current = setTimeout(() => {
                setIndicatorStyle(prev => ({
                    ...prev,
                    scaleX: 1,
                    scaleY: 1,
                    isMoving: false
                }));
                moveTimeoutRef.current = null;
            }, 340);
        });

        return () => cancelAnimationFrame(rafId);
    }, [activeSection, hoveredSection]);

    // Sync indicator position on scroll/resize/fonts without canceling an active slide grow animation
    useEffect(() => {
        const syncPositionOnly = () => {
            if (window.innerWidth <= 768) {
                setIndicatorStyle(prev => ({ ...prev, opacity: 0 }));
                return;
            }
            const targetId = targetIdRef.current || 'hero';
            const navList = navLinksRef.current;
            const targetLink = navList
                ? navList.querySelector(`a[href="#${targetId}"]`)
                : document.querySelector(`.nav-links a[href="#${targetId}"]`);
            const parent = targetLink?.closest('li');
            if (parent) {
                setIndicatorStyle(prev => ({
                    ...prev,
                    opacity: 1,
                    left: parent.offsetLeft,
                    width: parent.offsetWidth,
                }));
            }
        };

        const rafId = requestAnimationFrame(syncPositionOnly);
        window.addEventListener('resize', syncPositionOnly);
        let mounted = true;
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => {
                if (mounted) syncPositionOnly();
            });
        }

        return () => {
            mounted = false;
            cancelAnimationFrame(rafId);
            window.removeEventListener('resize', syncPositionOnly);
        };
    }, [scrolled]);

    useEffect(() => {
        return () => {
            if (moveTimeoutRef.current) {
                clearTimeout(moveTimeoutRef.current);
                moveTimeoutRef.current = null;
            }
        };
    }, []);

    const handleOpenChatbot = (e) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        setIsOpen(false);

        let triggerRect = null;
        if (e && e.currentTarget && typeof e.currentTarget.getBoundingClientRect === 'function') {
            const r = e.currentTarget.getBoundingClientRect();
            triggerRect = { left: r.left, top: r.top, width: r.width, height: r.height };
        } else {
            const btn = document.getElementById('navAskAltisBtn');
            if (btn) {
                const r = btn.getBoundingClientRect();
                triggerRect = { left: r.left, top: r.top, width: r.width, height: r.height };
            }
        }

        const chatbotDataEvent = new CustomEvent('toggleChatbot', {
            detail: { open: true, triggerRect }
        });
        window.dispatchEvent(chatbotDataEvent);
    };

    const navSections = [
        { id: 'hero', label: 'Home' },
        { id: 'about', label: 'About' },
        { id: 'skills', label: 'Skills' },
        { id: 'projects', label: 'Projects' },
        { id: 'experience', label: 'Experience' },
        { id: 'education', label: 'Education' },
        { id: 'certifications', label: 'Certs' },
        { id: 'contact', label: 'Contact' },
    ];

    return (
        <header id="header" className={scrolled ? 'scrolled' : ''}>
            <nav className="container">
                <div className="nav-brand">
                    {loggedInUser ? (
                        <button
                            onClick={onLogout}
                            onMouseMove={handleGlassPointerMove}
                            onMouseLeave={handleGlassPointerLeave}
                            className="nav-auth-toggle logout-toggle apple-liquid-pill"
                            title="Logout"
                        >
                            <span className="nav-logo text-default" style={{ textTransform: 'capitalize' }}>
                                {loggedInUser.name.split(' ')[0]}
                            </span>
                            <span className="text-hover" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>Logout</span>
                        </button>
                    ) : (
                        <button
                            onClick={onLoginClick}
                            onMouseMove={handleGlassPointerMove}
                            onMouseLeave={handleGlassPointerLeave}
                            className="nav-auth-toggle login-toggle apple-liquid-pill"
                            title="Login"
                        >
                            <span className="nav-logo text-default">ST</span>
                            <span className="nav-logo text-hover">Login</span>
                        </button>
                    )}
                </div>

                {/* Center Navigation Pill (Desktop — Apple Liquid Glass) */}
                <div className="nav-center-pill">
                    <ul
                        ref={navLinksRef}
                        className={`nav-links ${isPointerInPill ? 'pointer-active' : ''}`}
                        id="navLinks"
                        onMouseEnter={() => setIsPointerInPill(true)}
                        onMouseMove={handleGlassPointerMove}
                        onMouseLeave={(e) => {
                            setIsPointerInPill(false);
                            setHoveredSection(null);
                            setIsClicking(false);
                            handleGlassPointerLeave(e);
                        }}
                        onMouseUp={() => setIsClicking(false)}
                        onTouchEnd={() => setIsClicking(false)}
                    >
                        <span className="nav-glass-bg" aria-hidden="true" />
                        <div
                            className={`nav-indicator ${isClicking ? 'is-pressing clear-glass' : ''} ${indicatorStyle.isMoving ? 'is-moving clear-glass' : 'blur-glass'} ${hoveredSection ? 'is-hovering' : ''}`}
                            id="navIndicator"
                            style={{
                                opacity: indicatorStyle.opacity,
                                left: `${indicatorStyle.left}px`,
                                width: `${indicatorStyle.width}px`,
                                transform: `translateY(-50%) scaleX(${isClicking ? 1.20 : indicatorStyle.scaleX}) scaleY(${isClicking ? 1.32 : (indicatorStyle.scaleY || 1)})`,
                            }}
                        />
                        {navSections.map(({ id, label }) => {
                            const isCurrentHighlight = hoveredSection ? hoveredSection === id : activeSection === id;
                            return (
                                <li
                                    key={id}
                                    onMouseEnter={() => setHoveredSection(id)}
                                >
                                    <a
                                        href={`#${id}`}
                                        onClick={() => setActiveSection(id)}
                                        onMouseDown={() => setIsClicking(true)}
                                        onTouchStart={() => setIsClicking(true)}
                                        className={isCurrentHighlight ? 'active' : ''}
                                    >
                                        {label}
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                </div>

                {/* Right Side Actions: Apple Liquid Glass "Ask Altis AI" Button + Hamburger */}
                <div className="nav-actions">
                    <button
                        className={`use-ai-btn altis-nav-cyber-btn altis-liquid-glass-btn ${isChatActive ? 'morph-hidden' : ''}`}
                        onClick={handleOpenChatbot}
                        onMouseMove={handleGlassPointerMove}
                        onMouseLeave={handleGlassPointerLeave}
                        aria-label="Open Altis AI Assistant"
                        id="navAskAltisBtn"
                    >
                        <span className="liquid-glass-glare" />
                        <span className="altis-nav-sparkle">
                            <svg viewBox="-2 -2 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ overflow: 'visible' }}>
                                <defs>
                                    <linearGradient id="ai-prism-grad" x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stopColor="#00F0FF" />
                                        <stop offset="35%" stopColor="#80F5FF" />
                                        <stop offset="65%" stopColor="#C084FC" />
                                        <stop offset="100%" stopColor="#E879F9" />
                                    </linearGradient>
                                    <linearGradient id="ai-mini-grad" x1="16" y1="1" x2="22" y2="7" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stopColor="#80F5FF" />
                                        <stop offset="50%" stopColor="#FFFFFF" />
                                        <stop offset="100%" stopColor="#C084FC" />
                                    </linearGradient>
                                    <filter id="ai-luminous-glow" x="-30%" y="-30%" width="160%" height="160%">
                                        <feGaussianBlur stdDeviation="1.2" result="glow" />
                                        <feComposite in="SourceGraphic" in2="glow" operator="over" />
                                    </filter>
                                </defs>
                                <path
                                    d="M12 2 C12.6 7.2 16.8 11.4 22 12 C16.8 12.6 12.6 16.8 12 22 C11.4 16.8 7.2 12.6 2 12 C7.2 11.4 11.4 7.2 12 2 Z"
                                    fill="url(#ai-prism-grad)"
                                    opacity="0.4"
                                    filter="url(#ai-luminous-glow)"
                                />
                                <path
                                    d="M12 2 C12.6 7.2 16.8 11.4 22 12 C16.8 12.6 12.6 16.8 12 22 C11.4 16.8 7.2 12.6 2 12 C7.2 11.4 11.4 7.2 12 2 Z"
                                    fill="url(#ai-prism-grad)"
                                />
                                <path
                                    d="M12 5.5 C12.4 9 15 11.6 18.5 12 C15 12.4 12.4 15 12 18.5 C11.6 15 9 12.4 5.5 12 C9 11.6 11.6 9 12 5.5 Z"
                                    fill="rgba(255, 255, 255, 0.45)"
                                />
                                <path
                                    d="M19 1.5 C19.3 3.3 20.2 4.2 22 4.5 C20.2 4.8 19.3 5.7 19 7.5 C18.7 5.7 17.8 4.8 16 4.5 C17.8 4.2 18.7 3.3 19 1.5 Z"
                                    fill="url(#ai-mini-grad)"
                                />
                                <circle cx="12" cy="12" r="1.6" fill="#FFFFFF" />
                            </svg>
                        </span>
                        <span className="altis-nav-label">Ask Altis <span className="altis-highlight">AI</span></span>
                        <span className="altis-nav-dot" />
                    </button>

                    <button className="menu-btn" aria-label="Menu" onClick={() => setIsOpen(!isOpen)}>
                        {isOpen ? <X size={26} /> : <Menu size={26} />}
                    </button>
                </div>
            </nav>

            {/* Separated Mobile Menu Overlay & Drawer */}
            <div
                className={`mobile-menu-backdrop ${isOpen ? 'open' : ''}`}
                onClick={() => setIsOpen(false)}
            />
            <div className={`mobile-menu-drawer ${isOpen ? 'open' : ''}`}>
                <div className="mobile-drawer-header">
                    <div className="nav-logo">ST</div>
                    <button
                        className="mobile-drawer-close-btn"
                        onClick={() => setIsOpen(false)}
                        aria-label="Close menu"
                    >
                        <X size={22} />
                    </button>
                </div>

                <div className="mobile-drawer-content">
                    <ul className="mobile-nav-list">
                        {navSections.map(({ id, label }) => (
                            <li key={id}>
                                <a
                                    href={`#${id}`}
                                    onClick={() => setIsOpen(false)}
                                    className={activeSection === id ? 'active' : ''}
                                >
                                    {label}
                                </a>
                            </li>
                        ))}
                    </ul>

                    <div className="mobile-drawer-actions">
                        <button
                            className={`mobile-drawer-ai-btn altis-liquid-glass-btn ${isChatActive ? 'morph-hidden' : ''}`}
                            onClick={handleOpenChatbot}
                        >
                            <span className="liquid-glass-glare" />
                            <span className="altis-nav-sparkle">
                                <svg viewBox="-2 -2 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ width: 20, height: 20 }}>
                                    <path d="M12 2 C12.6 7.2 16.8 11.4 22 12 C16.8 12.6 12.6 16.8 12 22 C11.4 16.8 7.2 12.6 2 12 C7.2 11.4 11.4 7.2 12 2 Z" fill="#00F0FF" />
                                    <circle cx="12" cy="12" r="1.6" fill="#FFFFFF" />
                                </svg>
                            </span>
                            <span>Ask Altis AI Assistant</span>
                        </button>

                        <div className="mobile-drawer-auth">
                            {loggedInUser ? (
                                <button onClick={() => { setIsOpen(false); onLogout(); }} className="mobile-auth-btn logout">
                                    Logout ({loggedInUser.name.split(' ')[0]})
                                </button>
                            ) : (
                                <button onClick={() => { setIsOpen(false); onLoginClick(); }} className="mobile-auth-btn login">
                                    Login / Register
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </header>
    );
};

export default Navbar;