import 'server-only';

import nodemailer from 'nodemailer';

// Envio grátis pelo Gmail (SMTP) com "senha de app" — as mesmas variáveis do PULSO.
// Variáveis: GMAIL_USER e GMAIL_APP_PASSWORD. Limite do Gmail: ~500 e-mails/dia (somando todos os apps).
const user = process.env.GMAIL_USER;
const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');

const transporter =
  user && pass ? nodemailer.createTransport({ service: 'gmail', auth: { user, pass } }) : null;

export const mailConfigured = Boolean(transporter);

const BRAND = '#5B37AE';

const escape = (s: string) =>
  String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function firstName(name: string) {
  return escape(name).trim().split(/\s+/)[0] || '';
}

function shell(title: string, lines: string[], highlight?: string) {
  return `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;background:#f6f1fb;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;margin:0 auto;background:#ffffff;border-radius:16px;box-shadow:0 4px 18px rgba(91,55,174,.12)">
    <tr><td style="padding:32px 24px;text-align:center;color:#1f1633">
      <div style="display:inline-block;padding:10px 16px;background:${BRAND};color:#fff;font-weight:900;font-size:20px;letter-spacing:-0.5px;border-radius:12px">InvestiMax</div>
      <h1 style="font-size:20px;margin:22px 0 8px">${title}</h1>
      ${lines.map((l) => `<p style="font-size:14px;line-height:1.5;color:#5b5470;margin:6px 0">${l}</p>`).join('')}
      ${highlight ? `<div style="font-family:'Courier New',monospace;font-size:34px;font-weight:800;letter-spacing:8px;color:${BRAND};background:#f3eefc;border:1px solid #e2d8f7;border-radius:12px;padding:14px 6px;margin:22px 0">${highlight}</div>` : ''}
      <p style="font-size:12px;color:#8f88a3;margin:16px 0 0">Se não foi você, ignore este e-mail ou troque sua senha.</p>
    </td></tr>
  </table></body></html>`;
}

async function send(to: string, subject: string, html: string, text: string) {
  if (!transporter) {
    if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
      throw new Error('Envio de e-mail não configurado (GMAIL_USER / GMAIL_APP_PASSWORD).');
    }
    // Ambiente local sem Gmail: mostra o conteúdo no terminal.
    console.log(`\n[InvestiMax Mail - DEV] Para ${to}: ${subject}\n${text}\n`);
    return;
  }
  await transporter.sendMail({ from: `"InvestiMax" <${user}>`, to, subject, text, html });
}

export async function sendResetCodeEmail(to: string, name: string, code: string) {
  const first = firstName(name);
  await send(
    to,
    'Seu código para redefinir a senha — InvestiMax',
    shell(
      'Redefinição de senha',
      [`Olá${first ? `, ${first}` : ''}!`, 'Use o código abaixo no InvestiMax para criar uma nova senha. Ele vale por 15 minutos.'],
      code
    ),
    `Seu código para redefinir a senha do InvestiMax é ${code}. Ele vale por 15 minutos. Se não foi você, ignore este e-mail.`
  );
}

export async function sendPasswordChangedEmail(to: string, name: string) {
  const first = firstName(name);
  const when = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  await send(
    to,
    'Sua senha foi alterada — InvestiMax',
    shell('Senha alterada', [
      `Olá${first ? `, ${first}` : ''}!`,
      `A senha da sua conta foi alterada em ${escape(when)}.`,
      'Por segurança, todas as outras sessões foram encerradas.',
    ]),
    `A senha da sua conta InvestiMax foi alterada em ${when}. Se não foi você, redefina a senha imediatamente.`
  );
}
