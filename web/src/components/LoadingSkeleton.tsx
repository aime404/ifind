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
      className={`animate-pulse ${className}`}
      style={{
        width,
        height,
        borderRadius,
        backgroundColor: 'var(--bg-subtle)',
        ...style,
      }}
    />
  );
};

export const CardSkeleton: React.FC = () => {
  return (
    <div className="card animate-pulse" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div
        style={{
          width: '100%',
          height: '180px',
          backgroundColor: 'var(--bg-subtle)',
          borderRadius: 'var(--radius-md)',
        }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ width: '60px', height: '20px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)' }} />
        <div style={{ width: '80px', height: '20px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)' }} />
      </div>
      <div style={{ width: '75%', height: '24px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)' }} />
      <div style={{ width: '90%', height: '16px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)' }} />
      <div style={{ width: '50%', height: '16px', backgroundColor: 'var(--bg-subtle)', borderRadius: 'var(--radius-sm)' }} />
    </div>
  );
};

export const CardGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
        gap: '1.5rem',
      }}
    >
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
};
