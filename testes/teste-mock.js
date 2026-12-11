// Teste de ponta a ponta numa cópia simulada das telas do SIAFE.
// Uso: npm i -g playwright && npx playwright install chromium && node testes/teste-mock.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  let f = u.startsWith('/Siafe/') ? path.join(__dirname, 'mock', u + '.html') : path.join(raiz, u === '/' ? 'index.html' : u.slice(1));
  if (fs.existsSync(f) && fs.statSync(f).isFile()) { r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8'); r.end(fs.readFileSync(f)); }
  else { r.statusCode = 404; r.end('nf'); }
}).listen(8795);
const estado = (pg) => pg.evaluate(() => JSON.parse(localStorage['roboPD.v1'])).catch(() => null);
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1366, height: 800 } });
  pg.on('pageerror', (e) => console.log('ERRO NA PÁGINA:', e.message));
  // 1) página de instalação: monta o botão e confere a planilha
  await pg.goto('http://localhost:8795/');
  await pg.waitForFunction(() => document.getElementById('bm').href.startsWith('javascript:'));
  const favorito = await pg.getAttribute('#bm', 'href');
  await pg.setInputFiles('#arq', path.join(__dirname, 'exemplo.xlsx'));
  await pg.waitForTimeout(800);
  console.log('Página:', (await pg.textContent('.kpis')).replace(/\s+/g, ' '));
  // 2) "SIAFE" simulado: clica no favorito
  await pg.goto('http://localhost:8795/Siafe/faces/lista.jsp');
  await pg.evaluate((c) => { (0, eval)(decodeURIComponent(c.slice(11))); }, favorito);
  await pg.waitForSelector('#roboPD');
  await pg.setInputFiles('#roboPD input[type=file]', path.join(__dirname, 'exemplo.xlsx'));
  await pg.waitForTimeout(800);
  await pg.click('#roboPD [data-aba=execucao]');
  await pg.click('#roboPD [data-id=conferir]'); // desliga a conferência para o teste
  await pg.click('#roboPD [data-a=iniciar]');
  for (let i = 0; i < 200; i++) {
    await pg.waitForTimeout(1000);
    const s = await estado(pg);
    if (s && !s.rodando) { console.log(s.linhas.map((l) => `linha ${l.n}: ${l.status} ${l.msg}`).join('\n')); break; }
  }
  await pg.screenshot({ path: path.join(__dirname, 'tela-robo.png') });
  console.log('Campos alterados com o SIAFE ainda ocupado (deve ser 0):', await pg.evaluate(() => localStorage.mockAtropelos || '0'));
  console.log('PDs gravadas no SIAFE simulado:', await pg.evaluate(() => localStorage.mockPDs));
  await b.close(); srv.close();
})();
