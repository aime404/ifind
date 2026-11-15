import React from 'react';
import { useToast } from '../context/ToastContext';
import { CheckCircle, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '1.5rem',
        right: '1.5rem',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
        maxWidth: '400px',
        width: 'calc(100% - 3rem)',
      }}
    >
      {toasts.map((toast) => {
        let icon = <Info size={18} color="var(--color-info)" />;
        let borderColor = 'var(--color-info)';

        if (toast.type === 'success') {
          icon = <CheckCircle size={18} color="var(--color-success)" />;
          borderColor = 'var(--color-success)';
        } else if (toast.type === 'error') {
          icon = <AlertCircle size={18} color="var(--color-error)" />;
          borderColor = 'var(--color-error)';
        } else if (toast.type === 'warning') {
          icon = <AlertTriangle size={18} color="var(--color-warning)" />;
          borderColor = 'var(--color-warning)';
        }

        return (
          <div
            key={toast.id}
            className="fade-in"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: '0.85rem 1rem',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-main)',
              borderRadius: 'var(--radius-md)',
              borderLeft: `4px solid ${borderColor}`,
              boxShadow: 'var(--shadow-lg)',
              fontSize: '0.875rem',
              border: '1px solid var(--border-color)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1 }}>
              {icon}
              <span>{toast.message}</span>
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              style={{
                color: 'var(--text-muted)',
                padding: '0.2rem',
                borderRadius: 'var(--radius-sm)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label="Close notification"
            >
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
