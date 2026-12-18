import nodemailer from 'nodemailer';

/* E-mail é opcional: só funciona depois que GMAIL_USER e GMAIL_APP_PASSWORD forem configurados na Vercel. */
export const emailAtivo = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

export async function enviarCodigo(para, codigo) {
  const t = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
  await t.sendMail({
    from: `InvestiMax <${process.env.GMAIL_USER}>`,
    to: para,
    subject: 'Seu código para trocar a senha do InvestiMax',
    text: `Seu código é ${codigo}. Ele vale por 15 minutos.\n\nSe não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:420px"><h2 style="margin:0 0 12px">InvestiMax</h2><p>Seu código para trocar a senha:</p><p style="font-size:32px;font-weight:800;letter-spacing:6px;margin:12px 0">${codigo}</p><p>Ele vale por 15 minutos.</p><p style="color:#666;font-size:13px">Se não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.</p></div>`,
  });
}
