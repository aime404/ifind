import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { EmptyState } from '../../components/EmptyState';
import {
  ArrowLeft,
  Upload,
  X,
  AlertCircle,
  Save,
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
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export const EditReport: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('phone');
  const [location, setLocation] = useState('');
  const [eventDate, setEventDate] = useState('');

  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);

  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: report, isLoading, isError } = useQuery({
    queryKey: ['report', id],
    queryFn: async () => {
      if (!id) throw new Error('Missing ID');
      const res = await apiClient.GET('/api/reports/{id}', {
        params: { path: { id } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    enabled: !!id,
  });

  useEffect(() => {
    if (report) {
      setName(report.name);
      setDescription(report.description);
      setCategory(report.category);
      setLocation(report.location);
      setEventDate(report.event_date);
      setCurrentImageUrl(report.image_url);
    }
  }, [report]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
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
    setRemoveExistingPhoto(false);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
  };

  const handleRemovePhoto = () => {
    setSelectedFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setCurrentImageUrl(null);
    setRemoveExistingPhoto(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!id) return;

      // 1. Update text fields and remove_image flag if requested
      const patchRes = await apiClient.PATCH('/api/reports/{id}', {
        params: { path: { id } },
        body: {
          name: name.trim(),
          description: description.trim(),
          category: category as any,
          location: location.trim(),
          event_date: eventDate,
          remove_image: removeExistingPhoto && !selectedFile,
        },
      });

      if (patchRes.error) throw patchRes.error;

      // 2. If a new photo was selected, upload it
      if (selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);

        const imgRes = await apiClient.POST('/api/reports/{id}/image', {
          params: { path: { id } },
          body: formData as any,
        });

        if (imgRes.error) throw imgRes.error;
      }

      return patchRes.data;
    },
    onSuccess: () => {
      showToast(t('reports.updatedSuccess'), 'success');
      queryClient.invalidateQueries({ queryKey: ['report', id] });
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      navigate(`/reports/${id}`);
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

    updateMutation.mutate();
  };

  if (isLoading) {
    return (
      <div style={{ maxWidth: '680px', margin: '0 auto' }}>
        <div className="card animate-pulse" style={{ height: '400px' }} />
      </div>
    );
  }

  if (isError || !report) {
    return (
      <EmptyState
        title={t('errors.notFound')}
        description={t('errors.REPORT_NOT_FOUND')}
        action={
          <button className="btn btn-secondary" onClick={() => navigate('/reports')}>
            {t('common.goHome')}
          </button>
        }
      />
    );
  }

  const activeImage = previewUrl || (!removeExistingPhoto ? currentImageUrl : null);

  return (
    <div className="container fade-in" style={{ paddingTop: '2rem', maxWidth: '700px' }}>
      <div style={{ marginBottom: '1.25rem' }}>
        <button
          onClick={() => navigate(-1)}
          className="btn btn-secondary"
          style={{ fontSize: '0.85rem' }}
        >
          <ArrowLeft size={16} />
          {t('common.back')}
        </button>
      </div>

      <div style={{ marginBottom: '1.75rem', textAlign: 'center' }}>
        <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '-0.02em', marginBottom: '0.35rem' }}>
          {t('reports.editTitle')}
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
          {t('reports.editSubtitle')}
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
          {/* Item Name */}
          <div className="form-group">
            <label className="form-label" htmlFor="edit-name">
              {t('reports.itemName')} *
            </label>
            <input
              id="edit-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={updateMutation.isPending}
            />
          </div>

          {/* Category Select */}
          <div className="form-group">
            <label className="form-label" htmlFor="edit-category">
              {t('reports.category')} *
            </label>
            <select
              id="edit-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={updateMutation.isPending}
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
            <label className="form-label" htmlFor="edit-desc">
              {t('reports.description')} *
            </label>
            <textarea
              id="edit-desc"
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={updateMutation.isPending}
            />
          </div>

          {/* Location */}
          <div className="form-group">
            <label className="form-label" htmlFor="edit-location">
              {t('reports.location')} *
            </label>
            <input
              id="edit-location"
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              disabled={updateMutation.isPending}
            />
          </div>

          {/* Date Occurred */}
          <div className="form-group">
            <label className="form-label" htmlFor="edit-date">
              {t('reports.dateOccurred')} *
            </label>
            <input
              id="edit-date"
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              disabled={updateMutation.isPending}
            />
          </div>

          {/* Photo Management */}
          <div className="form-group" style={{ marginTop: '1.25rem' }}>
            <label className="form-label">{t('reports.photo')}</label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              style={{ display: 'none' }}
              disabled={updateMutation.isPending}
            />

            {activeImage ? (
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
                  src={activeImage}
                  alt="Report"
                  style={{ width: '100%', maxHeight: '260px', objectFit: 'contain' }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: '0.75rem',
                    right: '0.75rem',
                    display: 'flex',
                    gap: '0.5rem',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem', padding: '0.35rem 0.65rem' }}
                  >
                    {t('reports.changePhoto')}
                  </button>
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="btn btn-danger"
                    style={{ fontSize: '0.8rem', padding: '0.35rem 0.65rem' }}
                  >
                    <X size={15} />
                    {t('reports.removePhoto')}
                  </button>
                </div>
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: '2px dashed var(--border-color)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.75rem 1.5rem',
                  textAlign: 'center',
                  cursor: 'pointer',
                  backgroundColor: 'var(--bg-subtle)',
                }}
              >
                <Upload size={28} style={{ color: 'var(--primary)', margin: '0 auto 0.5rem', display: 'block' }} />
                <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Click to upload a photo</span>
              </div>
            )}

            {fileError && <div className="form-error">{fileError}</div>}
          </div>

          {/* Submit Button */}
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigate(-1)}
              disabled={updateMutation.isPending}
              style={{ flex: 1 }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={updateMutation.isPending}
              style={{ flex: 2 }}
            >
              <Save size={16} />
              {updateMutation.isPending ? t('reports.submitting') : t('reports.updateReport')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
