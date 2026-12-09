# Nova Cotação: polish dos quatro passos (relatório Impeccable)

09/12/2026 · branch `polish/nova-cotacao` · `/portal/nova-cotacao` com `cotacaoV2` ligada.
Verificado em desktop 1440 e celular 390, nos temas claro e escuro, só com dados fictícios do modo offline.

## Como a Impeccable foi usada

A skill foi instalada com o comando pedido (`npx -y skills add pbakaus/impeccable --skill impeccable --agent claude-code`), em `.claude/skills/impeccable`. Ela não entra neste PR.

O **lançador da skill não foi executado**, por duas razões:

- No próprio instalador, a varredura de segurança marcou o pacote com **Socket: CRITICAL (gptAnomaly)** e **Snyk: FAIL, CRITICAL, 3 issues**.
- O script `scripts/impeccable` baixa um binário nativo das releases do GitHub e o executa.

Rodar um executável baixado, com esses dois alertas, não cabia num polish de tela. Usei a rota que a própria skill documenta para quando o lançador não está disponível: os roteiros em texto `reference/polish.md` (modo polish) e `reference/craft-floor.md`, aplicados contra o `DESIGN.md` da raiz, que é o sistema da casa. Por isso não há saída "da ferramenta" colada aqui. O que segue é o roteiro do modo polish percorrido à mão, item a item, com o que ele apontou e o que foi feito.

## O que o roteiro apontou (antes) e o que foi aplicado (depois)

O modo polish manda classificar cada achado como falta de token, implementação avulsa, desencontro conceitual ou defeito local, e triar nesta ordem: tarefa travada ou estado enganoso → estados faltando → fluxo e hierarquia → visual e movimento → limpeza.

| # | Seção do roteiro | Achado (antes) | Tipo | Aplicado (depois) |
|---|---|---|---|---|
| 1 | Estado enganoso | O ② perguntava "A carga é perigosa?" no topo **e** oferecia "Marcar carga perigosa: Não?" no bloco de sugestões: a mesma decisão em dois lugares. | conceitual | A sugestão do campo de uma pergunta pendente vai **para dentro da pergunta** ("No seu texto: Não · Usar"), e quem o clica responde a pergunta. Regra pura `splitSuggestionsByQuestion`, com teste. |
| 2 | Estados (sucesso) | A pergunta respondida sumia sob o clique, sem confirmação. | local | A linha fica cerca de 0,65 s com a opção escolhida preenchida e um "✓ ok", e então sai. O foco já foi para a próxima. |
| 3 | Estados (sucesso) | Com as pendências zeradas, "Tudo certo" aparecia estático. | local | Aparece com um check animado curto (0,28 s, escala e opacidade), parado com movimento reduzido. Vale no topo e no rodapé. |
| 4 | Fluxo: estado atual óbvio | O rodapé mostrava "Faltam 5", "Faltam 2": uma contagem que só diminui não mostra o avanço. | conceitual | "2 de 5 respondidas", com o fio superior do rodapé enchendo em índigo. A conta (`askedQuestions` e `answeredProgress`) é pura e testada. "Tudo certo" no zero. |
| 5 | Fluxo: chegada | Ao entrar no ②, o foco ia para o título "Passo 2 de 4". | local | O foco vai para a primeira pergunta pendente. No toque, uma caixa de texto não recebe foco, para o teclado não cobrir a tela antes da leitura. Sem pendência, o foco continua no título. |
| 6 | Interação: teclado | Enter na última resposta de texto só confirmava o campo. | local | Sem mais nada pendente, Enter segue para o ③. A trava de hardblock do formulário continua sendo quem decide, e um passo bloqueado não avança. |
| 7 | Fluxo: transições | A troca de passo era seca. | local | Entrada de 180 ms (opacidade e 6 px de subida) no painel que aparece, nada com `prefers-reduced-motion`. Usa a Web Animations API sobre o painel, então o formulário do ② continua montado. |
| 8 | Tipo: mesma função, mesmo tamanho | Havia 15 px, 13 px e `text-lg` soltos. A pergunta do ② tinha o tamanho do texto comum, e os títulos dos passos variavam. | falta de token | Uma escala só, em `.quote-flow` (`globals.css`): 13 meta · 14 apoio · 16 corpo e valores · 18 pergunta do ② · 20 título de seção. Os `text-[15px]` e `text-[13px]` dos passos saíram. |
| 9 | Cor: hierarquia e teto do laranja | "Usar todas" era laranja, competindo com "Continuar". O bloco "Encontramos no seu texto" tinha fundo lilás, e "Usar" era um botão-caixa dentro da caixa. | conceitual | Só "Continuar" e "Enviar solicitação" seguem laranja. "Usar todas" passou a botão secundário (contorno índigo). O bloco ficou com um fio e sem fundo, e "Usar" e "Ignorar" viraram botões de texto. |
| 10 | Contraste | Elementos novos. | verificação | Medido nos tokens dos dois temas (ver abaixo). Tudo passa AA com folga. |
| 11 | Responsivo | — | verificação | Nenhuma rolagem horizontal nos quatro passos, 1440 e 390, nos dois temas. |
| 12 | Código | — | limpeza | Sem saída de depuração. `ReadyCheck` é um componente só, usado no topo e no rodapé. Toda regra nova é pura, mora em `_shared/demo` e tem teste. |

