import React from 'react';
import { Bell, BellOff, LogIn, LogOut, Sparkles, Wifi, WifiOff, Shield } from 'lucide-react';

export function Header({
  matches,
  selectedMatchId,
  onSelectMatch,
  wsStatus,
  user,
  onOpenAuth,
  onLogout,
  notificationsEnabled,
  onToggleNotifications,
  onOpenAsk,
  onSimulateBall,
}) {
  const statusLabel =
    wsStatus === 'live'
      ? 'LIVE'
      : wsStatus === 'reconnecting'
      ? 'RECONNECTING'
      : wsStatus === 'offline'
      ? 'OFFLINE (CACHED)'
      : 'CONNECTING';

  return (
    <header className="top-header">
      <div className="brand-group">
        <div className="brand-logo" aria-hidden="true">
          K
        </div>
        <div>
          <div className="brand-title">
            Krikbuzz Live
            <span className={`status-pill ${wsStatus}`} role="status" aria-live="polite">
              {wsStatus === 'offline' ? (
                <WifiOff size={12} aria-hidden="true" />
              ) : (
                <span className="pulse-dot" aria-hidden="true" />
              )}
              {statusLabel}
            </span>
          </div>
          <div className="brand-sub">Ball-by-ball • AI Commentary • Over Predictor</div>
        </div>
      </div>

      <div className="header-actions">
        <label htmlFor="match-selector" className="sr-only" style={{ position: 'absolute', left: '-9999px' }}>
          Select match
        </label>
        <select
          id="match-selector"
          className="match-select"
          value={selectedMatchId}
          onChange={(e) => onSelectMatch(e.target.value)}
          aria-label="Select live match"
        >
          {matches.map((m) => (
            <option key={m.id} value={m.id}>
              {m.teamAShort} vs {m.teamBShort} ({m.id})
            </option>
          ))}
        </select>

        <button
          type="button"
          className="btn btn-ai"
          onClick={onOpenAsk}
          aria-label="Ask the match AI"
        >
          <Sparkles size={15} aria-hidden="true" />
          Ask AI
        </button>

        <button
          type="button"
          className="btn"
          onClick={onToggleNotifications}
          aria-label={notificationsEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
          title={notificationsEnabled ? 'Wicket alerts ON' : 'Enable wicket alerts'}
        >
          {notificationsEnabled ? <Bell size={15} /> : <BellOff size={15} />}
        </button>

        {user?.role === 'admin' && (
          <button
            type="button"
            className="btn"
            onClick={onSimulateBall}
            title="Admin: Simulate next ball"
          >
            <Shield size={14} aria-hidden="true" />
            +1 Ball
          </button>
        )}

        {user ? (
          <button type="button" className="btn" onClick={onLogout} aria-label="Log out">
            <LogOut size={14} aria-hidden="true" />
            <span>{user.name.split(' ')[0]}</span>
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            <LogIn size={14} aria-hidden="true" />
            Sign In
          </button>
        )}
      </div>
    </header>
  );
}
