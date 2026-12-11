/* RPV · Robô de PD Orçamentária no SIAFE-Rio2 (favorito/bookmarklet) v2.0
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
  const VERSAO = '2.2';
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
  const PADRAO = { linhas: [], idx: 0, rodando: false, pausado: false, etapa: '', conferirModo: 'primeira', jaConferiu: false, seguirComErro: false, modo: 'todas', lento: false, log: [], motivoPausa: '', erro: null };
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
      if (el && !ehCampo(el)) el = el.querySelector('input:not([type=hidden]),select,textarea');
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
    if (!ehCampo(el) || el.tagName === 'SELECT') throw new Error('o campo "' + (el.id || el.tagName) + '" não é editável nesta tela (a tela aberta não é a de PD nova)');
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
    // (ou a que você escolheu clicando na lista)
    return E.linhas.find((l) => l.status === 'rodando') || E.linhas.find((l) => l.n === E.proxima && l.status === 'pendente') || E.linhas.find((l) => l.status === 'pendente');
  }
  function formularioVazio() {
    let el = null;
    try { el = D().querySelector(SEL.dataProg); } catch (e) {}
    // na tela "Visualizar PD" o SIAFE mostra a data como texto com o mesmo id: não é formulário novo
    return visivel(el) && ehCampo(el) && !el.readOnly && !el.disabled && !el.value;
  }
  function ehCampo(el) {
    return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  }

  let etapaTxt = '';
  // Etapas da PD, na ordem da tela (aparecem no painel com ✓)
  const ETAPAS = ['Datas', 'OB de regularização', 'UG liquidante', 'Nota de liquidação', 'UG pagadora', 'Domicílio de origem', 'Domicílio de destino', 'Competência', 'Item', 'Processo', 'Conferência', 'Contabilizar'];
  let etapaIdx = -1;
  function etapa(t) {
    etapaTxt = t;
    const i = ETAPAS.findIndex((e) => t && t.startsWith(e));
    if (i >= 0) etapaIdx = i;
    if (!t) etapaIdx = -1;
    desenhar();
  }
  function precisaConferir() {
    return E.conferirModo === 'todas' || (E.conferirModo === 'primeira' && !E.jaConferiu);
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

    if (precisaConferir()) {
      etapa('Conferência');
      E.pausaTipo = 'conferir';
      await pausarParaUsuario('PD da linha ' + L.n + ' preenchida, valor R$ ' + (L.valorUsado || '?') + (L.avisoValor ? '. ATENÇÃO: ' + L.avisoValor : '') + '. Confira a PD ao lado e clique em Contabilizar e seguir.');
      E.pausaTipo = '';
      E.jaConferiu = true;
    }

    etapa('Contabilizar');
    await clicar(SEL.contabilizar);
    await esperar(1500);
    await clicar(SEL.confirmarContabilizar);
    L.contabilizado = true;
    salvar();
    // o SIAFE abre "Visualizar PD Orçamentária" com Status Contabilizado e o Número da PD
    etapa('Contabilizar: esperando o número da PD');
    await aguardarCondicao(() => !!numeroDaPD(), 30000);
    await aguardarSiafe();
    L.pd = numeroDaPD() || '';
    salvar();
    // e depois clica em "Sair" (lá embaixo) para voltar e emitir a próxima
    await sairDoDocumento();
  }
  function numeroDaPD() {
    try {
      const t = D().body.innerText || '';
      const m = /N[uú]mero\s*:?\s*(20\d{2}PD\d{4,6})/i.exec(t) || /\b(20\d{2}PD\d{4,6})\b/.exec(t);
      return m ? m[1] : '';
    } catch (e) { return ''; }
  }
  // O "Sair" da barra de botões de baixo (junto de Imprimir, Anular, Contabilizar).
  // Nunca o "Sair" do topo da página, que fecha o SIAFE.
  function botaoSairDoDocumento() {
    const vizinhos = /imprimir|anular|contabilizar|bloquear|salvar|cancelar/;
    const l = itensComTexto((t) => t === 'sair').filter((el) => {
      let p = el;
      for (let i = 0; i < 7 && p; i++) {
        p = p.parentElement;
        if (p && vizinhos.test(normTxt(p.textContent)) && normTxt(p.textContent).length < 400) return true;
      }
      return false;
    });
    return l.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0] || null;
  }
  async function sairDoDocumento() {
    const sair = botaoSairDoDocumento();
    if (!sair) return false;
    etapa('Saindo da PD (botão Sair)');
    const carga = esperarCarga(30000);
    await clicarElemento(sair);
    // se o SIAFE perguntar se quer sair sem salvar, confirma (só nessa pergunta)
    await esperar(800);
    for (const dl of D().querySelectorAll('[role=dialog],.p_AFDialog,[id*="popup" i]')) {
      if (!visivel(dl) || !/sair|perd|salv|descart/.test(normTxt(dl.innerText))) continue;
      const sim = Array.from(dl.querySelectorAll('a,button,[role=button]')).find((b) => /^(sim|ok|confirmar)$/.test(normTxt(b.textContent)) && visivel(b));
      if (sim) { await clicarElemento(sim); break; }
    }
    await Promise.race([carga, aguardarCondicao(() => naListaDePD() || !botaoSairDoDocumento(), 30000)]);
    await aguardarSiafe();
    return true;
  }

  // Abre uma PD Orçamentária nova: Execução > Execução Financeira > PD Orçamentária > + Inserir
  function telaDeLogin() {
    const senha = D().querySelector('input[type=password]');
    return !!(senha && visivel(senha));
  }
  const CAMINHO_MENU = ['Execução', 'Execução Financeira', 'PD Orçamentária'];
  const normTxt = (t) => semAcento(String(t || '').replace(/[\s ]+/g, ' '));
  // Elementos visíveis cujo texto (ou dica/título) é exatamente o procurado
  function itensComTexto(teste) {
    const achados = [];
    for (const el of D().querySelectorAll('a,button,[role=menuitem],[role=button],[role=tab],[role=treeitem],li,span,td,div,label,img,input[type=button],input[type=submit]')) {
      const t = normTxt(el.tagName === 'INPUT' ? el.value : el.textContent);
      const dica = normTxt(el.getAttribute('title') || el.getAttribute('alt') || '');
      if (!teste(t) && !(dica && teste(dica) && (!t || t.length < 3))) continue;
      if (!visivel(el)) continue;
      achados.push(el);
    }
    // fica só com o mais interno de cada grupo e sobe até o elemento clicável
    return achados
      .filter((el) => !achados.some((o) => o !== el && el.contains(o)))
      .map((el) => el.closest('a,button,[role=menuitem],[role=button],[role=tab],[role=treeitem],input') || el);
  }
  function itemDeMenu(texto) {
    const alvo = normTxt(texto);
    const l = itensComTexto((t) => t === alvo);
    return l.length ? l[0] : null;
  }
  // O "Inserir" da lista é pequeno e fica no canto direito: se houver mais de um, pega o mais à direita
  function botaoInserir() {
    const l = itensComTexto((t) => /^\+?\s?inserir$/.test(t));
    if (!l.length) {
      const velho = D().querySelector(SEL.botaoNovo);
      return visivel(velho) && /inserir/i.test(velho.textContent + (velho.title || '')) ? velho : null;
    }
    return l.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
  }
  function naListaDePD() {
    try { return normTxt(D().body.innerText).includes('pd orcamentaria') && !!botaoInserir(); } catch (e) { return false; }
  }
  // Segue o menu clicando pelo texto. Se uma parte já estiver aberta, pula direto para ela.
  async function seguirMenu() {
    let i = 0;
    while (i < CAMINHO_MENU.length) {
      let pos = -1, el = null;
      for (let j = CAMINHO_MENU.length - 1; j >= i; j--) { el = itemDeMenu(CAMINHO_MENU[j]); if (el) { pos = j; break; } }
      if (!el) {
        await aguardarCondicao(() => CAMINHO_MENU.slice(i).some((t) => itemDeMenu(t)), 8000);
        for (let j = CAMINHO_MENU.length - 1; j >= i; j--) { el = itemDeMenu(CAMINHO_MENU[j]); if (el) { pos = j; break; } }
        if (!el) return 'não achei "' + CAMINHO_MENU[i] + '" no menu do SIAFE';
      }
      etapa('Abrindo PD nova: ' + CAMINHO_MENU.slice(0, pos + 1).join(' › '));
      const ultima = pos === CAMINHO_MENU.length - 1;
      const carga = ultima ? esperarCarga(30000) : null;
      await clicarElemento(el);
      if (ultima) {
        await Promise.race([carga, aguardarCondicao(naListaDePD, 30000)]);
        await aguardarSiafe();
        return '';
      }
      i = pos + 1;
    }
    return '';
  }
  async function clicarInserir() {
    etapa('Abrindo PD nova: + Inserir');
    const ins = botaoInserir();
    if (!ins) return false;
    const carga = esperarCarga(60000);
    await clicarElemento(ins);
    await Promise.race([carga, aguardarCondicao(formularioVazio, 60000)]);
    return aguardarCondicao(formularioVazio, 30000);
  }
  async function abrirNovaPD() {
    let porMenu = '';
    for (let tentativa = 1; tentativa <= 4; tentativa++) {
      await aguardarSiafe();
      if (formularioVazio()) return true;
      if (telaDeLogin()) throw new Error('o SIAFE está na tela de login');
      try { W().onbeforeunload = null; } catch (e) {}
      // já na lista de PD Orçamentária: só falta o + Inserir
      if (naListaDePD() && (await clicarInserir())) return true;
      // numa PD aberta (emitida ou que deu erro): primeiro "Sair", lá embaixo
      if (botaoSairDoDocumento() && (await sairDoDocumento())) {
        if (naListaDePD() && (await clicarInserir())) return true;
      }
      if (tentativa <= 2) {
        // caminho do menu: Execução > Execução Financeira > PD Orçamentária
        porMenu = await seguirMenu();
        if (!porMenu) continue;
      }
      // plano B: abre a Execução Financeira pelo endereço e procura "PD Orçamentária"
      if (!/execucaoFinanceiraMain/.test(W().location.pathname)) {
        etapa('Abrindo PD nova: Execução Financeira');
        await irPara(URL_EXECUCAO);
        continue;
      }
      const busca = D().querySelector(SEL.buscaCadastro);
      const campo = visivel(busca) ? busca : D().querySelector('input[type="text"]');
      if (campo && visivel(campo)) {
        etapa('Abrindo PD nova: PD Orçamentária');
        if (!campo.id) campo.id = 'roboPD-busca';
        const carga = esperarCarga(30000);
        await digitar('[id="' + campo.id + '"]', 'PD Orçamentária', { enter: true, sair: false });
        await carga;
        await esperar(1000);
      }
    }
    throw new Error('não consegui chegar na tela "Inserir PD Orçamentária"' + (porMenu ? ' (' + porMenu + ')' : ''));
  }

  // Explica o erro em português: onde parou, o que aconteceu e o que fazer
  function mensagemDoSiafe() {
    try {
      const d = D();
      const sel = '[role=alert],[role=alertdialog],.AFNoteWindow,.af_messages,[id*="msgs" i],[class*="Message" i][class*="rror" i]';
      for (const el of d.querySelectorAll(sel)) {
        const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
        if (t && visivel(el) && t.length > 3) return t.slice(0, 300);
      }
    } catch (e) {}
    return '';
  }
  function explicar(onde, err, L) {
    const m = String((err && err.message) || err || '');
    let oque = m, fazer = 'Olhe a tela do SIAFE ao lado. Corrija o que for preciso e clique em Tentar de novo, ou pule esta PD.';
    let r;
    if (/não é editável nesta tela/.test(m)) {
      oque = 'A tela aberta no SIAFE não é a de PD nova (parece a tela "Visualizar PD" de uma PD já emitida).';
      fazer = 'Clique em Tentar de novo: o RPV clica em Sair e abre o + Inserir. Se repetir, clique em Sair lá embaixo no SIAFE e depois em Tentar de novo.';
    } else if ((r = /não encontrei na tela o campo "?([^"]+)"?/.exec(m))) {
      oque = 'O campo ' + r[1] + ' não apareceu na tela.';
      fazer = 'Veja se a tela "Inserir PD Orçamentária" está aberta e se o SIAFE terminou de carregar. Depois clique em Tentar de novo.';
    } else if ((r = /campo "([^"]+)" (está|ficou) bloqueado/.exec(m)) || (r = /lista "([^"]+)" está bloqueada/.exec(m))) {
      oque = 'O campo ' + r[1] + ' ficou bloqueado (cinza) e o robô não conseguiu preencher.';
      fazer = 'Isso acontece quando a Nota de Liquidação não carrega. Confira se a NL ' + L.c.nl + ' existe, é da UG ' + L.c.ugLiq + ' e ainda tem saldo.';
    } else if (/apagou a NL/.test(m)) {
      oque = 'O SIAFE não aceitou a Nota de Liquidação ' + L.c.nl + '.';
      fazer = 'Confira a NL na planilha (número e ano) e se ela já não foi usada em outra PD.';
    } else if ((r = /opção "([^"]+)" não existe/.exec(m))) {
      oque = 'A lista não tem a opção "' + r[1] + '".';
      fazer = 'Abra a lista na tela e veja quais opções aparecem. Se o nome mudou no SIAFE, avise para atualizar o RPV.';
    } else if (/saldo disponível/.test(m)) {
      oque = 'O item da PD está sem saldo disponível.';
      fazer = 'Confira se a NL ' + L.c.nl + ' já foi paga em outra PD ou se a competência está certa.';
    } else if (/não ficou igual ao saldo|não ficou com/.test(m)) {
      oque = m.charAt(0).toUpperCase() + m.slice(1) + '.';
      fazer = 'Confira o campo na tela. Clique em Tentar de novo para refazer esta PD.';
    } else if (/tela de login/.test(m)) {
      oque = 'O SIAFE saiu da sessão (está pedindo login).';
      fazer = 'Faça o login de novo no quadro ao lado e clique em Tentar de novo.';
    } else if (/Inserir PD Orçamentária/.test(m)) {
      const det = /\(([^)]+)\)/.exec(m);
      oque = 'Não consegui abrir a tela de PD nova' + (det ? ': ' + det[1] : '') + '.';
      fazer = 'No SIAFE ao lado, vá em Execução › Execução Financeira › PD Orçamentária e clique no Inserir (canto direito). Com a tela aberta, clique em Tentar de novo. Se repetir, mande o diagnóstico (aba Histórico).';
    }
    if (L && L.contabilizado) {
      fazer = 'ATENÇÃO: o Contabilizar já tinha sido confirmado. Confira no SIAFE se a PD saiu ANTES de emitir de novo.';
    }
    return { onde: onde || '-', oque, fazer, siafe: mensagemDoSiafe(), tecnico: m };
  }

  /* ================================================================
   * LAÇO PRINCIPAL
   * ================================================================ */
  let pausaResolver = null;
  let pularPendente = false;
  // Se estiver pausado, espera o usuário clicar em Continuar ou Pular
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
    aba = 'emitir';
    salvar();
    await pontoDePausa();
  }
  // Depois de um erro: espera Tentar de novo / Pular / Parar
  let escolhaResolver = null;
  function esperarEscolha() {
    aba = 'emitir';
    salvar();
    return new Promise((r) => (escolhaResolver = r));
  }
  function escolher_(op) {
    const r = escolhaResolver;
    escolhaResolver = null;
    if (r) r(op);
  }

  let executando = false;
  let navegando = false;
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
          log('Terminou. ' + resumo(), 'ok');
          break;
        }
        if (L.status === 'rodando' && L.contabilizado) {
          L.status = 'verificar';
          L.msg = 'a tela recarregou depois do Contabilizar: confira no SIAFE se a PD saiu';
          log('Linha ' + L.n + ': ' + L.msg, 'aviso');
          salvar();
          continue;
        }
        // abre a PD nova (+ Inserir); se não der, explica e espera
        try {
          navegando = true;
          await abrirNovaPD();
        } catch (err) {
          navegando = false;
          if (cancelar || !E.rodando) break;
          if (err && err.pular) { L.status = 'pulada'; L.msg = 'pulada por você'; salvar(); continue; }
          E.erro = Object.assign(explicar(etapaTxt || 'Abrindo PD nova', err, L), { n: L.n });
          log('Não consegui abrir a PD nova: ' + E.erro.oque, 'erro');
          const op = await esperarEscolha();
          E.erro = null;
          if (op === 'parar') { E.rodando = false; break; }
          if (op === 'pular') { L.status = 'pulada'; L.msg = 'pulada por você'; }
          salvar();
          continue;
        } finally {
          navegando = false;
        }
        E.etapa = '';
        L.status = 'rodando';
        L.tentativas++;
        L.contabilizado = false;
        log('Linha ' + L.n + ': preenchendo (NL ' + L.c.nl + ', competência ' + L.c.competencia + ')');
        try {
          await preencher(L);
          L.status = 'ok';
          L.msg = L.pd ? 'PD ' + L.pd : 'contabilizada';
          log('Linha ' + L.n + ': PD emitida ' + (L.pd ? '(' + L.pd + ')' : ''), 'ok');
          if (E.modo === 'uma') E.rodando = false;
        } catch (err) {
          if (cancelar || !E.rodando) {
            if (L.status === 'rodando') L.status = L.contabilizado ? 'verificar' : 'pendente';
            salvar();
            break;
          }
          if (err && err.pular) {
            L.status = 'pulada';
            L.msg = 'pulada por você';
            log('Linha ' + L.n + ': pulada', 'aviso');
          } else {
            const info = explicar(etapaTxt, err, L);
            L.status = L.contabilizado ? 'verificar' : 'erro';
            L.msg = 'Parou em "' + info.onde + '": ' + info.oque;
            L.erroInfo = info;
            log('Linha ' + L.n + ': ' + L.msg + (info.siafe ? ' | SIAFE: ' + info.siafe : ''), 'erro');
            if (!E.seguirComErro || L.contabilizado) {
              E.erro = Object.assign({ n: L.n }, info);
              const op = await esperarEscolha();
              E.erro = null;
              if (op === 'tentar' && !L.contabilizado) { L.status = 'pendente'; L.msg = ''; log('Linha ' + L.n + ': tentando de novo'); }
              if (op === 'pular' && !L.contabilizado) { L.status = 'pulada'; log('Linha ' + L.n + ': pulada, indo para a próxima', 'aviso'); }
              if (op === 'parar') { E.rodando = false; }
            }
          }
        }
        if (E.proxima === L.n && L.status !== 'pendente') E.proxima = 0;
        etapa('');
        salvar();
        if (!E.rodando) break;
        // segue direto para a próxima PD (o começo do laço abre o + Inserir)
      }
    } catch (err) {
      log('Erro inesperado: ' + err.message, 'erro');
      E.rodando = false;
    } finally {
      executando = false;
      etapa('');
      salvar();
    }
  }
  function resumo() {
    const c = { ok: 0, erro: 0, verificar: 0, pulada: 0, pendente: 0, invalida: 0 };
    E.linhas.forEach((l) => (c[l.status] = (c[l.status] || 0) + 1));
    return c.ok + ' emitidas, ' + c.erro + ' com erro, ' + c.verificar + ' para conferir, ' + c.pulada + ' puladas';
  }
  function contar() {
    const c = { ok: 0, erro: 0, verificar: 0, pulada: 0, pendente: 0, invalida: 0, rodando: 0 };
    E.linhas.forEach((l) => (c[l.status] = (c[l.status] || 0) + 1));
    return c;
  }
  // Abre a tela "+ Inserir" sem começar a preencher (ao clicar no RPV ou no botão)
  async function prepararInserir() {
    if (executando || navegando) return;
    navegando = true;
    E.avisoTela = '';
    desenhar();
    try {
      await abrirNovaPD();
      E.avisoTela = 'ok';
    } catch (err) {
      E.avisoTela = explicar('Abrindo PD nova', err, { c: {} }).oque;
    } finally {
      navegando = false;
      E.etapa = '';
      etapa('');
      salvar();
    }
  }
  function comecar(modo) {
    if (executando || navegando) return;
    E.rodando = true; E.pausado = false; E.etapa = ''; E.modo = modo; E.erro = null;
    if (modo === 'todas') E.jaConferiu = false;
    const n = E.linhas.filter((l) => l.status === 'pendente').length;
    log(modo === 'uma' ? 'Preenchendo a próxima PD.' : 'Emitindo ' + n + ' PDs.');
    aba = 'emitir';
    salvar();
    executar();
  }

  /* ================================================================
   * PAINEL
   * ================================================================ */
  let painel, aba = 'emitir', minimizado = false;
  try { minimizado = localStorage.getItem(CHAVE + '.min') === '1'; } catch (e) {}
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROTULO = { pendente: 'Na fila', rodando: 'Preenchendo', ok: 'Emitida', erro: 'Erro', verificar: 'Conferir', pulada: 'Pulada', invalida: 'Inválida' };
  const MODELO_URL = 'https://mmatheusandre98.github.io/RPV/modelo-planilha-RPV.xlsx';

  const CSS = `
  #roboPD{--az:#0b5cad;--aze:#08427d;--azc:#e8f1fb;--tx:#1d2733;--ci:#5f6b7a;--bo:#d9e3ef;--ok:#107c10;--okc:#e3f4e3;--er:#a4262c;--erc:#fde7e9;--an:#8a6d00;--anc:#fff6e0;
    position:fixed;top:12px;right:12px;width:min(440px,calc(100vw - 24px));max-height:calc(100vh - 24px);display:flex;flex-direction:column;z-index:2147483647;
    background:#f4f7fb;color:var(--tx);font:13px/1.45 "Segoe UI",system-ui,Arial,sans-serif;border:1px solid var(--bo);border-radius:10px;box-shadow:0 12px 32px rgba(16,19,26,.22);overflow:hidden}
  #roboPD *{box-sizing:border-box}
  #roboPD header{display:flex;align-items:center;gap:8px;padding:12px 14px;background:linear-gradient(135deg,var(--aze),var(--az));color:#fff;cursor:move;user-select:none}
  #roboPD header .tit{flex:1;line-height:1.15}#roboPD header .tit b{font-size:17px;letter-spacing:.3px}#roboPD header .tit small{display:block;font-size:11px;opacity:.85}
  #roboPD header .chip{font-size:11px;font-weight:700;padding:3px 9px;border-radius:12px;background:rgba(255,255,255,.18)}
  #roboPD header .chip.rodando{background:#ffd75e;color:#3d2e00}#roboPD header .chip.erro{background:#ffb3b8;color:#5c0a10}#roboPD header .chip.pausado{background:#fff;color:var(--aze)}
  #roboPD header button{background:transparent;border:1px solid rgba(255,255,255,.45);color:#fff;border-radius:6px;padding:2px 8px;cursor:pointer;font:inherit}
  #roboPD nav{display:flex;background:#fff;border-bottom:1px solid var(--bo)}
  #roboPD nav button{flex:1;border:0;background:none;padding:10px 6px;cursor:pointer;font:inherit;font-weight:600;color:var(--ci);border-bottom:3px solid transparent}
  #roboPD nav button.on{color:var(--az);border-color:var(--az)}
  #roboPD .corpo{padding:12px;overflow:auto;flex:1}
  #roboPD .card{background:#fff;border:1px solid var(--bo);border-radius:10px;padding:12px;margin-bottom:10px}
  #roboPD .card h4{margin:0 0 6px;font-size:14px}
  #roboPD .card.erro{border-color:#f1aeb5;background:var(--erc)}#roboPD .card.erro h4{color:var(--er)}
  #roboPD .card.pausa{border-color:#f0dca0;background:var(--anc)}#roboPD .card.ok{border-color:#a7dca7;background:var(--okc)}
  #roboPD .card dl{margin:6px 0;display:grid;grid-template-columns:auto 1fr;gap:3px 10px}#roboPD .card dt{color:var(--ci)}#roboPD .card dd{margin:0;font-weight:600}
  #roboPD textarea{width:100%;height:110px;font:12px/1.4 Consolas,monospace;border:1px solid var(--bo);border-radius:6px;padding:8px;resize:vertical}
  #roboPD .bt{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--az);background:var(--az);color:#fff;border-radius:8px;padding:8px 12px;cursor:pointer;font:inherit;font-weight:600;text-decoration:none;box-shadow:0 2px 0 var(--aze)}
  #roboPD .bt.grande{width:100%;padding:11px 12px;font-size:14px}
  #roboPD .bt.sec{background:#fff;color:var(--az);box-shadow:none}
  #roboPD .bt.perigo{background:#fff;color:var(--er);border-color:var(--er);box-shadow:none}
  #roboPD .bt.verde{background:var(--ok);border-color:var(--ok);box-shadow:0 2px 0 #0a520a}
  #roboPD .bt:disabled{opacity:.45;cursor:default}
  #roboPD .linha{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
  #roboPD .grade{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0}
  #roboPD table{width:100%;border-collapse:collapse;font-size:12px;background:#fff}
  #roboPD th,#roboPD td{text-align:left;padding:5px 6px;border-bottom:1px solid #eef1f5;vertical-align:top}
  #roboPD tr.atual td{background:var(--anc)}
  #roboPD tr.esc{cursor:pointer}#roboPD tr.esc:hover td{background:var(--azc)}#roboPD tr.esc.atual td{background:#dcebfb;font-weight:600}
  #roboPD td.num{text-align:right;white-space:nowrap}
  #roboPD .st{display:inline-block;padding:1px 7px;border-radius:10px;font-size:11px;font-weight:600;white-space:nowrap;background:#eef1f5;color:#3a4352}
  #roboPD .st.ok{background:var(--okc);color:var(--ok)}#roboPD .st.erro,#roboPD .st.invalida{background:var(--erc);color:var(--er)}
  #roboPD .st.verificar{background:var(--anc);color:var(--an)}#roboPD .st.rodando{background:var(--azc);color:var(--az)}
  #roboPD .msg{font-size:11px;color:var(--er)}#roboPD .av{font-size:11px;color:var(--an)}
  #roboPD .barra{height:10px;background:#e3e9f0;border-radius:5px;overflow:hidden;display:flex}#roboPD .barra i{display:block;height:100%}
  #roboPD .passos{list-style:none;margin:6px 0 0;padding:0;columns:2;font-size:12px}
  #roboPD .passos li{padding:2px 0;color:var(--ci)}#roboPD .passos li.feito{color:var(--ok)}#roboPD .passos li.agora{color:var(--az);font-weight:700}
  #roboPD .log div{padding:4px 0;border-bottom:1px solid #e9edf2;font-size:12px}#roboPD .log .erro{color:var(--er)}#roboPD .log .ok{color:var(--ok)}#roboPD .log .aviso{color:var(--an)}
  #roboPD label.op{display:flex;gap:6px;align-items:center;cursor:pointer;margin:4px 0}
  #roboPD details{margin-top:6px}#roboPD summary{cursor:pointer;font-weight:600;color:var(--az)}
  #roboPD .dica{color:var(--ci);font-size:12px}
  #roboPD.min .corpo,#roboPD.min nav{display:none}
  #roboPD.lado{position:relative;top:auto;right:auto;width:410px;flex:none;height:100%;max-height:none;border:0;border-right:1px solid var(--bo);border-radius:0;box-shadow:none}
  #roboPD.lado header{cursor:default}#roboPD.lado.min{width:190px}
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

  function estadoAtual() {
    if (E.erro) return ['erro', 'Erro'];
    if (E.rodando && E.pausado) return ['pausado', E.pausaTipo === 'conferir' ? 'Conferir' : 'Pausado'];
    if (E.rodando || navegando) return ['rodando', navegando && !E.rodando ? 'Abrindo' : 'Emitindo'];
    return ['', 'Pronto'];
  }

  function desenhar() {
    if (!painel) return;
    // não redesenha enquanto a pessoa digita na planilha
    const ativo = document.activeElement;
    if (ativo && ativo.dataset && ativo.dataset.id === 'txt' && painel.contains(ativo) && aba === 'planilha' && desenhar.pular) return;
    painel.classList.toggle('min', minimizado);
    const [cls, txtEstado] = estadoAtual();
    let corpo = '';
    if (aba === 'emitir') corpo = abaEmitir();
    else if (aba === 'planilha') corpo = abaPlanilha();
    else corpo = abaHistorico();
    painel.innerHTML = `
      <header><div class="tit"><b>RPV</b><small>PD Orçamentária · v${VERSAO}</small></div><span class="chip ${cls}">${txtEstado}</span>
        <button data-a="min" title="${minimizado ? 'Abrir o painel' : 'Diminuir o painel'}">${minimizado ? 'Abrir' : '–'}</button><button data-a="fechar" title="Fechar o RPV e voltar ao SIAFE normal">✖</button></header>
      <nav>${[['emitir', 'Emitir'], ['planilha', 'Planilha'], ['historico', 'Histórico']].map(([k, n]) => `<button data-aba="${k}" class="${aba === k ? 'on' : ''}">${n}</button>`).join('')}</nav>
      <div class="corpo">${corpo}</div>`;
  }

  function barra(c, total) {
    const p = (n) => (total ? (n / total) * 100 : 0) + '%';
    return `<div class="barra"><i style="width:${p(c.ok)};background:var(--ok)"></i><i style="width:${p(c.verificar)};background:#e0b100"></i><i style="width:${p(c.erro)};background:var(--er)"></i><i style="width:${p(c.pulada)};background:#9aa6b4"></i></div>`;
  }

  function abaEmitir() {
    if (!E.linhas.length) {
      return `<div class="card"><h4>1. Abra a planilha das PDs</h4>
        <p class="dica">Arquivo .xlsx ou .csv, no formato da planilha modelo do RPV.</p>
        <label class="bt grande">📂 Abrir planilha do Excel<input type="file" data-id="arquivo" accept=".xlsx,.csv,.txt" style="display:none"></label>
        <div class="linha"><a class="bt sec" href="${MODELO_URL}" target="_blank" rel="noopener">⬇ Planilha modelo</a><button class="bt sec" data-aba="planilha">Colar linhas</button></div></div>
        ${cardTela()}`;
    }
    const c = contar();
    const validas = E.linhas.filter((l) => l.status !== 'invalida');
    const L = (E.erro && E.linhas.find((l) => l.n === E.erro.n)) || linhaAtual();
    const feitas = c.ok + c.erro + c.verificar + c.pulada;
    let h = `<div class="card"><div class="linha" style="justify-content:space-between;margin-top:0"><b>${feitas} de ${validas.length} PDs</b><span class="dica">${c.ok} emitidas · ${c.erro} erro · ${c.pulada} puladas${c.verificar ? ' · ' + c.verificar + ' conferir' : ''}</span></div>${barra(c, validas.length)}
      ${E.nomeArquivo ? `<p class="dica" style="margin:6px 0 0">Planilha: ${esc(E.nomeArquivo)}</p>` : ''}</div>`;
    if (E.erro) {
      const er = E.erro;
      h += `<div class="card erro"><h4>Parou na linha ${esc(er.n)} · ${esc(er.onde)}</h4>
        <dl><dt>O que houve</dt><dd>${esc(er.oque)}</dd><dt>O que fazer</dt><dd style="font-weight:400">${esc(er.fazer)}</dd>${er.siafe ? `<dt>SIAFE disse</dt><dd style="font-weight:400">${esc(er.siafe)}</dd>` : ''}</dl>
        <div class="grade"><button class="bt" data-a="err-tentar" ${L && L.contabilizado ? 'disabled' : ''}>↻ Tentar de novo</button><button class="bt sec" data-a="err-pular">⏭ Pular e ir para a próxima</button></div>
        <button class="bt perigo" data-a="err-parar">■ Parar</button>
        <details><summary>Detalhe técnico</summary><p class="dica">${esc(er.tecnico)}</p></details></div>`;
    } else if (E.rodando && E.pausado) {
      const conferir = E.pausaTipo === 'conferir';
      h += `<div class="card pausa"><h4>${conferir ? 'Confira a PD antes de contabilizar' : 'Pausado'}</h4><p style="margin:0 0 6px">${esc(E.motivoPausa)}</p>
        <div class="grade"><button class="bt ${conferir ? 'verde' : ''}" data-a="continuar">${conferir ? '✔ Contabilizar e seguir' : '▶ Continuar'}</button><button class="bt sec" data-a="pular">⏭ Pular esta PD</button></div></div>`;
    }
    if (E.rodando && L) {
      h += `<div class="card"><h4>PD da linha ${L.n}${L.tentativas > 1 ? ' (tentativa ' + L.tentativas + ')' : ''}</h4>
        <dl><dt>NL</dt><dd>${esc(L.c.nl)}</dd><dt>UG</dt><dd>${esc(L.c.ugLiq)} → ${esc(L.c.ugPag)}</dd><dt>Competência</dt><dd>${esc(L.c.competencia)}</dd>${L.valorUsado ? `<dt>Valor</dt><dd>R$ ${esc(L.valorUsado)}</dd>` : ''}${L.c.regularizacao ? '<dt>Regularização</dt><dd>Sim</dd>' : ''}</dl>
        <ul class="passos">${ETAPAS.filter((e) => e !== 'OB de regularização' || L.c.regularizacao).map((e) => { const i = ETAPAS.indexOf(e); return `<li class="${i < etapaIdx ? 'feito' : i === etapaIdx ? 'agora' : ''}">${i < etapaIdx ? '✓' : i === etapaIdx ? '●' : '○'} ${esc(e)}</li>`; }).join('')}</ul>
        ${etapaTxt ? `<p class="dica" style="margin:6px 0 0">Agora: ${esc(etapaTxt)}…</p>` : ''}
        ${E.erro ? '' : E.pausado ? '<button class="bt perigo" data-a="parar">■ Parar</button>' : `<div class="grade"><button class="bt sec" data-a="pausar">⏸ Pausar</button><button class="bt sec" data-a="pular" ${L.contabilizado ? 'disabled' : ''}>⏭ Pular esta PD</button></div><button class="bt perigo" data-a="parar">■ Parar</button>`}</div>`;
    }
    if (!E.rodando) {
      const prox = L;
      h += cardTela();
      h += `<div class="card"><h4>${prox ? 'Próxima: linha ' + prox.n + ' · NL ' + esc(prox.c.nl) : 'Nenhuma PD na fila'}</h4>
        ${prox ? `<p class="dica" style="margin:0 0 8px">NL ${esc(prox.c.nl)} · ${esc(prox.c.competencia)}${prox.c.valor ? ' · R$ ' + esc(prox.c.valor) : ''}${prox.c.regularizacao ? ' · regularização' : ''}. Para emitir outra, clique nela na lista abaixo.</p>` : ''}
        <button class="bt grande verde" data-a="uma" ${prox && !navegando ? '' : 'disabled'}>▶ Preencher esta PD</button>
        <div class="grade"><button class="bt" data-a="todas" ${prox && !navegando ? '' : 'disabled'}>▶▶ Emitir todas (${c.pendente})</button><button class="bt sec" data-a="abrirpd" ${navegando ? 'disabled' : ''}>＋ Abrir PD nova</button></div>
        ${c.erro || c.pulada ? `<button class="bt sec" data-a="refazer">↻ Refazer as ${c.erro + c.pulada} com erro/puladas</button>` : ''}
        <details><summary>Opções</summary>
          <p class="dica" style="margin:6px 0 2px">Antes de contabilizar:</p>
          ${[['primeira', 'Parar para eu conferir só a primeira PD'], ['todas', 'Parar para eu conferir todas'], ['nenhuma', 'Não parar (contabiliza direto)']].map(([v, t]) => `<label class="op"><input type="radio" name="rpvconf" data-id="conferirModo" value="${v}" ${E.conferirModo === v ? 'checked' : ''}> ${t}</label>`).join('')}
          <label class="op"><input type="checkbox" data-id="seguirComErro" ${E.seguirComErro ? 'checked' : ''}> Se der erro, pular sozinho para a próxima</label>
          <label class="op"><input type="checkbox" data-id="lento" ${E.lento ? 'checked' : ''}> Modo lento (SIAFE instável)</label>
        </details></div>`;
    }
    h += tabela(true);
    return h;
  }

  function cardTela() {
    if (navegando) return `<div class="card"><b>Abrindo PD Orçamentária > + Inserir…</b><p class="dica" style="margin:4px 0 0">${esc(etapaTxt)}</p></div>`;
    if (E.avisoTela && E.avisoTela !== 'ok') return `<div class="card erro"><h4>Não abri a tela de PD nova</h4><p style="margin:0 0 6px">${esc(E.avisoTela)}</p><button class="bt" data-a="abrirpd">↻ Tentar abrir de novo</button></div>`;
    return '';
  }

  function abaPlanilha() {
    const validas = E.linhas.filter((l) => l.status !== 'invalida');
    return `<div class="card"><h4>Planilha das PDs</h4>
        <div class="linha" style="margin-top:0"><label class="bt">📂 Abrir arquivo do Excel<input type="file" data-id="arquivo" accept=".xlsx,.csv,.txt" style="display:none" ${E.rodando ? 'disabled' : ''}></label><a class="bt sec" href="${MODELO_URL}" target="_blank" rel="noopener">⬇ Modelo</a></div>
        ${E.nomeArquivo ? `<p class="dica">Aberta: ${esc(E.nomeArquivo)}</p>` : ''}
        <p class="dica">Ou copie as linhas no Excel (colunas A a L) e cole aqui:</p>
        <textarea data-id="txt" placeholder="15/12/2026	15/12/2026	123422	2026NL01234	123422	...">${esc(E.texto || '')}</textarea>
        <div class="linha"><button class="bt sec" data-a="validar" ${E.rodando ? 'disabled' : ''}>Conferir o que colei</button>
        <span class="dica">${E.linhas.length ? esc(validas.length + ' de ' + E.linhas.length + ' linhas prontas') : ''}</span></div></div>
        ${tabela(false)}`;
  }

  function abaHistorico() {
    return `<div class="linha"><button class="bt sec" data-a="copiar">📋 Copiar resultado (Excel)</button><button class="bt sec" data-a="diag">🩺 Copiar diagnóstico</button><button class="bt sec" data-a="limparlog">Limpar</button></div>
      <div class="card log">${E.log.slice().reverse().map((l) => `<div class="${l.tipo}">${esc(l.h)} · ${esc(l.txt)}</div>`).join('') || '<p class="dica">Nada ainda.</p>'}</div>`;
  }

  function tabela(curta) {
    if (!E.linhas.length) return '';
    const atual = (linhaAtual() || {}).n;
    return `<table><thead><tr><th>Linha</th><th>NL</th><th>Comp.</th><th class="num">Valor</th><th>Situação</th></tr></thead><tbody>
      ${E.linhas.map((l) => { const pode = curta && !E.rodando && /pendente|erro|pulada/.test(l.status); return `<tr ${pode ? 'data-n="' + l.n + '" title="Clique para emitir esta PD agora"' : ''} class="${pode ? 'esc' : ''} ${l.n === atual && (E.rodando || curta) && l.status !== 'ok' ? 'atual' : ''}"><td>${pode ? (l.n === atual ? '◉ ' : '○ ') : ''}${l.n}</td><td>${esc(l.c.nl)}${l.c.regularizacao ? ' <span class="dica">(reg.)</span>' : ''}</td><td>${esc(l.c.competencia)}</td><td class="num">${esc(l.valorUsado || l.c.valor)}</td>
        <td><span class="st ${l.status}">${ROTULO[l.status] || l.status}</span>${l.pd ? ' ' + esc(l.pd) : ''}
        ${l.msg && l.status !== 'ok' ? `<div class="msg">${esc(l.msg)}</div>` : ''}${!curta && l.avisos.length ? `<div class="av">${esc(l.avisos.join('; '))}</div>` : ''}</td></tr>`; }).join('')}
      </tbody></table>`;
  }

  function aoMudar(ev) {
    const id = ev.target.dataset.id;
    if (id === 'arquivo' && ev.target.files[0]) {
      const arq = ev.target.files[0];
      lerArquivo(arq).then((txt) => {
        E.texto = txt;
        E.nomeArquivo = arq.name;
        E.proxima = 0;
        E.linhas = lerPlanilha(txt);
        const ok = E.linhas.filter((l) => l.status !== 'invalida').length;
        log('Planilha "' + arq.name + '" aberta: ' + ok + ' de ' + E.linhas.length + ' linhas prontas.');
        aba = E.linhas.some((l) => l.status === 'invalida' || l.avisos.length) ? 'planilha' : 'emitir';
        desenhar();
      }).catch((e) => log('Não consegui ler "' + arq.name + '": ' + e.message, 'erro'));
      return;
    }
    if (id === 'conferirModo') { E.conferirModo = ev.target.value; E.jaConferiu = false; return salvar(); }
    if (id === 'seguirComErro' || id === 'lento') { E[id] = ev.target.checked; salvar(); }
  }
  function soltarPausa(pular) {
    E.pausado = false;
    E.motivoPausa = '';
    const r = pausaResolver;
    pausaResolver = null;
    pularPendente = !!pular;
    salvar();
    if (r) r();
  }

  function aoClicar(ev) {
    const tr = ev.target.closest('tr[data-n]');
    if (tr && !E.rodando) {
      const L = E.linhas.find((l) => l.n === +tr.dataset.n);
      if (!L) return;
      if (L.status === 'erro' || L.status === 'pulada') { L.status = 'pendente'; L.msg = ''; L.contabilizado = false; L.tentativas = 0; }
      E.proxima = L.n;
      log('Próxima PD escolhida: linha ' + L.n + ' (NL ' + L.c.nl + ').');
      return salvar();
    }
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.aba) { aba = b.dataset.aba; return desenhar(); }
    const a = b.dataset.a;
    if (a === 'min') { minimizado = !minimizado; try { localStorage.setItem(CHAVE + '.min', minimizado ? '1' : ''); } catch (e) {} return desenhar(); }
    if (a === 'fechar') {
      if (E.rodando && !E.pausado && !E.erro) return log('Pause ou pare o RPV antes de fechar.', 'aviso');
      location.href = QUADRO.contentWindow.location.href;
      return;
    }
    if (a === 'validar') {
      E.texto = painel.querySelector('[data-id="txt"]').value;
      E.nomeArquivo = '';
      E.proxima = 0;
        E.linhas = lerPlanilha(E.texto);
      salvar();
      if (!E.linhas.length) log('Nenhuma linha encontrada.', 'aviso');
      return;
    }
    if (a === 'uma' || a === 'todas') return comecar(a);
    if (a === 'abrirpd') return prepararInserir();
    if (a === 'pausar') {
      E.pausado = true;
      E.pausaTipo = '';
      E.motivoPausa = 'Pausado por você. Clique em Continuar para seguir de onde parou.';
      return salvar();
    }
    if (a === 'continuar') return soltarPausa(false);
    if (a === 'pular') {
      const L = linhaAtual();
      if (L && L.contabilizado) return log('Esta PD já foi contabilizada: não dá para pular.', 'aviso');
      if (E.pausado) return soltarPausa(true);
      pularPendente = true; // o robô pula no próximo passo
      log('Pulando a linha ' + (L ? L.n : '') + '…', 'aviso');
      return;
    }
    if (a === 'err-tentar') return escolher_('tentar');
    if (a === 'err-pular') return escolher_('pular');
    if (a === 'err-parar') return escolher_('parar');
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
      E.linhas.forEach((l) => { if (l.status === 'erro' || l.status === 'pulada') { l.status = 'pendente'; l.msg = ''; l.contabilizado = false; l.tentativas = 0; } });
      salvar();
      return;
    }
    if (a === 'copiar') {
      const cab = ['Linha', 'Data programação', 'NL', 'UG', 'Competência', 'Valor', 'Situação', 'PD', 'Observação'].join('\t');
      const txt = [cab].concat(E.linhas.map((l) => [l.n, l.c.dataProg, l.c.nl, l.c.ugLiq, l.c.competencia, l.valorUsado || l.c.valor, ROTULO[l.status] || l.status, l.pd, l.msg].join('\t'))).join('\n');
      navigator.clipboard.writeText(txt).then(() => log('Resultado copiado. Cole no Excel.'), () => log('Não consegui copiar.', 'erro'));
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
    // execução que ficou pela metade (aba fechada, F5...): volta para a fila, sem perder nada
    if (E.rodando) {
      E.rodando = false;
      E.pausado = false;
      E.erro = null;
      E.linhas.forEach((l) => { if (l.status === 'rodando') l.status = l.contabilizado ? 'verificar' : 'pendente'; });
      log('O RPV foi fechado no meio da emissão. As PDs que faltavam continuam na fila.', 'aviso');
    }
    E.pausado = false;
    E.erro = null;
    E.avisoTela = '';
    aba = 'emitir';
    // assim que o SIAFE carregar no quadro, vai direto para PD Orçamentária > + Inserir
    let primeira = true;
    QUADRO.addEventListener('load', () => {
      if (!primeira) return;
      primeira = false;
      setTimeout(() => prepararInserir(), 500);
    });
    window.__roboPD = { mostrar: () => { fundo.style.display = 'flex'; desenhar(); } };
    montar();
    // painel fixo à esquerda, SIAFE à direita (igual às outras ferramentas)
    painel.classList.add('lado');
    fundo.insertBefore(painel, QUADRO);
  }
  iniciar();
})();
