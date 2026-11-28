import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Eye,
  UserCheck,
  UserX,
  Shield,
  ShieldOff,
  X,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { apiClient, extractErrorMessage } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Badge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import { ReasonModal } from '../../components/admin/ReasonModal';

type UserAction =
  | { type: 'deactivate'; userId: string; email: string }
  | { type: 'reactivate'; userId: string; email: string }
  | { type: 'role'; userId: string; email: string; newRole: 'admin' | 'user' };

export const AdminUsers: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [page, setPage] = useState(1);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<UserAction | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'users', q, roleFilter, activeFilter, page],
    queryFn: async () => {
      const query: Record<string, any> = { page, limit: 15 };
      if (q.trim()) query.q = q.trim();
      if (roleFilter) query.role = roleFilter;
      if (activeFilter === 'true') query.is_active = true;
      if (activeFilter === 'false') query.is_active = false;

      const res = await apiClient.GET('/api/admin/users', { params: { query } });
      if (res.error) throw res.error;
      return res.data;
    },
  });

  const { data: userDetail, isLoading: isLoadingDetail } = useQuery({
    queryKey: ['admin', 'user', selectedUserId],
    queryFn: async () => {
      if (!selectedUserId) return null;
      const res = await apiClient.GET('/api/admin/users/{user_id}', {
        params: { path: { user_id: selectedUserId } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    enabled: !!selectedUserId,
  });

  const deactivateMutation = useMutation({
    mutationFn: async ({ userId, reason }: { userId: string; reason?: string }) => {
      const res = await apiClient.PATCH('/api/admin/users/{user_id}/deactivate', {
        params: { path: { user_id: userId } },
        body: { reason: reason || null },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('admin.userDeactivated', 'User deactivated and sessions invalidated.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'user', selectedUserId] });
      setPendingAction(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await apiClient.PATCH('/api/admin/users/{user_id}/reactivate', {
        params: { path: { user_id: userId } },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('admin.userReactivated', 'User account reactivated.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'user', selectedUserId] });
      setPendingAction(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  const roleMutation = useMutation({
    mutationFn: async ({ userId, role, reason }: { userId: string; role: string; reason?: string }) => {
      const res = await apiClient.PATCH('/api/admin/users/{user_id}/role', {
        params: { path: { user_id: userId } },
        body: { role, reason: reason || null },
      });
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: () => {
      toast.show(t('admin.userRoleUpdated', 'User role updated.'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'user', selectedUserId] });
      setPendingAction(null);
      setModalError(null);
    },
    onError: (err) => {
      const msg = extractErrorMessage(err);
      setModalError(msg);
      toast.show(msg, 'error');
    },
  });

  const handleConfirmAction = async (reason: string) => {
    if (!pendingAction) return;
    try {
      if (pendingAction.type === 'deactivate') {
        await deactivateMutation.mutateAsync({ userId: pendingAction.userId, reason });
      } else if (pendingAction.type === 'reactivate') {
        await reactivateMutation.mutateAsync(pendingAction.userId);
      } else if (pendingAction.type === 'role') {
        await roleMutation.mutateAsync({
          userId: pendingAction.userId,
          role: pendingAction.newRole,
          reason,
        });
      }
    } catch {
      // Error state and toast handled by mutation onError
    }
  };

  const resetFilters = () => {
    setQ('');
    setRoleFilter('');
    setActiveFilter('');
    setPage(1);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="card">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '0.75rem',
            alignItems: 'end',
          }}
        >
          <div style={{ gridColumn: 'span 2' }}>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.searchUsersLabel', 'Search')}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder={t('admin.searchUsersPlaceholder', 'Search by name or email...')}
                style={{ paddingLeft: '2.3rem' }}
              />
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: '0.8rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                }}
              />
            </div>
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.role', 'Role')}
            </label>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('admin.allRoles', 'All Roles')}</option>
              <option value="user">{t('admin.roleUser', 'User')}</option>
              <option value="admin">{t('admin.roleAdmin', 'Admin')}</option>
            </select>
          </div>

          <div>
            <label className="form-hint" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              {t('admin.accountState', 'Status')}
            </label>
            <select
              value={activeFilter}
              onChange={(e) => {
                setActiveFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('admin.allAccountStates', 'All Accounts')}</option>
              <option value="true">{t('admin.activeOnly', 'Active')}</option>
              <option value="false">{t('admin.inactiveOnly', 'Inactive')}</option>
            </select>
          </div>

          <div>
            <button type="button" className="btn btn-secondary" onClick={resetFilters} style={{ width: '100%' }}>
              <RotateCcw size={15} />
              {t('reports.clearFilters', 'Reset Filters')}
            </button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <LoadingSkeleton height="300px" borderRadius="var(--radius-lg)" />
      ) : isError ? (
        <EmptyState
          title={t('common.errorOccurred', 'Error')}
          description={extractErrorMessage(error)}
          action={
            <button className="btn btn-secondary" onClick={() => refetch()}>
              {t('common.refresh', 'Retry')}
            </button>
          }
        />
      ) : !data?.items || data.items.length === 0 ? (
        <EmptyState
          title={t('admin.noUsersFound', 'No users found')}
          description={t('admin.adjustFiltersDesc', 'Try adjusting your filters.')}
        />
      ) : (
        <>
          <div className="table-container">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>{t('auth.fullName', 'Full Name')}</th>
                  <th>{t('auth.email', 'Email')}</th>
                  <th>{t('admin.role', 'Role')}</th>
                  <th>{t('reports.status', 'Status')}</th>
                  <th>{t('admin.joined', 'Joined')}</th>
                  <th>{t('admin.actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>{u.full_name}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{u.email}</td>
                    <td>
                      <Badge variant={u.role === 'admin' ? 'info' : undefined}>
                        {u.role === 'admin' ? t('admin.roleAdmin', 'Admin') : t('admin.roleUser', 'User')}
                      </Badge>
                    </td>
                    <td>
                      <Badge variant={u.is_active ? 'success' : 'error'}>
                        {u.is_active ? t('admin.activeOnly', 'Active') : t('admin.inactiveOnly', 'Inactive')}
                      </Badge>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{new Date(u.created_at).toLocaleDateString()}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.775rem' }}
                        onClick={() => setSelectedUserId(u.id)}
                      >
                        <Eye size={14} />
                        {t('admin.inspect', 'Inspect')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.total_pages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '1rem' }}>
              <button
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
                {t('pagination.prev')}
              </button>
              <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                {t('pagination.page', { current: data.page, total: data.total_pages })}
              </span>
              <button
                className="btn btn-secondary"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
              >
                {t('pagination.next')}
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}

      {/* User Detail Drawer */}
      {selectedUserId && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            zIndex: 900,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
          onClick={() => setSelectedUserId(null)}
        >
          <div
            className="fade-in"
            style={{
              width: '100%',
              maxWidth: '520px',
              height: '100%',
              backgroundColor: 'var(--bg-card)',
              borderLeft: '1px solid var(--border-color)',
              padding: '1.5rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
            onClick={(e) => e.stopPropagation()}
            data-testid="admin-user-drawer"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)' }}>
                {t('admin.userDetailTitle', 'User Account & Activity')}
              </h2>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.4rem' }}
                onClick={() => setSelectedUserId(null)}
                aria-label="Close drawer"
              >
                <X size={18} />
              </button>
            </div>

            {isLoadingDetail || !userDetail ? (
              <LoadingSkeleton height="280px" />
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  {userDetail.avatar_url ? (
                    <img
                      src={userDetail.avatar_url}
                      alt={userDetail.full_name}
                      style={{ width: '56px', height: '56px', borderRadius: '50%', objectFit: 'cover' }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--primary-light)',
                        color: 'var(--primary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '1.2rem',
                      }}
                    >
                      {userDetail.full_name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      {userDetail.full_name}
                    </h3>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{userDetail.email}</div>
                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.35rem' }}>
                      <Badge variant={userDetail.role === 'admin' ? 'info' : undefined}>{userDetail.role}</Badge>
                      <Badge variant={userDetail.is_active ? 'success' : 'error'}>
                        {userDetail.is_active ? t('admin.activeOnly', 'Active') : t('admin.inactiveOnly', 'Inactive')}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    padding: '1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-subtle)',
                    fontSize: '0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                  <div>
                    <strong>{t('profile.phone', 'Phone')}:</strong> {userDetail.phone || '-'}
                  </div>
                  <div>
                    <strong>{t('profile.bio', 'Bio')}:</strong> {userDetail.bio || '-'}
                  </div>
                  <div>
                    <strong>{t('profile.preferredLanguage', 'Language')}:</strong> {userDetail.preferred_language}
                  </div>
                  <div>
                    <strong>{t('admin.joined', 'Joined')}:</strong> {new Date(userDetail.created_at).toLocaleString()}
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
                  {userDetail.is_active ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() => {
                        setModalError(null);
                        setPendingAction({ type: 'deactivate', userId: userDetail.id, email: userDetail.email });
                      }}
                    >
                      <UserX size={15} />
                      {t('admin.deactivateUser', 'Deactivate')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() => {
                        setModalError(null);
                        setPendingAction({ type: 'reactivate', userId: userDetail.id, email: userDetail.email });
                      }}
                    >
                      <UserCheck size={15} />
                      {t('admin.reactivateUser', 'Reactivate')}
                    </button>
                  )}

                  {userDetail.role === 'user' ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() => {
                        setModalError(null);
                        setPendingAction({
                          type: 'role',
                          userId: userDetail.id,
                          email: userDetail.email,
                          newRole: 'admin',
                        });
                      }}
                    >
                      <Shield size={15} />
                      {t('admin.promoteAdmin', 'Promote to Admin')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.825rem' }}
                      onClick={() => {
                        setModalError(null);
                        setPendingAction({
                          type: 'role',
                          userId: userDetail.id,
                          email: userDetail.email,
                          newRole: 'user',
                        });
                      }}
                    >
                      <ShieldOff size={15} />
                      {t('admin.demoteUser', 'Demote to User')}
                    </button>
                  )}
                </div>

                {/* Recent Activity (never passwords or codes) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                  <div>
                    <h4 style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: '0.45rem' }}>
                      {t('admin.recentReports', 'Recent Reports')} ({userDetail.recent_reports?.length || 0})
                    </h4>
                    {!userDetail.recent_reports?.length ? (
                      <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>—</p>
                    ) : (
                      <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.825rem' }}>
                        {userDetail.recent_reports.map((r) => (
                          <li key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <span>{r.name}</span>
                            <Badge status={r.status} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h4 style={{ fontSize: '0.9rem', fontWeight: 700, marginBottom: '0.45rem' }}>
                      {t('admin.recentAuditActions', 'Recent Audit Actions')} ({userDetail.recent_audit_actions?.length || 0})
                    </h4>
                    {!userDetail.recent_audit_actions?.length ? (
                      <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>—</p>
                    ) : (
                      <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {userDetail.recent_audit_actions.map((a) => (
                          <li key={a.id}>
                            <code>{a.action}</code> · {new Date(a.created_at).toLocaleString()}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ReasonModal
        isOpen={!!pendingAction}
        onClose={() => {
          setPendingAction(null);
          setModalError(null);
        }}
        onConfirm={handleConfirmAction}
        title={
          pendingAction?.type === 'deactivate'
            ? t('admin.deactivateUserTitle', 'Deactivate Account')
            : pendingAction?.type === 'reactivate'
            ? t('admin.reactivateUserTitle', 'Reactivate Account')
            : pendingAction?.newRole === 'admin'
            ? t('admin.promoteAdmin', 'Promote to Admin')
            : t('admin.demoteUser', 'Demote to User')
        }
        description={pendingAction?.email}
        confirmVariant={pendingAction?.type === 'deactivate' ? 'danger' : 'primary'}
        showReasonField={pendingAction?.type !== 'reactivate'}
        reasonRequired={false}
        isSubmitting={deactivateMutation.isPending || reactivateMutation.isPending || roleMutation.isPending}
        errorMessage={modalError}
      />
    </div>
  );
};
