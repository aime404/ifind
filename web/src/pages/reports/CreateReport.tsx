import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';

const CATEGORIES = [
  'phone',
  'electronics',
  'bag',
  'documents_id',
  'keys',
  'clothing',
  'books',
  'wallet',
  'other',
] as const;

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const CreateReport: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [type, setType] = useState<'lost' | 'found'>('lost');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('phone');
  const [location, setLocation] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Photo state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Validation state
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate type
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setFileError(t('errors.INVALID_IMAGE_TYPE'));
      return;
    }

    // Validate size
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFileError(t('errors.IMAGE_TOO_LARGE'));
      return;
    }

    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
  };

  const removePhoto = () => {
    setSelectedFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('type', type);
      formData.append('name', name.trim());
      formData.append('description', description.trim());
      formData.append('category', category);
      formData.append('location', location.trim());
      formData.append('event_date', eventDate);

      if (selectedFile) {
        formData.append('file', selectedFile);
      }

      // Pass formData directly to openapi-fetch
      const res = await apiClient.POST('/api/reports', {
        body: formData as any,
      });

      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: (data) => {
      showToast(t('reports.createdSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      if (data?.id) {
        navigate(`/reports/${data.id}`);
      } else {
        navigate('/reports');
      }
    },
    onError: (err) => {
      const msg = extractErrorMessage(err, 'errors.generic');
      setFormError(msg);
      showToast(msg, 'error');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim() || !description.trim() || !location.trim() || !eventDate) {
      setFormError(t('errors.VALIDATION_ERROR'));
      return;
    }

    if (fileError) {
      setFormError(fileError);
      return;
    }

    createMutation.mutate();
  };

  return (
    <div className="fade-in" style={{ maxWidth: '680px', margin: '0 auto' }}>
      <div style={{ marginBottom: '1.75rem', textAlign: 'center' }}>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.02em', marginBottom: '0.35rem' }}>
          {t('reports.createTitle')}
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
          {t('reports.createSubtitle')}
        </p>
      </div>

      <div className="card" style={{ padding: '2rem 1.75rem', boxShadow: 'var(--shadow-md)' }}>
        {formError && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.75rem 1rem',
              backgroundColor: 'var(--status-lost-bg)',
              color: 'var(--status-lost-text)',
              border: '1px solid var(--status-lost-border)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem',
              marginBottom: '1.5rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Lost vs Found Toggle */}
          <div className="form-group" style={{ marginBottom: '1.5rem' }}>
            <label className="form-label">{t('reports.itemType')}</label>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.75rem',
                marginTop: '0.25rem',
              }}
            >
              <button
                type="button"
                onClick={() => setType('lost')}
                style={{
                  padding: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  border: `2px solid ${type === 'lost' ? 'var(--color-error)' : 'var(--border-color)'}`,
                  backgroundColor: type === 'lost' ? 'var(--status-lost-bg)' : 'var(--bg-card)',
                  color: type === 'lost' ? 'var(--status-lost-text)' : 'var(--text-main)',
                  transition: 'all var(--transition-fast)',
                }}
              >
                🔴 {t('reports.lost')}
              </button>

              <button
                type="button"
                onClick={() => setType('found')}
                style={{
                  padding: '0.85rem',
                  borderRadius: 'var(--radius-md)',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  border: `2px solid ${type === 'found' ? 'var(--color-success)' : 'var(--border-color)'}`,
                  backgroundColor: type === 'found' ? 'var(--status-found-bg)' : 'var(--bg-card)',
                  color: type === 'found' ? 'var(--status-found-text)' : 'var(--text-main)',
                  transition: 'all var(--transition-fast)',
                }}
              >
                🟢 {t('reports.found')}
              </button>
            </div>
          </div>

          {/* Item Name */}
          <div className="form-group">
            <label className="form-label" htmlFor="report-name">
              {t('reports.itemName')} *
            </label>
            <input
              id="report-name"
              type="text"
              required
              placeholder={t('reports.itemNamePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={createMutation.isPending}
            />
          </div>

          {/* Category Select */}
          <div className="form-group">
            <label className="form-label" htmlFor="report-category">
              {t('reports.category')} *
            </label>
            <select
              id="report-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={createMutation.isPending}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t(`categories.${cat}`)}
                </option>
              ))}
            </select>
          </div>

          {/* Description */}
          <div className="form-group">
            <label className="form-label" htmlFor="report-desc">
              {t('reports.description')} *
            </label>
            <textarea
              id="report-desc"
              rows={4}
              required
              placeholder={t('reports.descriptionPlaceholder')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={createMutation.isPending}
            />
          </div>

          {/* Location */}
          <div className="form-group">
            <label className="form-label" htmlFor="report-location">
              {t('reports.location')} *
            </label>
            <input
              id="report-location"
              type="text"
              required
              placeholder={t('reports.locationPlaceholder')}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              disabled={createMutation.isPending}
            />
          </div>

          {/* Date Occurred */}
          <div className="form-group">
            <label className="form-label" htmlFor="report-date">
              {t('reports.dateOccurred')} *
            </label>
            <input
              id="report-date"
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              disabled={createMutation.isPending}
            />
          </div>

          {/* Photo Upload with Preview */}
          <div className="form-group" style={{ marginTop: '1.25rem' }}>
            <label className="form-label">{t('reports.photo')}</label>
            <span className="form-hint" style={{ marginBottom: '0.5rem', display: 'block' }}>
              {t('reports.photoHint')}
            </span>

            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              style={{ display: 'none' }}
              disabled={createMutation.isPending}
            />

            {previewUrl ? (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  maxHeight: '260px',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={previewUrl}
                  alt="Preview"
                  style={{
                    width: '100%',
                    maxHeight: '260px',
                    objectFit: 'contain',
                  }}
                />
                <button
                  type="button"
                  onClick={removePhoto}
                  className="btn btn-danger"
                  style={{
                    position: 'absolute',
                    top: '0.75rem',
                    right: '0.75rem',
                    padding: '0.4rem 0.65rem',
                    fontSize: '0.8rem',
                  }}
                  title={t('reports.removePhoto')}
                >
                  <X size={16} />
                  {t('reports.removePhoto')}
                </button>
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: '2px dashed var(--border-color)',
                  borderRadius: 'var(--radius-md)',
                  padding: '2rem 1.5rem',
                  textAlign: 'center',
                  cursor: 'pointer',
                  backgroundColor: 'var(--bg-subtle)',
                  transition: 'border-color var(--transition-fast)',
                }}
              >
                <Upload
                  size={32}
                  style={{ color: 'var(--primary)', margin: '0 auto 0.75rem', display: 'block' }}
                />
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)', marginBottom: '0.25rem' }}>
                  Click to select a photo
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  JPEG, PNG, or WebP up to 5 MB
                </div>
              </div>
            )}

            {fileError && <div className="form-error">{fileError}</div>}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '1.5rem', padding: '0.85rem', fontSize: '0.95rem' }}
            disabled={createMutation.isPending}
          >
            {createMutation.isPending ? t('reports.submitting') : t('reports.submitReport')}
          </button>
        </form>
      </div>
    </div>
  );
};
