import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lerPropriedades, definirPropriedades, lerOQueFiz, adicionarOQueFiz, removerOQueFiz,
  lerIntervalo, intervaloAberto, horasDoPonto, preencherModelo,
  lerEntrada, adicionarNaEntrada, removerDaEntrada,
} from "../js/nota.js";

const NOTA = `---
cssclasses:
  - painel
  - diaria
ponto:
  - 09:49-12:56
sono_horas: 6.49
dormi_bem: false
dor_pescoco: 1
remedio_outro: false
horas_trabalho: 3.12
---

\`\`\`dataviewjs
const d = dv.current().file.day;
\`\`\`

**Entrada**:

#### O que fiz hoje
- Reunião com Ana
-

> [!grid]
> resto`;

test("lê as propriedades com os tipos certos", () => {
  const p = lerPropriedades(NOTA);
  assert.deepEqual(p.cssclasses, ["painel", "diaria"]);
  assert.deepEqual(p.ponto, ["09:49-12:56"]);
  assert.equal(p.sono_horas, 6.49);
  assert.equal(p.dormi_bem, false);
  assert.equal(p.dor_pescoco, 1);
});

test("altera só as chaves pedidas e preserva o resto byte a byte", () => {
  const novo = definirPropriedades(NOTA, { dor_pescoco: 2, meditei: true, ponto: ["09:49-12:56", "14:00-"] });
  const p = lerPropriedades(novo);
  assert.equal(p.dor_pescoco, 2);
  assert.equal(p.meditei, true);
  assert.deepEqual(p.ponto, ["09:49-12:56", "14:00-"]);
  assert.equal(novo.split("---").slice(2).join("---"), NOTA.split("---").slice(2).join("---"));
  assert.ok(novo.includes("cssclasses:\n  - painel\n  - diaria\n"));
});

test("null deixa a chave vazia (não registrei)", () => {
  const novo = definirPropriedades(NOTA, { dor_pescoco: null });
  assert.match(novo, /\ndor_pescoco:\n/);
  assert.equal(lerPropriedades(novo).dor_pescoco, null);
});

test("aspas só quando o YAML exige", () => {
  const novo = definirPropriedades(NOTA, { atividades: ["tese escrita", "CCP"], teste: "true" });
  assert.match(novo, /atividades:\n  - tese escrita\n  - CCP\n/);
  assert.match(novo, /teste: "true"/);
});

test("preserva quebras de linha do Windows", () => {
  const crlf = NOTA.replace(/\n/g, "\r\n");
  const novo = definirPropriedades(crlf, { meditei: true });
  assert.ok(!/[^\r]\n/.test(novo));
});

test("cria frontmatter se a nota não tiver", () => {
  const novo = definirPropriedades("só texto", { meditei: true });
  assert.equal(novo, "---\nmeditei: true\n---\nsó texto");
});

test("O que fiz hoje: lê, acrescenta antes do item vazio e remove", () => {
  assert.deepEqual(lerOQueFiz(NOTA), ["Reunião com Ana"]);
  const novo = adicionarOQueFiz(NOTA, "Escrevi o cap. 1");
  assert.deepEqual(lerOQueFiz(novo), ["Reunião com Ana", "Escrevi o cap. 1"]);
  assert.match(novo, /- Escrevi o cap\. 1\n- ?\n/);
  assert.deepEqual(lerOQueFiz(removerOQueFiz(novo, 0)), ["Escrevi o cap. 1"]);
});

test("O que fiz hoje: cria a seção se não existir", () => {
  const novo = adicionarOQueFiz("---\na: 1\n---\ntexto\n", "algo");
  assert.deepEqual(lerOQueFiz(novo), ["algo"]);
});

test("Entrada: acrescenta, lê e remove trechos sem mexer no texto já escrito", () => {
  assert.deepEqual(lerEntrada(NOTA), []);
  let t = adicionarNaEntrada(NOTA, "Outra dor: joelho direito, leve");
  assert.match(t, /\n\*\*Entrada\*\*: Outra dor: joelho direito, leve\n/);
  t = adicionarNaEntrada(t, "Outro remédio: dorflex, 1 dose");
  assert.deepEqual(lerEntrada(t), ["Outra dor: joelho direito, leve", "Outro remédio: dorflex, 1 dose"]);
  t = removerDaEntrada(t, "Outra dor: joelho direito, leve");
  assert.deepEqual(lerEntrada(t), ["Outro remédio: dorflex, 1 dose"]);
  const escrito = NOTA.replace(/\*\*Entrada\*\*: ?/, "**Entrada**: dia corrido");
  assert.match(adicionarNaEntrada(escrito, "Outra dor: x"), /\*\*Entrada\*\*: dia corrido · Outra dor: x\n/);
});

test("Entrada: cria a linha antes de O que fiz hoje se não existir", () => {
  const t = adicionarNaEntrada("---\na: 1\n---\n\n#### O que fiz hoje\n- \n", "Outra dor: x");
  assert.match(t, /\*\*Entrada\*\*: Outra dor: x\n\n#### O que fiz hoje/);
});

test("ponto: intervalos, aberto e soma com 2 casas", () => {
  assert.deepEqual(lerIntervalo("09:10-11:30"), { ini: 550, fim: 690 });
  assert.deepEqual(lerIntervalo("09:10-"), { ini: 550, fim: null });
  assert.deepEqual(lerIntervalo("09:10"), { ini: 550, fim: null });
  assert.equal(lerIntervalo("23:30-00:30").fim - lerIntervalo("23:30-00:30").ini, 60);
  assert.equal(intervaloAberto(["08:00-09:00", "10:00-"]), 1);
  assert.equal(horasDoPonto(["09:49-12:56"]), 3.12);
  assert.equal(horasDoPonto(["10:00-14:50", "15:30-16:00", "17:15-19:55"]), 8);
  assert.equal(horasDoPonto(["10:00-"]), null);
});

test("modelo: troca variáveis do Daily Notes", () => {
  assert.equal(preencherModelo("# {{date}} {{date:DD/MM/YYYY}} {{title}}", "2026-12-20"), "# 2026-12-20 20/12/2026 2026-12-20");
});
