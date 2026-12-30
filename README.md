# Missões a Dois

Site feito para celular (instalável como **PWA**) pronto para usar na hora com sua namorada — **sem precisar configurar servidor**. Basta gerar um **código aleatório**, mandar o link no WhatsApp e as missões sincronizam em tempo real com criptografia ponta a ponta (`AES-256-GCM`).

- **Site no ar:** https://blackdog2305.github.io/missoes-a-dois/

## Como começar em 30 segundos

1. **Abra o link** no primeiro celular → o site já gera um **código aleatório** (ex.: `ACYH-DT7Z-EG`).
2. Toque em **Copiar link**, mande no WhatsApp para ela/ele e clique em **Criar e começar**.
3. **No outro celular**, basta abrir o link (o código já vem preenchido!) → escolher o outro papel → **Entrar na sala**.
4. Pronto! As duas contas ficam conectadas (com trava para no máximo 2 aparelhos por sala).

## Como funciona

- **Ela cria uma missão** com título, detalhes e prazo opcional.
- **No celular dele**, ela chega com animação de impacto, som curto e a frase **`"[Nome dela] vai gostar se você fizer isso"`**.
- **Ele aceita** e marca como concluída anexando uma **foto de prova** (opcional, comprimida automaticamente).
- **Ela confirma** → um **coração gigante pulsa e explode em dezenas de coraçõezinhos** nos dois celulares junto com a tela **`MISSÃO CUMPRIDA`** e som comemorativo!
- Tudo fica salvo no **Histórico** em formato polaroid com zoom na foto.

## Capturas de tela

| Código aleatório | Nova missão | Chegada com impacto |
| :---: | :---: | :---: |
| <img src="./docs/preview-codigo.png" alt="Gerar código aleatório da sala" width="210" /> | <img src="./docs/preview-criar.png" alt="Criar nova missão" width="210" /> | <img src="./docs/preview-impacto.png" alt="Missão nova com impacto" width="210" /> |

| Ativa no quadro | Explosão de corações | Histórico sincronizado |
| :---: | :---: | :---: |
| <img src="./docs/preview-ativas.png" alt="Missão ativa no quadro" width="210" /> | <img src="./docs/preview-cumprida.png" alt="Coração explodindo em coraçõezinhos" width="210" /> | <img src="./docs/preview-historico.png" alt="Histórico com foto de prova" width="210" /> |

## Instalar no celular (PWA)

- **Android (Chrome):** abra o link → menu `⋮` → **Adicionar à tela inicial / Instalar app**.
- **iPhone (Safari):** abra o link → **Compartilhar** → **Adicionar à Tela de Início**.

## Privacidade & servidor próprio opcional (Supabase)

- No modo padrão (**código aleatório**), as missões e fotos são criptografadas no próprio aparelho (`AES-256-GCM` derivado do código via `PBKDF2`) antes de passar pelos relays públicos NIP-78 (`wss://nos.lol`, `wss://relay.primal.net`, `wss://relay.snort.social`, `wss://nostr.bitcoiner.social`). Guarde o código só entre vocês dois.
- Caso queira usar um banco próprio no futuro, [`supabase/schema.sql`](./supabase/schema.sql) continua disponível (basta configurar na opção **Avançado: Supabase** dentro do app).

## O que foi testado e o que não foi testado

**Testado de verdade**
- Teste ponta a ponta real com **dois contextos de navegador completamente isolados** (simulando 2 celulares separados sem `localStorage` nem `BroadcastChannel` compartilhado) em `tools/test_two_accounts.py`: código aleatório → link `?sala=` auto-preenchido → missão enviada pela internet (`Online · 4/4 servidores`) → impacto com a frase exata → aceitação → foto de prova comprimida recebida no outro aparelho → confirmação → coração gigante + explosão de coraçõezinhos nos dois aparelhos → histórico sincronizado com foto.
- Layout sem overflow horizontal em `320×568`, `390×844` e `1440×900`, zero erros de JavaScript.

**Não testado**
- Abertura e persistência em dois celulares físicos iOS/Android em redes móveis diferentes (4G/5G), nem saída de áudio em alto-falante real.
- Modo opcional Supabase em projeto real ativo (exige credenciais próprias do usuário).
