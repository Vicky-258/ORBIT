import React, { useState } from 'react';
import OrbitLogo from '../shared/OrbitLogo';
import { authLogin, authRegister } from '../../api/client';
import { Lock, Mail, ArrowRight } from 'lucide-react';

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = mode === 'login'
        ? await authLogin(email, password)
        : await authRegister(email, password);
      if (onAuthenticated) {
        onAuthenticated(data.user);
      }
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-screen flex items-center justify-center bg-[var(--surface-base)] text-[var(--text-primary)] p-4 font-sans">
      <div className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-[var(--surface-container-lowest)] border border-[var(--border-subtle)] shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <OrbitLogo className="w-8 h-8" />
          <div>
            <h1 className="text-lg font-bold tracking-tight">ORBIT POC Workspace</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {mode === 'login'
                ? 'Sign in to access your private architecture sessions'
                : 'Create a demo account to keep your sessions isolated'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="orbit-auth-email" className="block text-xs font-medium text-[var(--text-secondary)]">
              Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="orbit-auth-email"
                name="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[var(--surface-base)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="orbit-auth-password" className="block text-xs font-medium text-[var(--text-secondary)]">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="orbit-auth-password"
                name="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[var(--surface-base)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-[var(--status-danger)]/10 border border-[var(--status-danger)]/30 text-xs text-[var(--status-danger)]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-orbital-primary w-full h-10 text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span>{loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <span>{mode === 'login' ? "Don't have an account?" : 'Already have an account?'}</span>
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError('');
            }}
            className="font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
          >
            {mode === 'login' ? 'Create account' : 'Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
}
