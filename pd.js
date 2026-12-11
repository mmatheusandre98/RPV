/* RPV · Robô de PD Orçamentária no SIAFE-Rio2 (favorito/bookmarklet) v1.6
 * Clique no favorito com o SIAFE aberto e logado. O SIAFE passa a rodar
 * dentro de um quadro nesta mesma aba e o robô controla esse quadro.
 * Sem senha no código. */

(function () {
  'use strict';
  if (typeof window !== 'undefined' && window.__roboPD) {
    window.__roboPD.mostrar();
    return;
  }

  /* ================================================================
   * CONFIGURAÇÃO
   * ================================================================ */
  const CHAVE = 'roboPD.v1';
  const VERSAO = '1.6';
  const URL_EXECUCAO = '/Siafe/faces/execucao/financeira/execucaoFinanceiraMain.jsp';
  let QUADRO = null; // iframe com o SIAFE
  const W = () => (QUADRO ? QUADRO.contentWindow : window);
  const D = () => W().document;
  function esperarCarga(ms) {
    return new Promise((res) => {
      const f = () => { QUADRO.removeEventListener('load', f); res(true); };
      QUADRO.addEventListener('load', f);
      setTimeout(() => { QUADRO.removeEventListener('load', f); res(false); }, ms || 120000);
    });
  }
  async function irPara(url) {
    const p = esperarCarga();
    try { W().onbeforeunload = null; } catch (e) {}
    W().location.href = url;
    await p;
    await new Promise((r) => setTimeout(r, 1000));
  }
  // Regras fixas da COOEF
  const TIPO_REGULARIZACAO = 'OB ja encaminhada ao banco';
  // Destino é sempre o BCO AUTENT. A origem depende da UG:
  const DOMICILIO_DESTINO = 'BCO AUTENT'; // na lista aparece "237 - 6898 - BCO AUTENT - BCO AUTENT"
  const ORIGEM_POR_UG = { '123422': '4237', '123400': '3123' };
  function domicilioOrigem(c) {
    const so = (x) => String(x || '').replace(/\D/g, '');
    return ORIGEM_POR_UG[so(c.ugPag)] || ORIGEM_POR_UG[so(c.ugLiq)] || so(c.domOrigem);
  }
  const OPERACAO_PATRIMONIAL = 'Pagamento da despesa empenhada e liquidada no Exercicio Atual';
  const SEL = {
    dataProg: '[id="tplSip:itxDataProgramacao::content"]',
    dataVenc: '[id="tplSip:itxDataVencimento::content"]',
    obRegularizacao: 'input.xq8',
    tipoRegularizacao: '[id="tplSip:cbxTipoRegularizacao::content"]',
    ugLiq: '[id="tplSip:lovUgLiquidante:itxLovDec::content"]',
    ugLiqBtn: '[id="tplSip:lovUgLiquidante:cmdLov"]',
    nl: '[id="tplSip:lovNL:itxLovDec::content"]',
    competencia: '[id="tplSip:itxCompetencia::content"]',
    ugPag: '[id="tplSip:lovUgPagadora:itxLovDec::content"]',
    ugPagBtn: '[id="tplSip:lovUgPagadora:cmdLov"]',
    domOrigem: 'input[name="tplSip:lovDomicilioBancarioOrigem:itxLovDec"]',
    domDestino: '[id="tplSip:cbxDomicilioBancarioDestino::content"]',
    abaItens: '[id="tplSip:sdiItens::disAcr"]',
    saldoItem: '[id="tplSip:pidd1:tabItens:itxSaldoDisponivel::content"]',
    linhaItem: 'tr.xzy',
    editarItem: '[id="tplSip:pidd1:tabItens:btnEdit"] > a.x12k',
    operacaoPatrimonial: '[id="tplSip:pidd1:tabItens:pnlClassificacaoItem_chc_115::content"]',
    valorItem: '[id="tplSip:pidd1:tabItens:itxValorItem::content"]',
    okItem: '[id="tplSip:pidd1:tabItens:pnlItemWindow::yes"]',
    abaProcesso: '[id="tplSip:slcProcesso::disAcr"]',
    copiarProcesso: '[id="tplSip:painelProcesso:btnCopiarProcesso"]',
    contabilizar: '[id="tplSip:btnContabilizar"] > a.x12k',
    confirmarContabilizar: '[id="tplSip:popContabilizarconfirmButton"]',
    buscaCadastro: '[id="tplSip:iTxtCad::content"]',
    botaoNovo: 'a.x12k',
  };

  // Nome do campo como aparece na tela: se o id mudar, o robô acha o campo pelo nome
  const NOME_CAMPO = {};
  NOME_CAMPO[SEL.dataProg] = 'Data de Programação';
  NOME_CAMPO[SEL.dataVenc] = 'Data de Vencimento';
  NOME_CAMPO[SEL.ugLiq] = 'UG Liquidante';
  NOME_CAMPO[SEL.nl] = 'Nota de Liquidação';
  NOME_CAMPO[SEL.ugPag] = 'UG Pagadora';
  NOME_CAMPO[SEL.domOrigem] = 'Domicílio Bancário de Origem';
  NOME_CAMPO[SEL.domDestino] = 'Domicílio Bancário de Destino';
  NOME_CAMPO[SEL.competencia] = 'Competência';
  NOME_CAMPO[SEL.operacaoPatrimonial] = 'Operação Patrimonial';
  NOME_CAMPO[SEL.saldoItem] = 'Saldo Disponível';
  NOME_CAMPO[SEL.valorItem] = 'Valor';

  // Texto do botão/aba na tela: se o id mudar, o robô clica pelo texto
  const TEXTO_BOTAO = {};
  TEXTO_BOTAO[SEL.abaItens] = ['Itens'];
  TEXTO_BOTAO[SEL.editarItem] = ['Alterar'];
  TEXTO_BOTAO[SEL.okItem] = ['Confirmar'];
  TEXTO_BOTAO[SEL.abaProcesso] = ['Processo'];
  TEXTO_BOTAO[SEL.copiarProcesso] = ['Copiar processo', 'Copiar Processo', 'Copiar'];
  TEXTO_BOTAO[SEL.contabilizar] = ['Contabilizar'];
  TEXTO_BOTAO[SEL.confirmarContabilizar] = ['Sim', 'OK', 'Confirmar'];

  /* ================================================================
   * PLANILHA: mesmo layout do script antigo (colunas A a L)
   * ================================================================ */
  const COLUNAS = [
    { k: 'dataProg', nome: 'Data de programação', col: 'A' },
    { k: 'dataVenc', nome: 'Data de vencimento', col: 'B' },
    { k: 'ugLiq', nome: 'UG liquidante', col: 'C' },
    { k: 'nl', nome: 'Nota de liquidação', col: 'D' },
    { k: 'ugPag', nome: 'UG pagadora', col: 'E' },
    { k: 'domOrigem', nome: 'Domicílio bancário de origem (UG 123422 = 4237, UG 123400 = 3123; outras UGs: o da planilha)', col: 'F' },
    { k: 'domDestino', nome: '(não usada: destino é sempre BCO AUTENT)', col: 'G' },
    { k: 'competencia', nome: 'Competência', col: 'H' },
    { k: 'colI', nome: '(não usada)', col: 'I' },
    { k: 'valor', nome: 'Valor (só para conferir: o robô usa o saldo disponível)', col: 'J' },
    { k: 'opPatrimonial', nome: '(não usada: sempre "Pagamento da despesa empenhada e liquidada no Exercício Atual")', col: 'K' },
    { k: 'regularizacao', nome: 'OB de regularização', col: 'L' },
  ];

  function lerPlanilha(texto) {
    const linhas = String(texto || '').split(/\r?\n/);
    const saida = [];
    linhas.forEach((bruta, i) => {
      if (bruta.replace(/[;\t]/g, '').trim() === '') return;
      const sep = bruta.includes('\t') ? '\t' : ';';
      const s = bruta.split(sep).map((v) => v.trim());
      // Cabeçalho: primeira coluna sem nenhum dígito
      if (!/\d/.test(s[0] || '')) return;
      const c = {};
      COLUNAS.forEach((col, j) => (c[col.k] = s[j] || ''));
      c.valor = c.valor.replace(/R\$\s{0,}/i, '').replace(/\s/g, '');
      c.regularizacao = /^(s|sim)$/i.test(c.regularizacao) ? 'Sim' : '';
      const erros = [];
      const avisos = [];
      if (s.length < 8) erros.push('faltam colunas (' + s.length + '; precisa pelo menos de A a H)');
      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(c.dataProg)) erros.push('data de programação inválida');
      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(c.dataVenc)) erros.push('data de vencimento inválida');
      if (!c.ugLiq) erros.push('UG liquidante vazia');
      if (!c.nl) erros.push('NL vazia');
      if (!c.ugPag) erros.push('UG pagadora vazia');
      {
        const so = (x) => String(x || '').replace(/\D/g, '');
        const regra = ORIGEM_POR_UG[so(c.ugPag)] || ORIGEM_POR_UG[so(c.ugLiq)];
        if (!regra && !so(c.domOrigem)) erros.push('domicílio de origem vazio (UG sem regra fixa)');
        if (regra && so(c.domOrigem) && so(c.domOrigem) !== regra) avisos.push('domicílio de origem da planilha (' + c.domOrigem + ') diferente da regra da UG (' + regra + '); vou usar ' + regra);
      }
      const mc = /^(?:\d{2}\/)?(\d{2})\/\d{4}$/.exec(c.competencia);
      if (!mc || +mc[1] < 1 || +mc[1] > 12) erros.push('competência inválida');
      if (c.valor && (!/^\d{1,3}(\.?\d{3})*(,\d{1,2})?$/.test(c.valor) || valorNumero(c.valor) <= 0)) erros.push('valor inválido');
      if (c.dataProg && !paraData(c.dataProg)) erros.push('data de programação não existe');
      if (c.dataVenc && !paraData(c.dataVenc)) erros.push('data de vencimento não existe');
      const dp = paraData(c.dataProg);
      const dv = paraData(c.dataVenc);
      if (dp && dv && dv < dp) avisos.push('vencimento antes da programação');
      saida.push({ n: i + 1, bruta, c, erros, avisos, status: erros.length ? 'invalida' : 'pendente', msg: erros.join('; '), pd: '', contabilizado: false, tentativas: 0 });
    });
    // Possíveis duplicadas (mesma NL e mesmo valor)
    const vistos = {};
    saida.forEach((l) => {
      const k = l.c.nl + '|' + l.c.competencia;
      if (vistos[k]) l.avisos.push('mesma NL e competência da linha ' + vistos[k]);
      else vistos[k] = l.n;
    });
    return saida;
  }
  function valorNumero(v) {
    return Number(String(v).replace(/\./g, '').replace(',', '.')) || 0;
  }
  function paraData(txt) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt || "");
    if (!m) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? d : null;
  }

  /* ---------- Ler arquivo do Excel (.xlsx) ou .csv sem nenhuma biblioteca ---------- */
  async function lerArquivo(arquivo) {
    const buf = await arquivo.arrayBuffer();
    const b = new Uint8Array(buf);
    if (b[0] === 0x50 && b[1] === 0x4b) return xlsxParaTexto(buf);
    if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('arquivo .xls antigo: abra no Excel e salve como .xlsx');
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
    } catch (e) {
      return new TextDecoder('windows-1252').decode(buf); // CSV salvo pelo Excel
    }
  }
  function zipIndice(buf) {
    const dv = new DataView(buf);
    let fim = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) throw new Error('não consegui abrir o arquivo (não parece um .xlsx)');
    const total = dv.getUint16(fim + 10, true);
    let p = dv.getUint32(fim + 16, true);
    const itens = {};
    for (let k = 0; k < total; k++) {
      const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const nome = new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen));
      itens[nome] = { metodo: dv.getUint16(p + 10, true), tam: dv.getUint32(p + 20, true), pos: dv.getUint32(p + 42, true) };
      p += 46 + nlen + elen + clen;
    }
    return itens;
  }
  async function zipTexto(buf, itens, nome) {
    const e = itens[nome];
    if (!e) return '';
    const dv = new DataView(buf);
    const ini = e.pos + 30 + dv.getUint16(e.pos + 26, true) + dv.getUint16(e.pos + 28, true);
    const dados = new Uint8Array(buf, ini, e.tam);
    if (e.metodo === 0) return new TextDecoder().decode(dados);
    if (typeof DecompressionStream === 'undefined') throw new Error('navegador antigo: atualize o Chrome/Edge ou salve a planilha como .csv');
    const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(fluxo).text();
  }
  const xml = (t) => new DOMParser().parseFromString(t, 'application/xml');
  const tags = (no, nome) => Array.from(no.getElementsByTagName(nome));
  function serialParaData(n) {
    const d = new Date(Math.round((n - 25569) * 86400000));
    const p2 = (x) => String(x).padStart(2, '0');
    return { dia: p2(d.getUTCDate()), mes: p2(d.getUTCMonth() + 1), ano: d.getUTCFullYear() };
  }
  async function xlsxParaTexto(buf) {
    const itens = zipIndice(buf);
    // primeira aba da pasta de trabalho
    const wb = xml(await zipTexto(buf, itens, 'xl/workbook.xml'));
    const rels = xml(await zipTexto(buf, itens, 'xl/_rels/workbook.xml.rels'));
    const aba = tags(wb, 'sheet')[0];
    const rid = aba && (aba.getAttribute('r:id') || aba.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
    const rel = tags(rels, 'Relationship').find((r) => r.getAttribute('Id') === rid);
    let alvo = rel ? rel.getAttribute('Target') : 'worksheets/sheet1.xml';
    alvo = alvo.startsWith('/') ? alvo.slice(1) : 'xl/' + alvo;
    const planilha = xml(await zipTexto(buf, itens, alvo));
    const comp = tags(xml((await zipTexto(buf, itens, 'xl/sharedStrings.xml')) || '<sst/>'), 'si').map((si) => tags(si, 't').map((t) => t.textContent).join(''));
    // formatos (datas e números com zeros à esquerda)
    const estilos = xml((await zipTexto(buf, itens, 'xl/styles.xml')) || '<styleSheet/>');
    const fmts = {};
    tags(estilos, 'numFmt').forEach((f) => (fmts[f.getAttribute('numFmtId')] = f.getAttribute('formatCode')));
    const xfs = tags(estilos, 'cellXfs').length ? tags(tags(estilos, 'cellXfs')[0], 'xf').map((x) => +x.getAttribute('numFmtId') || 0) : [];
    const formatoDe = (s) => {
      const id = xfs[+s || 0] || 0;
      if (fmts[id]) return fmts[id];
      if ((id >= 14 && id <= 17) || id === 22) return 'dd/mm/yyyy';
      return '';
    };
    const linhas = [];
    tags(planilha, 'row').forEach((row) => {
      const vals = [];
      tags(row, 'c').forEach((c) => {
        const ref = c.getAttribute('r') || '';
        const letras = ref.replace(/\d+/g, '');
        let col = 0;
        for (const ch of letras) col = col * 26 + (ch.charCodeAt(0) - 64);
        col = letras ? col - 1 : vals.length;
        const t = c.getAttribute('t');
        const v = (tags(c, 'v')[0] || {}).textContent;
        let txt = '';
        if (t === 's') txt = comp[+v] || '';
        else if (t === 'inlineStr') txt = tags(c, 't').map((x) => x.textContent).join('');
        else if (t === 'str' || t === 'b' || t === 'e') txt = v || '';
        else if (v != null && v !== '') {
          const n = Number(v);
          const f = formatoDe(c.getAttribute('s')).replace(/"[^"]*"|\[[^\]]*\]/g, '').toLowerCase();
          const ehData = /[dy]/.test(f) || (/m/.test(f) && !/[#0]/.test(f));
          if (col === 7 && (ehData || n > 20000)) {
            const d = serialParaData(n); txt = d.mes + '/' + d.ano; // competência
          } else if (ehData || ((col === 0 || col === 1) && n > 20000)) {
            const d = serialParaData(n);
            txt = /d/.test(f) || col <= 1 ? d.dia + '/' + d.mes + '/' + d.ano : d.mes + '/' + d.ano;
          } else if (col === 9) {
            txt = n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          } else if (/^0+$/.test(f)) {
            txt = String(Math.round(n)).padStart(f.length, '0');
          } else {
            txt = String(n).replace('.', ',');
          }
        }
        vals[col] = String(txt).replace(/[;\r\n\t]+/g, ' ').trim();
      });
      for (let i = 0; i < vals.length; i++) if (vals[i] == null) vals[i] = '';
      linhas.push(vals.slice(0, 12).join(';'));
    });
    return linhas.join('\n');
  }

  // Exposto para testes e para a página de conferência (index.html)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { lerPlanilha, valorNumero, xlsxParaTexto };
    return;
  }
  if (window.__roboPDSoLeitura) {
    window.RoboPD = { COLUNAS, lerPlanilha, lerArquivo, valorNumero };
    return;
  }

  /* ================================================================
   * ESTADO (sobrevive à troca de página do SIAFE)
   * ================================================================ */
  const PADRAO = { linhas: [], idx: 0, rodando: false, pausado: false, etapa: '', conferir: true, lento: false, log: [], motivoPausa: '' };
  let E = carregar();
  function carregar() {
    try {
      return Object.assign({}, PADRAO, JSON.parse(localStorage.getItem(CHAVE) || '{}'));
    } catch (e) {
      return Object.assign({}, PADRAO);
    }
  }
  function salvar() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(E));
    } catch (e) {}
    desenhar();
  }
  function log(txt, tipo) {
    const h = new Date().toLocaleTimeString('pt-BR');
    E.log.push({ h, txt, tipo: tipo || '' });
    if (E.log.length > 400) E.log.splice(0, E.log.length - 400);
    salvar();
  }

  // Impede o aviso "deseja sair da página?" de travar a troca de página
  function protegerSaida(w) {
    try { w.addEventListener('beforeunload', (ev) => { if (E.rodando) ev.stopImmediatePropagation(); }, true); } catch (e) {}
  }

  /* ================================================================
   * AÇÕES NA TELA (substituem o Puppeteer)
   * ================================================================ */
  const fator = () => (E.lento ? 2 : 1);
  const esperar = async (ms) => {
    await new Promise((r) => setTimeout(r, ms * fator()));
    await pontoDePausa();
  };
  let cancelar = false;

  function visivel(el) {
    return !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }
  function porRotulo(rotulo) {
    if (!rotulo) return null;
    const alvo = semAcento(rotulo);
    for (const lb of D().querySelectorAll('label')) {
      if (semAcento(lb.textContent.replace(/\*/g, '')) !== alvo) continue;
      const id = lb.getAttribute('for');
      let el = id ? D().getElementById(id) : null;
      if (!el) {
        // ADF: o campo fica na mesma linha da tabela do rótulo
        const linha = lb.closest('tr');
        el = linha && linha.querySelector('input:not([type=hidden]):not([type=radio]):not([type=checkbox]),select,textarea');
      }
      if (el && visivel(el)) return el;
    }
    return null;
  }
  function porTexto(textos) {
    if (!textos) return null;
    const alvos = textos.map(semAcento);
    const achados = [];
    for (const el of D().querySelectorAll('a,button,[role=button],[role=tab],span,td,div')) {
      if (el.children.length > 3) continue;
      if (!alvos.includes(semAcento(el.textContent || ''))) continue;
      if (!visivel(el)) continue;
      achados.push(el.closest('a,button,[role=button],[role=tab]') || el);
    }
    // o último é o mais interno / o da janela aberta por cima
    return achados.length ? achados[achados.length - 1] : null;
  }
  function linhaDoItem() {
    for (const tr of D().querySelectorAll('[id*="tabItens"] tr[_afrrk], [id*="Itens"] tr[_afrrk], tr.xzy')) if (visivel(tr)) return tr;
    return null;
  }
  function acharCampo(seletor) {
    let el = null;
    try { el = D().querySelector(seletor); } catch (e) {}
    if (visivel(el)) return el;
    if (seletor === SEL.linhaItem) return linhaDoItem();
    return porRotulo(NOME_CAMPO[seletor]) || porTexto(TEXTO_BOTAO[seletor]);
  }
  async function aguardar(seletor, ms) {
    await aguardarSiafe();
    const fim = Date.now() + (ms || 60000) * fator();
    while (Date.now() < fim) {
      if (cancelar) throw new Error('parado pelo usuário');
      const el = acharCampo(seletor);
      if (el) return el;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('não encontrei na tela o campo ' + (NOME_CAMPO[seletor] ? '"' + NOME_CAMPO[seletor] + '"' : seletor));
  }
  // Espera o campo ficar liberado (o SIAFE libera UG pagadora, domicílios etc. depois da NL)
  async function aguardarLiberado(el, ms) {
    const fim = Date.now() + (ms || 30000) * fator();
    while (Date.now() < fim) {
      if (cancelar) throw new Error('parado pelo usuário');
      if (!el.disabled && !el.readOnly && el.getAttribute('aria-disabled') !== 'true') return true;
      await new Promise((r) => setTimeout(r, 250));
    }
    return false;
  }
  async function aguardarCondicao(fn, ms) {
    const fim = Date.now() + ms * fator();
    while (Date.now() < fim) {
      if (cancelar) throw new Error('parado pelo usuário');
      if (fn()) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
    return false;
  }
  // Espera o SIAFE terminar de processar (requisições parciais do ADF, página carregando, tela "aguarde")
  function siafeOcupado() {
    let w;
    try { w = W(); if (w.document.readyState !== 'complete') return true; } catch (e) { return true; }
    try {
      const pg = w.AdfPage && w.AdfPage.PAGE;
      if (pg && typeof pg.isSynchronizedWithServer === 'function' && !pg.isSynchronizedWithServer()) return true;
    } catch (e) {}
    return false;
  }
  async function aguardarSiafe(msMax) {
    const fim = Date.now() + (msMax || 30000) * fator();
    let livres = 0;
    await new Promise((r) => setTimeout(r, 150));
    while (Date.now() < fim) {
      if (cancelar) throw new Error('parado pelo usuário');
      livres = siafeOcupado() ? 0 : livres + 1;
      if (livres >= 3) return; // livre por ~600 ms seguidos
      await new Promise((r) => setTimeout(r, 200));
    }
    // não trava o robô: segue e deixa registrado
    log('Aviso: o SIAFE demorou mais de ' + Math.round((msMax || 30000) / 1000) + ' s para responder; seguindo.', 'aviso');
  }
  function disparar(el, tipo) {
    el.dispatchEvent(new Event(tipo, { bubbles: true }));
  }
  function tecla(el, key) {
    const code = { Enter: 13, Tab: 9, Backspace: 8 }[key] || 0;
    ['keydown', 'keypress', 'keyup'].forEach((t) => {
      const ev = new KeyboardEvent(t, { key, code: key, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'keyCode', { get: () => code });
      Object.defineProperty(ev, 'which', { get: () => code });
      el.dispatchEvent(ev);
    });
  }
  async function clicar(seletor) {
    return clicarElemento(await aguardar(seletor));
  }
  async function clicarElemento(el, semEspera) {
    el.scrollIntoView({ block: 'center' });
    ['mouseover', 'mousedown', 'mouseup'].forEach((t) => el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: el.ownerDocument.defaultView })));
    el.click();
    if (semEspera) return el;
    await aguardarSiafe();
    await new Promise((r) => setTimeout(r, 400 * fator()));
    return el;
  }
  function definirValor(el, v) {
    const w = el.ownerDocument.defaultView;
    const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, v);
  }
  async function digitar(seletor, texto, opts) {
    opts = opts || {};
    const el = await aguardar(seletor);
    if (!(await aguardarLiberado(el, 20000))) throw new Error('o campo "' + (NOME_CAMPO[seletor] || seletor) + '" está bloqueado');
    // clica no campo (como a pessoa faz), coloca o texto e depois clica fora
    await clicarElemento(el, true);
    el.focus();
    disparar(el, 'focus');
    // Coloca o texto inteiro de uma vez e avisa o SIAFE UMA vez só.
    // (Digitar letra por letra fazia o SIAFE buscar a cada letra e travava a página.)
    definirValor(el, String(texto));
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: String(texto) }));
    disparar(el, 'change');
    if (opts.enter) tecla(el, 'Enter');
    if (opts.tab) tecla(el, 'Tab');
    if (opts.sair !== false) clicarFora(el);
    await aguardarSiafe();
    await new Promise((r) => setTimeout(r, 400 * fator())); // pausa curta entre um campo e outro
    return el;
  }
  // "Clicar fora": clica numa área vazia da página, o que faz o SIAFE completar o campo sozinho
  function clicarFora(el) {
    const d = el.ownerDocument;
    const w = d.defaultView;
    const alvo = d.body;
    ['mousedown', 'mouseup', 'click'].forEach((t) => alvo.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: w, clientX: 2, clientY: 2 })));
    el.blur(); // o navegador dispara blur/focusout uma vez só
  }
  const semAcento = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  // Escolhe opção em lista (select nativo ou combo do SIAFE)
  async function escolher(seletor, texto) {
    const el = await aguardar(seletor);
    if (!(await aguardarLiberado(el, 20000))) throw new Error('a lista "' + (NOME_CAMPO[seletor] || seletor) + '" está bloqueada');
    if (el.tagName === 'SELECT') {
      const alvo = semAcento(texto);
      const ops = Array.from(el.options);
      const op = ops.find((o) => semAcento(o.text) === alvo) || ops.find((o) => semAcento(o.text).replace(/^\d+\s*-\s*/, '') === alvo) || ops.find((o) => semAcento(o.text).startsWith(alvo)) || ops.find((o) => semAcento(o.text).includes(alvo));
      if (!op) throw new Error('opção "' + texto + '" não existe em ' + seletor);
      // clica na lista, escolhe a opção e clica fora (como a pessoa faz)
      await clicarElemento(el, true);
      el.focus();
      el.selectedIndex = op.index;
      el.value = op.value;
      disparar(el, 'input');
      disparar(el, 'change');
      clicarFora(el);
      await aguardarSiafe();
      await new Promise((r) => setTimeout(r, 400 * fator()));
      const escolhida = (el.selectedOptions[0] || {}).text || '';
      if (semAcento(escolhida) !== semAcento(op.text)) throw new Error('a lista não ficou com "' + op.text + '" (ficou "' + escolhida + '")');
      return op.text;
    }
    await clicar(seletor);
    await digitar(seletor, texto, { enter: true, sair: false });
    return texto;
  }
  const valorDe = (seletor) => (acharCampo(seletor) || {}).value || '';
  const mesmoValor = (a, b) => {
    const da = String(a).replace(/\D/g, ''), db = String(b).replace(/\D/g, '');
    if (da && db && da === db) return true;
    return semAcento(a).includes(semAcento(b));
  };
  // Preenche só se o SIAFE ainda não trouxe o valor certo; espera o campo ser liberado
  async function preencherSeNecessario(seletor, valor) {
    const nome = NOME_CAMPO[seletor] || seletor;
    const el = await aguardar(seletor);
    const atual = el.tagName === 'SELECT' ? (el.selectedOptions[0] || {}).text || '' : el.value;
    if (atual && mesmoValor(atual, valor)) return;
    const liberado = await aguardarLiberado(el, 20000);
    if (!liberado) {
      if (atual) { log('Aviso: "' + nome + '" veio do SIAFE como "' + atual + '" e está bloqueado; mantive.', 'aviso'); return; }
      throw new Error('o campo "' + nome + '" ficou bloqueado e vazio');
    }
    if (el.tagName === 'SELECT') await escolher(seletor, valor);
    else await digitar(seletor, valor, { tab: true });
  }

  /* ================================================================
   * FLUXO DE UMA PD
   * ================================================================ */
  function linhaAtual() {
    // a linha em andamento, ou a primeira que ainda está na fila
    return E.linhas.find((l) => l.status === 'rodando') || E.linhas.find((l) => l.status === 'pendente');
  }
  function formularioVazio() {
    let el = null;
    try { el = D().querySelector(SEL.dataProg); } catch (e) {}
    return visivel(el) && !el.value;
  }

  let etapaTxt = '';
  function etapa(t) {
    etapaTxt = t;
    desenhar();
  }

  async function preencher(L) {
    const s = L.c;
    etapa('Datas');
    await aguardar(SEL.dataProg);
    await esperar(1500);
    await digitar(SEL.dataProg, s.dataProg);
    await digitar(SEL.dataVenc, s.dataVenc);

    if (s.regularizacao === 'Sim') {
      etapa('OB de regularização');
      await clicar(SEL.obRegularizacao);
      await esperar(1000);
      await escolher(SEL.tipoRegularizacao, TIPO_REGULARIZACAO);
      await esperar(1500);
    }

    etapa('UG liquidante');
    await preencherSeNecessario(SEL.ugLiq, s.ugLiq);

    etapa('Nota de liquidação');
    await digitar(SEL.nl, s.nl, { tab: true });
    // o SIAFE carrega a NL e só então libera/preenche UG pagadora e domicílios
    etapa('Nota de liquidação: esperando o SIAFE carregar');
    await aguardarCondicao(() => {
      const u = acharCampo(SEL.ugPag);
      return u && (!u.disabled || !!u.value);
    }, 30000);
    await esperar(800);
    if (!valorDe(SEL.nl) && acharCampo(SEL.nl) && !acharCampo(SEL.nl).value) throw new Error('o SIAFE apagou a NL ' + s.nl + ' (confira se a NL existe e está liberada para PD)');

    etapa('UG pagadora');
    await preencherSeNecessario(SEL.ugPag, s.ugPag);

    etapa('Domicílio de origem');
    await preencherSeNecessario(SEL.domOrigem, domicilioOrigem(s));

    etapa('Domicílio de destino');
    await preencherSeNecessario(SEL.domDestino, DOMICILIO_DESTINO);

    etapa('Competência');
    let ok = false;
    for (let t = 1; t <= 3 && !ok; t++) {
      await digitar(SEL.competencia, s.competencia, { enter: true });
      await esperar(1000);
      // se a NL foi apagada/alterada pelo SIAFE, coloca de novo
      if (valorDe(SEL.nl).replace(/\s/g, '') !== s.nl.replace(/\s/g, '')) {
        await digitar(SEL.nl, s.nl, { tab: true });
        await esperar(2500);
        continue;
      }
      ok = valorDe(SEL.competencia).replace(/\D/g, '') === s.competencia.replace(/\D/g, '');
    }
    if (!ok) await pausarParaUsuario('Não consegui preencher a Competência (' + s.competencia + '). Confira a NL e a Competência na tela e clique em Continuar.');

    etapa('Item: abrir a aba Itens');
    await clicar(SEL.abaItens);
    etapa('Item: selecionar o item');
    const linha = await aguardar(SEL.linhaItem, 30000);
    await clicarElemento(linha);
    etapa('Item: Alterar');
    try {
      await clicar(SEL.editarItem);
    } catch (e) {
      // sem o botão Alterar: dois cliques na linha também abrem
      linha.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: linha.ownerDocument.defaultView }));
      await aguardarSiafe();
    }
    await aguardar(SEL.operacaoPatrimonial, 30000);

    etapa('Item: operação patrimonial');
    await escolher(SEL.operacaoPatrimonial, OPERACAO_PATRIMONIAL);

    etapa('Item: copiar o saldo disponível para o Valor');
    await aguardarCondicao(() => valorNumero(valorDe(SEL.saldoItem)) > 0, 20000);
    const saldo = valorDe(SEL.saldoItem).trim();
    if (!(valorNumero(saldo) > 0)) throw new Error('o saldo disponível do item está vazio ou zero');
    L.valorUsado = saldo;
    if (s.valor && valorNumero(s.valor) !== valorNumero(saldo)) {
      L.avisoValor = 'saldo disponível R$ ' + saldo + ' diferente do valor da planilha R$ ' + s.valor;
      log('Linha ' + L.n + ': ' + L.avisoValor + ' (usei o saldo)', 'aviso');
    }
    await digitar(SEL.valorItem, saldo);
    if (valorNumero(valorDe(SEL.valorItem)) !== valorNumero(saldo)) throw new Error('o Valor do item não ficou igual ao saldo (' + saldo + ')');
    etapa('Item: Confirmar');
    await clicar(SEL.okItem);
    await aguardarCondicao(() => !acharCampo(SEL.operacaoPatrimonial), 20000);

    etapa('Processo');
    await clicar(SEL.abaProcesso);
    await esperar(1500);
    await clicar(SEL.copiarProcesso);
    await esperar(1500);

    if (E.conferir) {
      await pausarParaUsuario('Linha ' + L.n + ' preenchida com valor R$ ' + (L.valorUsado || '?') + (L.avisoValor ? ' (ATENÇÃO: ' + L.avisoValor + ')' : '') + '. Confira a PD na tela e clique em Continuar para contabilizar (ou Pular linha).');
    }

    etapa('Contabilizar');
    await clicar(SEL.contabilizar);
    await esperar(1500);
    await clicar(SEL.confirmarContabilizar);
    L.contabilizado = true;
    salvar();
    await esperar(3000);
    // tenta capturar o número da PD que aparece na tela
    const m = (D().body.innerText || '').match(/\b20\d{2}PD\d{4,6}\b/);
    if (m) L.pd = m[0];
  }

  // Abre uma PD Orçamentária nova. Pode trocar de página: o robô continua sozinho depois.
  async function abrirNovaPD() {
    if (formularioVazio()) return true;
    if (E.etapa === 'busca') {
      // voltamos da busca: clica em "Inserir"
      etapa('Abrindo PD nova');
      E.etapa = 'novo';
      salvar();
      await clicar(SEL.botaoNovo);
      return aguardarCondicao(formularioVazio, 60000);
    }
    const busca = D().querySelector(SEL.buscaCadastro);
    const emExecucao = /execucaoFinanceiraMain/.test(W().location.pathname);
    const campo = visivel(busca) ? busca : emExecucao ? D().querySelector('input[type="text"]') : null;
    if (campo) {
      etapa('Procurando "PD Orçamentária"');
      E.etapa = 'busca';
      salvar();
      if (!campo.id) campo.id = 'roboPD-busca';
      const carga = esperarCarga(30000);
      await digitar('[id="' + campo.id + '"]', 'PD Orçamentária', { enter: true, sair: false });
      await carga;
      await esperar(1500);
      return abrirNovaPD();
    }
    etapa('Indo para Execução Financeira');
    E.etapa = '';
    salvar();
    await irPara(URL_EXECUCAO);
    return abrirNovaPD();
  }

  /* ================================================================
   * LAÇO PRINCIPAL
   * ================================================================ */
  let pausaResolver = null;
  let pularPendente = false;
  // Se estiver pausado, espera o usuário clicar em Continuar ou Pular linha
  async function pontoDePausa() {
    if (cancelar) throw new Error('parado pelo usuário');
    if (E.pausado) await new Promise((r) => (pausaResolver = r));
    if (cancelar) throw new Error('parado pelo usuário');
    if (pularPendente) {
      pularPendente = false;
      const e = new Error('pulada');
      e.pular = true;
      throw e;
    }
  }
  async function pausarParaUsuario(motivo) {
    E.pausado = true;
    E.motivoPausa = motivo;
    aba = 'execucao';
    salvar();
    await pontoDePausa();
  }
  let executando = false;
  async function executar() {
    if (executando) return;
    executando = true;
    cancelar = false;
    try {
      while (E.rodando) {
        await pontoDePausa();
        const L = linhaAtual();
        if (!L) {
          E.rodando = false;
          etapa('');
          log('Terminou. ' + resumo(), 'ok');
          break;
        }
        // linha estava em andamento quando a página recarregou
        if (L.status === 'rodando') {
          if (L.contabilizado) {
            L.status = 'verificar';
            L.msg = 'a página recarregou depois de contabilizar: confira no SIAFE se a PD saiu';
            log('Linha ' + L.n + ': ' + L.msg, 'aviso');
            salvar();
            continue;
          }
          if (formularioVazio() === false && D().querySelector(SEL.dataProg)) {
            // formulário pela metade: recomeça numa PD nova
            E.etapa = '';
            salvar();
            await irPara(URL_EXECUCAO);
          }
        }
        const aberta = await abrirNovaPD();
        if (!aberta) throw new Error('o formulário da PD nova não apareceu');
        E.etapa = '';
        L.status = 'rodando';
        L.tentativas++;
        log('Linha ' + L.n + ': começando (NL ' + L.c.nl + ', competência ' + L.c.competencia + ')');
        try {
          await preencher(L);
          L.status = 'ok';
          L.msg = L.pd ? 'PD ' + L.pd : 'contabilizada';
          log('Linha ' + L.n + ': OK ' + (L.pd ? '(' + L.pd + ')' : ''), 'ok');
        } catch (err) {
          if (cancelar || !E.rodando) {
            if (L.status === 'rodando') L.status = L.contabilizado ? 'verificar' : 'pendente';
            salvar();
            break;
          }
          if (err && err.pular) {
            L.status = 'pulada';
            L.msg = 'pulada pelo usuário';
            log('Linha ' + L.n + ': pulada', 'aviso');
          } else {
            L.status = L.contabilizado ? 'verificar' : 'erro';
            L.msg = 'erro em "' + etapaTxt + '": ' + (err && err.message ? err.message : err) + (L.contabilizado ? ' (o Contabilizar já tinha sido confirmado: confira no SIAFE)' : ' (PD não contabilizada)');
            log('Linha ' + L.n + ': ' + L.msg, 'erro');
          }
        }
        salvar();
        if (!E.rodando) break;
        // volta para uma PD nova
        E.etapa = '';
        const busca = D().querySelector(SEL.buscaCadastro);
        if (!visivel(busca)) {
          salvar();
          await irPara(URL_EXECUCAO);
        }
      }
    } catch (err) {
      if (cancelar || !E.rodando) { executando = false; return; }
      if (err && err.pular) { const L = linhaAtual(); if (L) { L.status = 'pulada'; L.msg = 'pulada pelo usuário'; } salvar(); executando = false; return executar(); }
      E.pausado = true;
      E.motivoPausa = 'Não consegui voltar para uma PD nova (' + err.message + '). Deixe uma PD Orçamentária nova aberta e clique em Continuar.';
      log(E.motivoPausa, 'erro');
      salvar();
      executando = false;
      return; // Continuar chama executar() de novo
    } finally {
      etapa('');
    }
    executando = false;
    salvar();
  }
  function resumo() {
    const c = { ok: 0, erro: 0, verificar: 0, pulada: 0, pendente: 0, invalida: 0 };
    E.linhas.forEach((l) => (c[l.status] = (c[l.status] || 0) + 1));
    return c.ok + ' ok, ' + c.erro + ' com erro, ' + c.verificar + ' para conferir, ' + c.pulada + ' puladas';
  }

  /* ================================================================
   * PAINEL
   * ================================================================ */
  let painel, aba = 'planilha', minimizado = false;
  try { minimizado = localStorage.getItem(CHAVE + '.min') === '1'; } catch (e) {}
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROTULO = { pendente: 'Na fila', rodando: 'Em andamento', ok: 'OK', erro: 'Erro', verificar: 'Conferir', pulada: 'Pulada', invalida: 'Inválida' };

  const CSS = `
  #roboPD{position:fixed;top:12px;right:12px;width:min(460px,calc(100vw - 24px));max-height:calc(100vh - 24px);display:flex;flex-direction:column;z-index:2147483647;
    background:#fff;color:#10131a;font:13px/1.45 system-ui,Segoe UI,Arial,sans-serif;border:1px solid #d9e3ef;border-radius:10px;box-shadow:0 12px 32px rgba(16,19,26,.22);overflow:hidden}
  #roboPD *{box-sizing:border-box}
  #roboPD header{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#0b5cad;color:#fff;cursor:move;user-select:none}
  #roboPD header b{flex:1;font-size:14px}
  #roboPD header button{background:transparent;border:1px solid rgba(255,255,255,.5);color:#fff;border-radius:6px;padding:2px 8px;cursor:pointer}
  #roboPD nav{display:flex;border-bottom:1px solid #e3e8ef}
  #roboPD nav button{flex:1;border:0;background:none;padding:9px;cursor:pointer;font:inherit;color:#5a6475;border-bottom:2px solid transparent}
  #roboPD nav button.on{color:#0b5cad;border-color:#0b5cad;font-weight:600}
  #roboPD .corpo{padding:12px;overflow:auto;flex:1}
  #roboPD textarea{width:100%;height:120px;font:12px/1.4 Consolas,monospace;border:1px solid #d9e3ef;border-radius:6px;padding:8px;resize:vertical}
  #roboPD .bt{border:1px solid #0b5cad;background:#0b5cad;color:#fff;border-radius:6px;padding:7px 12px;cursor:pointer;font:inherit;font-weight:600}
  #roboPD .bt.sec{background:#fff;color:#0b5cad}
  #roboPD .bt.perigo{background:#fff;color:#c1121f;border-color:#c1121f}
  #roboPD .bt:disabled{opacity:.45;cursor:default}
  #roboPD .linha{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
  #roboPD table{width:100%;border-collapse:collapse;font-size:12px}
  #roboPD th,#roboPD td{text-align:left;padding:5px 6px;border-bottom:1px solid #eef1f5;vertical-align:top}
  #roboPD td.num{text-align:right;white-space:nowrap}
  #roboPD .st{display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;font-weight:600;white-space:nowrap;background:#eef1f5;color:#3a4352}
  #roboPD .st.ok{background:#dff3e6;color:#13652f}#roboPD .st.erro,#roboPD .st.invalida{background:#fde4e4;color:#a10f1a}
  #roboPD .st.verificar{background:#fff1cc;color:#7a5200}#roboPD .st.rodando{background:#dbe9f8;color:#0b5cad}
  #roboPD .msg{font-size:11px;color:#a10f1a}#roboPD .av{font-size:11px;color:#7a5200}
  #roboPD .barra{height:8px;background:#eef1f5;border-radius:4px;overflow:hidden}#roboPD .barra i{display:block;height:100%;background:#0b5cad}
  #roboPD .pausa{background:#fff6dc;border:1px solid #f0d58a;border-radius:8px;padding:10px;margin:8px 0}
  #roboPD .log div{padding:3px 0;border-bottom:1px solid #f2f4f7;font-size:12px}#roboPD .log .erro{color:#a10f1a}#roboPD .log .ok{color:#13652f}#roboPD .log .aviso{color:#7a5200}
  #roboPD label{display:flex;gap:6px;align-items:center;cursor:pointer}
  #roboPD .dica{color:#5a6475;font-size:12px}
  #roboPD.min .corpo,#roboPD.min nav{display:none}
  #roboPD.lado{position:relative;top:auto;right:auto;width:400px;flex:none;height:100%;max-height:none;border:0;border-right:1px solid #d9e3ef;border-radius:0;box-shadow:none}
  #roboPD.lado header{cursor:default}#roboPD.lado.min{width:170px}
  `;

  function montar() {
    if (painel || !document.body) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    painel = document.createElement('div');
    painel.id = 'roboPD';
    document.body.appendChild(painel);
    painel.addEventListener('click', aoClicar);
    painel.addEventListener('change', aoMudar);
    painel.addEventListener('input', (ev) => {
      if (ev.target.dataset.id === 'txt') {
        E.texto = ev.target.value;
        try { localStorage.setItem(CHAVE, JSON.stringify(E)); } catch (e) {}
      }
    });
    arrastavel();
    desenhar();
  }

  function desenhar() {
    if (!painel) return;
    painel.classList.toggle('min', minimizado);
    const validas = E.linhas.filter((l) => l.status !== 'invalida');
    const feitas = E.linhas.filter((l) => ['ok', 'erro', 'verificar', 'pulada'].includes(l.status)).length;
    const pct = validas.length ? Math.round((feitas / validas.length) * 100) : 0;
    const estado = E.rodando ? (E.pausado ? 'Pausado' : 'Rodando') : 'Parado';
    let corpo = '';
    if (aba === 'planilha') {
      const total = E.linhas.reduce((a, l) => a + (l.status !== 'invalida' ? valorNumero(l.c.valor) : 0), 0);
      corpo = `
        <p class="dica">Escolha o arquivo da planilha (.xlsx ou .csv, colunas A a L, primeira aba) ou copie as linhas no Excel e cole aqui. Pode ter cabeçalho.</p>
        <div class="linha"><label class="bt sec" style="display:inline-flex">Abrir arquivo do Excel<input type="file" data-id="arquivo" accept=".xlsx,.csv,.txt" style="display:none" ${E.rodando ? 'disabled' : ''}></label><span class="dica">${esc(E.nomeArquivo || '')}</span></div>
        <textarea data-id="txt" placeholder="01/12/2026	15/12/2026	...">${esc(E.texto || '')}</textarea>
        <div class="linha"><button class="bt" data-a="validar" ${E.rodando ? 'disabled' : ''}>Conferir planilha</button>
        <span class="dica">${E.linhas.length ? esc(validas.length + ' de ' + E.linhas.length + ' linhas prontas · R$ ' + total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })) : ''}</span></div>
        ${tabela()}`;
    } else if (aba === 'execucao') {
      corpo = `
        <div class="linha" style="justify-content:space-between"><b>${estado}</b><span class="dica">${feitas} de ${validas.length} · ${esc(resumo())}</span></div>
        <div class="barra"><i style="width:${pct}%"></i></div>
        ${etapaTxt && E.rodando ? `<p class="dica">Linha ${esc((linhaAtual() || {}).n || '')}: ${esc(etapaTxt)}…</p>` : ''}
        ${E.pausado ? `<div class="pausa">${esc(E.motivoPausa || 'Pausado.')}<div class="linha"><button class="bt" data-a="continuar">Continuar</button><button class="bt sec" data-a="pular">Pular linha</button></div></div>` : ''}
        <div class="linha">
          ${!E.rodando ? `<button class="bt" data-a="iniciar" ${validas.some((l) => l.status === 'pendente') ? '' : 'disabled'}>Iniciar</button>` : ''}
          ${E.rodando && !E.pausado ? `<button class="bt sec" data-a="pausar">Pausar</button>` : ''}
          ${E.rodando ? `<button class="bt perigo" data-a="parar">Parar</button>` : ''}
          <button class="bt sec" data-a="refazer" ${E.rodando ? 'disabled' : ''}>Refazer linhas com erro</button>
        </div>
        <label><input type="checkbox" data-id="conferir" ${E.conferir ? 'checked' : ''}> Parar antes de contabilizar cada PD para eu conferir</label>
        <label><input type="checkbox" data-id="lento" ${E.lento ? 'checked' : ''}> Modo lento (SIAFE instável)</label>
        ${tabela(true)}`;
    } else {
      corpo = `
        <div class="linha"><button class="bt sec" data-a="copiar">Copiar resultado (cola no Excel)</button><button class="bt sec" data-a="diag">Copiar diagnóstico</button><button class="bt sec" data-a="limparlog">Limpar histórico</button></div>
        <div class="log">${E.log.slice().reverse().map((l) => `<div class="${l.tipo}">${esc(l.h)} · ${esc(l.txt)}</div>`).join('') || '<p class="dica">Nada ainda.</p>'}</div>`;
    }
    painel.innerHTML = `
      <header><b>RPV · PD Orçamentária <small style="font-weight:400;opacity:.8">v${VERSAO}</small></b><span>${estado}${E.linhas.length ? ' · ' + pct + '%' : ''}</span><button data-a="min">${minimizado ? 'Abrir' : 'Minimizar'}</button><button data-a="fechar" title="Fechar o robô e voltar ao SIAFE normal">✖</button></header>
      <nav>${[['planilha', 'Planilha'], ['execucao', 'Execução'], ['historico', 'Histórico']].map(([k, n]) => `<button data-aba="${k}" class="${aba === k ? 'on' : ''}">${n}</button>`).join('')}</nav>
      <div class="corpo">${corpo}</div>`;
  }

  function tabela(curta) {
    if (!E.linhas.length) return '';
    return `<table><thead><tr><th>Linha</th><th>NL</th><th>Comp.</th><th class="num">Valor</th><th>Situação</th></tr></thead><tbody>
      ${E.linhas.map((l) => `<tr><td>${l.n}</td><td>${esc(l.c.nl)}${l.c.regularizacao ? ' <span class="dica">(reg.)</span>' : ''}</td><td>${esc(l.c.competencia)}</td><td class="num">${esc(l.valorUsado || l.c.valor)}</td>
        <td><span class="st ${l.status}">${ROTULO[l.status] || l.status}</span>${l.pd ? ' ' + esc(l.pd) : ''}
        ${l.msg && l.status !== 'ok' ? `<div class="msg">${esc(l.msg)}</div>` : ''}${!curta && l.avisos.length ? `<div class="av">${esc(l.avisos.join('; '))}</div>` : ''}</td></tr>`).join('')}
      </tbody></table>`;
  }

  function aoMudar(ev) {
    const id = ev.target.dataset.id;
    if (id === 'arquivo' && ev.target.files[0]) {
      const arq = ev.target.files[0];
      lerArquivo(arq).then((txt) => {
        E.texto = txt;
        E.nomeArquivo = arq.name;
        E.linhas = lerPlanilha(txt);
        log('Planilha "' + arq.name + '" aberta: ' + E.linhas.length + ' linhas.');
      }).catch((e) => log('Não consegui ler "' + arq.name + '": ' + e.message, 'erro'));
      return;
    }
    if (id === 'conferir' || id === 'lento') {
      E[id] = ev.target.checked;
      salvar();
    }
  }
  function soltarPausa(pular) {
    E.pausado = false;
    E.motivoPausa = '';
    const r = pausaResolver;
    pausaResolver = null;
    if (r) {
      pularPendente = !!pular;
      salvar();
      r();
      return;
    }
    // a página foi recarregada durante a pausa: ninguém está esperando
    if (pular) {
      const L = linhaAtual();
      if (L && !L.contabilizado) {
        L.status = 'pulada';
        L.msg = 'pulada pelo usuário';
      }
    }
    salvar();
    if (E.rodando) executar();
  }

  function aoClicar(ev) {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.aba) { aba = b.dataset.aba; return desenhar(); }
    const a = b.dataset.a;
    if (a === 'min') { minimizado = !minimizado; try { localStorage.setItem(CHAVE + '.min', minimizado ? '1' : ''); } catch (e) {} return desenhar(); }
    if (a === 'fechar') {
      if (E.rodando && !E.pausado) return log('Pause ou pare o robô antes de fechar.', 'aviso');
      location.href = QUADRO.contentWindow.location.href;
      return;
    }
    if (a === 'validar') {
      E.texto = painel.querySelector('[data-id="txt"]').value;
      E.nomeArquivo = '';
      E.linhas = lerPlanilha(E.texto);
      E.idx = 0;
      salvar();
      if (!E.linhas.length) alertaPainel('Nenhuma linha encontrada.');
      return;
    }
    if (a === 'iniciar') {
      E.rodando = true; E.pausado = false; E.idx = 0; E.etapa = '';
      log('Iniciado: ' + E.linhas.filter((l) => l.status === 'pendente').length + ' linhas na fila.');
      aba = 'execucao';
      salvar();
      executar();
      return;
    }
    if (a === 'pausar') {
      E.pausado = true;
      E.motivoPausa = 'Pausado por você. Clique em Continuar para seguir de onde parou.';
      return salvar();
    }
    if (a === 'continuar') return soltarPausa(false);
    if (a === 'pular') {
      const L = linhaAtual();
      return soltarPausa(!!(L && !L.contabilizado));
    }
    if (a === 'parar') {
      E.rodando = false; E.pausado = false; cancelar = true;
      const L = E.linhas.find((l) => l.status === 'rodando');
      if (L) { L.status = L.contabilizado ? 'verificar' : 'pendente'; }
      log('Parado por você.', 'aviso');
      salvar();
      if (pausaResolver) { const r = pausaResolver; pausaResolver = null; r(); }
      return;
    }
    if (a === 'refazer') {
      E.linhas.forEach((l) => { if (l.status === 'erro' || l.status === 'pulada') { l.status = 'pendente'; l.msg = ''; l.contabilizado = false; } });
      E.idx = 0;
      salvar();
      return;
    }
    if (a === 'copiar') {
      const cab = ['Linha', 'Data programação', 'NL', 'Competência', 'Valor', 'Situação', 'PD', 'Observação'].join('\t');
      const txt = [cab].concat(E.linhas.map((l) => [l.n, l.c.dataProg, l.c.nl, l.c.competencia, l.valorUsado || l.c.valor, ROTULO[l.status] || l.status, l.pd, l.msg].join('\t'))).join('\n');
      navigator.clipboard.writeText(txt).then(() => alertaPainel('Resultado copiado. Cole no Excel.'), () => alertaPainel('Não consegui copiar.'));
      return;
    }
    if (a === 'diag') {
      navigator.clipboard.writeText(diagnostico()).then(() => log('Diagnóstico copiado. Cole na conversa com o Claude.'), () => log('Não consegui copiar o diagnóstico.', 'erro'));
      return;
    }
    if (a === 'limparlog') { E.log = []; salvar(); }
  }

  // Lista os campos da tela atual do SIAFE (sem senhas) para achar problemas
  function diagnostico() {
    const linhas = ['RPV v' + VERSAO + ' · etapa: ' + (etapaTxt || '-'), '--- histórico ---'];
    E.log.slice(-25).forEach((l) => linhas.push(l.h + ' ' + l.txt));
    try {
      const d = D();
      linhas.push('--- página: ' + d.location.pathname + ' ---');
      d.querySelectorAll('label').forEach((lb) => {
        const t = lb.textContent.trim();
        if (t) linhas.push('rótulo "' + t.slice(0, 60) + '" -> ' + (lb.getAttribute('for') || '(sem for)'));
      });
      d.querySelectorAll('input,select,textarea,a[id],button[id]').forEach((el) => {
        if (el.type === 'hidden' || el.type === 'password' || !visivel(el)) return;
        const v = el.tagName === 'SELECT' ? (el.selectedOptions[0] || {}).text : el.value;
        linhas.push(el.tagName.toLowerCase() + (el.type ? '[' + el.type + ']' : '') + ' id=' + (el.id || '-') + (el.name ? ' name=' + el.name : '') + (el.disabled ? ' BLOQUEADO' : '') + (el.readOnly ? ' SOLEITURA' : '') + (v ? ' valor="' + String(v).slice(0, 40) + '"' : '') + (el.tagName === 'A' || el.tagName === 'BUTTON' ? ' texto="' + el.textContent.trim().slice(0, 30) + '"' : ''));
      });
      d.querySelectorAll('[role=dialog],.p_AFDialog').forEach((dl) => { if (visivel(dl)) linhas.push('JANELA ABERTA: ' + dl.innerText.slice(0, 200).replace(/\s+/g, ' ')); });
    } catch (e) {
      linhas.push('erro lendo a página: ' + e.message);
    }
    return linhas.join('\n');
  }

  function alertaPainel(t) {
    log(t);
  }

  function arrastavel() {
    let dx, dy, arrastando = false;
    painel.addEventListener('mousedown', (e) => {
      if (!e.target.closest('header') || e.target.closest('button') || painel.classList.contains('lado')) return;
      arrastando = true;
      const r = painel.getBoundingClientRect();
      dx = e.clientX - r.left; dy = e.clientY - r.top;
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!arrastando) return;
      painel.style.left = Math.max(0, e.clientX - dx) + 'px';
      painel.style.top = Math.max(0, e.clientY - dy) + 'px';
      painel.style.right = 'auto';
    });
    window.addEventListener('mouseup', () => (arrastando = false));
  }

  function iniciar() {
    if (!/\/Siafe\//.test(location.pathname)) {
      alert('Abra o SIAFE-Rio2 e faça o login antes de clicar no RPV.');
      return;
    }
    // Coloca o SIAFE num quadro que ocupa a aba toda; o robô fica por cima
    const url = location.href;
    document.title = 'RPV · SIAFE-Rio2';
    const fundo = document.createElement('div');
    fundo.id = 'roboPD-fundo';
    fundo.style.cssText = 'position:fixed;inset:0;z-index:2147483640;background:#f4f7fb;display:flex';
    QUADRO = document.createElement('iframe');
    QUADRO.style.cssText = 'border:0;flex:1;min-width:0;height:100%;display:block;background:#fff';
    QUADRO.addEventListener('load', () => protegerSaida(QUADRO.contentWindow));
    fundo.appendChild(QUADRO);
    document.body.appendChild(fundo);
    QUADRO.src = url;
    protegerSaida(window);
    window.addEventListener('beforeunload', (ev) => { if (E.rodando) { ev.preventDefault(); ev.returnValue = ''; } });
    // execução que ficou pela metade (aba fechada, F5...): espera o usuário
    if (E.rodando) {
      E.pausado = true;
      E.motivoPausa = 'Havia uma execução em andamento. Deixe o SIAFE numa tela qualquer e clique em Continuar para seguir de onde parou.';
      aba = 'execucao';
    }
    window.__roboPD = { mostrar: () => { fundo.style.display = 'flex'; desenhar(); } };
    montar();
    // painel fixo à esquerda, SIAFE à direita (igual às outras ferramentas)
    painel.classList.add('lado');
    fundo.insertBefore(painel, QUADRO);
  }
  iniciar();
})();
