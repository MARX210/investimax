# InvestiMax

App de finanças pessoais (MV_NEXUS): receitas e despesas, contas fixas que mudam de valor, cartões (sem número do cartão), parcelas, total da fatura, orçamento por categoria, metas, investimentos, simulador, avisos, relatório mensal e análise com IA.

## Como funciona
- `public/app.html`: o app (mobile first), servido em `/`.
- `app/api/*`: API (Next.js) — login, dados, IA e exportação (LGPD).
- `lib/db.js`: banco PostgreSQL (Neon). A migração é **aditiva**: cria só o que falta e nunca apaga dados. Contas antigas continuam entrando com a mesma senha.

## Variáveis na Vercel
- `POSTGRES_URL` (obrigatória) e `JWT_SECRET` (obrigatória, 32+ caracteres)
- `GEMINI_API_KEY` (opcional): análise com IA. Sem ela, a análise usa regras do próprio app.
- `GMAIL_USER` e `GMAIL_APP_PASSWORD` (opcionais): "esqueci minha senha" por e-mail.

## Segurança e LGPD
Senhas com bcrypt, sessão em cookie httpOnly, cada consulta presa ao usuário logado, bloqueio após 10 tentativas de login, cabeçalhos de segurança (CSP), aceite de termos, aviso de cookies, baixar dados, pedido de privacidade e exclusão da conta.
