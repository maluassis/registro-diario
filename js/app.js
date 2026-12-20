import { CONFIG, salvarConfig } from "./config.js";
import * as od from "./onedrive.js";
import {
  lerPropriedades, definirPropriedades, lerOQueFiz, adicionarOQueFiz, removerOQueFiz,
  lerIntervalo, intervaloAberto, horasDoPonto, hhmm, preencherModelo,
  lerEntrada, adicionarNaEntrada, removerDaEntrada,
} from "./nota.js";

// ---------- Campos (iguais aos do registro.js do cofre) ----------

const ATIVIDADES = ["tese escrita", "tese leitura", "disciplina", "estágio", "grupo de estudo", "orientação", "evento", "CCP", "sistema"];

const SAUDE = [
  { titulo: "Sono", campos: [
    { k: "dormi_bem", rot: "Dormi", tipo: "escolha", op: [[true, "bem"], [false, "mal"]] },
    { k: "sono_horas", rot: "Horas de sono", tipo: "numero", passo: 0.5, un: "h" },
    { k: "sono_levantei", rot: "Levantei (vezes)", tipo: "numero", passo: 1 },
  ] },
  { titulo: "Dores", nota: "0 sem dor · 1 leve · 2 moderada · 3 forte", campos: [
    ["dor_baixo_ventre", "Baixo ventre"], ["dor_maxilar", "Maxilar"], ["dor_lado_esquerdo", "Lado esquerdo"],
    ["dor_cabeca", "Cabeça"], ["dor_pescoco", "Pescoço"], ["dor_outra", "Outra dor"],
  ].map(([k, rot]) => ({ k, rot, tipo: "escolha", op: [[0, "0"], [1, "1"], [2, "2"], [3, "3"]],
    ...(k === "dor_outra" ? { texto: "Outra dor", dica: "onde, desde quando, o que aliviou" } : {}) })) },
  { titulo: "Remédios (doses)", campos: [
    { k: "dipirona", rot: "Dipirona", tipo: "numero", passo: 1 },
    { k: "dramin", rot: "Dramin", tipo: "numero", passo: 1 },
    { k: "miosan", rot: "Miosan", tipo: "numero", passo: 1 },
    { k: "remedio_outro", rot: "Outro remédio", tipo: "simnao", texto: "Outro remédio", dica: "qual, dose e por quê" },
  ] },
  { titulo: "Atividade física", campos: [
    { k: "natacao_m", rot: "Natação (m)", tipo: "escolha", op: [[0, "não nadei"], [700, "700"], [800, "800"], [850, "850"], [900, "900"], [1000, "1000"]] },
    { k: "academia", rot: "Academia", tipo: "simnao" },
    { k: "atividade_outra", rot: "Outra atividade", tipo: "simnao" },
  ] },
  { titulo: "Hábitos", campos: [
    { k: "agua_l", rot: "Água", tipo: "numero", passo: 0.5, un: "L" },
    { k: "meditei", rot: "Meditei", tipo: "simnao" },
    { k: "croche", rot: "Crochetei", tipo: "simnao" },
    { k: "leitura", rot: "Li", tipo: "simnao" },
  ] },
];
const CAMPOS = Object.fromEntries(SAUDE.flatMap(g => g.campos).map(c => [c.k, c]));

// ---------- Estado ----------

const est = {
  data: hoje(),
  carregado: false,
  existe: false,
  texto: "",
  etag: null,
  status: "",
  erro: "",
};
let pend = pendVazio();
let salvando = false, deNovo = false, timer = null;

function pendVazio() { return { props: {}, ponto: [], fiz: [], entrada: [] }; }
function temPend() { return Object.keys(pend.props).length || pend.ponto.length || pend.fiz.length || pend.entrada.length; }
function chavePend(d) { return `registro.pend.${d}`; }
function guardarPend() {
  if (temPend()) localStorage.setItem(chavePend(est.data), JSON.stringify(pend));
  else localStorage.removeItem(chavePend(est.data));
}

