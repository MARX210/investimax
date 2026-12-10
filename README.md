
# 💰 InvestiMax

**InvestiMax** é uma aplicação web de gestão financeira pessoal que permite registrar transações, acompanhar investimentos e obter insights inteligentes sobre seus gastos com o auxílio de IA generativa.

-----

## ✨ Funcionalidades

- **Dashboard financeiro** — visão geral de receitas, despesas e saldo com filtro por mês e ano
- **Controle de transações** — registro de entradas e saídas por categoria, método de pagamento e recorrência
- **Gestão de investimentos** — cadastro de investimentos com taxa de rendimento e prazo de vencimento
- **Análise de gastos com IA** — insights personalizados do mês gerados via Google Gemini (apenas totais agregados são enviados à IA)
- **Gráficos e relatórios** — gráfico de barras mensal e pizza por categoria (Recharts)
- **Autenticação segura** — senha com bcrypt, sessão JWT em cookie httpOnly, limite de tentativas e invalidação de sessões ao trocar a senha
- **Esqueci minha senha** — código de 6 dígitos enviado por e-mail (Gmail SMTP), válido por 15 minutos
- **Tema claro/escuro** — alternância de tema com `next-themes`
- **Design responsivo** — interface mobile-first com sidebar recolhível

-----

## 🛠️ Stack Tecnológica

|Camada        |Tecnologia                                                         |
|--------------|-------------------------------------------------------------------|
|Framework     |[Next.js 15](https://nextjs.org/) (App Router + Turbopack)         |
|Linguagem     |TypeScript                                                         |
|Estilização   |Tailwind CSS + shadcn/ui                                           |
|Banco de dados|PostgreSQL (via `pg`)                                              |
|Autenticação  |JWT (`jose`) + bcrypt                                              |
|E-mail        |Nodemailer (Gmail SMTP com senha de app)                           |
|IA            |Google Gemini via SDK [`@google/genai`](https://ai.google.dev/)     |
|Gráficos      |Recharts                                                           |
|Formulários   |React Hook Form + Zod                                              |
|Runtime       |Node.js 22.x                                                       |

-----

## 📁 Estrutura do Projeto

```
src/
├── ai/
│   └── insights.ts     # Geração de insights com Gemini (somente servidor)
├── app/
│   ├── actions.ts      # Server action da Análise com IA
│   ├── api/            # Rotas de API (auth, investments, transactions)
│   ├── investimentos/  # Página de investimentos
│   ├── transacoes/     # Página de transações
│   └── page.tsx        # Dashboard principal
├── components/
│   ├── ai/             # Componente de análise de gastos
│   ├── dashboard/      # Cards, gráficos e resumo
│   ├── investments/    # Formulários de investimento
│   ├── layout/         # Sidebar e header
│   ├── profile/        # Configurações de perfil
│   ├── transactions/   # Lista e formulário de transações
│   └── ui/             # Componentes shadcn/ui
├── hooks/              # Hooks customizados (auth, transactions, investments)
├── lib/                # Utilitários, tipos, db, auth, validação e rate limit
└── middleware.ts       # Protege as páginas exigindo sessão válida
db/
└── schema.sql          # Estrutura das tabelas
```

-----

## 🚀 Como Executar

### Pré-requisitos

- Node.js 22.x
- PostgreSQL

### 1. Clone o repositório

```bash
git clone https://github.com/MARX210/investimax.git
cd investimax
```

### 2. Instale as dependências

```bash
npm install
```

### 3. Configure as variáveis de ambiente

Copie o modelo e preencha os valores:

```bash
cp .env.example .env
```

| Variável | Obrigatória | Descrição |
|---|---|---|
| `POSTGRES_URL` | Sim | Conexão com o PostgreSQL |
| `JWT_SECRET` | Sim | Segredo das sessões, **mínimo 32 caracteres** (o app não inicia sessões sem ele) |
| `GEMINI_API_KEY` | Para a IA | Chave do Google AI Studio |
| `GMAIL_USER` | Para e-mails | Gmail que envia os códigos (pode ser o mesmo do PULSO) |
| `GMAIL_APP_PASSWORD` | Para e-mails | Senha de app desse Gmail (não é a senha normal) |
| `DATABASE_SSL` | Não | `disable` ou `no-verify`; vazio = SSL com verificação de certificado |
| `GEMINI_MODEL` | Não | Modelo do Gemini (padrão `gemini-flash-latest`) |

Para gerar um `JWT_SECRET` forte:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### 4. Crie as tabelas

```bash
psql "$POSTGRES_URL" -f db/schema.sql
```

### 5. Inicie o servidor de desenvolvimento

```bash
npm run dev
```

A aplicação estará disponível em <http://localhost:9002>.

-----

## 🤖 Análise com IA

O card **Análise com IA** do painel gera dicas para o mês selecionado. A consulta é feita no servidor, só com os dados do usuário logado, e apenas totais por categoria e forma de pagamento são enviados ao Gemini (descrições não saem do servidor). Limite de 5 análises por hora por usuário.

-----

## ✉️ Recuperação de senha por e-mail

1. Na tela de login, **Esqueci minha senha** → o usuário informa o e-mail e recebe um código de 6 dígitos (vale 15 minutos, 1 pedido por minuto).
2. Ele digita o código (máximo de 5 tentativas) e cria a nova senha.
3. Todas as sessões antigas são encerradas e chega um e-mail avisando que a senha mudou.

O código é guardado só como HMAC no banco, e a resposta é a mesma exista ou não a conta (ninguém descobre quais e-mails estão cadastrados). A tabela `password_resets` é criada sozinha no primeiro uso.

**Senha de app do Gmail:** na conta Google, ative a verificação em duas etapas → [Senhas de app](https://myaccount.google.com/apppasswords) → crie uma para "InvestiMax" e cole em `GMAIL_APP_PASSWORD`. Em ambiente local sem Gmail configurado, o código aparece no terminal.

-----

## 🔒 Segurança

- Sem segredo JWT reserva no código: sem `JWT_SECRET` válido, nenhuma sessão é emitida
- Cookie de sessão `httpOnly`, `secure` em produção e `sameSite=lax`; logout via `POST`
- Sessão revalidada no banco a cada requisição: trocar a senha ou excluir a conta derruba sessões antigas
- Validação com Zod em todas as rotas de API e consultas sempre parametrizadas e filtradas por `user_id`
- Limite de tentativas em login, cadastro, troca de senha, exclusão de conta e IA (em memória, por instância)
- Exclusão de conta exige senha e roda numa transação
- SSL do banco com verificação de certificado
- Cabeçalhos de segurança (HSTS, `X-Frame-Options`, `nosniff`, etc.)

-----

## 📦 Scripts Disponíveis

|Comando             |Descrição                                         |
|--------------------|--------------------------------------------------|
|`npm run dev`       |Inicia o servidor de desenvolvimento com Turbopack|
|`npm run build`     |Gera o build de produção                          |
|`npm run start`     |Inicia o servidor em modo produção                |
|`npm run lint`      |Executa o ESLint                                  |
|`npm run typecheck` |Verifica os tipos TypeScript                      |

-----

## 📄 Licença

© 2026 Marx Vinicius Bispo. Todos os direitos reservados. Consulte o arquivo [LICENSE](LICENSE).
