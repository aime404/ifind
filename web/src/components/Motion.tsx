import React, { useEffect, useState } from 'react';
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
 * SuccessAnimation — a pure CSS/SVG self-drawing green check with a lightweight
 * confetti burst.  Respects prefers-reduced-motion: in that case the check is
 * shown immediately without animation and confetti is omitted.
 *
 * Usage:
 *   <SuccessAnimation show={submitted} onDone={() => navigate('/reports')} />
 */
const CONFETTI_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#a855f7', '#ef4444'];
const CONFETTI_COUNT = 18;

function randomBetween(a: number, b: number) {
  return a + Math.random() * (b - a);
}

interface Particle {
  id: number;
  x: number;
  y: number;
  size: number;
  color: string;
  tx: number;
  ty: number;
  rotate: number;
  delay: number;
}

export const SuccessAnimation: React.FC<{
  show: boolean;
  onDone?: () => void;
  size?: number;
}> = ({ show, onDone, size = 72 }) => {
  const prefersReducedMotion = useReducedMotion();
  const [particles, setParticles] = useState<Particle[]>([]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!show) return;
    setVisible(true);
    if (!prefersReducedMotion) {
      setParticles(
        Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
          id: i,
          x: 50,
          y: 50,
          size: randomBetween(5, 10),
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          tx: randomBetween(-120, 120),
          ty: randomBetween(-140, -40),
          rotate: randomBetween(-360, 360),
          delay: randomBetween(0, 0.15),
        }))
      );
    }
    if (onDone) {
      const t = setTimeout(onDone, prefersReducedMotion ? 300 : 1800);
      return () => clearTimeout(t);
    }
  }, [show, prefersReducedMotion, onDone]);

  if (!visible) return null;

  // SVG path for a checkmark (stroke-dasharray trick for the draw effect)
  const checkPath = `M ${size * 0.25} ${size * 0.5} L ${size * 0.44} ${size * 0.68} L ${size * 0.75} ${size * 0.33}`;

  return (
    <div
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
      aria-label="Success"
      role="img"
    >
      {/* Confetti particles */}
      {!prefersReducedMotion &&
        particles.map((p) => (
          <motion.span
            key={p.id}
            initial={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
            animate={{
              opacity: 0,
              x: p.tx,
              y: p.ty,
              rotate: p.rotate,
              scale: 0.4,
            }}
            transition={{ duration: 0.9, ease: 'easeOut', delay: p.delay }}
            style={{
              position: 'absolute',
              width: p.size,
              height: p.size,
              borderRadius: '2px',
              backgroundColor: p.color,
              pointerEvents: 'none',
            }}
          />
        ))}

      {/* Circle + check SVG */}
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ position: 'relative', zIndex: 1 }}
      >
        {/* Background circle */}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={size / 2 - 4}
          fill="#dcfce7"
          stroke="#16a34a"
          strokeWidth={3}
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        />
        {/* Animated checkmark path */}
        <motion.path
          d={checkPath}
          stroke="#16a34a"
          strokeWidth={Math.max(3, size * 0.055)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, ease: 'easeOut', delay: prefersReducedMotion ? 0 : 0.2 }}
        />
      </svg>
    </div>
  );
};
