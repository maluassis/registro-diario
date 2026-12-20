// Configuração do app. Só CLIENT_ID precisa ser preenchido (veja o README).
// O Client ID não é segredo: ele só identifica o app para a Microsoft.

export const CONFIG = {
  // "ID do aplicativo (cliente)" do cadastro no portal Azure.
  CLIENT_ID: "",

  // Pasta do cofre a partir da raiz do OneDrive.
  COFRE: "Documentos/All Obsidian Vaults/Academia",

  // Dentro do cofre (iguais às configurações do plugin Daily Notes).
  PASTA_DIARIAS: "Daily Notes",
  MODELO: "Extras/Templates/Daily Notes.md",

  // Ilustração do cabeçalho (a mesma do painel). Lida do OneDrive, nunca publicada.
  BANNER: "Extras/Painel/gatinhos_banner.png",
};

// Permite trocar o Client ID e o caminho pela tela de Ajustes, sem editar o código.
const salvo = JSON.parse(localStorage.getItem("registro.config") || "{}");
for (const k of Object.keys(CONFIG)) if (salvo[k]) CONFIG[k] = salvo[k];

export function salvarConfig(novos) {
  localStorage.setItem("registro.config", JSON.stringify(novos));
}