### Contraste dos elementos novos (WCAG AA, texto ≥ 4,5:1)

| Elemento | Claro | Escuro |
|---|---|---|
| "✓ ok" e "Tudo certo" (`portal-success-ink` sobre o canvas) | 6,02 | 5,98 |
| Texto de apoio a 75% (bloco de sugestões, "No seu texto") | 7,04 | 9,86 |
| "Usar" e "Usar todas" em índigo | 11,46 | 9,87 |
| Opção marcada (Sim/Não preenchido) | 12,47 | 9,87 |
| Fio de progresso do rodapé | 11,46 | 9,87 |

## O que ficou de fora, e por quê

- **Regras de negócio.** Nada mudou: os hardblocks, `evaluateHardblocks`, `guardSubmit`, a criação da cotação só no ④ e a lista de ignoradas continuam como estavam. Usar a sugestão de carga perigosa chama o mesmo `applySuggestion` de antes.
- **Textos.** Nenhum texto existente foi reescrito. Os únicos textos novos são "ok", "No seu texto: … · Usar" e "N de M respondidas".
- **Tela do analista.** `ManualForm`, `ObservationSuggestions` e `SegmentedChoice` são compartilhados. O que mudou de comportamento só age com as props do portal (`questionsFirst`, `observationSuggestions`). O visual mais leve do bloco de sugestões vale para os dois lados, e o analista hoje não o renderiza.
- **Lançador da Impeccable** (detector automático e `impeccable context`): não foi executado, pelo motivo dado no início.

## Prints

Em `docs/screenshots/nova-cotacao-polish/`:

- `comparativo/`: antes e depois lado a lado, `{desktop,celular}-{claro,escuro}-{1-documentos, 2-dados-topo, 2-dados-tudo-certo, 3-agentes-e-prazo, 4-revisar-e-enviar}.png`.
- `antes/` e `depois/`: as capturas avulsas, incluindo o ② respondendo e as páginas inteiras. Só no `depois/` estão `2-dados-resposta-ok` (o "ok" com o Sim preenchido) e `2-dados-ok-perigosa` (depois de usar a sugestão dentro da pergunta).

## Verificação

- `npm run test:unit`: 1057 passaram, 0 falharam (inclui os testes novos do progresso e da divisão das sugestões).
- `npm run test:quotation-preview`: 27 passaram, 0 falharam.
- `npx tsc --noEmit`: limpo.
- Roteiro Playwright nas quatro combinações:
  - a sugestão de carga perigosa aparece só dentro da pergunta e responde a pergunta;
  - o rodapé passa a "3 de 5 respondidas";
  - Enter no PO avança para o ③;
  - o "ok" aparece e a linha sai depois;
  - nenhuma rolagem horizontal e nenhum erro de página.
