# Registro diário

App para o celular que registra o dia direto nas notas diárias do Obsidian (`Daily Notes/AAAA-MM-DD.md`), gravando no OneDrive. O computador sincroniza, e o painel, os gráficos e o registro FAPESP enxergam tudo normalmente.

**Endereço:** https://maluassis.github.io/registro-diario/

## O que ele faz

- **Trabalho:** ▶ Comecei / ■ Parei (grava em `ponto` e soma em `horas_trabalho`, com 2 casas), intervalo esquecido (`08:00-10:00`), apagar intervalo, horas à mão quando não há ponto, atividades.
- **O que fiz hoje:** acrescenta e apaga linhas na seção da nota.
- **Saúde e hábitos:** sono, dores (0–3), remédios, natação, academia, outra atividade, água, meditei, crochetei, li.
- Navega entre os dias (‹ ›). Se a nota do dia não existe, cria pelo modelo `Extras/Templates/Daily Notes.md` no primeiro registro.
- Mesma regra do cofre: campo vazio = não registrei; 0 = registrei e não houve. Tocar de novo na opção marcada apaga.

## Atalhos na tela inicial

Segure o dedo no ícone do app para ver os atalhos; arraste um deles para a tela inicial para ter um botão próprio.

- **Ponto:** marca ▶ Comecei / ■ Parei na hora, sem precisar tocar em mais nada. Um aviso mostra o horário e oferece **Desfazer** por 8 segundos.
- **O que fiz:** abre já no campo de escrever.
- **Saúde:** abre no cartão de saúde e hábitos.

A ilustração dos gatinhos no cabeçalho vem do cofre (`Extras/Painel/gatinhos_banner.png`), lida do OneDrive depois do login; ela não fica neste repositório.

## Cuidados com a nota

- Só mexe nas propriedades que você tocou e na seção "O que fiz hoje". O resto do arquivo fica igual.
- Antes de gravar, confere se a nota mudou desde que foi lida (no computador, por exemplo). Se mudou, relê e reaplica só o que você tocou no celular, sem apagar o que veio do computador.
- Sem internet, guarda as alterações no celular e grava quando a conexão volta.
- O app só pede a permissão de arquivos do OneDrive (`Files.ReadWrite`). Não há servidor: o celular fala direto com a Microsoft, e as notas não passam por nenhum outro lugar.

## Configuração (uma vez só)

### 1. Cadastrar o app na Microsoft (5 minutos, gratuito)

1. Entre em https://entra.microsoft.com (ou https://portal.azure.com) com a **mesma conta Microsoft do OneDrive**.
2. Vá em **Aplicativos → Registros de aplicativo → Novo registro**.
3. Preencha:
   - **Nome:** Registro diário
   - **Tipos de conta com suporte:** *Somente contas pessoais da Microsoft*
   - **URI de redirecionamento:** plataforma **Aplicativo de página única (SPA)**, endereço `https://maluassis.github.io/registro-diario/` (com a barra no fim)
4. Clique em **Registrar** e copie o **ID do aplicativo (cliente)**.

### 2. Colocar o Client ID no app

Abra o endereço do app; na primeira vez ele mostra a tela de **Ajustes**. Cole o Client ID e salve. Ou mande o Client ID para o Claude colocar em `js/config.js` (ele não é segredo; só identifica o app).

Na tela de Ajustes também dá para mudar o caminho do cofre (padrão `Documentos/All Obsidian Vaults/Academia`), a pasta das diárias e o modelo.

### 3. Instalar no celular

- **Android (Chrome):** menu ⋮ → *Adicionar à tela inicial* / *Instalar app*.
- **iPhone (Safari):** botão de compartilhar → *Adicionar à Tela de Início*.

Na primeira abertura, toque em **Entrar com a Microsoft** e autorize o acesso aos arquivos.

## Para conferir na primeira vez

O formato do ponto aberto que o app grava é `HH:MM-` (ex.: `14:05-`). Depois do primeiro ▶ Comecei no celular, abra a nota no computador e veja se o cartão de ponto mostra "trabalhando desde…". Se não mostrar, o `ponto.js` usa outro formato e o app precisa de um ajuste.

## Desenvolvimento

- HTML, CSS e JavaScript puros, sem etapa de build. A biblioteca de login da Microsoft (`@azure/msal-browser` 3.30) fica em `vendor/`.
- `js/nota.js`: leitura e escrita do frontmatter e da seção "O que fiz hoje" (testado em `tests/`).
- `js/onedrive.js`: login e Microsoft Graph. `js/app.js`: interface.
- Testes: `npm test` (Node 20+).
