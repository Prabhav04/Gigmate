import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { auth, db } from '../lib/firebase';
import { signInWithCustomToken } from 'firebase/auth';
import { doc, onSnapshot, collection, query, orderBy } from 'firebase/firestore';
import { useAuth } from '../hooks/useAuth';
import { 
    Sparkles, 
    Lightbulb, 
    Tv, 
    Clock, 
    Wifi, 
    WifiOff, 
    ShieldAlert, 
    AlertCircle, 
    CheckCircle2, 
    Circle, 
    Maximize2, 
    Minimize2,
    SlidersHorizontal,
    Music,
    ChevronRight,
    ArrowDown
} from 'lucide-react';

const formatCountdown = (expiresAt) => {
    const diff = expiresAt - Date.now();
    if (diff <= 0) return 'Expired';
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    if (hours > 0) {
        return `${hours}h ${minutes}m left`;
    }
    return `${minutes}m left`;
};

const CrewView = () => {
    const { token } = useParams();
    const { isLoading: authLoading, isBandAuthenticated, isCrewAuthenticatedFor, claims } = useAuth();

    const [crewAuthorized, setCrewAuthorized] = useState(false);
    const [passState, setPassState] = useState({
        loading: true,
        valid: false,
        expired: false,
        revoked: false,
        passData: null
    });

    const [songs, setSongs] = useState([]);
    const [sessionMeta, setSessionMeta] = useState(null);
    const [isConnected, setIsConnected] = useState(true);
    const [timeLeftStr, setTimeLeftStr] = useState('');
    const [activeFilter, setActiveFilter] = useState('all'); // 'all', 'light', 'vj'
    const [autoScroll, setAutoScroll] = useState(true);
    const [completedSongs, setCompletedSongs] = useState({});
    const [isFullscreen, setIsFullscreen] = useState(false);

    const activeSongRef = useRef(null);

    // 0. Exchange crew pass token for a scoped, read-only Firebase Custom Token
    //    (unless the device already has valid band access or a valid token for this exact pass).
    useEffect(() => {
        if (authLoading || !token) return;

        let cancelled = false;
        const exchangeCrewToken = async () => {
            if (isBandAuthenticated || isCrewAuthenticatedFor(token)) {
                await Promise.resolve();
                if (!cancelled) setCrewAuthorized(true);
                return;
            }

            await Promise.resolve();
            if (cancelled) return;
            setCrewAuthorized(false);
            setPassState({ loading: true, valid: false, expired: false, revoked: false, passData: null });
            try {
                const res = await fetch('/api/crew/auth', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token }),
                });
                const data = await res.json().catch(() => ({}));

                if (cancelled) return;

                if (!res.ok) {
                    if (data.status === 'expired') {
                        setPassState({ loading: false, valid: false, expired: true, revoked: false, passData: null });
                    } else if (data.status === 'revoked') {
                        setPassState({ loading: false, valid: false, expired: false, revoked: true, passData: null });
                    } else {
                        setPassState({ loading: false, valid: false, expired: false, revoked: false, passData: null });
                    }
                    setCrewAuthorized(false);
                    return;
                }

                await signInWithCustomToken(auth, data.customToken);
                if (!cancelled) {
                    setCrewAuthorized(true);
                }
            } catch (err) {
                console.error("Failed to verify crew pass:", err);
                if (!cancelled) {
                    setCrewAuthorized(false);
                    setPassState({ loading: false, valid: false, expired: false, revoked: false, passData: null });
                }
            }
        };

        exchangeCrewToken();
        return () => { cancelled = true; };
    }, [authLoading, token, isBandAuthenticated, isCrewAuthenticatedFor, claims?.crewToken]);

    // 1. Subscribe to Pass Document (for live revocation & expiry updates)
    useEffect(() => {
        if (!token || !crewAuthorized) {
            return;
        }

        const passDocRef = doc(db, 'crewPasses', token);
        const unsubPass = onSnapshot(passDocRef, (snap) => {
            if (!snap.exists()) {
                setPassState({ loading: false, valid: false, expired: false, revoked: false, passData: null });
                return;
            }

            const data = snap.data();
            const now = Date.now();
            const isRevoked = Boolean(data.revoked);
            const isExpired = data.expiresAt ? data.expiresAt <= now : false;

            if (isRevoked) {
                setPassState({ loading: false, valid: false, expired: false, revoked: true, passData: data });
            } else if (isExpired) {
                setPassState({ loading: false, valid: false, expired: true, revoked: false, passData: data });
            } else {
                setPassState({ loading: false, valid: true, expired: false, revoked: false, passData: data });
                setTimeLeftStr(formatCountdown(data.expiresAt));
            }
        }, (err) => {
            console.error("Pass snapshot error:", err);
            setPassState({ loading: false, valid: false, expired: false, revoked: false, passData: null });
        });

        return () => unsubPass();
    }, [token, crewAuthorized]);

    // Timer interval for pass expiration check
    useEffect(() => {
        if (!passState.passData?.expiresAt) return;
        const timer = setInterval(() => {
            const now = Date.now();
            if (passState.passData.expiresAt <= now) {
                setPassState(prev => ({ ...prev, valid: false, expired: true }));
                setTimeLeftStr('Expired');
            } else {
                setTimeLeftStr(formatCountdown(passState.passData.expiresAt));
            }
        }, 15000);
        return () => clearInterval(timer);
    }, [passState.passData?.expiresAt]);

    // 2. Subscribe to Setlist Songs once pass is validated
    useEffect(() => {
        if (!passState.valid || !passState.passData?.sessionId) return;
        const sessionId = passState.passData.sessionId;

        // Session doc listener
        const sessionDocRef = doc(db, 'sessions', sessionId);
        const unsubSession = onSnapshot(sessionDocRef, (snap) => {
            if (snap.exists()) {
                setSessionMeta(snap.data());
                setIsConnected(true);
            }
        }, (err) => {
            console.error(err);
            setIsConnected(false);
        });

        // Songs subcollection listener
        const songsQuery = query(collection(db, 'sessions', sessionId, 'songs'), orderBy('order', 'asc'));
        const unsubSongs = onSnapshot(songsQuery, (snap) => {
            const list = [];
            snap.forEach((d) => {
                list.push({ id: d.id, ...d.data() });
            });
            setSongs(list);
            setIsConnected(true);
        }, (err) => {
            console.error(err);
            setIsConnected(false);
        });

        return () => {
            unsubSession();
            unsubSongs();
        };
    }, [passState.valid, passState.passData?.sessionId]);

    // Auto-scroll to active song when changed
    const activeSongIndex = songs.findIndex(s => s.isActive);
    const activeSong = activeSongIndex >= 0 ? songs[activeSongIndex] : null;
    const nextSong = activeSongIndex >= 0 && activeSongIndex < songs.length - 1 ? songs[activeSongIndex + 1] : null;

    useEffect(() => {
        if (autoScroll && activeSongRef.current) {
            activeSongRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [activeSong?.id, autoScroll]);

    const toggleComplete = (songId) => {
        setCompletedSongs(prev => ({ ...prev, [songId]: !prev[songId] }));
    };

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
            setIsFullscreen(true);
        } else {
            document.exitFullscreen().catch(() => {});
            setIsFullscreen(false);
        }
    };

    // ─── Loading Screen ──────────────────────────────────────────────────────────
    if (passState.loading) {
        return (
            <div className="min-h-screen bg-[#07070a] text-white flex flex-col items-center justify-center p-6 text-center">
                <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-4 animate-pulse">
                    <Sparkles size={28} className="text-amber-400" />
                </div>
                <h1 className="text-xl font-bold tracking-tight mb-2">Connecting to Live Stage HUD…</h1>
                <p className="text-xs text-slate-400">Verifying secure 1-day crew pass</p>
            </div>
        );
    }

    // ─── Expired Screen ──────────────────────────────────────────────────────────
    if (passState.expired) {
        return (
            <div className="min-h-screen bg-[#07070a] text-white flex flex-col items-center justify-center p-6 text-center animate-fade-in">
                <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mb-4 text-amber-400 shadow-xl shadow-amber-500/10">
                    <Clock size={32} />
                </div>
                <h1 className="text-2xl font-black tracking-tight mb-2">Crew Pass Expired</h1>
                <p className="text-sm text-slate-400 max-w-sm mb-6 leading-relaxed">
                    This temporary 1-day access link has expired. To view tonight&apos;s lighting and video cues, ask the band leader to share a new Crew Pass link.
                </p>
                <div className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 font-mono">
                    Token: {token?.slice(0, 14)}…
                </div>
            </div>
        );
    }

    // ─── Revoked Screen ──────────────────────────────────────────────────────────
    if (passState.revoked) {
        return (
            <div className="min-h-screen bg-[#07070a] text-white flex flex-col items-center justify-center p-6 text-center animate-fade-in">
                <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mb-4 text-rose-400 shadow-xl shadow-rose-500/10">
                    <ShieldAlert size={32} />
                </div>
                <h1 className="text-2xl font-black tracking-tight mb-2">Access Revoked</h1>
                <p className="text-sm text-slate-400 max-w-sm mb-6 leading-relaxed">
                    This crew access link has been revoked by the band leader.
                </p>
            </div>
        );
    }

    // ─── Invalid / Not Found Screen ──────────────────────────────────────────────
    if (!passState.valid) {
        return (
            <div className="min-h-screen bg-[#07070a] text-white flex flex-col items-center justify-center p-6 text-center animate-fade-in">
                <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mb-4 text-slate-400">
                    <AlertCircle size={32} />
                </div>
                <h1 className="text-2xl font-black tracking-tight mb-2">Invalid Link</h1>
                <p className="text-sm text-slate-400 max-w-sm mb-6 leading-relaxed">
                    This crew link does not exist or has expired. Please check the URL with your band leader.
                </p>
            </div>
        );
    }

    // ─── Main Crew HUD ───────────────────────────────────────────────────────────
    const sessionName = passState.passData?.sessionName || sessionMeta?.name || 'Live Show';

    return (
        <div className="min-h-screen bg-[#050508] text-slate-100 flex flex-col font-sans pb-28 selection:bg-amber-500 selection:text-black">
            {/* Top Navigation Bar - Compact & OLED friendly */}
            <header className="sticky top-0 z-40 bg-[#0a0a0f]/95 backdrop-blur-md border-b border-white/10 px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-cyan-500 flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20">
                        <Sparkles size={14} className="text-black font-black" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xs font-black uppercase tracking-wider text-white truncate max-w-[180px] sm:max-w-xs">
                            {sessionName}
                        </h1>
                        <div className="flex items-center gap-2 text-[10px]">
                            <span className="text-amber-400 font-bold flex items-center gap-1">
                                <Clock size={10} />
                                {timeLeftStr}
                            </span>
                            <span className="text-slate-600">•</span>
                            <span className="text-slate-400">{songs.length} Songs</span>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {/* Live Sync Status */}
                    <div 
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-bold border ${
                            isConnected 
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' 
                                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                        }`}
                        title={isConnected ? "Syncing with Stage in Real Time" : "Connection lost"}
                    >
                        {isConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
                        <span className="hidden sm:inline">{isConnected ? 'LIVE' : 'OFFLINE'}</span>
                    </div>

                    {/* Fullscreen Button */}
                    <button
                        onClick={toggleFullscreen}
                        className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
                        title="Toggle Fullscreen"
                    >
                        {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>
                </div>
            </header>

            {/* Sub-header Filter Tabs & Auto-Scroll Switch */}
            <div className="sticky top-[49px] z-30 bg-[#07070c]/90 backdrop-blur-md border-b border-white/5 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto">
                <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-white/10 shrink-0 text-xs">
                    <button
                        onClick={() => setActiveFilter('all')}
                        className={`px-2.5 py-1 rounded-md font-bold transition-all text-xs cursor-pointer ${
                            activeFilter === 'all'
                                ? 'bg-white/10 text-white shadow-sm'
                                : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                        All Cues
                    </button>
                    <button
                        onClick={() => setActiveFilter('light')}
                        className={`px-2.5 py-1 rounded-md font-bold transition-all text-xs flex items-center gap-1 cursor-pointer ${
                            activeFilter === 'light'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'text-slate-400 hover:text-amber-400'
                        }`}
                    >
                        <Lightbulb size={12} />
                        Lighting
                    </button>
                    <button
                        onClick={() => setActiveFilter('vj')}
                        className={`px-2.5 py-1 rounded-md font-bold transition-all text-xs flex items-center gap-1 cursor-pointer ${
                            activeFilter === 'vj'
                                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                : 'text-slate-400 hover:text-cyan-400'
                        }`}
                    >
                        <Tv size={12} />
                        VJ Video
                    </button>
                </div>

                <button
                    onClick={() => setAutoScroll(!autoScroll)}
                    className={`flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        autoScroll
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                            : 'bg-slate-900 border-slate-800 text-slate-500'
                    }`}
                    title="Auto-scroll screen when band changes current active song"
                >
                    <ArrowDown size={12} className={autoScroll ? 'animate-bounce' : ''} />
                    <span>Follow Band: {autoScroll ? 'ON' : 'OFF'}</span>
                </button>
            </div>

            {/* Main Content Area */}
            <main className="p-3 sm:p-5 max-w-2xl mx-auto w-full space-y-3.5">
                {songs.length === 0 ? (
                    <div className="py-20 text-center text-slate-500 space-y-2">
                        <Music size={32} className="mx-auto opacity-40 mb-2" />
                        <p className="text-sm font-semibold">No songs in this setlist yet.</p>
                        <p className="text-xs">The band leader has not added songs yet.</p>
                    </div>
                ) : (
                    songs.map((song, idx) => {
                        const isActive = Boolean(song.isActive);
                        const isDone = Boolean(completedSongs[song.id]);
                        const hasLighting = Boolean(song.lightingCues?.trim());
                        const hasVideo = Boolean(song.videoCues?.trim());

                        // If filter is active and neither cue exists, still show title or check filter
                        if (activeFilter === 'light' && !hasLighting && !isActive) {
                            // Can show minimal item or skip
                        }

                        return (
                            <div
                                key={song.id}
                                ref={isActive ? activeSongRef : null}
                                className={`relative rounded-2xl border transition-all duration-300 overflow-hidden ${
                                    isActive
                                        ? 'bg-gradient-to-b from-[#1c1824] to-[#12101a] border-amber-400 shadow-[0_0_30px_rgba(245,158,11,0.25)] ring-1 ring-amber-400/50'
                                        : isDone
                                        ? 'bg-slate-950/40 border-slate-900 opacity-60'
                                        : 'bg-[#0c0d12] border-slate-800/80 hover:border-slate-700'
                                }`}
                            >
                                {/* Active Live Banner */}
                                {isActive && (
                                    <div className="bg-gradient-to-r from-amber-500 to-cyan-500 text-black px-3.5 py-1 text-[11px] font-black uppercase tracking-widest flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-black animate-ping" />
                                            <span>NOW LIVE ON STAGE</span>
                                        </div>
                                        <span className="font-mono font-bold">SONG #{idx + 1}</span>
                                    </div>
                                )}

                                <div className="p-3.5 sm:p-4 space-y-3">
                                    {/* Song Header */}
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-start gap-2.5 min-w-0">
                                            <span className={`text-base sm:text-lg font-black font-mono pt-0.5 shrink-0 ${
                                                isActive ? 'text-amber-400' : 'text-slate-500'
                                            }`}>
                                                #{idx + 1}
                                            </span>
                                            <div className="min-w-0">
                                                <h2 className={`text-lg sm:text-xl font-bold leading-tight break-words ${
                                                    isActive ? 'text-white' : isDone ? 'text-slate-400 line-through' : 'text-slate-200'
                                                }`}>
                                                    {song.title || 'Untitled Song'}
                                                </h2>

                                                {/* Meta badges: BPM, Key, TimeSig */}
                                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                    {song.tempo && (
                                                        <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-300 font-mono text-[11px] font-bold">
                                                            {song.tempo} BPM
                                                        </span>
                                                    )}
                                                    {song.timeSig && (
                                                        <span className="px-2 py-0.5 rounded-md bg-slate-800/80 text-slate-300 font-mono text-[11px]">
                                                            {song.timeSig}
                                                        </span>
                                                    )}
                                                    {song.category && (
                                                        <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-slate-400 text-[10px] font-medium">
                                                            {song.category}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Done / Check-off Toggle Button */}
                                        <button
                                            onClick={() => toggleComplete(song.id)}
                                            className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                                                isDone
                                                    ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/30'
                                                    : 'text-slate-600 hover:text-slate-300 bg-slate-900/60 border border-slate-800'
                                            }`}
                                            title={isDone ? "Mark as Incomplete" : "Mark as Finished on your phone"}
                                        >
                                            {isDone ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                                        </button>
                                    </div>

                                    {/* Cues Section */}
                                    <div className="space-y-2 pt-1">
                                        {/* 1. Lighting Instructions */}
                                        {(activeFilter === 'all' || activeFilter === 'light') && (
                                            <div className="rounded-xl bg-amber-950/20 border border-amber-500/25 p-3 space-y-1">
                                                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400 uppercase tracking-wider">
                                                    <Lightbulb size={13} className="text-amber-400" />
                                                    <span>Lighting Tech Instructions</span>
                                                </div>
                                                <div className="text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed font-medium">
                                                    {song.lightingCues ? (
                                                        song.lightingCues
                                                    ) : (
                                                        <span className="text-slate-500 italic text-xs">
                                                            No lighting instructions set for this song.
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* 2. Video Jockey (VJ) Instructions */}
                                        {(activeFilter === 'all' || activeFilter === 'vj') && (
                                            <div className="rounded-xl bg-cyan-950/20 border border-cyan-500/25 p-3 space-y-1">
                                                <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-400 uppercase tracking-wider">
                                                    <Tv size={13} className="text-cyan-400" />
                                                    <span>Video Jockey (VJ) Instructions</span>
                                                </div>
                                                <div className="text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed font-medium">
                                                    {song.videoCues ? (
                                                        song.videoCues
                                                    ) : (
                                                        <span className="text-slate-500 italic text-xs">
                                                            No video/VJ instructions set for this song.
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </main>

            {/* Sticky "UP NEXT" Floating HUD when on stage */}
            {activeSong && nextSong && (
                <div className="fixed bottom-3 inset-x-3 max-w-xl mx-auto z-40 animate-fade-in-up">
                    <div className="p-3 rounded-2xl bg-[#111118]/95 border border-amber-500/40 backdrop-blur-xl shadow-2xl shadow-black flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className="px-2 py-0.5 rounded-md bg-amber-500 text-black font-black text-[10px] tracking-wider shrink-0 uppercase">
                                UP NEXT
                            </span>
                            <div className="min-w-0">
                                <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                                    #{songs.indexOf(nextSong) + 1}. {nextSong.title}
                                </h3>
                                <div className="text-[10px] text-amber-300/80 truncate">
                                    {nextSong.tempo ? `${nextSong.tempo} BPM • ` : ''}
                                    {nextSong.lightingCues ? `💡 ${nextSong.lightingCues.slice(0, 45)}…` : 'Prepare next cue'}
                                </div>
                            </div>
                        </div>

                        <button
                            onClick={() => {
                                const el = document.getElementById(nextSong.id);
                                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }}
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0 transition-colors"
                            title="Scroll to next song"
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CrewView;