function hoje() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function somarDias(data, n) {
  const [a, m, d] = data.split("-").map(Number);
  const x = new Date(a, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
function agoraMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function arquivo(data) { return `${CONFIG.PASTA_DIARIAS}/${data}.md`; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function br(n) { return String(n).replace(".", ","); }

// ---------- Aplicar alterações pendentes a um texto ----------

function aplicarPonto(lista, ops) {
  lista = [...(lista ?? [])];
  for (const op of ops) {
    const aberto = intervaloAberto(lista);
    if (op.tipo === "comecar" && aberto < 0) lista.push(`${hhmm(op.min)}-`);
    if (op.tipo === "parar" && aberto >= 0) {
      lista[aberto] = `${hhmm(lerIntervalo(lista[aberto]).ini)}-${hhmm(op.min)}`;
    }
    if (op.tipo === "adicionar") lista.push(op.valor);
    if (op.tipo === "definir") lista = [...op.lista];
    if (op.tipo === "remover") {
      const i = lista.indexOf(op.valor);
      if (i >= 0) lista.splice(i, 1);
    }
  }
  return lista;
}

function aplicar(texto, p) {
  const props = { ...p.props };
  if (p.ponto.length) {
    const antes = lerPropriedades(texto).ponto;
    const ponto = aplicarPonto(antes, p.ponto);
    props.ponto = ponto.length ? ponto : null;
    const h = horasDoPonto(ponto);
    // As horas seguem o ponto; se o ponto deixou de ter intervalo fechado, elas voltam a ficar vazias.
    if (h !== null) props.horas_trabalho = h;
    else if (horasDoPonto(antes) !== null) props.horas_trabalho = null;
  }
  let t = Object.keys(props).length ? definirPropriedades(texto, props) : texto;
  for (const f of p.fiz) {
    if (f.op === "add") t = adicionarOQueFiz(t, f.item);
    if (f.op === "del") {
      const i = lerOQueFiz(t).indexOf(f.item);
      if (i >= 0) t = removerOQueFiz(t, i);
    }
  }
  for (const e of p.entrada ?? []) {
    t = e.op === "add" ? adicionarNaEntrada(t, e.trecho) : removerDaEntrada(t, e.trecho);
  }
  return t;
}

function textoAtual() { return aplicar(est.texto, pend); }

// ---------- Carregar e salvar ----------

let modeloCache = null;
async function textoDoModelo(data) {
  if (modeloCache === null) {
    const m = await od.ler(CONFIG.MODELO).catch(() => null);
    modeloCache = m ? m.texto : "";
  }
  return preencherModelo(modeloCache, data);
}

async function carregar(data) {
  est.data = data;
  est.carregado = false;
  est.erro = "";
  pend = { ...pendVazio(), ...JSON.parse(localStorage.getItem(chavePend(data)) || "{}") };
  render();
  try {
    const r = await od.ler(arquivo(data));
    if (est.data !== data) return;
    est.existe = !!r;
    est.texto = r ? r.texto : "";
    est.etag = r ? r.etag : null;
    est.carregado = true;
    est.status = temPend() ? "pendente" : "";
    render();
    if (temPend()) agendar(0);
  } catch (e) {
    est.erro = navigator.onLine ? e.message : "Sem conexão. Abra de novo quando tiver internet.";
    render();
  }
}

function alterar(fn) {
  fn(pend);
  guardarPend();
  est.status = "pendente";
  render();
  agendar(900);
}

function agendar(ms) {
  clearTimeout(timer);
  timer = setTimeout(salvar, ms);
}

async function salvar() {
  if (!est.carregado || !temPend()) return;
  if (salvando) { deNovo = true; return; }
  salvando = true;
  const data = est.data;
  const lote = pend;
  pend = pendVazio();
  est.status = "salvando";
  renderStatus();
  try {
    for (let tentativa = 0; ; tentativa++) {
      try {
        const base = est.existe ? est.texto : await textoDoModelo(data);
        const novo = aplicar(base, lote);
        est.etag = await od.gravar(arquivo(data), novo, est.existe ? est.etag : null);
        est.texto = novo;
        est.existe = true;
        break;
      } catch (e) {
        if (!(e instanceof od.Conflito) || tentativa >= 2) throw e;
        // Alguém mudou a nota (o computador, por exemplo): relê e reaplica só o que foi tocado aqui.
        const r = await od.ler(arquivo(data));
        est.existe = !!r;
        est.texto = r ? r.texto : "";
        est.etag = r ? r.etag : null;
      }
    }
    est.status = temPend() ? "pendente" : "salvo";
  } catch (e) {
    // Devolve o lote para a fila; as alterações feitas depois vêm por cima.
    pend = {
      props: { ...lote.props, ...pend.props },
      ponto: [...lote.ponto, ...pend.ponto],
      fiz: [...lote.fiz, ...pend.fiz],
      entrada: [...lote.entrada, ...pend.entrada],
    };
    est.status = navigator.onLine ? "erro" : "offline";
    est.erro = navigator.onLine ? e.message : "";
  } finally {
    if (est.data === data) guardarPend();
    else localStorage.setItem(chavePend(data), JSON.stringify(pend));
    salvando = false;
    render();
    if (deNovo || (temPend() && est.status === "pendente")) { deNovo = false; agendar(300); }
  }
}

async function irPara(data) {
  clearTimeout(timer);
  await salvar();
  carregar(data);
}

// ---------- Interface ----------

const $ = sel => document.querySelector(sel);

function rotuloData(data) {
  const [a, m, d] = data.split("-").map(Number);
  const txt = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return data === hoje() ? `hoje · ${txt}` : txt;
}

function renderStatus() {
  const s = { salvo: "✓ salvo no OneDrive", salvando: "salvando…", pendente: "alterações a salvar…", offline: "sem conexão · salva quando voltar", erro: "erro ao salvar · toque para tentar" }[est.status] ?? "";
  const el = $("#status");
  el.textContent = s;
  el.className = `status ${est.status}`;
}

function controle(c, v) {
  if (c.tipo === "escolha" || c.tipo === "simnao") {
    const op = c.tipo === "simnao" ? [[true, "sim"], [false, "não"]] : c.op;
    const extra = c.tipo === "escolha" && typeof v === "number" && !op.some(([x]) => x === v) ? [[v, String(v)]] : [];
    return `<div class="opcoes">${[...op, ...extra].map(([x, r]) =>
      `<button class="op${x === v ? " on" : ""}" data-campo="${c.k}" data-valor='${JSON.stringify(x)}'>${esc(r)}</button>`).join("")}</div>`;
  }
  const mostrado = v === null || v === undefined ? "" : br(v);
  return `<div class="numero">
    <button class="passo" data-passo="${c.k}" data-d="-1" aria-label="menos">−</button>
    <input inputmode="decimal" data-num="${c.k}" value="${esc(mostrado)}" placeholder="–">
    ${c.un ? `<span class="un">${c.un}</span>` : ""}
    <button class="passo" data-passo="${c.k}" data-d="1" aria-label="mais">+</button>
  </div>`;
}

function cartaoTrabalho(p) {
  const ponto = p.ponto ?? [];
  const ia = intervaloAberto(ponto);
  const fechadas = horasDoPonto(ponto);
  let rodando = 0;
  if (ia >= 0 && est.data === hoje()) {
    rodando = agoraMin() - lerIntervalo(ponto[ia]).ini;
    if (rodando < 0) rodando += 1440;
  }
  const totalMin = Math.round((fechadas ?? 0) * 60) + rodando;
  const total = `${Math.floor(totalMin / 60)}h${String(totalMin % 60).padStart(2, "0")}`;
  const ativ = p.atividades ?? [];
  return `<section class="card trabalho">
    <h2>Trabalho</h2>
    <div class="ponto">
      <button class="grande${ia >= 0 ? " parar" : ""}" data-acao="ponto">${ia >= 0 ? "■ Parei" : "▶ Comecei"}</button>
      <div class="ponto-info">
        ${ia >= 0 ? `<div>trabalhando desde <b>${hhmm(lerIntervalo(ponto[ia]).ini)}</b></div>` : ""}
        <div>total do dia: <b id="total">${ponto.length ? total : "–"}</b></div>
      </div>
    </div>
    ${ponto.length ? `<ul class="intervalos">${ponto.map(x =>
      `<li><span>${esc(x)}</span><button class="x" data-tirar-ponto="${esc(x)}" aria-label="apagar">✕</button></li>`).join("")}</ul>` : ""}
    <form class="linha" data-form="intervalo">
      <input name="iv" placeholder="esqueceu? 08:00-10:00" inputmode="numeric" autocomplete="off">
      <button>+</button>
    </form>
    ${fechadas === null ? `<div class="campo"><label>Horas trabalhadas (sem ponto)</label>${controle({ k: "horas_trabalho", tipo: "numero", passo: 0.5, un: "h" }, p.horas_trabalho)}</div>` : ""}
    <h3>Atividades</h3>
    <div class="opcoes chips">${ATIVIDADES.map(a =>
      `<button class="op${ativ.includes(a) ? " on" : ""}" data-ativ="${esc(a)}">${esc(a)}</button>`).join("")}</div>
  </section>`;
}

function cartaoFiz(texto) {
  const itens = lerOQueFiz(texto);
  return `<section class="card fiz">
    <h2>O que fiz hoje</h2>
    ${itens.length ? `<ul class="lista">${itens.map(i =>
      `<li><span>${esc(i)}</span><button class="x" data-tirar-fiz="${esc(i)}" aria-label="apagar">✕</button></li>`).join("")}</ul>` : `<p class="vazio">Nada registrado ainda.</p>`}
    <form class="linha" data-form="fiz">
      <input name="item" placeholder="uma linha por coisa feita" autocomplete="off">
      <button>Registrar</button>
    </form>
    <p class="dica">Marque <b>#pessoal</b> no que não deve ir para a FAPESP.</p>
  </section>`;
}

function detalhe(c, entrada) {
  const prefixo = `${c.texto}: `;
  const itens = entrada.filter(t => t.startsWith(prefixo));
  return `<div class="detalhe">
    ${itens.map(t => `<div class="nota-item"><span>${esc(t.slice(prefixo.length))}</span><button class="x" data-tirar-entrada="${esc(t)}" aria-label="apagar">✕</button></div>`).join("")}
    <form class="linha" data-form="entrada" data-prefixo="${esc(c.texto)}">
      <input name="txt" placeholder="${esc(c.dica)}" autocomplete="off">
      <button>Anotar</button>
    </form>
  </div>`;
}

function cartaoSaude(p, texto) {
  const entrada = lerEntrada(texto);
  return `<section class="card saude">
    <h2>Saúde e hábitos</h2>
    ${SAUDE.map(g => `<h3>${g.titulo}</h3>${g.nota ? `<p class="dica">${g.nota}</p>` : ""}
      ${g.campos.map(c => `<div class="campo${c.texto ? " com-detalhe" : ""}"><label>${c.rot}</label>${controle(c, p[c.k])}</div>${c.texto ? detalhe(c, entrada) : ""}`).join("")}`).join("")}
    <p class="dica">Os detalhes vão para a linha <b>Entrada</b> da nota.</p>
    <p class="dica">Campo vazio = não registrei. Tocar de novo na opção marcada apaga.</p>
  </section>`;
}

function render() {
  $("#data").textContent = rotuloData(est.data);
  $("#hoje").hidden = est.data === hoje();
  renderStatus();
  const corpo = $("#conteudo");
  if (est.erro && !est.carregado) { corpo.innerHTML = `<p class="aviso">${esc(est.erro)}</p>`; return; }
  if (!est.carregado) { corpo.innerHTML = `<p class="carregando">carregando a nota…</p>`; return; }
  const foco = document.activeElement?.dataset?.num;
  const texto = textoAtual();
  const p = lerPropriedades(texto);
  corpo.innerHTML =
    (est.existe ? "" : `<p class="aviso leve">Ainda não há nota deste dia. Ela será criada pelo seu modelo no primeiro registro.</p>`) +
    (est.erro ? `<p class="aviso">${esc(est.erro)}</p>` : "") +
    cartaoTrabalho(p) + cartaoFiz(texto) + cartaoSaude(p, texto);
  if (foco) corpo.querySelector(`[data-num="${foco}"]`)?.focus();
}

function definir(k, v) { alterar(p => { p.props[k] = v; }); }

function valorAtual(k) { return lerPropriedades(textoAtual())[k]; }

function ligarEventos() {
  const c = $("#conteudo");
  c.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || b.type === "submit" && b.form) return;
    if (b.dataset.campo) {
      const k = b.dataset.campo, v = JSON.parse(b.dataset.valor);
      definir(k, valorAtual(k) === v ? null : v);
    } else if (b.dataset.passo) {
      const k = b.dataset.passo, c = CAMPOS[k] ?? { passo: 0.5 };
      const atual = valorAtual(k);
      let novo = (typeof atual === "number" ? atual : 0) + Number(b.dataset.d) * c.passo;
      novo = Math.max(0, Math.round(novo * 100) / 100);
      definir(k, novo);
    } else if (b.dataset.ativ) {
      const a = b.dataset.ativ, lista = [...(valorAtual("atividades") ?? [])];
      const i = lista.indexOf(a);
      i >= 0 ? lista.splice(i, 1) : lista.push(a);
      definir("atividades", lista.length ? lista : null);
    } else if (b.dataset.acao === "ponto") {
      baterPonto();
    } else if (b.dataset.tirarPonto) {
      if (confirm(`Apagar o intervalo ${b.dataset.tirarPonto}?`)) alterar(p => p.ponto.push({ tipo: "remover", valor: b.dataset.tirarPonto }));
    } else if (b.dataset.tirarEntrada) {
      if (confirm("Apagar esta anotação?")) alterar(p => p.entrada.push({ op: "del", trecho: b.dataset.tirarEntrada }));
    } else if (b.dataset.tirarFiz) {
      if (confirm("Apagar esta linha?")) alterar(p => p.fiz.push({ op: "del", item: b.dataset.tirarFiz }));
    }
  });
  c.addEventListener("change", e => {
    const k = e.target.dataset.num;
    if (!k) return;
    const s = e.target.value.trim().replace(",", ".");
    if (s === "") return definir(k, null);
    const n = Number(s);
    if (Number.isFinite(n) && n >= 0) definir(k, n);
    else render();
  });
  c.addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target;
    if (f.dataset.form === "fiz") {
      const item = f.item.value.trim();
      if (item) alterar(p => p.fiz.push({ op: "add", item }));
    } else if (f.dataset.form === "entrada") {
      const txt = f.txt.value.replace(/\s+/g, " ").replace(/·/g, "-").trim();
      if (txt) alterar(p => p.entrada.push({ op: "add", trecho: `${f.dataset.prefixo}: ${txt}` }));
    } else if (f.dataset.form === "intervalo") {
      const s = f.iv.value.replace(/\s/g, "").replace(/h/gi, ":");
      const iv = lerIntervalo(s);
      if (!iv || iv.fim === null) { alert("Use o formato 08:00-10:00."); return; }
      alterar(p => p.ponto.push({ tipo: "adicionar", valor: `${hhmm(iv.ini)}-${hhmm(iv.fim)}` }));
    }
  });
  $("#ant").onclick = () => irPara(somarDias(est.data, -1));
  $("#prox").onclick = () => irPara(somarDias(est.data, 1));
  $("#hoje").onclick = () => irPara(hoje());
  $("#status").onclick = () => { if (est.status === "erro" || est.status === "offline") agendar(0); };
  window.addEventListener("online", () => temPend() && agendar(0));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !est.carregado) return;
    if (temPend()) agendar(0);
    else if (!salvando) carregar(est.data === hoje() || !est.existe ? hoje() : est.data);
  });
  setInterval(() => {
    if (est.carregado && document.visibilityState === "visible" && intervaloAberto(valorAtual("ponto")) >= 0) render();
  }, 30000);
}

