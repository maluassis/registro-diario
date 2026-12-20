// Login com a conta Microsoft pessoal e leitura/gravação de arquivos no OneDrive
// pelo Microsoft Graph. O app só pede a permissão Files.ReadWrite.

import { CONFIG } from "./config.js";

const ESCOPOS = ["Files.ReadWrite"];
const GRAPH = "https://graph.microsoft.com/v1.0/me/drive/root:";

let app = null;
let conta = null;

export async function iniciarLogin() {
  if (!CONFIG.CLIENT_ID) return null;
  app = new msal.PublicClientApplication({
    auth: {
      clientId: CONFIG.CLIENT_ID,
      authority: "https://login.microsoftonline.com/consumers",
      redirectUri: new URL(".", location.href).href,
    },
    cache: { cacheLocation: "localStorage" },
  });
  await app.initialize();
  const volta = await app.handleRedirectPromise();
  conta = volta?.account ?? app.getAllAccounts()[0] ?? null;
  return conta;
}

export function entrar() {
  return app.loginRedirect({ scopes: ESCOPOS, prompt: "select_account" });
}

export function sair() {
  return app.logoutRedirect({ account: conta });
}

async function token() {
  try {
    const r = await app.acquireTokenSilent({ scopes: ESCOPOS, account: conta });
    return r.accessToken;
  } catch (e) {
    if (e instanceof msal.InteractionRequiredAuthError) {
      await app.acquireTokenRedirect({ scopes: ESCOPOS, account: conta });
    }
    throw e;
  }
}

function caminho(relativo) {
  return (CONFIG.COFRE + "/" + relativo).split("/").filter(Boolean).map(encodeURIComponent).join("/");
}

export class Conflito extends Error {}

/** Lê um arquivo do cofre. Devolve { texto, etag } ou null se não existe. */
export async function ler(relativo) {
  const t = await token();
  const r = await fetch(`${GRAPH}/${caminho(relativo)}`, {
    headers: { Authorization: `Bearer ${t}` },
    cache: "no-store",
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`OneDrive respondeu ${r.status} ao ler ${relativo}`);
  const meta = await r.json();
  const conteudo = await fetch(meta["@microsoft.graph.downloadUrl"], { cache: "no-store" });
  if (!conteudo.ok) throw new Error(`Falha ao baixar ${relativo}`);
  return { texto: await conteudo.text(), etag: meta.eTag };
}

/** Baixa um arquivo binário do cofre (imagem) como data URL, ou null se não existe. */
export async function lerImagem(relativo) {
  const t = await token();
  const r = await fetch(`${GRAPH}/${caminho(relativo)}`, { headers: { Authorization: `Bearer ${t}` } });
  if (!r.ok) return null;
  const meta = await r.json();
  const img = await fetch(meta["@microsoft.graph.downloadUrl"]);
  if (!img.ok) return null;
  const blob = await img.blob();
  return new Promise(ok => {
    const leitor = new FileReader();
    leitor.onload = () => ok(leitor.result);
    leitor.readAsDataURL(blob);
  });
}

/**
 * Grava um arquivo do cofre.
 * Com etag: só grava se ninguém mudou o arquivo desde a leitura (senão, Conflito).
 * Sem etag: só cria se o arquivo ainda não existir (senão, Conflito).
 */
export async function gravar(relativo, texto, etag) {
  const t = await token();
  const headers = { Authorization: `Bearer ${t}`, "Content-Type": "text/markdown; charset=utf-8" };
  let url = `${GRAPH}/${caminho(relativo)}:/content`;
  if (etag) headers["If-Match"] = etag;
  else url += "?@microsoft.graph.conflictBehavior=fail";
  const r = await fetch(url, { method: "PUT", headers, body: texto });
  if (r.status === 412 || r.status === 409) throw new Conflito();
  if (!r.ok) throw new Error(`OneDrive respondeu ${r.status} ao gravar ${relativo}`);
  const meta = await r.json();
  return meta.eTag;
}
