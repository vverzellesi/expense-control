# Telegram: consultas, menu com informação e conversa mais livre

## Como está hoje

Entrada: `src/app/api/telegram/webhook/route.ts` → `src/lib/telegram/bot.ts` → `commands.ts`, `queries.ts` e `parser.ts`.

| Jornada | O que faz | Limite |
|---|---|---|
| `/start` e `/desvincular` | Vincula por token de 10 minutos | Aceita grupo: qualquer pessoa do grupo consultaria os dados |
| `/menu` | Três botões fixos | Não traz nenhuma informação |
| Resumo do mês | Receitas, despesas, partes do gasto e orçamento total | Só o mês corrente; soma lançamentos futuros sem dizer |
| Gastos por categoria | Lista com orçamento quando existe | Não diz quanto resta nem quanto dá por dia |
| Últimas transações | Dez por página | Ordena por data sem corte: as parcelas futuras aparecem primeiro |
| Texto livre | Só entende despesa com centavos (`45,90`) | `uber 23`, comandos e perguntas recebem "Não consegui entender" |
| Data do lançamento | Hoje, quando omitida | O servidor roda em UTC: depois das 21h grava o dia seguinte |
| Confirmar despesa | Cria o lançamento | Dois toques rápidos podem falhar; não há desfazer; não mostra o orçamento |
| Fotos e CSV | Importa com revisão | Funciona; botão de confirmar sem proteção contra toque duplo |
| Navegação | Cada toque envia uma mensagem nova | A conversa enche de mensagens repetidas |
| Erros | Vão só para o log | A pessoa fica sem resposta |

## Propostas

1. **Menu com informação.** Gasto do mês e diferença para o mesmo dia do mês anterior, quanto resta nos orçamentos e por dia, categorias em atenção, próxima fatura e lançamentos sem categoria.
2. **Orçamento por categoria.** `/orcamento`, botão por categoria e perguntas como "quanto ainda tenho pra mercado?". Mostra limite, gasto, já agendado até o fim do mês, disponível, valor por dia e últimas compras.
3. **Simulação.** "Posso gastar 200 em lazer?" responde quanto sobraria.
4. **Perguntas de gasto.** "Quanto gastei com uber em novembro?", "gastos de ontem", "mercado mês passado".
5. **Faturas e próximos vencimentos.** `/fatura` e `/vencimentos`, com os mesmos cálculos das telas.
6. **Sem categoria.** Revisão um a um, com sugestão e botões.
7. **Lançamento mais simples.** Valor sem centavos, "ontem", dia e mês sem ano e receita. Depois de gravar, mostra o orçamento da categoria e permite desfazer.
8. **Navegação.** Os botões editam a mesma mensagem. Os comandos aparecem no menu do Telegram.
9. **Resumo diário opcional.** Desligado por padrão, enviado depois da sincronização da manhã.
10. **Correções.** Data depois das 21h, futuras em "Últimas", toque duplo, grupos, erro sem resposta e limite de tamanho da mensagem.

## O que a validação mudou

Três revisões independentes (produto, números e robustez) leram o código e as propostas.

- **Disponível** = limite − gasto até hoje − agendado até o fim do mês. O gasto até hoje é o da Visão do mês. Com o agendado, é o de Configurações.
- **Total dos orçamentos** soma só as categorias com limite. As estouradas ficam à parte, para não sumirem na soma.
- **Pergunta vence valor.** "Posso gastar 200 em lazer?" e "gastei 200 no mercado?" nunca viram despesa. "Mercado 200" vira, com um botão para quem queria consultar.
- **Compra em dobro.** A sincronização não reconhece o que foi lançado pelo bot. Antes de confirmar, o bot procura a mesma quantia no banco em até 3 dias e avisa. Depois da sincronização não há junção automática.
- **Hora do dado.** As respostas mostram quando o banco foi atualizado.
- **Continuação.** "E lazer?" e "e mês passado?" aproveitam a consulta anterior por 30 minutos.
- **Toque duplo.** A pendência é apagada na mesma transação que grava. Só um toque leva.
- **Privado.** Mensagens e botões em grupo são recusados, inclusive com vínculo antigo.
- **Dúvida vira pergunta.** Com dois valores possíveis ("gastei 80 em 2 pizzas") o bot pergunta qual é. Com vários lançamentos, ou com "semana passada" no lugar do dia, pede para mandar de novo.
- **Receita ou despesa.** O tipo é deduzido pelo texto e pode ser trocado na confirmação.

## Decisões

- A interpretação do texto é por regras, sem IA: resposta previsível, testável, sem custo e sem mandar dados financeiros para fora.
- Os números saem de `src/lib/spending-views`, `src/lib/card-statements` e `src/lib/commitments`, para bater com as telas.
- Sem migração de banco. Preferências ficam em `Settings`.
- Os comandos são registrados pelo próprio bot no primeiro menu de cada instância, sem passo manual.

## Fora desta entrega

- Lançar compra parcelada por mensagem. O bot explica e indica a foto da fatura ou o app.
- Juntar sozinho o lançamento do bot com o que chega depois pelo banco.
- Espaços compartilhados: o bot é sempre pessoal.

## Arquivos

| Arquivo | Papel |
|---|---|
| `bot.ts` | Porta de entrada: privado, vínculo, mensagem ou botão |
| `parser.ts` e `intent.ts` | Valor, dia, período e intenção, sem banco |
| `budget.ts` | Situação do orçamento, sem banco |
| `queries.ts` e `data.ts` | Consultas e textos |
| `entry.ts` | Lançamento, categoria e desfazer |
| `review.ts` | Despesas sem categoria |
| `conversation.ts` e `daily.ts` | Continuação e resumo diário |
| `commands.ts` | Vínculo, CSV e fotos |

O teste da conversa inteira fica em `tests/unit/telegram-bot.test.ts`.
