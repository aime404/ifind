import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useToast } from '../context/ToastContext';
import { CheckCircle, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToast();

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
        maxWidth: '420px',
        width: 'calc(100% - 3rem)',
        pointerEvents: 'none',
      }}
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          let icon = toast.icon || <Info size={18} color="var(--color-info)" />;
          let borderColor = 'var(--color-info)';

          if (!toast.icon) {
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
          } else {
            borderColor = 'var(--primary)';
          }

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              style={{
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                padding: '0.85rem 1rem',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-main)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-color)',
                borderLeft: `4px solid ${borderColor}`,
                boxShadow: 'var(--shadow-lg)',
                fontSize: '0.875rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', flex: 1, minWidth: 0 }}>
                <div style={{ marginTop: toast.title ? '0.15rem' : '0', flexShrink: 0 }}>
                  {icon}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {toast.title && (
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.875rem',
                        color: 'var(--text-main)',
                        marginBottom: '0.2rem',
                        lineHeight: 1.25,
                      }}
                    >
                      {toast.title}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '0.825rem',
                      color: toast.title ? 'var(--text-muted)' : 'var(--text-main)',
                      lineHeight: 1.35,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                    }}
                  >
                    {toast.message}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                {toast.action && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.action?.onClick();
                      removeToast(toast.id);
                    }}
                    className="btn btn-primary btn-pill"
                    style={{
                      padding: '0.28rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                    }}
                  >
                    {toast.action.label}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeToast(toast.id)}
                  style={{
                    color: 'var(--text-muted)',
                    padding: '0.2rem',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                  aria-label="Close notification"
                >
                  <X size={16} />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
