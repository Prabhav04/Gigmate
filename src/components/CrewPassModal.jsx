import React, { useState, useEffect } from 'react';
import { X, Sparkles, Copy, Check, QrCode, ShieldAlert, Clock, ExternalLink, RefreshCw, Sun, Tv } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { db } from '../lib/firebase';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const generateSecureToken = () => {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        const array = new Uint8Array(16);
        crypto.getRandomValues(array);
        return 'cp_' + Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
    }
    return 'cp_' + Math.random().toString(36).substring(2, 12) + Date.now().toString(36);
};

const formatTimeLeft = (expiresAt) => {
    const diff = expiresAt - Date.now();
    if (diff <= 0) return 'Expired';
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 0) {
        return `${hours}h ${minutes}m remaining`;
    }
    return `${minutes}m remaining`;
};

const CrewPassModal = ({ isOpen, onClose, sessionId, sessionName }) => {
    const [pass, setPass] = useState(null);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [copied, setCopied] = useState(false);
    const [durationHours, setDurationHours] = useState(24);
    const [confirmRevoke, setConfirmRevoke] = useState(false);

    // Fetch existing pass on open
    useEffect(() => {
        if (!isOpen || !sessionId) return;

        let isMounted = true;
        const loadPass = async () => {
            setLoading(true);
            try {
                const sessionDoc = await getDoc(doc(db, 'sessions', sessionId));
                if (sessionDoc.exists() && sessionDoc.data()?.lastCrewPassToken) {
                    const token = sessionDoc.data().lastCrewPassToken;
                    const passDoc = await getDoc(doc(db, 'crewPasses', token));
                    if (passDoc.exists()) {
                        const passData = passDoc.data();
                        if (isMounted) {
                            setPass(passData);
                        }
                    } else if (isMounted) {
                        setPass(null);
                    }
                } else if (isMounted) {
                    setPass(null);
                }
            } catch (err) {
                console.error("Failed to load crew pass", err);
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        loadPass();
        return () => { isMounted = false; };
    }, [isOpen, sessionId]);

    if (!isOpen) return null;

    const passUrl = pass?.token ? `${window.location.origin}/crew/${pass.token}` : '';
    const isPassValid = pass && !pass.revoked && pass.expiresAt > Date.now();

    const handleCreatePass = async () => {
        setGenerating(true);
        try {
            const token = generateSecureToken();
            const now = Date.now();
            const expiresAt = now + (durationHours * 60 * 60 * 1000);

            const passData = {
                token,
                sessionId,
                sessionName: sessionName || sessionId,
                createdAt: now,
                expiresAt,
                durationHours,
                revoked: false,
                role: 'light_vj'
            };

            await setDoc(doc(db, 'crewPasses', token), passData);
            await updateDoc(doc(db, 'sessions', sessionId), {
                lastCrewPassToken: token
            });

            setPass(passData);
            setConfirmRevoke(false);
        } catch (err) {
            console.error("Failed to create pass:", err);
            alert("Could not generate pass. Check internet connection.");
        } finally {
            setGenerating(false);
        }
    };

    const handleRevokePass = async () => {
        if (!pass?.token) return;
        try {
            await updateDoc(doc(db, 'crewPasses', pass.token), {
                revoked: true
            });
            setPass(prev => prev ? { ...prev, revoked: true } : null);
            setConfirmRevoke(false);
        } catch (err) {
            console.error("Failed to revoke pass:", err);
        }
    };

    const handleCopy = () => {
        if (!passUrl) return;
        navigator.clipboard.writeText(passUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div
                className="relative w-full max-w-lg rounded-2xl border border-amber-500/20 bg-gradient-to-b from-[#13111c] to-[#0a0a10] p-6 md:p-8 shadow-2xl overflow-hidden animate-fade-in-up custom-scrollbar max-h-[90vh] overflow-y-auto"
                style={{
                    boxShadow: '0 0 50px rgba(245, 158, 11, 0.1), 0 0 100px rgba(0,0,0,0.8)'
                }}
            >
                {/* Glow ambient decoration */}
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

                {/* Close Button */}
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded-full transition-colors cursor-pointer"
                >
                    <X size={18} />
                </button>

                {/* Header */}
                <div className="flex items-center gap-3.5 mb-6">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
                        <Sparkles size={22} className="text-white" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-xl font-bold text-white tracking-tight">Crew Guest Pass</h2>
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-300">
                                24h Active Link
                            </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                            Light Engineer &amp; Video Jockey (VJ) Mobile HUD
                        </p>
                    </div>
                </div>

                {loading ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                        <RefreshCw size={24} className="animate-spin text-amber-400" />
                        <span className="text-sm font-medium">Checking active passes...</span>
                    </div>
                ) : isPassValid ? (
                    /* Active Pass View */
                    <div className="space-y-5">
                        {/* Status Bar */}
                        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <span className="relative flex h-2.5 w-2.5">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
                                </span>
                                <div>
                                    <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">Pass Active</div>
                                    <div className="text-[11px] text-slate-300 flex items-center gap-1">
                                        <Clock size={11} className="text-amber-400" />
                                        {formatTimeLeft(pass.expiresAt)}
                                    </div>
                                </div>
                            </div>
                            <span className="text-[11px] font-mono text-slate-400">
                                {new Date(pass.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                        </div>

                        {/* QR Code Container */}
                        <div className="flex flex-col items-center justify-center p-4 bg-slate-900/60 rounded-xl border border-white/5">
                            <div className="p-3 bg-white rounded-xl shadow-xl">
                                <QRCodeSVG
                                    value={passUrl}
                                    size={160}
                                    level="M"
                                    includeMargin={false}
                                />
                            </div>
                            <p className="text-[11px] text-slate-400 mt-2.5 flex items-center gap-1 font-medium">
                                <QrCode size={13} className="text-amber-400" />
                                Have crew scan with their phone camera
                            </p>
                        </div>

                        {/* Share URL Box */}
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Shareable Mobile Link
                            </label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="text"
                                    readOnly
                                    value={passUrl}
                                    className="flex-1 bg-black/60 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-200 font-mono select-all focus:outline-none"
                                />
                                <button
                                    onClick={handleCopy}
                                    className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                                        copied
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-amber-500 hover:bg-amber-400 text-black shadow-lg shadow-amber-500/20'
                                    }`}
                                >
                                    {copied ? <Check size={14} /> : <Copy size={14} />}
                                    <span>{copied ? 'Copied!' : 'Copy'}</span>
                                </button>
                            </div>
                        </div>

                        {/* Test Button & Revoke */}
                        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-white/10">
                            <a
                                href={passUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-slate-300 hover:text-white flex items-center gap-1 underline decoration-slate-600 hover:decoration-white transition-colors"
                            >
                                <ExternalLink size={13} />
                                Preview Crew View on this device
                            </a>

                            {confirmRevoke ? (
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-rose-400 font-medium">Revoke link now?</span>
                                    <button
                                        onClick={handleRevokePass}
                                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-xs font-bold cursor-pointer transition-colors"
                                    >
                                        Yes, Revoke
                                    </button>
                                    <button
                                        onClick={() => setConfirmRevoke(false)}
                                        className="px-2 py-1 bg-slate-800 text-slate-300 rounded text-xs font-medium cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            ) : (
                                <button
                                    onClick={() => setConfirmRevoke(true)}
                                    className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 hover:underline cursor-pointer"
                                >
                                    <ShieldAlert size={13} />
                                    Revoke Access
                                </button>
                            )}
                        </div>
                    </div>
                ) : (
                    /* Create New Pass View */
                    <div className="space-y-5">
                        <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3">
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                <span>🔒</span> How Crew Pass Security Works
                            </h3>
                            <ul className="text-xs text-slate-400 space-y-2">
                                <li className="flex items-start gap-2">
                                    <span className="text-amber-400 font-bold">•</span>
                                    <span>
                                        <strong className="text-slate-200">Zero Login Required:</strong> Techs open the link directly on their phone browser without passwords or accounts.
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="text-amber-400 font-bold">•</span>
                                    <span>
                                        <strong className="text-slate-200">Strictly Sandboxed:</strong> They can only see the Song Title, Tempo, and Lighting/Video cues for <em>this specific setlist</em>. No access to other setlists or the main app.
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="text-amber-400 font-bold">•</span>
                                    <span>
                                        <strong className="text-slate-200">Auto-Expiring:</strong> Automatically turns off after 24 hours. You can revoke it anytime with one tap.
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="text-amber-400 font-bold">•</span>
                                    <span>
                                        <strong className="text-slate-200">Live Stage Sync:</strong> Highlights the active song in real time as the band plays.
                                    </span>
                                </li>
                            </ul>
                        </div>

                        {/* Duration Selector */}
                        <div className="space-y-2">
                            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                                Pass Duration
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                                {[
                                    { label: '12 Hours (Gig)', value: 12 },
                                    { label: '24 Hours (1 Day)', value: 24 },
                                    { label: '48 Hours (Weekend)', value: 48 },
                                ].map((d) => (
                                    <button
                                        key={d.value}
                                        type="button"
                                        onClick={() => setDurationHours(d.value)}
                                        className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                            durationHours === d.value
                                                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                                : 'bg-slate-900/50 border-slate-800 text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        {d.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {pass?.revoked && (
                            <div className="p-3 bg-rose-950/40 border border-rose-800/60 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                                <ShieldAlert size={14} className="shrink-0" />
                                Previous crew pass was revoked. Generate a new pass below to grant access.
                            </div>
                        )}

                        {pass && !pass.revoked && pass.expiresAt <= Date.now() && (
                            <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-400 flex items-center gap-2">
                                <Clock size={14} className="shrink-0 text-amber-400" />
                                Previous pass expired at {new Date(pass.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
                            </div>
                        )}

                        {/* Generate Button */}
                        <button
                            onClick={handleCreatePass}
                            disabled={generating}
                            className="w-full py-3.5 rounded-xl font-bold text-sm tracking-wide transition-all flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 via-amber-400 to-cyan-400 text-black shadow-lg shadow-amber-500/20 hover:scale-[1.01] active:scale-[0.99] cursor-pointer disabled:opacity-50"
                        >
                            {generating ? (
                                <RefreshCw size={16} className="animate-spin" />
                            ) : (
                                <Sparkles size={16} />
                            )}
                            <span>{generating ? 'Generating Link…' : `Generate ${durationHours}-Hour Crew Link`}</span>
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default CrewPassModal;
