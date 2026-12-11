# RPV – Robô de PD Orçamentária (SIAFE-Rio2)

Um botão de favoritos (sem extensão e sem instalar programa):

- `pd.js` – **▶ RPV** (roda no SIAFE-Rio2, já logado): abre a planilha do Excel (.xlsx/.csv) ou linhas coladas, confere cada linha e emite as PDs Orçamentárias uma por uma, com o SIAFE dentro de um quadro na própria aba (painel à esquerda, SIAFE à direita). Ao abrir, vai sozinho para PD Orçamentária › + Inserir; emite uma PD ou todas em sequência (abrindo o + Inserir da próxima), para antes de contabilizar a primeira para conferência (configurável), explica cada erro (onde parou, o que houve, o que fazer, mensagem do SIAFE) com Tentar de novo / Pular / Parar, anota o número da PD e copia o resultado para o Excel.

Substitui o script antigo em Node/Puppeteer, que tinha usuário e senha no código. Aqui o login é o da própria pessoa, com MFA.

Página de instalação e conferência da planilha (GitHub Pages): `index.html`. Tutorial resumido: `TUTORIAL.md`.

Planilha modelo: `modelo-planilha-RPV.xlsx`.

Teste numa cópia simulada das telas do SIAFE: `node testes/teste-mock.js` (precisa do Playwright).

Feito por Matheus André dos Santos Mendonça – ID 51612119
