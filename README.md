# Missões a Dois

Site feito para celular (instalável como **PWA**) para vocês dois criarem, aceitarem e confirmarem missões do dia a dia com foto de prova e histórico.

- **Site no ar:** https://blackdog2305.github.io/missoes-a-dois/

## Como funciona

1. **Ela cria uma missão** com título, detalhes e prazo opcional.
2. **No celular dele**, ela entra com animação de impacto, som curto e a frase **`"[Nome dela] vai gostar se você fizer isso"`**.
3. **Ele aceita** e, quando terminar, **marca como concluída** anexando uma **foto de prova** (opcional) e um recado curto.
4. **Ela confirma** e aparece a tela de **MISSÃO CUMPRIDA** — a missão vai direto para o **Histórico** com a foto guardada.

## Capturas de tela

| Nova missão | Chegada com impacto | Ativa no quadro |
| :---: | :---: | :---: |
| <img src="./docs/preview-criar.png" alt="Criar nova missão" width="220" /> | <img src="./docs/preview-impacto.png" alt="Missão nova com impacto" width="220" /> | <img src="./docs/preview-ativas.png" alt="Missão ativa no quadro" width="220" /> |

| Missão cumprida | Histórico com foto |
| :---: | :---: |
| <img src="./docs/preview-cumprida.png" alt="Tela de missão cumprida" width="220" /> | <img src="./docs/preview-historico.png" alt="Histórico com foto de prova" width="220" /> |

## Configurar sincronização entre 2 celulares (Supabase grátis)

O site já funciona em **modo de teste local** (entre abas do mesmo navegador). Para sincronizar entre os dois celulares reais pela internet com login e acesso exclusivo de vocês dois:

1. Crie uma conta e um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra o **SQL Editor**, cole todo o conteúdo de [`supabase/schema.sql`](./supabase/schema.sql) e clique em **Run** — isso cria as tabelas, o bucket privado `mission-proofs`, o Realtime e as regras RLS que permitem no **máximo 2 pessoas** na mesma sala.
3. Em **Project Settings → API**, copie a **Project URL** e a **anon / publishable key**.
4. Abra o site, toque em **Configurar Supabase** (ou na aba **Casal**), cole os dois campos e clique em **Salvar**. Crie uma conta para cada celular: quem criar a sala recebe um **código de 6 letras** para a outra conta entrar.

## Instalar no celular (PWA)

- **Android (Chrome):** abra o link → menu `⋮` → **Adicionar à tela inicial / Instalar app**.
- **iPhone (Safari):** abra o link → **Compartilhar** → **Adicionar à Tela de Início**.

## O que foi testado e o que não foi testado

**Testado de verdade**
- Fluxo completo com duas contas simultâneas (`Clara` e `Lucas`) via `tools/test_two_accounts.py` no Playwright: criar missão → tela de impacto com a frase exata → aceitar → anexar e comprimir foto de prova → confirmar → tela **MISSÃO CUMPRIDA** → histórico sincronizado com foto.
- Layout sem overflow horizontal em `320×568`, `390×844` e `1440×900`, sem erros de JavaScript.

**Não testado**
- Sincronização real pela nuvem em dois celulares físicos usando um projeto Supabase ativo (o ambiente não possui credenciais do Supabase — o SQL com RLS e a integração estão prontos para você conectar seus dados).
- Reprodução dos efeitos de áudio em alto-falante real no iOS/Android.
