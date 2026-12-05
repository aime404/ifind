import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export const PageTransition: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const StaggerGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}> = ({ children, className, style }) => {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.04,
          },
        },
      }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
};

export const StaggerItem: React.FC<{
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}> = ({ children, className, style }) => {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 10 },
        visible: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] } },
      }}
      className={className}
      style={style}
    >
      {children}
    </motion.div>
  );
};

export const CountUp: React.FC<{ value: number; durationMs?: number; suffix?: string }> = ({
  value,
  durationMs = 450,
  suffix = '',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (prefersReducedMotion || value === 0) {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, prefersReducedMotion]);

  return (
    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
      {display}
      {suffix}
    </span>
  );
};

/**
 * SuccessAnimation — pure CSS/SVG green check with optional one-shot draw + light
 * confetti burst. Respects prefers-reduced-motion: in that case (or when
 * `animate={false}` for already-confirmed/already-resolved views), only a static
 * green check is rendered with no confetti or draw animation.
 */
const CONFETTI_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#a855f7', '#ef4444'];
const CONFETTI_COUNT = 16;

interface Particle {
  id: number;
  size: number;
  color: string;
  tx: number;
  ty: number;
  rotate: number;
  delay: number;
}

const CONFETTI_PARTICLES: Particle[] = Array.from({ length: CONFETTI_COUNT }, (_, i) => {
  const angle = (i / CONFETTI_COUNT) * Math.PI * 2;
  const dist = 46 + (i % 3) * 20;
  return {
    id: i,
    size: 5 + (i % 4),
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist - 18),
    rotate: ((i % 2 === 0 ? 1 : -1) * (120 + i * 25)),
    delay: (i % 4) * 0.04,
  };
});

export const SuccessAnimation: React.FC<{
  show: boolean;
  animate?: boolean;
  onDone?: () => void;
  size?: number;
}> = ({ show, animate = true, onDone, size = 72 }) => {
  const prefersReducedMotion = useReducedMotion();
  const shouldAnimate = show && animate && !prefersReducedMotion;
  const [burstActive, setBurstActive] = useState(shouldAnimate);
  const [animFinished, setAnimFinished] = useState(!shouldAnimate);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!show) {
      setBurstActive(false);
      setAnimFinished(false);
      return;
    }

    if (!shouldAnimate) {
      setBurstActive(false);
      setAnimFinished(true);
      return;
    }

    setBurstActive(true);
    setAnimFinished(false);

    const finishTimer = setTimeout(() => {
      setBurstActive(false);
      setAnimFinished(true);
      if (onDoneRef.current) {
        onDoneRef.current();
      }
    }, 1500);

    return () => clearTimeout(finishTimer);
  }, [show, shouldAnimate]);

  if (!show) return null;

  const checkPath = `M ${size * 0.25} ${size * 0.5} L ${size * 0.44} ${size * 0.68} L ${size * 0.75} ${size * 0.33}`;
  const isAnimatedClass = shouldAnimate && !animFinished ? ' is-animated' : '';

  return (
    <div
      data-testid="success-check"
      data-animated={shouldAnimate && !animFinished ? 'true' : 'false'}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        flexShrink: 0,
      }}
      aria-label="Success"
      role="img"
    >
      {burstActive && (
        <div className="success-confetti-layer" data-testid="success-confetti" aria-hidden="true">
          {CONFETTI_PARTICLES.map((p) => (
            <span
              key={p.id}
              className="success-confetti-piece"
              style={
                {
                  width: p.size,
                  height: p.size,
                  backgroundColor: p.color,
                  '--tx': `${p.tx}px`,
                  '--ty': `${p.ty}px`,
                  '--rot': `${p.rotate}deg`,
                  '--delay': `${p.delay}s`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      <svg
        className="success-check-svg"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ position: 'relative', zIndex: 1 }}
      >
        <circle
          className={`success-check-circle${isAnimatedClass}`}
          cx={size / 2}
          cy={size / 2}
          r={size / 2 - 4}
          fill="#dcfce7"
          stroke="#16a34a"
          strokeWidth={3}
        />
        <path
          className={`success-check-path${isAnimatedClass}`}
          d={checkPath}
          pathLength={100}
          stroke="#16a34a"
          strokeWidth={Math.max(3, size * 0.055)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
    </div>
  );
};
