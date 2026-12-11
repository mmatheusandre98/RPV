// Teste de ponta a ponta numa cópia simulada das telas do SIAFE.
// Uso: npm i -g playwright && npx playwright install chromium && node testes/teste-mock.js
// Cobre: abrir o + Inserir sozinho, erro explicado + pular, pausa de conferência, seguir direto para a próxima.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
const PORTA = +process.env.PORTA || 8801;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  let f = u.startsWith('/Siafe/') ? path.join(__dirname, 'mock', u + '.html') : path.join(raiz, u === '/' ? 'index.html' : u.slice(1));
  if (fs.existsSync(f) && fs.statSync(f).isFile()) { r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8'); r.end(fs.readFileSync(f)); }
  else { r.statusCode = 404; r.end('nf'); }
}).listen(PORTA);
const estado = (pg) => pg.evaluate(() => JSON.parse(localStorage['roboPD.v1'])).catch(() => null);
async function ate(pg, cond, nome, seg = 120) {
  for (let i = 0; i < seg * 2; i++) {
    const s = await estado(pg);
    if (s && cond(s)) return s;
    await pg.waitForTimeout(500);
  }
  throw new Error('tempo esgotado esperando: ' + nome);
}
const quadroUrl = (pg) => pg.evaluate(() => document.querySelector('#roboPD-fundo iframe').contentWindow.location.pathname);
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1366, height: 800 } });
  pg.on('pageerror', (e) => console.log('ERRO NA PÁGINA:', e.message));
  pg.on('dialog', (d) => d.dismiss());
  const visitas = [];
  pg.on('framenavigated', (f) => { if (f !== pg.mainFrame()) visitas.push(new URL(f.url()).pathname.replace('/Siafe/faces/', '')); });
  try {
    // 1) página de instalação: monta o botão e confere a planilha
    await pg.goto(`http://localhost:${PORTA}/`);
    await pg.waitForFunction(() => document.getElementById('bm').href.startsWith('javascript:'));
    const favorito = await pg.getAttribute('#bm', 'href');
    await pg.setInputFiles('#arq', path.join(__dirname, 'exemplo.xlsx'));
    await pg.waitForTimeout(800);
    console.log('Página:', (await pg.textContent('.kpis')).replace(/\s+/g, ' '));
    // 2) "SIAFE" simulado (tela inicial qualquer): clica no favorito
    await pg.goto(`http://localhost:${PORTA}/Siafe/faces/inicio.jsp`);
    await pg.evaluate(() => localStorage.clear());
    await pg.evaluate((c) => { (0, eval)(decodeURIComponent(c.slice(11))); }, favorito);
    await pg.waitForSelector('#roboPD');
    // 3) sozinho, vai para PD Orçamentária > + Inserir
    const s0 = await ate(pg, (s) => s.avisoTela, 'abrir a PD nova');
    console.log('Caminho no quadro:', visitas.join(' → '));
    console.log('Abriu a PD nova sozinho:', s0.avisoTela, '→', await quadroUrl(pg));
    // 4) planilha: 1 NL inexistente + as 2 do exemplo
    await pg.setInputFiles('#roboPD input[type=file]', path.join(__dirname, 'exemplo.xlsx'));
    await pg.waitForTimeout(800);
    await pg.evaluate(() => {
      const E = JSON.parse(localStorage['roboPD.v1']);
      return E.linhas.length;
    }).then((n) => console.log('Linhas lidas:', n));
    // coloca uma linha com NL inexistente no começo (colando)
    await pg.click('#roboPD nav [data-aba=planilha]');
    const txtXlsx = await pg.evaluate(() => JSON.parse(localStorage['roboPD.v1']).texto);
    const linhas = txtXlsx.split(/\r?\n/);
    const ruim = linhas[1].split(/\t|;/);
    ruim[3] = '2026NL999999';
    const sep = linhas[1].includes('\t') ? '\t' : ';';
    const novo = [linhas[0], ruim.join(sep)].concat(linhas.slice(1)).join('\n');
    await pg.fill('#roboPD [data-id=txt]', novo);
    await pg.click('#roboPD [data-a=validar]');
    await pg.click('#roboPD nav [data-aba=emitir]');
    // 5) emitir todas
    await pg.click('#roboPD [data-a=todas]');
    const s1 = await ate(pg, (s) => s.erro, 'o cartão de erro');
    console.log('Erro explicado →', JSON.stringify({ onde: s1.erro.onde, oque: s1.erro.oque, siafe: s1.erro.siafe }));
    await pg.screenshot({ path: path.join(__dirname, 'tela-erro.png') });
    await pg.click('#roboPD [data-a=err-pular]');
    // 6) próxima PD: pausa de conferência (só a primeira)
    await ate(pg, (s) => s.pausado && s.pausaTipo === 'conferir', 'a pausa de conferência');
    await pg.screenshot({ path: path.join(__dirname, 'tela-conferir.png') });
    console.log('Pausou para conferir a primeira PD. Clicando em Contabilizar e seguir.');
    await pg.click('#roboPD [data-a=continuar]');
    const fim = await ate(pg, (s) => !s.rodando, 'terminar', 200);
    console.log('Caminho no quadro:', visitas.join(' → '));
    console.log(fim.linhas.map((l) => `linha ${l.n}: ${l.status} ${l.pd || ''} ${l.msg}`).join('\n'));
    await pg.screenshot({ path: path.join(__dirname, 'tela-robo.png') });
    // 7) escolher na lista qual PD emitir: clica na linha pulada
    await pg.click('#roboPD tr[data-n="2"]');
    await pg.waitForTimeout(300);
    console.log('Depois de clicar na linha 2:', (await pg.textContent('#roboPD .card h4 >> text=Próxima')).trim());
    console.log('Campos alterados com o SIAFE ainda ocupado (deve ser 0):', await pg.evaluate(() => document.querySelector('#roboPD-fundo iframe').contentWindow.localStorage.mockAtropelos || '0'));
    console.log('PDs gravadas no SIAFE simulado:', await pg.evaluate(() => localStorage.mockPDs));
  } catch (e) {
    console.log('FALHOU:', e.message);
    await pg.screenshot({ path: path.join(__dirname, 'tela-falha.png') });
    const s = await estado(pg);
    if (s) console.log(s.log.slice(-15).map((l) => l.h + ' ' + l.txt).join('\n'));
    process.exitCode = 1;
  }
  await b.close(); srv.close();
})();
