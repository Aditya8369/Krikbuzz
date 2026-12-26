import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../utils/api';

export function AuthModal({ onClose, onSuccess }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body = mode === 'login' ? { email, password } : { email, password, name };
      const data = await apiRequest(endpoint, { method: 'POST', body });
      onSuccess(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(demoEmail, demoPassword) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: demoEmail, password: demoPassword },
      });
      onSuccess(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Authentication">
      <div className="modal-card">
        <div className="card-header">
          <h2 className="card-title">
            {mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create Fan Account'}
          </h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="card-body">
          <div className="tabs-bar">
            <button
              type="button"
              className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
              onClick={() => setMode('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`tab-btn ${mode === 'signup' ? 'active' : ''}`}
              onClick={() => setMode('signup')}
            >
              Sign Up
            </button>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form className="form-stack" onSubmit={handleSubmit}>
            {mode === 'signup' && (
              <label className="field-label">
                Display Name
                <input
                  className="input-field"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rohit Fan"
                />
              </label>
            )}
            <label className="field-label">
              Email
              <input
                className="input-field"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="fan@krikbuzz.live"
              />
            </label>
            <label className="field-label">
              Password
              <input
                className="input-field"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              className="btn"
              style={{ flex: 1, fontSize: '0.75rem' }}
              onClick={() => quickLogin('fan@krikbuzz.live', 'fan1234')}
              disabled={loading}
            >
              Demo Fan Login
            </button>
            <button
              type="button"
              className="btn"
              style={{ flex: 1, fontSize: '0.75rem' }}
              onClick={() => quickLogin('admin@krikbuzz.live', 'admin1234')}
              disabled={loading}
            >
              Demo Admin Login
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
