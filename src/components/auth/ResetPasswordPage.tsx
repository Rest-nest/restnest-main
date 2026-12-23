import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader as Loader2, Lock, CheckCircle2 } from 'lucide-react';
import { resetPassword } from '@/lib/restnest-admin';

function readToken(): string {
  try {
    return new URLSearchParams(window.location.search).get('token') || '';
  } catch {
    return '';
  }
}

export function ResetPasswordPage() {
  const token = readToken();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'Failed to reset password';
      if (code === 'invalid_or_expired_token') {
        setError('This reset link is invalid or has expired. Request a new one from the sign-in page.');
      } else if (code === 'password_too_short') {
        setError('Password must be at least 8 characters.');
      } else {
        setError(code);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-dark via-gray-900 to-gray-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white mb-2 font-serif">RestNest Admin</h1>
          <p className="text-gold">Set a new password</p>
        </div>

        <Card className="shadow-lg border-0">
          <CardHeader className="space-y-1 pb-6">
            <CardTitle className="text-2xl font-semibold text-center">Reset password</CardTitle>
          </CardHeader>
          <CardContent>
            {done ? (
              <div className="space-y-4 text-center">
                <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto" />
                <p className="text-sm text-gray-600">Your password has been updated. You can now sign in.</p>
                <Button
                  onClick={() => { window.location.href = '/'; }}
                  className="w-full bg-gold hover:bg-gold/90 text-white py-3"
                >
                  Go to sign in
                </Button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                {!token && (
                  <Alert variant="destructive">
                    <AlertDescription>This link is missing its reset token. Request a new link from the sign-in page.</AlertDescription>
                  </Alert>
                )}
                {error && (
                  <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                <div className="space-y-2">
                  <Label htmlFor="password">New password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="password"
                      type="password"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); if (error) setError(null); }}
                      className="pl-10"
                      placeholder="At least 8 characters"
                      disabled={loading || !token}
                      autoComplete="new-password"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm">Confirm password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="confirm"
                      type="password"
                      value={confirm}
                      onChange={(e) => { setConfirm(e.target.value); if (error) setError(null); }}
                      className="pl-10"
                      placeholder="Re-enter password"
                      disabled={loading || !token}
                      autoComplete="new-password"
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  className="w-full bg-gold hover:bg-gold/90 text-white py-3 mt-2"
                  disabled={loading || !token}
                >
                  {loading ? (
                    <span className="flex items-center justify-center"><Loader2 className="h-4 w-4 animate-spin mr-2" />Saving...</span>
                  ) : (
                    'Set new password'
                  )}
                </Button>
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => { window.location.href = '/'; }}
                    className="text-sm text-gray-500 hover:text-gray-700"
                  >
                    Back to sign in
                  </button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
