import { describe, expect, it } from "vitest"
import { interpretMessage, resolveSubject, type Intent } from "./intent"

const names = [
  "Alimentação", "Compras", "Cuidados Pessoais", "Educação", "Lazer", "Mercado", "Moradia",
  "Outros", "Presentes", "Saúde", "Serviços", "Transporte",
]
const vocabulary = {
  categories: names.map(name => ({ id: name, name })),
  cards: ["Cartão C6", "Cartão Itaú", "Cartão Nubank"],
}
// Quinta-feira, 24/12/2026, 15h em São Paulo.
const NOW = new Date("2026-12-24T18:00:00Z")
const read = (text: string) => interpretMessage(text, vocabulary, NOW)

/** Resumo da intenção para comparar em tabela. */
function brief(intent: Intent): string {
  const subject = "subject" in intent
    ? intent.subject.type === "category" ? intent.subject.category.name
      : intent.subject.type === "merchant" ? `"${intent.subject.term}"`
        : intent.subject.type === "options" ? intent.subject.categories.map(({ name }) => name).join("|") : "tudo"
    : ""
  const period = "period" in intent && intent.period ? `@${intent.period.label}` : ""
  switch (intent.type) {
    case "entry":
      return intent.kind + " " + intent.options
        .map(({ description, amount, date }) => `${description} ${amount} ${date.getDate()}/${date.getMonth() + 1}`)
        .join(" ou ")
    case "afford":
      return `afford ${intent.amount} ${subject}`
    case "list":
      return ["list", subject, period, intent.above && ">", intent.largest && "maiores", intent.amount].filter(Boolean).join(" ")
    case "bill":
      return ["bill", intent.card, period, intent.isPayment && "pagamento"].filter(Boolean).join(" ")
    case "upcoming":
      return "upcoming " + intent.range
    case "followUp":
      return `followUp [${intent.term}] [${intent.periodText}]`
    default:
      return [intent.type, subject, period].filter(Boolean).join(" ")
  }
}

