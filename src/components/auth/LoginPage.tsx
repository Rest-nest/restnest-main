import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { SmartImage } from '@/components/ui/SmartImage';
import { Loader as Loader2, Lock, Mail, Eye, EyeOff } from 'lucide-react';
import { signInAdmin } from '@/lib/admin-auth';
import { requestPasswordReset } from '@/lib/restnest-admin';

export function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    // Clear error when user starts typing
    if (error) setError(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.email || !formData.password) {
      setError('Please fill in all fields');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      await signInAdmin(formData.email, formData.password);

      // Success - user will be redirected automatically by auth state change
    } catch (error) {
      console.error('Login error:', error);
      
      if (error.message === 'forbidden') {
        setError('This account does not have admin access.');
      } else if (error.message.includes('Invalid login credentials') || error.message.toLowerCase().includes('invalid')) {
        setError('Invalid email or password. Please check your credentials.');
      } else if (error.message.includes('Email not confirmed')) {
        setError('Please check your email and click the confirmation link before logging in.');
      } else {
        setError(error.message || 'Failed to sign in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async () => {
    if (!formData.email) {
      setError('Enter your email above, then request a reset link.');
      return;
    }
    setResetBusy(true);
    setResetMsg(null);
    try {
      await requestPasswordReset(formData.email.trim().toLowerCase());
      setResetMsg('If that email has an account, a reset link is on its way.');
    } catch {
      setResetMsg('Could not send a reset link right now. Try again shortly.');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-dark via-gray-900 to-gray-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo/Branding */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center mb-6">
            <SmartImage
              src="https://supabase.restnest.ca/storage/v1/object/public/stoarge/branding/logo.svg"
              alt="RestNest Logo"
              className="h-16 w-auto"
              width={160}
              height={64}
              eager
            />
          </div>
          <h1 className="text-3xl font-bold text-white mb-2 font-serif">RestNest Admin</h1>
          <p className="text-gold">Sign in to manage your properties</p>
        </div>

        <Card className="shadow-lg border-0">
          <CardHeader className="space-y-1 pb-6">
            <CardTitle className="text-2xl font-semibold text-center">Welcome Back</CardTitle>
            <p className="text-gray-600 text-center">Enter your credentials to access the dashboard</p>
          </CardHeader>
          
          <CardContent>
            <form onSubmit={handleLogin} className="space-y-4">
              {error && (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="admin@restnest.ca"
                    value={formData.email}
                    onChange={(e) => handleInputChange('email', e.target.value)}
                    className="pl-10"
                    disabled={loading}
                    autoComplete="email"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={formData.password}
                    onChange={(e) => handleInputChange('password', e.target.value)}
                    className="pl-10 pr-10"
                    disabled={loading}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    disabled={loading}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full bg-gold hover:bg-gold/90 text-white py-3 mt-6 transition-all duration-300"
                disabled={loading}
              >
                {loading ? (
                  <div className="flex items-center justify-center">
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Signing In...
                  </div>
                ) : (
                  'Sign In'
                )}
              </Button>
            </form>

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={handleRequestReset}
                disabled={resetBusy}
                className="text-sm text-gray-500 hover:text-gray-700 disabled:opacity-50"
              >
                {resetBusy ? 'Sending...' : 'Forgot password?'}
              </button>
              {resetMsg && <p className="mt-2 text-xs text-gray-500">{resetMsg}</p>}
            </div>

            <div className="mt-6 pt-6 border-t border-gray-200">
              <p className="text-center text-sm text-gray-600">
                Admin access only. Contact your administrator if you need access.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Footer */}
        <div className="text-center mt-8">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-gold/10 via-amber-500/10 to-gold/10 border border-gold/20">
            <span className="text-xs text-gray-400">Crafted by</span>
            <a
              href="https://softylus.com"
              target="_blank"
              rel="noopener"
              title="Softylus - Web Design & Development Agency"
              className="group relative"
            >
              <span className="relative z-10 text-sm font-bold bg-gradient-to-r from-gold via-amber-500 to-gold bg-clip-text text-transparent bg-[length:200%] animate-shimmer">
                Softylus
              </span>
              <span className="absolute inset-0 bg-gradient-to-r from-gold/0 via-gold/20 to-gold/0 blur-sm opacity-0 group-hover:opacity-100 transition-opacity duration-300"></span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
