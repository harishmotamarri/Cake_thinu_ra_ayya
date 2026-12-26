import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ChevronDown, Pause, Play, RotateCcw } from 'lucide-react';
import { CmdWindowChrome } from './components/CmdWindowChrome';
import { CakeExperience } from './scene/CakeExperience';

gsap.registerPlugin(ScrollTrigger);

const REVEAL_LOGS: Array<{ prefix: string; text: string; tone: 'green' | 'purple' }> = [
  { prefix: '[SUCCESS]', text: 'Surprise unlocked!', tone: 'green' },
  { prefix: '[SUCCESS]', text: 'Plum cake detected!', tone: 'green' },
  { prefix: '>>>', text: "Let's cut you a piece!", tone: 'purple' },
];

const BOOT_COMMAND = 'christmas --make-plum-cake';

const PHASE_LABELS: Record<number, string> = {
  0: 'Ready to slice',
  1: 'Cutting edge 1 of 2...',
  2: 'Repositioning knife...',
  3: 'Cutting edge 2 of 2...',
  4: 'Separating triangular slice...',
  5: 'Presenting your slice',
  6: 'Slice served',
};

function makeAsciiBar(progress: number, width = 16): string {
  const filled = Math.round(Math.max(0, Math.min(1, progress)) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
}

type CurtainPhase = 'closed' | 'opening' | 'revealed';

export default function App() {
  const scrollSectionRef = useRef<HTMLDivElement>(null);
  const pinStageRef = useRef<HTMLDivElement>(null);
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const experienceRef = useRef<CakeExperience | null>(null);
  const autoScrollTweenRef = useRef<gsap.core.Tween | null>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

  const [curtainPhase, setCurtainPhase] = useState<CurtainPhase>('closed');
  const [visibleRevealLogs, setVisibleRevealLogs] = useState(0);
  const [typedCmd, setTypedCmd] = useState('');
  const [bootDone, setBootDone] = useState(false);

  const [scrollProgress, setScrollProgress] = useState(0);
  const [phase, setPhase] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [minimalHud, setMinimalHud] = useState(false);
  const [webglError, setWebglError] = useState('');

  // Lock page scrolling strictly until the theatrical curtain reveal finishes!
  useEffect(() => {
    const isLocked = curtainPhase !== 'revealed';
    if (isLocked) {
      window.scrollTo(0, 0);
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';

      const blockWheelTouch = (e: Event) => {
        e.preventDefault();
      };
      const blockScrollKeys = (e: KeyboardEvent) => {
        if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Space', ' '].includes(e.key)) {
          if (curtainPhase === 'closed' && (e.key === ' ' || e.key === 'Space')) {
            return; // allow Space to open curtain via button/handler
          }
          e.preventDefault();
        }
      };

      window.addEventListener('wheel', blockWheelTouch, { passive: false });
      window.addEventListener('touchmove', blockWheelTouch, { passive: false });
      window.addEventListener('keydown', blockScrollKeys, { passive: false });

      return () => {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
        window.removeEventListener('wheel', blockWheelTouch);
        window.removeEventListener('touchmove', blockWheelTouch);
        window.removeEventListener('keydown', blockScrollKeys);
      };
    }

    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    // Recalculate ScrollTrigger cleanly after unlocking scroll
    const raf = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });
    return () => cancelAnimationFrame(raf);
  }, [curtainPhase]);

  // Sequence the reveal terminal messages right after the curtains fully part
  useEffect(() => {
    if (curtainPhase !== 'revealed') return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVisibleRevealLogs(REVEAL_LOGS.length);
      setTypedCmd(BOOT_COMMAND);
      setBootDone(true);
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    REVEAL_LOGS.forEach((_, idx) => {
      const id = window.setTimeout(() => {
        if (!cancelled) setVisibleRevealLogs(idx + 1);
      }, 120 + idx * 340);
      timers.push(id);
    });

    const cmdStart = 120 + REVEAL_LOGS.length * 340 + 180;
    for (let i = 1; i <= BOOT_COMMAND.length; i++) {
      const id = window.setTimeout(() => {
        if (!cancelled) setTypedCmd(BOOT_COMMAND.slice(0, i));
      }, cmdStart + i * 28);
      timers.push(id);
    }

    const doneId = window.setTimeout(() => {
      if (!cancelled) setBootDone(true);
    }, cmdStart + BOOT_COMMAND.length * 28 + 180);
    timers.push(doneId);

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [curtainPhase]);

  // Mount Three.js scene (both 3D velvet curtains & 3D plum cake) once in isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const exp = new CakeExperience(mount, {
      onPhaseChange: (nextPhase) => setPhase(nextPhase),
      onWebglError: (msg) => setWebglError(msg),
      onCurtainOpened: () => setCurtainPhase('revealed'),
    });
    experienceRef.current = exp;

    return () => {
      exp.dispose();
      experienceRef.current = null;
    };
  }, []);

  // Wire GSAP ScrollTrigger pinning the full-screen 3D CMD stage & scrubbing cut progress
  useEffect(() => {
    const section = scrollSectionRef.current;
    const stage = pinStageRef.current;
    if (!section || !stage) return;

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: section,
        start: 'top top',
        end: 'bottom bottom',
        pin: stage,
        pinSpacing: false,
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const p = self.progress;
          experienceRef.current?.setProgress(p);
          setScrollProgress(p);
        },
      });
    }, section);

    const stopAutoOnUserScroll = () => {
      if (autoScrollTweenRef.current) {
        autoScrollTweenRef.current.kill();
        autoScrollTweenRef.current = null;
        setIsAutoPlaying(false);
      }
    };
    window.addEventListener('wheel', stopAutoOnUserScroll, { passive: true });
    window.addEventListener('touchstart', stopAutoOnUserScroll, { passive: true });

    return () => {
      window.removeEventListener('wheel', stopAutoOnUserScroll);
      window.removeEventListener('touchstart', stopAutoOnUserScroll);
      autoScrollTweenRef.current?.kill();
      ctx.revert();
    };
  }, []);

  const handleRevealClick = useCallback(() => {
    if (curtainPhase !== 'closed') return;
    setCurtainPhase('opening');
    experienceRef.current?.openCurtains();
  }, [curtainPhase]);

  const getMaxScroll = useCallback(() => {
    const section = scrollSectionRef.current;
    if (!section) return 1;
    return Math.max(1, section.offsetHeight - window.innerHeight);
  }, []);

  const scrollToProgress = useCallback(
    (targetP: number, duration = 0) => {
      if (curtainPhase !== 'revealed') return;
      const clamped = Math.max(0, Math.min(1, targetP));
      const y = clamped * getMaxScroll();
      autoScrollTweenRef.current?.kill();
      autoScrollTweenRef.current = null;
      setIsAutoPlaying(false);

      if (duration <= 0) {
        window.scrollTo({ top: y, behavior: 'auto' });
        experienceRef.current?.setProgress(clamped);
        setScrollProgress(clamped);
        return;
      }

      const proxy = { y: window.scrollY };
      setIsAutoPlaying(true);
      autoScrollTweenRef.current = gsap.to(proxy, {
        y,
        duration,
        ease: 'none',
        onUpdate: () => {
          window.scrollTo(0, proxy.y);
        },
        onComplete: () => {
          autoScrollTweenRef.current = null;
          setIsAutoPlaying(false);
        },
      });
    },
    [curtainPhase, getMaxScroll],
  );

  const handleToggleAutoPlay = useCallback(() => {
    if (curtainPhase !== 'revealed') return;
    if (isAutoPlaying) {
      autoScrollTweenRef.current?.kill();
      autoScrollTweenRef.current = null;
      setIsAutoPlaying(false);
      return;
    }
    const startP = scrollProgress >= 0.985 ? 0 : scrollProgress;
    if (scrollProgress >= 0.985) {
      window.scrollTo(0, 0);
      experienceRef.current?.setProgress(0);
      setScrollProgress(0);
    }
    const remaining = Math.max(0.05, 1 - startP);
    scrollToProgress(1, remaining * 9.5);
  }, [curtainPhase, isAutoPlaying, scrollProgress, scrollToProgress]);

  const handleReset = useCallback(() => {
    scrollToProgress(0, 0);
  }, [scrollToProgress]);

  const handleScrubPointer = useCallback(
    (clientX: number) => {
      const bar = progressBarRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const p = (clientX - rect.left) / rect.width;
      scrollToProgress(p, 0);
    },
    [scrollToProgress],
  );

  const handleBarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    handleScrubPointer(e.clientX);
  };

  const handleBarPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.buttons & 1) === 1) {
      handleScrubPointer(e.clientX);
    }
  };

  const isRevealed = curtainPhase === 'revealed';
  const showSliceBanner = isRevealed && scrollProgress >= 0.80;
  const showFinalMessages = isRevealed && scrollProgress >= 0.90;
  const pct = Math.round(scrollProgress * 100);

  return (
    <main className="relative w-full bg-black text-zinc-200">
      {/* Tall scroll runway scrubbed directly by GSAP ScrollTrigger */}
      <div ref={scrollSectionRef} className="relative h-[480vh] w-full bg-black">
        {/* Pinned full-screen Windows CMD + Theatrical Curtain 3D Stage */}
        <div
          ref={pinStageRef}
          className="relative flex h-dvh w-full flex-col overflow-hidden bg-black"
        >
          {/* Authentic Windows CMD top window chrome (hidden during closed/opening curtains!) */}
          <div
            className={`relative z-30 transition-opacity duration-500 ${
              isRevealed ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <CmdWindowChrome
              compact={minimalHud}
              onMinimize={() => setMinimalHud((v) => !v)}
              onReset={handleReset}
            />
          </div>

          {/* Main black CMD screen body */}
          <div className="relative flex-1 overflow-hidden bg-black">
            {/* Subtle neon-purple inner CMD frame hairline */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 z-10 border border-purple-950/60 transition-opacity duration-500 ${
                isRevealed ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Full-screen WebGL 3D Canvas (renders velvet curtains first, then revealed plum cake!) */}
            <div
              ref={canvasMountRef}
              className="fixed inset-0 z-20 h-dvh w-full"
              style={{
                // Keep canvas spanning full screen behind/through chrome during curtain stage,
                // then drop cleanly inside the CMD stage layer once revealed
                position: isRevealed ? 'absolute' : 'fixed',
                zIndex: isRevealed ? 0 : 25,
              }}
              aria-label="Interactive 3D Christmas Plum Cake stage"
            />

            {/* Subtle retro CRT scanlines (shown once curtains open into CMD mode) */}
            <div
              aria-hidden="true"
              className={`cmd-scanlines pointer-events-none absolute inset-0 z-10 transition-opacity duration-500 ${
                isRevealed ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Interactive Full-Screen Curtain Opening Trigger & Neon-Purple Greeting Overlay */}
            {curtainPhase !== 'revealed' && (
              <div
                role="button"
                tabIndex={0}
                onClick={handleRevealClick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleRevealClick();
                  }
                }}
                aria-label="Click to open curtains and reveal your plum cake surprise"
                className={`fixed inset-0 z-40 flex flex-col items-center justify-center px-6 text-center select-none transition-opacity duration-400 focus-visible:outline-none ${
                  curtainPhase === 'opening'
                    ? 'pointer-events-none opacity-0'
                    : 'cursor-pointer opacity-100'
                }`}
              >
                {/* Soft radial readability glow behind text so typography pops sharply against velvet pleats */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(12,2,22,0.52)_0%,rgba(10,1,18,0.18)_42%,rgba(0,0,0,0.45)_100%)]"
                />

                <div className="relative z-10 max-w-3xl">
                  <h1 className="curtain-display-font curtain-neon-title text-balance text-4xl font-semibold italic leading-tight tracking-tight sm:text-6xl md:text-7xl">
                    nii cake nuvve unchukoo!
                    <span
                      aria-hidden="true"
                      className="cmd-cursor cmd-cursor-purple ml-2.5 inline-block h-[0.62em] w-[0.08em] align-baseline sm:ml-3"
                    />
                  </h1>

                  <p className="curtain-cta-glow mt-7 text-sm font-medium tracking-wider text-purple-100 sm:mt-8 sm:text-base">
                    <span className="text-green-400">&gt;</span> Click to reveal your surprise
                    <span className="cmd-cursor ml-1 bg-purple-300" aria-hidden="true" />
                  </p>
                </div>
              </div>
            )}

            {/* WebGL context recovery notice (only visible if lost) */}
            {webglError && (
              <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 p-6 text-center">
                <p className="border border-purple-700/70 bg-black px-5 py-3 text-sm text-purple-200">
                  [WARN] {webglError}
                </p>
              </div>
            )}

            {/* TOP-LEFT TERMINAL OUTPUT BLOCK (fades in smoothly after curtains clear) */}
            {isRevealed && !minimalHud && (
              <section
                aria-label="Command prompt output"
                className={`pointer-events-none absolute left-4 top-3 z-20 max-w-[min(92vw,520px)] text-[11px] leading-relaxed sm:left-6 sm:top-5 sm:text-[13px] ${
                  showFinalMessages ? 'opacity-65' : 'opacity-100'
                } transition-opacity duration-300`}
              >
                <div className="space-y-0.5">
                  {REVEAL_LOGS.slice(0, visibleRevealLogs).map((item) => (
                    <div key={item.text} className="cmd-reveal flex items-start gap-2">
                      <span
                        className={`shrink-0 font-semibold ${
                          item.tone === 'green' ? 'text-green-400' : 'cmd-neon-purple-text'
                        }`}
                      >
                        {item.prefix}
                      </span>
                      <span
                        className={
                          item.tone === 'purple' ? 'cmd-neon-purple-text font-medium' : 'text-zinc-200'
                        }
                      >
                        {item.text}
                      </span>
                    </div>
                  ))}
                </div>

                {visibleRevealLogs >= REVEAL_LOGS.length && (
                  <div className="cmd-reveal mt-2 flex flex-wrap items-center gap-x-1.5 font-medium">
                    <span className="text-zinc-400">C:\Users\Friend&gt;</span>
                    <span className="cmd-neon-green-text">
                      {typedCmd}
                      {!bootDone && <span className="cmd-cursor ml-0.5" aria-hidden="true" />}
                    </span>
                  </div>
                )}

                {/* Live cutting phase log (appears once user starts scrolling) */}
                {phase >= 1 && phase <= 4 && (
                  <div className="cmd-reveal mt-1.5 flex items-center gap-2 text-purple-300">
                    <span className="shrink-0 font-semibold text-purple-400">[CUT]</span>
                    <span>{PHASE_LABELS[phase]}</span>
                  </div>
                )}
              </section>
            )}

            {/* DESKTOP BOTTOM-RIGHT ASCII NOTE (direct homage to reference image) */}
            {isRevealed && !minimalHud && !showSliceBanner && (
              <pre
                aria-hidden="true"
                className="pointer-events-none absolute bottom-16 right-6 z-20 hidden select-none text-[12px] leading-tight text-purple-400/90 lg:block"
              >
{`+--------------------+
|   Life is better   |
|  with Plum Cake!   |
|         :)         |
+--------------------+`}
              </pre>
            )}

            {/* SLICE PRESENTATION MESSAGE (80%+) */}
            {showSliceBanner && (
              <div
                className={`pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center px-4 text-center transition-all duration-300 ${
                  showFinalMessages ? 'bottom-[140px] sm:bottom-[148px]' : 'bottom-20 sm:bottom-24'
                }`}
              >
                <p className="cmd-reveal cmd-neon-purple-text text-sm font-bold tracking-[0.14em] sm:text-xl">
                  &gt;&gt;&gt; A PIECE JUST FOR YOU &lt;3
                </p>
              </div>
            )}

            {/* FINAL SCREEN TERMINAL MESSAGE (90%+) */}
            {showFinalMessages && (
              <section
                aria-label="Final cake message"
                className="cmd-reveal pointer-events-none absolute bottom-14 left-4 right-4 z-20 max-w-xl sm:bottom-16 sm:left-6"
              >
                <div className="space-y-1 text-[11px] leading-snug sm:text-[13px]">
                  <div className="flex items-start gap-2">
                    <span className="shrink-0 font-semibold text-green-400">[SUCCESS]</span>
                    <span className="text-zinc-100">Cake successfully sliced!</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="shrink-0 font-semibold text-green-400">[SUCCESS]</span>
                    <span className="text-zinc-100">One special piece reserved for you!</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 pt-1 text-xs sm:text-sm">
                    <span className="text-zinc-400">C:\Users\Friend&gt;</span>
                    <span className="cmd-neon-green-text font-semibold">Enjoy your cake!</span>
                    <span className="cmd-cursor cmd-cursor-purple" aria-hidden="true" />
                  </div>
                </div>
              </section>
            )}

            {/* Initial subtle scroll invitation above the bottom dock */}
            {isRevealed && scrollProgress < 0.04 && bootDone && !minimalHud && (
              <button
                type="button"
                onClick={handleToggleAutoPlay}
                className="cmd-reveal absolute bottom-14 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 border border-purple-700/60 bg-black/80 px-3.5 py-1.5 text-[11px] font-medium tracking-wider text-purple-200 transition-colors hover:border-green-400/70 hover:text-green-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-400 sm:text-xs"
              >
                <ChevronDown className="h-3.5 w-3.5 text-green-400" />
                <span className="whitespace-nowrap">Scroll to cut cake</span>
              </button>
            )}

            {/* Compact single-row CMD Bottom Control Strip (hidden while curtains closed/opening!) */}
            <div
              className={`absolute inset-x-0 bottom-0 z-30 flex h-11 items-center justify-between gap-3 border-t border-purple-900/50 bg-[#08080b] px-3 text-[11px] transition-opacity duration-500 sm:px-5 sm:text-xs ${
                isRevealed ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              {/* Interactive clickable/draggable ASCII progress scrubber */}
              <div
                ref={progressBarRef}
                role="slider"
                tabIndex={isRevealed ? 0 : -1}
                aria-label="Cake cutting progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                onPointerDown={handleBarPointerDown}
                onPointerMove={handleBarPointerMove}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') scrollToProgress(scrollProgress + 0.08, 0);
                  if (e.key === 'ArrowLeft') scrollToProgress(scrollProgress - 0.08, 0);
                  if (e.key === 'Home') scrollToProgress(0, 0);
                  if (e.key === 'End') scrollToProgress(1, 0);
                }}
                className="flex min-w-0 flex-1 cursor-ew-resize items-center gap-2 py-2 select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-purple-400"
              >
                <span className="hidden shrink-0 text-zinc-500 sm:inline">CUT</span>
                <span className="truncate font-mono tracking-tight text-purple-400">
                  [{makeAsciiBar(scrollProgress, 18)}]
                </span>
                <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-green-400">
                  {pct}%
                </span>
              </div>

              {/* Plain functional controls */}
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleAutoPlay}
                  className="inline-flex h-7 items-center gap-1.5 border border-purple-700/70 bg-black px-2.5 font-medium text-purple-200 transition-colors hover:border-green-400/70 hover:text-green-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-green-400 whitespace-nowrap"
                >
                  {isAutoPlaying ? (
                    <>
                      <Pause className="h-3 w-3" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" />
                      <span>{scrollProgress >= 0.985 ? 'Replay' : 'Auto Cut'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  title="Reset cake"
                  aria-label="Reset cake to uncut state"
                  className="inline-flex h-7 items-center gap-1 border border-zinc-800 bg-black px-2 text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-purple-400 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
