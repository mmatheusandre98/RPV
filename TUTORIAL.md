# Tutorial – RPV (Robô de PD Orçamentária no SIAFE-Rio2)

A versão completa está na página do projeto (`index.html`, publicada no GitHub Pages). Não instala nenhum programa: é 1 botão na barra de favoritos.

## 1. Instalar (uma vez só)

1. Mostre a barra de favoritos: `Ctrl` + `Shift` + `B`.
2. Na página do projeto, **arraste** o botão **▶ RPV** para a barra de favoritos. Não clique nele lá.
3. Se não der para arrastar: **Copiar o botão**, crie um favorito qualquer, botão direito → **Editar** e cole no campo **URL**.

## 2. A planilha

Use a planilha modelo `modelo-planilha-RPV.xlsx` (botão na página do projeto). Primeira aba do arquivo, uma PD por linha, cabeçalho opcional:

| Col. | Campo | Exemplo |
|---|---|---|
| A | Data de programação | 01/12/2026 |
| B | Data de vencimento | 15/12/2026 |
| C | UG liquidante | 220100 |
| D | Nota de liquidação | 2026NL01234 |
| E | UG pagadora | 220100 |
| F | Domicílio bancário de origem: UG 123422 = **4237**, UG 123400 = **3123** (o RPV já sabe; para outras UGs, informe aqui) | 4237 |
| G | (não usada: o destino é sempre **BCO AUTENTIC**) | |
| H | Competência | 11/2026 |
| I | (não usada) | |
| J | Valor (opcional, só para conferir: o RPV usa o **saldo disponível** do item) | 1.234,56 |
| K | (não usada: sempre "Pagamento da despesa empenhada e liquidada no Exercício Atual", pelo texto, qualquer que seja o código) | |
| L | OB de regularização (sempre "OB já encaminhada ao banco") | Sim ou vazio |

Datas e valores formatados como data/número no Excel são convertidos sozinhos. Para domicílio com zero à esquerda (001), use texto ou o formato `000`.

## 3. Emitir

1. Entre no SIAFE-Rio2 normalmente (com MFA) e clique em **▶ RPV**. Painel à esquerda, SIAFE à direita.
2. Aba **Planilha**: **Abrir arquivo do Excel** (ou cole e clique em **Conferir planilha**). Linhas com erro ficam marcadas e não rodam.
3. Aba **Execução**: **Iniciar**. Por padrão ele para antes de contabilizar: **Continuar** ou **Pular linha**. Desmarque a opção quando confiar.
4. Aba **Histórico**: **Copiar resultado** e cole no Excel.

## 4. Se algo der errado

| Situação | O que fazer |
|---|---|
| Linha com **Erro** | A mensagem diz a etapa (ex.: "Item: operação patrimonial"). A PD **não** foi contabilizada. Corrija e use **Refazer linhas com erro**. |
| Linha com **Conferir** | O Contabilizar já tinha sido confirmado quando deu problema. Veja no SIAFE se a PD saiu antes de refazer. |
| "Não consegui preencher a Competência" | Confira NL e competência na tela e clique em **Continuar**. |
| Aba fechada no meio | Abra o SIAFE e clique no botão de novo: ele continua de onde parou. |
| SIAFE lento | Marque **Modo lento**. |
| Parou em alguma etapa | Aba **Histórico** → **Copiar diagnóstico** e cole na conversa com o Claude: vai a lista dos campos da tela (sem senha) e o histórico. |
| Quero sair do robô | **✖** no painel (pause antes). |