// ---------- Atalhos da tela inicial ----------

let timerAviso = null;
function aviso(texto, desfazer) {
  const el = $("#aviso");
  el.innerHTML = `<span>${esc(texto)}</span>${desfazer ? "<button>Desfazer</button>" : ""}`;
  el.hidden = false;
  if (desfazer) el.querySelector("button").onclick = () => { desfazer(); el.hidden = true; };
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => { el.hidden = true; }, 8000);
}

function baterPonto() {
  const antes = valorAtual("ponto") ?? [];
  const aberto = intervaloAberto(antes) >= 0;
  const min = agoraMin();
  alterar(p => p.ponto.push({ tipo: aberto ? "parar" : "comecar", min }));
  const total = horasDoPonto(valorAtual("ponto"));
  const msg = aberto
    ? `■ Parei às ${hhmm(min)}${total !== null ? ` · ${br(total)} h no dia` : ""}`
    : `▶ Comecei às ${hhmm(min)}`;
  aviso(msg, () => alterar(p => p.ponto.push({ tipo: "definir", lista: antes })));
}

function executarAtalho() {
  const q = new URLSearchParams(location.search);
  const acao = q.get("acao"), ir = q.get("ir");
  if (!acao && !ir) return;
  history.replaceState(null, "", location.pathname); // não repetir ao recarregar
  if (acao === "ponto") {
    baterPonto();
    $(".card.trabalho")?.scrollIntoView({ block: "start" });
  }
  if (ir === "fiz") {
    $(".card.fiz")?.scrollIntoView({ block: "center" });
    $("[data-form=fiz] input")?.focus();
  }
  if (ir === "saude") $(".card.saude")?.scrollIntoView({ block: "start" });
}

