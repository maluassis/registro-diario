// Leitura e escrita da nota diária do Obsidian.
// Regra de ouro: só mexe nas propriedades que o app altera e na seção
// "O que fiz hoje". Todo o resto do arquivo fica byte a byte igual.

const RE_CHAVE = /^([^\s#\-][^:]*):(.*)$/;

function quebraDe(texto) {
  return texto.includes("\r\n") ? "\r\n" : "\n";
}

/** Separa o arquivo em linhas do frontmatter e linhas do corpo. */
export function dividir(texto) {
  const eol = quebraDe(texto);
  const linhas = texto.split(/\r?\n/);
  if (linhas[0]?.trimEnd() === "---") {
    for (let i = 1; i < linhas.length; i++) {
      if (linhas[i].trimEnd() === "---") {
        return { eol, fm: linhas.slice(1, i), corpo: linhas.slice(i + 1) };
      }
    }
  }
  return { eol, fm: null, corpo: linhas };
}

function juntar({ eol, fm, corpo }) {
  const partes = fm ? ["---", ...fm, "---", ...corpo] : corpo;
  return partes.join(eol);
}

/** Agrupa o frontmatter em blocos: uma linha "chave:" + suas linhas de continuação. */
function blocos(fm) {
  const lista = [];
  for (const linha of fm) {
    const m = linha.match(RE_CHAVE);
    if (m && !/^\s/.test(linha)) {
      lista.push({ chave: m[1].trim(), resto: m[2], linhas: [linha] });
    } else if (lista.length) {
      lista[lista.length - 1].linhas.push(linha);
    } else {
      lista.push({ chave: null, resto: "", linhas: [linha] });
    }
  }
  return lista;
}

function lerEscalar(s) {
  s = s.trim();
  if (s === "" || s === "null" || s === "~") return null;
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const dentro = s.slice(1, -1);
    return s[0] === '"' ? dentro.replace(/\\"/g, '"').replace(/\\\\/g, "\\") : dentro.replace(/''/g, "'");
  }
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function lerBloco(b) {
  const resto = b.resto.trim();
  if (resto === "[]") return [];
  if (resto !== "") {
    if (resto.startsWith("[") && resto.endsWith("]")) {
      return resto.slice(1, -1).split(",").map(lerEscalar).filter(v => v !== null);
    }
    return lerEscalar(resto);
  }
  const itens = b.linhas.slice(1)
    .map(l => l.match(/^\s*-\s?(.*)$/))
    .filter(Boolean)
    .map(m => lerEscalar(m[1]));
  return itens.length ? itens : null;
}

/** Lê todas as propriedades do frontmatter como um objeto simples. */
export function lerPropriedades(texto) {
  const { fm } = dividir(texto);
  const props = {};
  if (!fm) return props;
  for (const b of blocos(fm)) if (b.chave) props[b.chave] = lerBloco(b);
  return props;
}

const PRECISA_ASPAS = /^\s|\s$|: | #|^[-?:,\[\]{}#&*!|>'"%@`]|^(true|false|null|yes|no|on|off|~)$|^-?\d+(\.\d+)?$/i;

function escreverEscalar(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  const s = String(v);
  if (s === "" || PRECISA_ASPAS.test(s)) return '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  return s;
}

function escreverBloco(chave, v) {
  if (Array.isArray(v)) {
    if (!v.length) return [`${chave}:`];
    return [`${chave}:`, ...v.map(item => `  - ${escreverEscalar(item)}`)];
  }
  const s = escreverEscalar(v);
  return [s === "" ? `${chave}:` : `${chave}: ${s}`];
}

/**
 * Aplica alterações às propriedades. `alteracoes` é { chave: valor };
 * valor null deixa a chave vazia ("chave:"), que no seu sistema quer dizer "não registrei".
 */
export function definirPropriedades(texto, alteracoes) {
  const partes = dividir(texto);
  const fm = partes.fm ?? [];
  const lista = blocos(fm);
  const faltam = new Set(Object.keys(alteracoes));
  for (const b of lista) {
    if (b.chave && faltam.has(b.chave)) {
      b.linhas = escreverBloco(b.chave, alteracoes[b.chave]);
      faltam.delete(b.chave);
    }
  }
  const novas = [...faltam].flatMap(k => escreverBloco(k, alteracoes[k]));
  partes.fm = [...lista.flatMap(b => b.linhas), ...novas];
  if (!partes.fm.length) partes.fm = [];
  return juntar(partes);
}

// ---------- "O que fiz hoje" ----------

const RE_TITULO_FIZ = /^#{1,6}\s*O que fiz hoje\s*$/i;
const RE_ITEM = /^\s*[-*]\s+(.*\S)\s*$/;
const RE_ITEM_VAZIO = /^\s*[-*]\s*$/;

function acharSecaoFiz(corpo) {
  const ini = corpo.findIndex(l => RE_TITULO_FIZ.test(l.trim()));
  if (ini < 0) return null;
  let fim = ini + 1;
  while (fim < corpo.length && (RE_ITEM.test(corpo[fim]) || RE_ITEM_VAZIO.test(corpo[fim]))) fim++;
  return { ini, fim };
}

export function lerOQueFiz(texto) {
  const { corpo } = dividir(texto);
  const s = acharSecaoFiz(corpo);
  if (!s) return [];
  return corpo.slice(s.ini + 1, s.fim).map(l => l.match(RE_ITEM)?.[1]).filter(Boolean);
}

/** Acrescenta uma linha em "O que fiz hoje", antes do "- " vazio do modelo, se houver. */
export function adicionarOQueFiz(texto, item) {
  item = item.replace(/\s+/g, " ").trim();
  if (!item) return texto;
  const partes = dividir(texto);
  const corpo = partes.corpo;
  const s = acharSecaoFiz(corpo);
  if (!s) {
    while (corpo.length && corpo[corpo.length - 1].trim() === "") corpo.pop();
    corpo.push("", "#### O que fiz hoje", `- ${item}`, "");
    return juntar(partes);
  }
  let pos = s.fim;
  for (let i = s.ini + 1; i < s.fim; i++) {
    if (RE_ITEM_VAZIO.test(corpo[i])) { pos = i; break; }
  }
  corpo.splice(pos, 0, `- ${item}`);
  return juntar(partes);
}

/** Apaga a n-ésima linha preenchida de "O que fiz hoje". */
export function removerOQueFiz(texto, indice) {
  const partes = dividir(texto);
  const s = acharSecaoFiz(partes.corpo);
  if (!s) return texto;
  let n = -1;
  for (let i = s.ini + 1; i < s.fim; i++) {
    if (RE_ITEM.test(partes.corpo[i]) && ++n === indice) {
      partes.corpo.splice(i, 1);
      return juntar(partes);
    }
  }
  return texto;
}

// ---------- Entrada ----------
// A linha "**Entrada**: ..." guarda os detalhes de outra dor e outro remédio,
// como manda a legenda da nota. Cada trecho do app é separado por " · ".

const RE_ENTRADA = /^(\*\*Entrada\*\*:)[ \t]*(.*?)\s*$/;
const SEP = " · ";

/** Trechos da linha Entrada (separados por " · "). */
export function lerEntrada(texto) {
  const linha = dividir(texto).corpo.find(l => RE_ENTRADA.test(l));
  const conteudo = linha?.match(RE_ENTRADA)[2] ?? "";
  return conteudo ? conteudo.split(SEP).map(s => s.trim()).filter(Boolean) : [];
}

export function adicionarNaEntrada(texto, trecho) {
  trecho = trecho.replace(/\s+/g, " ").trim();
  if (!trecho) return texto;
  const partes = dividir(texto);
  const i = partes.corpo.findIndex(l => RE_ENTRADA.test(l));
  if (i < 0) {
    const fiz = partes.corpo.findIndex(l => RE_TITULO_FIZ.test(l.trim()));
    const pos = fiz >= 0 ? fiz : partes.corpo.length;
    partes.corpo.splice(pos, 0, `**Entrada**: ${trecho}`, "");
    return juntar(partes);
  }
  const [, rotulo, conteudo] = partes.corpo[i].match(RE_ENTRADA);
  partes.corpo[i] = `${rotulo} ${conteudo ? conteudo + SEP : ""}${trecho}`;
  return juntar(partes);
}

export function removerDaEntrada(texto, trecho) {
  const partes = dividir(texto);
  const i = partes.corpo.findIndex(l => RE_ENTRADA.test(l));
  if (i < 0) return texto;
  const [, rotulo, conteudo] = partes.corpo[i].match(RE_ENTRADA);
  const lista = conteudo.split(SEP).map(s => s.trim()).filter(Boolean);
  const j = lista.indexOf(trecho);
  if (j < 0) return texto;
  lista.splice(j, 1);
  partes.corpo[i] = `${rotulo} ${lista.join(SEP)}`;
  return juntar(partes);
}

// ---------- Ponto ----------

const RE_INTERVALO = /^(\d{1,2}):(\d{2})\s*(?:-\s*(?:(\d{1,2}):(\d{2}))?)?\s*$/;

/** "09:10-11:30" → { ini: 550, fim: 690 }; "09:10-" ou "09:10" → { ini: 550, fim: null }. */
export function lerIntervalo(s) {
  const m = String(s ?? "").match(RE_INTERVALO);
  if (!m) return null;
  const ini = +m[1] * 60 + +m[2];
  if (m[3] === undefined) return { ini, fim: null };
  let fim = +m[3] * 60 + +m[4];
  if (fim < ini) fim += 1440; // atravessou a meia-noite
  return { ini, fim };
}

export function hhmm(min) {
  min = ((min % 1440) + 1440) % 1440;
  return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
}

/** Índice do intervalo aberto (sem saída), ou -1. */
export function intervaloAberto(ponto) {
  return (ponto ?? []).findIndex(p => lerIntervalo(p)?.fim === null);
}

/** Soma dos intervalos fechados, em horas com 2 casas; null se não há nenhum fechado. */
export function horasDoPonto(ponto) {
  const fechados = (ponto ?? []).map(lerIntervalo).filter(i => i && i.fim !== null);
  if (!fechados.length) return null;
  const min = fechados.reduce((t, i) => t + (i.fim - i.ini), 0);
  return Math.round((min / 60) * 100) / 100;
}

// ---------- Modelo ----------

/** Troca as variáveis do plugin Daily Notes ({{date}}, {{title}}, {{time}}). */
export function preencherModelo(modelo, data, agora = new Date()) {
  const [a, m, d] = data.split("-");
  const formatar = fmt => fmt
    .replace(/YYYY/g, a).replace(/MM/g, m).replace(/DD/g, d)
    .replace(/HH/g, String(agora.getHours()).padStart(2, "0"))
    .replace(/mm/g, String(agora.getMinutes()).padStart(2, "0"));
  return modelo
    .replace(/\{\{\s*date\s*:\s*([^}]+)\}\}/g, (_, f) => formatar(f.trim()))
    .replace(/\{\{\s*time\s*:\s*([^}]+)\}\}/g, (_, f) => formatar(f.trim()))
    .replace(/\{\{\s*(date|title)\s*\}\}/g, data)
    .replace(/\{\{\s*time\s*\}\}/g, formatar("HH:mm"));
}
