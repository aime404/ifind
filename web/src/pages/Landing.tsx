import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  Sparkles,
  MessageSquare,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Camera,
  MapPin,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { CountUp, PageTransition, StaggerGrid, StaggerItem } from '../components/Motion';

export const Landing: React.FC = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();

  // Only call authenticated /api/stats/public when user has a token to prevent 401 redirect
  const { data: stats } = useQuery({
    queryKey: ['public-stats'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/stats/public');
      if (!res.data) return null;
      return res.data;
    },
    enabled: isAuthenticated,
    staleTime: 1000 * 60,
  });

  const steps = [
    {
      num: '01',
      icon: Camera,
      title: t('landing.step1Title', 'Post a Lost or Found Item'),
      desc: t(
        'landing.step1Desc',
        'Add the category, campus location, date, and an optional photo in under a minute.'
      ),
    },
    {
      num: '02',
      icon: Sparkles,
      title: t('landing.step2Title', 'Automatic Smart Matching'),
      desc: t(
        'landing.step2Desc',
        'Our TF-IDF matching engine scores text, category, location, and dates to alert both parties immediately.'
      ),
    },
    {
      num: '03',
      icon: MessageSquare,
      title: t('landing.step3Title', 'Verify & Reunite Safely'),
      desc: t(
        'landing.step3Desc',
        'Confirm ownership, coordinate pickup through private real-time chat, and mark both reports resolved.'
      ),
    },
  ];

  return (
    <PageTransition>
      {/* Gradient-mesh Hero */}
      <section
        style={{
          background:
            'radial-gradient(circle at 15% 20%, rgba(59, 130, 246, 0.16), transparent 45%), radial-gradient(circle at 85% 15%, rgba(245, 158, 11, 0.12), transparent 40%), var(--hero-gradient)',
          padding: '4rem 0 3.5rem',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div
          className="container"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
            gap: '2.5rem',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                alignSelf: 'flex-start',
                padding: '0.35rem 0.85rem',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--bg-glass)',
                border: '1px solid var(--border-color)',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--primary-text)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: '#10b981',
                }}
              />
              <span>{t('landing.badge', 'Smart Campus Recovery Network')}</span>
            </div>

            <h1
              style={{
                fontSize: 'clamp(2.1rem, 4vw, 3.1rem)',
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: '-0.03em',
                color: 'var(--text-main)',
              }}
            >
              {t('landing.heroTitle', 'Recover lost campus items faster, without the guesswork.')}
            </h1>

            <p style={{ fontSize: '1.05rem', color: 'var(--text-muted)', maxWidth: '540px', lineHeight: 1.65 }}>
              {t(
                'landing.heroSubtitle',
                'Report lost belongings or turned-in finds across campus buildings. iFind pairs matching descriptions automatically and opens private chat once verified.'
              )}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.25rem' }}>
              {isAuthenticated ? (
                <>
                  <Link to="/reports" className="btn btn-primary btn-pill" style={{ padding: '0.8rem 1.5rem' }}>
                    <Search size={18} />
                    <span>{t('nav.browse', 'Browse Reports')}</span>
                  </Link>
                  <Link to="/reports/create" className="btn btn-secondary btn-pill" style={{ padding: '0.8rem 1.4rem' }}>
                    <span>{t('nav.createReport', 'Report an Item')}</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/register" className="btn btn-primary btn-pill" style={{ padding: '0.8rem 1.55rem' }}>
                    <span>{t('landing.getStarted', 'Create Free Account')}</span>
                    <ArrowRight size={17} />
                  </Link>
                  <Link to="/login" className="btn btn-secondary btn-pill" style={{ padding: '0.8rem 1.4rem' }}>
                    <span>{t('nav.login', 'Sign In')}</span>
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Visual CSS/SVG Preview Stack */}
          <div style={{ position: 'relative', display: 'grid', gap: '1rem' }}>
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderRadius: 'var(--radius-xl)',
                boxShadow: 'var(--shadow-lg)',
                background: 'var(--bg-card)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                <span className="badge badge-found badge-frosted">{t('reports.found', 'Found')}</span>
                <span className="badge badge-status-matched badge-frosted">
                  {t('statuses.matched', 'Match Found')}
                </span>
              </div>
              <div
                style={{
                  borderRadius: 'var(--radius-md)',
                  height: '130px',
                  background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.12), rgba(16, 185, 129, 0.12))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '0.9rem',
                }}
              >
                <svg width="88" height="58" viewBox="0 0 88 58" fill="none" aria-hidden="true">
                  <rect x="4" y="4" width="80" height="50" rx="8" fill="var(--bg-card)" stroke="var(--primary-border)" strokeWidth="2" />
                  <rect x="13" y="15" width="18" height="22" rx="4" fill="var(--primary-light)" />
                  <circle cx="22" cy="23" r="4.5" fill="var(--primary)" />
                  <rect x="38" y="17" width="34" height="5" rx="2.5" fill="var(--text-subtle)" opacity="0.55" />
                  <rect x="38" y="27" width="24" height="4" rx="2" fill="var(--text-subtle)" opacity="0.35" />
                  <rect x="38" y="35" width="28" height="4" rx="2" fill="var(--amber)" opacity="0.5" />
                </svg>
              </div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {t('categories.documents_id', 'Student IDs & Documents')}
              </div>
              <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-main)', marginTop: '0.2rem' }}>
                {t('landing.previewItemTitle', 'Campus Smart ID Card')}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
                <MapPin size={13} style={{ color: 'var(--primary)' }} />
                <span>{t('landing.previewItemLocation', 'Main Library Desk · Matched 92%')}</span>
              </div>
            </div>

            <div
              className="glass-surface"
              style={{
                padding: '0.9rem 1.1rem',
                borderRadius: 'var(--radius-lg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--status-resolved-bg)',
                    color: 'var(--status-resolved-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CheckCircle2 size={19} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--text-main)' }}>
                    {t('landing.previewReunitedTitle', 'Verified Handover')}
                  </div>
                  <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                    {t('landing.previewReunitedDesc', 'Private phone sharing stays hidden unless enabled')}
                  </div>
                </div>
              </div>
              <ShieldCheck size={20} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            </div>
          </div>
        </div>
      </section>

      {/* Counters Strip (live counts when authenticated; clean overview metrics when logged out) */}
      <section className="container" style={{ marginTop: '-1.5rem', position: 'relative', zIndex: 10 }}>
        <div
          className="card"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '1.25rem',
            padding: '1.5rem 2rem',
            borderRadius: 'var(--radius-xl)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          {stats ? (
            <>
              <div>
                <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--primary)' }}>
                  <CountUp value={stats.items_reunited_last_30_days} />
                </div>
                <div style={{ fontSize: '0.825rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('landing.statReunited', 'Items Reunited (30d)')}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
                  <CountUp value={stats.total_lost} />
                </div>
                <div style={{ fontSize: '0.825rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('landing.statLost', 'Lost Reports')}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--color-success)' }}>
                  <CountUp value={stats.total_found} />
                </div>
                <div style={{ fontSize: '0.825rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('landing.statFound', 'Found Reports')}
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary)' }}>TF-IDF</div>
                <div style={{ fontSize: '0.825rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('landing.highlightMatching', 'Automated Similarity Scoring')}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--amber)' }}>EN · FR · RW</div>
                <div style={{ fontSize: '0.825rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('landing.highlightLangs', 'Full Campus Multilingual Support')}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--color-success)' }}>
                  {t('landing.highlightPrivacyVal', 'Privacy First')}
                </div>
                <div style={{ fontSize: '0.825rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('landing.highlightPrivacyDesc', 'Protected Chat & Opt-In Phone Sharing')}
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 3-Step How It Works */}
      <section className="container" style={{ padding: '4rem 1.25rem 2.5rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <h2 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
            {t('landing.howItWorksTitle', 'How iFind Works')}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.975rem', marginTop: '0.4rem' }}>
            {t('landing.howItWorksSubtitle', 'Three simple steps from losing an item to getting it back in hand.')}
          </p>
        </div>

        <StaggerGrid
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '1.5rem',
          }}
        >
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <StaggerItem key={step.num} className="card card-hover" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'var(--primary-light)',
                      color: 'var(--primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={22} />
                  </div>
                  <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-subtle)' }}>
                    {step.num}
                  </span>
                </div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>{step.title}</h3>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>{step.desc}</p>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </section>

      {/* Bottom CTA */}
      <section className="container" style={{ paddingBottom: '2rem' }}>
        <div
          className="card"
          style={{
            background: 'var(--primary-gradient)',
            color: '#ffffff',
            border: 'none',
            borderRadius: 'var(--radius-xl)',
            padding: '2.5rem 2rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1.5rem',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1.55rem', fontWeight: 800, color: '#ffffff' }}>
              {t('landing.ctaTitle', 'Lost or found something on campus today?')}
            </h2>
            <p style={{ color: 'rgba(255,255,255,0.88)', fontSize: '0.95rem', marginTop: '0.35rem' }}>
              {t('landing.ctaSubtitle', 'Join students and staff using iFind to reunite campus belongings.')}
            </p>
          </div>
          <Link
            to={isAuthenticated ? '/reports/create' : '/register'}
            className="btn btn-pill"
            style={{
              backgroundColor: '#ffffff',
              color: '#1e40af',
              padding: '0.8rem 1.5rem',
              fontWeight: 700,
            }}
          >
            <span>{isAuthenticated ? t('nav.createReport', 'Report an Item') : t('landing.getStarted', 'Create Free Account')}</span>
            <ArrowRight size={17} />
          </Link>
        </div>
      </section>
    </PageTransition>
  );
};