// ---------- Gatinhos do cabeçalho ----------

async function carregarGatos() {
  const img = $("#gatos");
  const chave = "registro.gatos";
  const guardada = localStorage.getItem(chave);
  if (guardada) { img.src = guardada; img.hidden = false; return; }
  const url = await od.lerImagem(CONFIG.BANNER).catch(() => null);
  if (!url) return;
  img.src = url;
  img.hidden = false;
  try { localStorage.setItem(chave, url); } catch { /* sem espaço: busca de novo na próxima vez */ }
}

// ---------- Ajustes e login ----------

function telaAjustes(msg = "") {
  $("#app").hidden = true;
  const t = $("#ajustes");
  t.hidden = false;
  t.querySelector(".msg").textContent = msg;
  for (const k of ["CLIENT_ID", "COFRE", "PASTA_DIARIAS", "MODELO"]) t.querySelector(`[name=${k}]`).value = CONFIG[k];
  t.querySelector("form").onsubmit = e => {
    e.preventDefault();
    const f = e.target, novos = {};
    for (const k of ["CLIENT_ID", "COFRE", "PASTA_DIARIAS", "MODELO"]) novos[k] = f[k].value.trim();
    salvarConfig(novos);
    location.reload();
  };
}

async function iniciar() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
  $("#abrir-ajustes").onclick = () => telaAjustes();
  if (!CONFIG.CLIENT_ID) return telaAjustes("Cole o Client ID do cadastro na Microsoft (veja o README).");
  let conta;
  try { conta = await od.iniciarLogin(); }
  catch (e) { return telaAjustes(`Erro no login: ${e.message}`); }
  if (!conta) {
    $("#entrar").hidden = false;
    $("#entrar button").onclick = () => od.entrar();
    return;
  }
  $("#app").hidden = false;
  $("#sair").onclick = () => od.sair();
  ligarEventos();
  carregarGatos();
  await carregar(hoje());
  if (est.carregado) executarAtalho();
}

iniciar();
