import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { PageTransition, SuccessAnimation } from '../../components/Motion';
import { Upload, X, AlertCircle, Search, CheckCircle2 } from 'lucide-react';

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
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export const CreateReport: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<'lost' | 'found'>('lost');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('phone');
  const [location, setLocation] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().split('T')[0]);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSuccessState, setIsSuccessState] = useState(false);

  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const applyFile = (file: File | undefined) => {
    setFileError(null);
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setFileError(t('errors.INVALID_IMAGE_TYPE'));
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFileError(t('errors.IMAGE_TOO_LARGE'));
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    applyFile(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    applyFile(e.dataTransfer.files?.[0]);
  };

  const removePhoto = () => {
    setSelectedFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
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
      if (selectedFile) formData.append('file', selectedFile);

      const res = await apiClient.POST('/api/reports', { body: formData as any });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: (data) => {
      setIsSuccessState(true);
      showToast(t('reports.createdSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      queryClient.invalidateQueries({ queryKey: ['public-stats'] });
      setTimeout(() => {
        navigate(data?.id ? `/reports/${data.id}` : '/reports');
      }, 1500);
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

  if (isSuccessState) {
    return (
      <div className="container" style={{ paddingTop: '4rem', maxWidth: '520px', textAlign: 'center' }}>
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="card"
          style={{ padding: '3.5rem 2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.25rem' }}
        >
          <SuccessAnimation show={true} size={80} />
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-main)' }}>
            {t('reports.createdSuccess')}
          </h2>
        </motion.div>
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="container" style={{ paddingTop: '2.25rem', maxWidth: '720px' }}>
        <div style={{ marginBottom: '1.75rem', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.9rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.025em', marginBottom: '0.35rem' }}>
            {t('reports.createTitle')}
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>{t('reports.createSubtitle')}</p>
        </div>

        <div className="card" style={{ padding: '2rem', borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-md)' }}>
          {formError && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                padding: '0.8rem 1rem',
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
            {/* Section 1: Report Type Toggle Cards */}
            <div className="form-group" style={{ marginBottom: '1.75rem' }}>
              <label className="form-label">{t('reports.itemType')}</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginTop: '0.35rem' }}>
                <button
                  type="button"
                  onClick={() => setType('lost')}
                  style={{
                    padding: '1rem',
                    borderRadius: 'var(--radius-lg)',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    border: `2px solid ${type === 'lost' ? 'var(--color-error)' : 'var(--border-color)'}`,
                    backgroundColor: type === 'lost' ? 'var(--status-lost-bg)' : 'var(--bg-subtle)',
                    color: type === 'lost' ? 'var(--status-lost-text)' : 'var(--text-main)',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  <Search size={20} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('reports.lost')}</div>
                    <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>
                      {t('reports.lostToggleHint', 'I lost an item on campus')}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setType('found')}
                  style={{
                    padding: '1rem',
                    borderRadius: 'var(--radius-lg)',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    border: `2px solid ${type === 'found' ? 'var(--color-success)' : 'var(--border-color)'}`,
                    backgroundColor: type === 'found' ? 'var(--status-found-bg)' : 'var(--bg-subtle)',
                    color: type === 'found' ? 'var(--status-found-text)' : 'var(--text-main)',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  <CheckCircle2 size={20} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('reports.found')}</div>
                    <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>
                      {t('reports.foundToggleHint', 'I found an unattended item')}
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Section 2: Details */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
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
            </div>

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

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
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
            </div>

            {/* Section 3: Drag-and-Drop Photo Upload */}
            <div className="form-group" style={{ marginTop: '0.5rem' }}>
              <label className="form-label">{t('reports.photo')}</label>
              <span className="form-hint" style={{ marginBottom: '0.5rem', display: 'block' }}>
                {t('reports.photoHint')}
              </span>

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
                    maxHeight: '280px',
                    borderRadius: 'var(--radius-lg)',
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
                    style={{ width: '100%', maxHeight: '280px', objectFit: 'contain' }}
                  />
                  <button
                    type="button"
                    onClick={removePhoto}
                    className="btn btn-danger btn-pill"
                    style={{ position: 'absolute', top: '0.75rem', right: '0.75rem', padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
                    title={t('reports.removePhoto')}
                  >
                    <X size={16} />
                    {t('reports.removePhoto')}
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  style={{
                    border: `2px dashed ${isDragging ? 'var(--primary)' : 'var(--border-color)'}`,
                    borderRadius: 'var(--radius-lg)',
                    padding: '2.25rem 1.5rem',
                    textAlign: 'center',
                    cursor: 'pointer',
                    backgroundColor: isDragging ? 'var(--primary-light)' : 'var(--bg-subtle)',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  <Upload size={32} style={{ color: 'var(--primary)', margin: '0 auto 0.75rem', display: 'block' }} />
                  <div style={{ fontWeight: 600, fontSize: '0.925rem', color: 'var(--text-main)', marginBottom: '0.25rem' }}>
                    {t('reports.dropPhotoPrompt', 'Drag and drop a photo here, or click to select')}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {t('reports.photoHint')}
                  </div>
                </div>
              )}

              {fileError && <div className="form-error">{fileError}</div>}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-pill"
              style={{ width: '100%', marginTop: '1.25rem', padding: '0.85rem', fontSize: '0.95rem' }}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? t('reports.submitting') : t('reports.submitReport')}
            </button>
          </form>
        </div>
      </div>
    </PageTransition>
  );
};
