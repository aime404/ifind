import React from 'react';

export interface LoadingSkeletonProps {
  width?: string;
  height?: string;
  borderRadius?: string;
  style?: React.CSSProperties;
  className?: string;
}

export const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({
  width = '100%',
  height = '20px',
  borderRadius = 'var(--radius-sm)',
  style,
  className = '',
}) => {
  return (
    <div
      className={`skeleton-shimmer ${className}`}
      style={{
        width,
        height,
        borderRadius,
        ...style,
      }}
    />
  );
};

export const CardSkeleton: React.FC = () => {
  return (
    <div
      className="report-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        pointerEvents: 'none',
      }}
    >
      <div className="skeleton-shimmer" style={{ width: '100%', aspectRatio: '4 / 3' }} />
      <div style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <div className="skeleton-shimmer" style={{ width: '42%', height: '14px', borderRadius: 'var(--radius-sm)' }} />
        <div className="skeleton-shimmer" style={{ width: '82%', height: '20px', borderRadius: 'var(--radius-sm)' }} />
        <div className="skeleton-shimmer" style={{ width: '68%', height: '14px', borderRadius: 'var(--radius-sm)' }} />
      </div>
    </div>
  );
};

export const CardGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => {
  return (
    <div className="browse-grid">
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
};
