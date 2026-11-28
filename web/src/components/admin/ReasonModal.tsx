import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '../Modal';

interface ReasonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
  title: string;
  description?: string;
  confirmLabel?: string;
  confirmVariant?: 'primary' | 'danger';
  reasonRequired?: boolean;
  showReasonField?: boolean;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  children?: React.ReactNode;
}

export const ReasonModal: React.FC<ReasonModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  confirmVariant = 'primary',
  reasonRequired = true,
  showReasonField = true,
  isSubmitting = false,
  errorMessage,
  children,
}) => {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setValidationError(null);
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (showReasonField && reasonRequired && !reason.trim()) {
      setValidationError(t('admin.reasonRequiredError', 'A reason is required for this action.'));
      return;
    }
    setValidationError(null);
    await onConfirm(reason.trim());
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <form onSubmit={handleSubmit}>
        {description && (
          <p style={{ marginBottom: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            {description}
          </p>
        )}

        {children}

        {showReasonField && (
          <div className="form-group">
            <label htmlFor="admin-action-reason" className="form-label">
              {reasonRequired
                ? t('admin.reasonLabelRequired', 'Reason (required)')
                : t('admin.reasonLabelOptional', 'Reason (optional)')}
            </label>
            <textarea
              id="admin-action-reason"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError && e.target.value.trim()) {
                  setValidationError(null);
                }
              }}
              placeholder={t('admin.reasonPlaceholder', 'Explain why this administrative action is being taken...')}
              aria-required={reasonRequired}
            />
            {validationError && (
              <p className="form-error" role="alert">
                {validationError}
              </p>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            style={{
              padding: '0.65rem 0.85rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--status-lost-bg)',
              color: 'var(--status-lost-text)',
              fontSize: '0.85rem',
              marginBottom: '1rem',
            }}
          >
            {errorMessage}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="submit"
            className={`btn ${confirmVariant === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            disabled={isSubmitting}
          >
            {isSubmitting
              ? t('common.saving', 'Processing...')
              : confirmLabel || t('common.confirm', 'Confirm')}
          </button>
        </div>
      </form>
    </Modal>
  );
};