describe("interpretMessage", () => {
  it.each([
    // Orçamento
    ["quanto eu ainda tenho de orçamento pra mercado", "budget Mercado"],
    ["qto ainda tenho pra mercado", "budget Mercado"],
    ["quanto sobra de lazer esse mes", "budget Lazer"],
    ["orcamento transporte", "budget Transporte"],
    ["mercado", "budget Mercado"],
    ["ja estourei alimentaçao?", "budget Alimentação"],
    ["qnt posso gastar por dia em lazer", "budget Lazer"],
    ["to no limite de qual?", "budget tudo"],
    ["orçamento", "budget tudo"],
    ["quanto tenho pra comida?", "budget Alimentação"],
    // Simulação
    ["posso gastar 200 em lazer?", "afford 200 Lazer"],
    ["posso gastar 200,00 em lazer?", "afford 200 Lazer"],
    ["da pra gastar 150 no mercado hj", "afford 150 Mercado"],
    ["tenis de 400 cabe?", 'afford 400 "tenis"'],
    ["200 de ifood estoura?", 'afford 200 "ifood"'],
    // Gasto
    ["qto gastei em saude", "spending Saúde"],
    ["gastos mercado mes passado", "spending Mercado @novembro"],
    ["quanto foi de tranporte em nov", "spending Transporte @novembro"],
    ["onde to gastando mais", "spending tudo"],
    ["quanto gastei com uber em novembro", 'spending "uber" @novembro'],
    ["ifood esse mes", 'spending "ifood" @dezembro'],
    ["mercado livre", 'spending "mercado livre"'],
    ["pao de açucar", 'spending "pao de acucar"'],
    ["99", 'spending "99"'],
    ["gastos de ontem", "spending tudo @ontem"],
    ["quanto gastei hoje?", "spending tudo @hoje"],
    ["quanto gastei esta semana", "spending tudo @esta semana"],
    ["quanto gastei nos ultimos 7 dias", "spending tudo @últimos 7 dias"],
    ["quanto gastei em 2025", "spending tudo @2025"],
    ["quanto gastei com mercado em janeiro", "spending Mercado @janeiro"],
    ["gastei 200 no mercado?", "spending Mercado"],
    ["quanto tenho de mercado em novembro", "spending Mercado @novembro"],
    // Lista
    ["oq comprei no sabado", "list tudo @dia 19/12"],
    ["ultimas compras", "list tudo"],
    ["ultimas compras de mercado", "list Mercado"],
    ["quanto gastei em compras", "spending Compras"],
    ["cade o pix de 45,90", 'list "pix" 45.9'],
    ["não gastei 45,90 no ifood", 'list "ifood" 45.9'],
    ["ja paguei a luz?", 'list "luz"'],
    // Fatura
    ["qto ta a fatura do itau", "bill Cartão Itaú"],
    ["fatura", "bill"],
    ["qnd fecha o c6", "bill Cartão C6"],
    ["paguei a fatura 1200", "bill pagamento"],
    ["paguei a fatura do nubank 1200,50", "bill Cartão Nubank pagamento"],
    ["fatura do c6 de novembro", "bill Cartão C6 @novembro"],
    // Vencimentos
    ["oq vence essa semana", "upcoming 7"],
    ["tem conta pra pagar amanha?", "upcoming 1"],
    ["o que vence mes que vem", "upcoming nextMonth"],
    ["vencimentos", "upcoming 15"],
    // Despesa
    ["uber 23", "EXPENSE Uber 23 24/12"],
    ["almoço 32.50 ontem", "EXPENSE Almoço 32.5 23/12"],
    ["gastei 80 no posto", "EXPENSE Posto 80 24/12"],
    ["farmacia 45,90 20/12", "EXPENSE Farmacia 45.9 20/12"],
    ["99 18", "EXPENSE 99 18 24/12"],
    ["mercado 1.200", "EXPENSE Mercado 1200 24/12"],
    ["mercado 200", "EXPENSE Mercado 200 24/12"],
    ["30 reais no bar do zé", "EXPENSE Bar do zé 30 24/12"],
    ["Oi! gastei 30 no mercado", "EXPENSE Mercado 30 24/12"],
    ["paguei a luz 180", "EXPENSE Luz 180 24/12"],
    ["fatura vivo 80", "EXPENSE Fatura vivo 80 24/12"],
    ["2 cervejas 30,00", "EXPENSE 2 cervejas 30 24/12"],
    // Dois números possíveis: pergunta qual é o valor
    ["2 cervejas 30", "EXPENSE 2 cervejas 30 24/12"],
    ["10 almoço 2 cafés", "EXPENSE Almoço 2 cafés 10 24/12 ou 10 almoço cafés 2 24/12"],
    ["luz 120 água 45,90", "EXPENSE Luz água 45,90 120 24/12 ou Luz 120 água 45.9 24/12"],
    ["almoço 35 gorjeta 3,50", "EXPENSE Almoço gorjeta 3,50 35 24/12 ou Almoço 35 gorjeta 3.5 24/12"],
    ["uber 31 antes de ontem", "EXPENSE Uber 31 22/12"],
    ["uber 31 ante ontem", "EXPENSE Uber 31 22/12"],
    ["consulta 350 amanhã", "EXPENSE Consulta 350 25/12"],
    ["segunda parcela do curso 200", "EXPENSE Segunda parcela do curso 200 24/12"],
    ["prestação 5/12 do carro 900", "EXPENSE Prestação 5/12 do carro 900 24/12"],
    ["prato do dia 25,90", "EXPENSE Prato do dia 25.9 24/12"],
    ["gastei 150 na 25 de março", "EXPENSE 25 de março 150 24/12"],
    ["mercado 50 semana passada", "whichDay"],
    ["salário da empregada 1500", "EXPENSE Salário da empregada 1500 24/12"],
    ["gastei 80 em 2 pizzas", "EXPENSE 2 pizzas 80 24/12 ou 80 em pizzas 2 24/12"],
    ["uber 23 às 14:30", "EXPENSE Uber às 14:30 23 24/12"],
    ["gastei 20 na 99", "EXPENSE 99 20 24/12"],
    ["uber 23, ifood 45 e mercado 100", "multiple"],
    ["uber 23,00\nifood 45,00", "multiple"],
    ["geladeira 1200 em 3 vezes", "installments"],
    ["comprei 2 camisetas por 99", "EXPENSE 2 camisetas 99 24/12"],
    ["camiseta 99, bermuda 120", "multiple"],
    ["camiseta 99", "EXPENSE Camiseta 99 24/12"],
    ["uber 23,50\nmercado 120", "multiple"],
    ["farmácia R$ 30\npadaria 12", "multiple"],
    ["uber 23 no cartão c6", "EXPENSE Uber no cartão c6 23 24/12"],
    ["mercado 60 dia 5 do mês passado", "EXPENSE Mercado 60 5/11"],
    ["uber 17 reais e 90 centavos", "EXPENSE Uber 17.9 24/12"],
    ["paguei 80 de devolução pro joão", "EXPENSE Devolução pro joão 80 24/12"],
    ["mercado 120 dia 20 de novembro", "EXPENSE Mercado 120 20/11"],
    ["quero lançar uber 23", "EXPENSE Uber 23 24/12"],
    ["aluguel 2025,00", "EXPENSE Aluguel 2025 24/12"],
    ["aluguel 2025", "EXPENSE Aluguel 2025 24/12"],
    ["luz dezembro 90,00", "EXPENSE Luz dezembro 90 24/12"],
    ["luz dezembro 90", "EXPENSE Luz dezembro 90 24/12"],
    ["paguei o salario da diarista 200", "EXPENSE Salario da diarista 200 24/12"],
    // Receita
    ["recebi 1500 do freela", "INCOME Freela 1500 24/12"],
    ["caiu o salario 7500", "INCOME Salario 7500 24/12"],
    ["+200 freela", "INCOME Freela 200 24/12"],
    ["estorno uber 23,90", "INCOME Estorno uber 23.9 24/12"],
    ["salário 5000", "INCOME Salário 5000 24/12"],
    ["ontem recebi 300 do freela", "INCOME Freela 300 23/12"],
    ["pix recebido 200", "INCOME Pix recebido 200 24/12"],
    ["comissão 500", "INCOME Comissão 500 24/12"],
    ["freela site 1500", "INCOME Freela site 1500 24/12"],
    ["venda do celular 600", "INCOME Venda do celular 600 24/12"],
    ["décimo terceiro 5000", "INCOME Décimo terceiro 5000 24/12"],
    ["13º salário 5000", "INCOME 13º salário 5000 24/12"],
    ["recebi pix de 80 da ana", "INCOME Pix da ana 80 24/12"],
    ["me pagaram 200", "INCOME Me pagaram 200 24/12"],
    ["vendi o sofá por 300", "INCOME Vendi o sofá 300 24/12"],
    ["recebi R$ 2025 de férias", "INCOME Férias 2025 24/12"],
    // Pergunta ou pedido com número não vira despesa
    ["últimas 10 compras", "list tudo"],
    ["gastos dos últimos 3 meses", "spending tudo @últimos 3 meses"],
    ["quanto gastei com uber nos últimos 3 meses?", 'spending "uber" @últimos 3 meses'],
    ["top 5 gastos", "list tudo maiores"],
    ["as 5 maiores compras do mês", "list tudo @dezembro maiores"],
    ["as 5 últimas compras", "list tudo"],
    ["compras maiores que 100", "list tudo > 100"],
    ["quero gastar 200 em lazer", "afford 200 Lazer"],
    ["gastei mais de 500 em mercado esse mês?", "spending Mercado @dezembro"],
    ["contas dos próximos 45 dias", "upcoming 45"],
    ["quanto gastei de 1 a 15 de novembro", "spending tudo @01/11 a 15/11"],
    ["gastos de 20/11 a 05/12", "spending tudo @20/11 a 05/12"],
    ["quanto foi a conta de luz em novembro?", 'spending "luz" @novembro'],
    ["quais contas ainda não paguei?", "upcoming 15"],
    ["paguei o mínimo da fatura 300", "bill pagamento"],
    ["paguei a fatura atrasada 1500", "bill pagamento"],
    ["paguei parte da fatura do itaú 500", "bill Cartão Itaú pagamento"],
    ["paguei a fatura itaú uniclass 900", "bill Cartão Itaú pagamento"],
    ["gastos acima de 100", "list tudo > 100"],
    ["contas dos próximos 10 dias", "upcoming 10"],
    ["consigo gastar 200 em lazer", "afford 200 Lazer"],
    ["se eu gastar 200 em lazer", "afford 200 Lazer"],
    ["mudar orçamento do mercado para 800", "budgetEdit Mercado"],
    ["paguei o cartão de crédito 1500", "bill pagamento"],
    ["quanto posso gastar hoje?", "budget tudo"],
    ["quanto posso gastar essa semana em lazer?", "budget Lazer"],
    ["quanto paguei de conta de luz em novembro?", 'spending "luz" @novembro'],
    ["já paguei a conta de luz?", 'list "luz"'],
    ["fatura de novembro", "bill @novembro"],
    ["gastos do dia 20 de novembro", "spending tudo @dia 20/11"],
    ["gastos 2025", "spending tudo @2025"],
    ["quanto gastei do dia 25 ao dia 30?", "spending tudo @25/11 a 30/11"],
    ["o que vence em janeiro?", "upcoming 38"],
    ["o que vence dia 28?", "upcoming 4"],
    ["o que vence dia 5?", "upcoming 12"],
    ["quais foram meus maiores gastos em dezembro", "list tudo @dezembro maiores"],
    ["fatura do itaú do mês que vem", "bill Cartão Itaú @janeiro de 2027"],
    ["bom dia, quanto tenho pra mercado?", "budget Mercado"],
    ["quanto falta pra estourar mercado", "budget Mercado"],
    ["quanto dá pra gastar por dia?", "budget tudo"],
    ["tô gastando muito com lazer?", "spending Lazer"],
    ["qual minha maior despesa", "list tudo maiores"],
    ["quanto gastei no fim de semana", "spending tudo @fim de semana"],
    ["comparar com mês passado", "summary"],
    ["quanto gastei a mais que mês passado", "summary"],
    ["meu salário caiu?", "income"],
    ["quanto devo no cartão", "bill"],
    ["transferi 200 pra poupança", "transfer"],
    ["sim", "useButtons"],
    ["cancelar", "useButtons"],
    // Demais
    ["tenis 3x 120", "installments"],
    ["oi", "menu"],
    ["o q vc faz", "help"],
    ["obrigado!", "thanks"],
    ["desfazer", "undo"],
    ["como estou esse mês?", "summary @dezembro"],
    ["quanto recebi esse mes?", "income @dezembro"],
    ["quanto recebi em novembro", "income @novembro"],
    ["lançamentos sem categoria", "uncategorized"],
    ["e lazer?", "followUp [lazer] []"],
    ["e mês passado?", "followUp [] [mes passado]"],
  ])("%s → %s", (text, expected) => {
    expect(brief(read(text))).toBe(expected)
  })

  it.each([
    ["/menu", "menu"],
    ["/menu@mypocket_bot", "menu"],
    ["/orcamento mercado", "budget Mercado"],
    ["/orcamento 200,00", 'budget "200,00"'],
    ["/gastos uber novembro", 'spending "uber" @novembro'],
    ["/fatura itau", "bill Cartão Itaú"],
    ["/naoexiste 45,90", "unknown"],
    ["/ 45,90 teste", "unknown"],
  ])("comando %s → %s", (text, expected) => {
    expect(brief(read(text))).toBe(expected)
  })

  it("não lança despesa quando a data não existe", () => {
    expect(read("uber 23,00 31/02/2026").type).toBe("unknown")
  })
})

describe("resolveSubject", () => {
  it("mostra as opções quando o termo serve para mais de uma categoria", () => {
    const categories = [{ id: "1", name: "Casa Praia" }, { id: "2", name: "Casa Campo" }]
    expect(resolveSubject("casas", [{ id: "3", name: "Casal" }, { id: "4", name: "Casar" }])).toMatchObject({ type: "options" })
    expect(resolveSubject("casa", categories)).toMatchObject({ type: "options", categories })
  })

  it("aceita erro de digitação e começo do nome", () => {
    expect(resolveSubject("mercdo", vocabulary.categories)).toMatchObject({ category: { name: "Mercado" } })
    expect(resolveSubject("pessoais", vocabulary.categories)).toMatchObject({ category: { name: "Cuidados Pessoais" } })
  })
})
