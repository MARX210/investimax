'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Step = 'email' | 'code' | 'password' | 'done';

type ForgotPasswordProps = {
  initialEmail?: string;
  onBack: (email?: string) => void;
};

const inputStyle = 'bg-white/70 border-white/30 text-black placeholder:text-gray-600 font-medium';
const button3DClass =
  'relative border-b-4 border-primary-foreground/20 active:border-b-0 active:translate-y-1 transition-all duration-75 shadow-lg active:shadow-none';

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data: Record<string, string> = {};
  try {
    data = JSON.parse(text);
  } catch {
    /* resposta em texto */
  }
  if (!res.ok) throw new Error(res.status >= 500 && res.status !== 503 ? 'Erro no servidor. Tente novamente.' : text);
  return data;
}

export default function ForgotPassword({ initialEmail = '', onBack }: ForgotPasswordProps) {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const run = async (fn: () => Promise<void>) => {
    setError('');
    setLoading(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo deu errado.');
    } finally {
      setLoading(false);
    }
  };

  const requestCode = (e?: React.FormEvent) => {
    e?.preventDefault();
    run(async () => {
      const data = await post('/api/auth/forgot-password', { email });
      setInfo(data.message ?? '');
      setCode('');
      setCooldown(60);
      setStep('code');
    });
  };

  const verifyCode = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const data = await post('/api/auth/verify-reset-code', { email, code });
      setResetToken(data.resetToken);
      setStep('password');
    });
  };

  const savePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError('As senhas não coincidem.');
      return;
    }
    run(async () => {
      await post('/api/auth/reset-password', { resetToken, newPassword: password });
      setStep('done');
    });
  };

  const stepIndex = step === 'email' ? 1 : step === 'code' ? 2 : 3;

  return (
    <Card className="bg-background/80 backdrop-blur-xl border-white/20 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-300">
      <CardHeader className="space-y-3">
        {step !== 'done' && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => (step === 'code' ? setStep('email') : onBack(email))}
              className="flex items-center gap-1 text-sm font-medium text-foreground/70 hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" /> Voltar
            </button>
            <div className="flex gap-1" aria-label={`Etapa ${stepIndex} de 3`}>
              {[1, 2, 3].map((i) => (
                <span key={i} className={`h-1.5 w-7 rounded-full ${i <= stepIndex ? 'bg-primary' : 'bg-primary/20'}`} />
              ))}
            </div>
          </div>
        )}
        <CardTitle className="text-2xl font-bold">
          {step === 'email' && 'Esqueceu a senha?'}
          {step === 'code' && 'Digite o código'}
          {step === 'password' && 'Crie uma nova senha'}
          {step === 'done' && 'Senha redefinida!'}
        </CardTitle>
        <CardDescription className="text-foreground/70">
          {step === 'email' && 'Informe o e-mail da sua conta e enviaremos um código de 6 números.'}
          {step === 'code' && (
            <>
              Enviamos o código para <strong className="text-foreground break-all">{email}</strong>. Ele vale por 15
              minutos. Confira também a caixa de spam.
            </>
          )}
          {step === 'password' && 'Use pelo menos 8 caracteres. As sessões abertas em outros aparelhos serão encerradas.'}
          {step === 'done' && 'Pronto! Agora é só entrar com a sua nova senha.'}
        </CardDescription>
      </CardHeader>

      {step === 'email' && (
        <form onSubmit={requestCode}>
          <CardContent className="space-y-2">
            <Label htmlFor="forgot-email">Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-600" />
              <Input
                id="forgot-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="seu@email.com"
                className={`${inputStyle} pl-9`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
                autoFocus
              />
            </div>
            {error && <p className="text-sm font-medium text-destructive">{error}</p>}
          </CardContent>
          <CardFooter>
            <Button type="submit" className={`w-full text-lg h-12 font-bold ${button3DClass}`} disabled={loading}>
              {loading ? 'Enviando...' : 'Enviar código'}
            </Button>
          </CardFooter>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={verifyCode}>
          <CardContent className="space-y-3">
            <Label htmlFor="reset-code" className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" /> Código de 6 números
            </Label>
            <Input
              id="reset-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              placeholder="000000"
              className={`${inputStyle} h-14 text-center font-mono text-3xl tracking-[0.5em]`}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              disabled={loading}
              autoFocus
            />
            {error && <p className="text-sm font-medium text-destructive">{error}</p>}
            {!error && info && <p className="text-xs text-foreground/70">{info}</p>}
            <button
              type="button"
              onClick={() => requestCode()}
              disabled={cooldown > 0 || loading}
              className="text-sm font-semibold text-primary disabled:text-foreground/50"
            >
              {cooldown > 0 ? `Reenviar código em ${cooldown}s` : 'Reenviar código'}
            </button>
          </CardContent>
          <CardFooter>
            <Button
              type="submit"
              className={`w-full text-lg h-12 font-bold ${button3DClass}`}
              disabled={loading || code.length !== 6}
            >
              {loading ? 'Verificando...' : 'Confirmar código'}
            </Button>
          </CardFooter>
        </form>
      )}

      {step === 'password' && (
        <form onSubmit={savePassword}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reset-password">Nova senha</Label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-600" />
                <Input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  className={`${inputStyle} pl-9 pr-10`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={loading}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-700 hover:text-black"
                  tabIndex={-1}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reset-confirm">Confirmar nova senha</Label>
              <Input
                id="reset-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                className={inputStyle}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                disabled={loading}
              />
            </div>
            {error && <p className="text-sm font-medium text-destructive">{error}</p>}
          </CardContent>
          <CardFooter>
            <Button type="submit" className={`w-full text-lg h-12 font-bold ${button3DClass}`} disabled={loading}>
              {loading ? 'Salvando...' : 'Salvar nova senha'}
            </Button>
          </CardFooter>
        </form>
      )}

      {step === 'done' && (
        <>
          <CardContent className="flex justify-center py-4">
            <CheckCircle2 className="h-16 w-16 text-green-500" />
          </CardContent>
          <CardFooter>
            <Button
              type="button"
              onClick={() => onBack(email)}
              className={`w-full text-lg h-12 font-bold ${button3DClass}`}
            >
              Ir para o login
            </Button>
          </CardFooter>
        </>
      )}
    </Card>
  );
}
