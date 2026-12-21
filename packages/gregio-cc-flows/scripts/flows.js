#!/usr/bin/env node
// Leitor e conferência de fluxos. O formato está em references/formato.md.
// Sem dependência e sem caminho fixo: quem chama diz o arquivo ou a raiz.
//
//   node flows.js ler <arquivo>      imprime o fluxo em JSON
//   node flows.js conferir [raiz]    confere todos os fluxos do marketplace
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CAMPOS = {
  fluxo: ['nome', 'rotulo', 'para_que', 'entradas', 'passos', 'entrega'],
  entrada: ['nome', 'descricao', 'obrigatoria', 'padrao'],
  passo: ['id', 'rotulo', 'agentes', 'skill', 'parada', 'depende_de', 'pula_se', 'repete', 'fica_aberto'],
  repete: ['volta_para', 'enquanto', 'maximo'],
};
const TIPOS = ['agentes', 'skill', 'parada'];
const NOME = /^[a-z0-9][a-z0-9_-]*$/;
const REFERENCIA = /^([\w-]+):([\w-]+)$/;

export class FluxoInvalido extends Error {
  constructor(arquivo, problemas) {
    super(problemas.map((p) => `${arquivo}: ${p}`).join('\n'));
    this.name = 'FluxoInvalido';
    this.arquivo = arquivo;
    this.problemas = problemas;
  }
}

/** Lê um fluxo. Lança FluxoInvalido, com todos os motivos, se a definição tiver erro. */
export function ler(arquivo) {
  const texto = readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const partes = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/.exec(texto);
  if (!partes) throw new FluxoInvalido(arquivo, ['falta o cabeçalho entre linhas "---"']);

  let cabecalho;
  try {
    cabecalho = lerYaml(partes[1]);
  } catch (erro) {
    throw new FluxoInvalido(arquivo, [erro.message]);
  }
  const secoes = lerSecoes(partes[2] ?? '');
  const problemas = validar(cabecalho, secoes, basename(arquivo, '.md'));
  if (problemas.length) throw new FluxoInvalido(arquivo, problemas);

  return {
    ...cabecalho,
    entradas: cabecalho.entradas.map((e) => ({ padrao: null, ...e })),
    passos: cabecalho.passos.map((p) => ({
      id: p.id,
      rotulo: p.rotulo,
      tipo: TIPOS.find((t) => t in p),
      agentes: p.agentes ?? [],
      skill: p.skill ?? null,
      parada: p.parada ?? null,
      depende_de: p.depende_de ?? [],
      pula_se: p.pula_se ?? null,
      repete: p.repete ?? null,
      fica_aberto: p.fica_aberto ?? false,
      texto: secoes.get(p.id),
    })),
  };
}

/** Confere todos os packages/<pacote>/flows/*.md. Devolve { fluxos, problemas: [{ arquivo, motivo }] }. */
export function conferir(raiz) {
  const pacotes = lerPacotes(raiz);
  const fluxos = [];
  const problemas = [];
  const base = join(raiz, 'packages');
  const pastas = existsSync(base) ? readdirSync(base).sort() : [];

  for (const pasta of pastas) {
    const flows = join(base, pasta, 'flows');
    if (!existsSync(flows)) continue;
    for (const nome of readdirSync(flows).filter((f) => f.endsWith('.md')).sort()) {
      const caminho = join(flows, nome);
      const arquivo = relative(raiz, caminho);
      const falhar = (motivo) => problemas.push({ arquivo, motivo });
      fluxos.push(arquivo);

      if (![...pacotes.values()].includes(resolve(base, pasta))) {
        falhar(`o pacote "${pasta}" não está no marketplace.json`);
      }
      try {
        for (const passo of ler(caminho).passos) {
          for (const ref of passo.agentes.filter((a) => !a.startsWith('$'))) {
            const motivo = procurar(pacotes, 'agente', ref);
            if (motivo) falhar(`passo "${passo.id}": ${motivo}`);
          }
          if (passo.skill) {
            const motivo = procurar(pacotes, 'skill', passo.skill);
            if (motivo) falhar(`passo "${passo.id}": ${motivo}`);
          }
        }
      } catch (erro) {
        if (!(erro instanceof FluxoInvalido)) throw erro;
        erro.problemas.forEach(falhar);
      }
    }
  }
  return { fluxos, problemas };
}

// ---------- referências ----------

function lerPacotes(raiz) {
  const arquivo = join(raiz, '.claude-plugin', 'marketplace.json');
  if (!existsSync(arquivo)) throw new Error(`${arquivo}: não existe. A raiz é a pasta do marketplace.`);
  const { plugins } = JSON.parse(readFileSync(arquivo, 'utf8'));
  // `source` pode ser um objeto (repositório remoto): sem pasta local, não dá para conferir.
  return new Map(plugins.map((p) => [p.name, typeof p.source === 'string' ? resolve(raiz, p.source) : null]));
}

function procurar(pacotes, tipo, ref) {
  const [, pacote, nome] = REFERENCIA.exec(ref);
  if (!pacotes.has(pacote)) return `${tipo} "${ref}" não existe: o pacote "${pacote}" não está no marketplace.json`;
  const pasta = pacotes.get(pacote);
  if (!pasta) return `${tipo} "${ref}" não dá para conferir: o pacote "${pacote}" não tem pasta local`;
  const caminho = tipo === 'agente' ? join('agents', `${nome}.md`) : join('skills', nome, 'SKILL.md');
  return existsSync(join(pasta, caminho)) ? null : `${tipo} "${ref}" não existe: falta ${caminho} no pacote`;
}

// ---------- validação ----------

function validar(fluxo, secoes, nomeDoArquivo) {
  const problemas = [];
  const falhar = (motivo) => problemas.push(motivo);
  const ehTexto = (v) => typeof v === 'string' && v.trim() !== '';
  const ehLista = (v) => Array.isArray(v) && v.length > 0;
  const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const conhecidos = (obj, tipo, onde) => {
    for (const campo of Object.keys(obj)) {
      if (!CAMPOS[tipo].includes(campo)) falhar(`${onde}campo desconhecido "${campo}"`);
    }
  };
  const textos = (obj, campos, onde) => {
    for (const campo of campos) if (!ehTexto(obj[campo])) falhar(`${onde}falta o campo obrigatório "${campo}"`);
  };

  if (!ehObjeto(fluxo)) return ['o cabeçalho precisa ter campos "nome: valor"'];
  conhecidos(fluxo, 'fluxo', '');
  textos(fluxo, ['nome', 'rotulo', 'para_que'], '');
  if (ehTexto(fluxo.nome) && fluxo.nome !== nomeDoArquivo) {
    falhar(`o nome "${fluxo.nome}" é diferente do nome do arquivo "${nomeDoArquivo}"`);
  }
  if (!ehLista(fluxo.entrega) || !fluxo.entrega.every(ehTexto)) {
    falhar('falta o campo obrigatório "entrega", uma lista de textos');
  }

  const entradas = new Map();
  if (!Array.isArray(fluxo.entradas)) falhar('falta o campo obrigatório "entradas" (use [] se não recebe nada)');
  for (const [i, entrada] of (Array.isArray(fluxo.entradas) ? fluxo.entradas : []).entries()) {
    if (!ehObjeto(entrada)) {
      falhar(`entrada ${i + 1}: precisa ter nome, descricao e obrigatoria`);
      continue;
    }
    const onde = `entrada "${entrada.nome ?? i + 1}": `;
    conhecidos(entrada, 'entrada', onde);
    textos(entrada, ['nome', 'descricao'], onde);
    if (typeof entrada.obrigatoria !== 'boolean') falhar(`${onde}falta o campo obrigatório "obrigatoria" (true ou false)`);
    if (entrada.obrigatoria === false && !('padrao' in entrada)) falhar(`${onde}não é obrigatória e não diz o "padrao"`);
    if (entradas.has(entrada.nome)) falhar(`${onde}nome repetido`);
    entradas.set(entrada.nome, entrada);
  }

  if (!ehLista(fluxo.passos)) {
    falhar('falta o campo obrigatório "passos"');
    return problemas;
  }
  const passos = new Map();
  for (const [i, passo] of fluxo.passos.entries()) {
    if (!ehObjeto(passo) || !ehTexto(passo.id)) falhar(`passo ${i + 1}: falta o campo obrigatório "id"`);
    else if (!NOME.test(passo.id)) falhar(`passo "${passo.id}": o id só pode ter letra minúscula sem acento, número, "-" e "_"`);
    else if (passos.has(passo.id)) falhar(`passo "${passo.id}": id repetido`);
    else passos.set(passo.id, passo);
  }

  const dependencias = new Map();
  for (const passo of passos.values()) {
    const onde = `passo "${passo.id}": `;
    conhecidos(passo, 'passo', onde);
    textos(passo, ['rotulo'], onde);
    if (!secoes.get(passo.id)) falhar(`${onde}falta a explicação, na seção "## ${passo.id}"`);

    const tipos = TIPOS.filter((t) => t in passo);
    if (tipos.length !== 1) falhar(`${onde}precisa de um, e só um, destes campos: ${TIPOS.join(', ')}`);
    if ('parada' in passo) textos(passo, ['parada'], onde);
    if ('skill' in passo && !REFERENCIA.test(passo.skill)) falhar(`${onde}skill precisa ser "pacote:nome"`);
    if ('agentes' in passo) {
      if (!ehLista(passo.agentes)) falhar(`${onde}"agentes" precisa ser uma lista com ao menos um`);
      for (const ref of Array.isArray(passo.agentes) ? passo.agentes : []) {
        if (typeof ref === 'string' && ref.startsWith('$')) {
          if (!entradas.has(ref.slice(1))) falhar(`${onde}o agente vem da entrada "${ref.slice(1)}", que não existe`);
        } else if (!REFERENCIA.test(ref)) {
          falhar(`${onde}agente "${ref}" precisa ser "pacote:nome" ou "$entrada"`);
        }
      }
    }
    if ('fica_aberto' in passo && (typeof passo.fica_aberto !== 'boolean' || !('agentes' in passo))) {
      falhar(`${onde}"fica_aberto" precisa ser true ou false, e só vale em passo com agentes`);
    }
    if ('pula_se' in passo && typeof entradas.get(passo.pula_se)?.padrao !== 'boolean') {
      falhar(`${onde}"pula_se" precisa do nome de uma entrada com padrao true ou false`);
    }

    const depende = passo.depende_de ?? [];
    if (!Array.isArray(depende)) falhar(`${onde}"depende_de" precisa ser uma lista`);
    const validas = [];
    for (const id of Array.isArray(depende) ? depende : []) {
      if (passos.has(id)) validas.push(id);
      else falhar(`${onde}depende de "${id}", que não existe`);
    }
    dependencias.set(passo.id, validas);
  }

  const circulo = acharCirculo(dependencias);
  if (circulo) falhar(`passos em círculo: ${circulo.join(' > ')}`);

  for (const passo of passos.values()) {
    if (!('repete' in passo)) continue;
    const onde = `passo "${passo.id}": `;
    if (!ehObjeto(passo.repete)) {
      falhar(`${onde}"repete" precisa de volta_para, enquanto e maximo`);
      continue;
    }
    const { volta_para: volta, maximo } = passo.repete;
    conhecidos(passo.repete, 'repete', onde);
    textos(passo.repete, ['volta_para', 'enquanto'], onde);
    if (!Number.isInteger(maximo) || maximo < 1) falhar(`${onde}repetição sem limite: "maximo" precisa ser um número inteiro a partir de 1`);
    if (!ehTexto(volta)) continue;
    if (!passos.has(volta)) falhar(`${onde}volta para "${volta}", que não existe`);
    else if (!circulo && !vemAntes(dependencias, volta, passo.id)) falhar(`${onde}volta para "${volta}", que não vem antes dele`);
  }
  return problemas;
}

function acharCirculo(dependencias) {
  const vistos = new Set();
  const visitar = (id, caminho) => {
    if (caminho.includes(id)) return [...caminho.slice(caminho.indexOf(id)), id];
    if (vistos.has(id)) return null;
    vistos.add(id);
    for (const anterior of dependencias.get(id)) {
      const circulo = visitar(anterior, [...caminho, id]);
      if (circulo) return circulo;
    }
    return null;
  };
  for (const id of dependencias.keys()) {
    const circulo = visitar(id, []);
    if (circulo) return circulo;
  }
  return null;
}

// Um passo pode voltar para ele mesmo.
function vemAntes(dependencias, alvo, id) {
  return id === alvo || dependencias.get(id).some((anterior) => vemAntes(dependencias, alvo, anterior));
}

function lerSecoes(corpo) {
  const secoes = new Map();
  let id = null;
  let cerca = false;
  for (const linha of corpo.split('\n')) {
    if (linha.startsWith('```')) cerca = !cerca;
    const titulo = !cerca && /^## +(.+?) *$/.exec(linha);
    if (titulo) secoes.set((id = titulo[1]), []);
    else if (id !== null) secoes.get(id).push(linha);
  }
  return new Map([...secoes].map(([chave, linhas]) => [chave, linhas.join('\n').trim()]));
}

// ---------- YAML simples ----------
// Só o que o formato usa: "campo: valor", bloco com recuo, lista com "- " e lista
// [em, linha]. O resto falha em vez de ser lido errado.

function lerYaml(texto) {
  const linhas = texto
    .split('\n')
    .map((bruta, i) => ({ n: i + 2, recuo: bruta.search(/\S/), texto: bruta.trim() }))
    .filter((l) => l.texto && !l.texto.startsWith('#'));
  let pos = 0;

  const erro = (linha, motivo) => new Error(`linha ${linha.n}: ${motivo}`);

  function bloco(recuo) {
    const lista = ehItem(linhas[pos]);
    const saida = lista ? [] : {};
    while (pos < linhas.length && linhas[pos].recuo === recuo && ehItem(linhas[pos]) === lista) {
      if (lista) saida.push(item());
      else campo(saida);
    }
    // Uma lista pode ficar na mesma coluna do campo dela, e aí o próximo campo a encerra.
    const limite = lista ? recuo + 1 : recuo;
    if (pos < linhas.length && linhas[pos].recuo >= limite) throw erro(linhas[pos], 'recuo errado');
    return saida;
  }

  function item() {
    const linha = linhas[pos];
    const resto = linha.texto.slice(1).trimStart();
    if (!resto) throw erro(linha, 'item de lista vazio');
    if (!separar(resto)) {
      pos++;
      return valor(resto, linha);
    }
    // "- id: x" abre um bloco: o traço vira recuo e a linha é lida como campo.
    linha.recuo += linha.texto.length - resto.length;
    linha.texto = resto;
    return bloco(linha.recuo);
  }

  function campo(saida) {
    const linha = linhas[pos++];
    const par = separar(linha.texto);
    if (!par) throw erro(linha, `esperava "campo: valor" e achou "${linha.texto}"`);
    const [chave, resto] = par;
    if (Object.hasOwn(saida, chave)) throw erro(linha, `campo "${chave}" repetido`);
    const proxima = linhas[pos];
    const abre = proxima && (proxima.recuo > linha.recuo || (proxima.recuo === linha.recuo && ehItem(proxima)));
    if ((resto === '' || resto.startsWith('#')) && abre) saida[chave] = bloco(proxima.recuo);
    else saida[chave] = valor(resto, linha);
  }

  function valor(bruto, linha) {
    if (bruto.startsWith('[')) return listaEmLinha(bruto, linha);
    const [lido, resto] = escalar(bruto, linha, false);
    if (resto && !/^\s+#/.test(resto)) throw erro(linha, `sobrou texto depois do valor: "${resto.trim()}"`);
    return lido;
  }

  function listaEmLinha(bruto, linha) {
    const saida = [];
    let resto = bruto.slice(1).trimStart();
    while (!resto.startsWith(']')) {
      if (!resto) throw erro(linha, 'lista sem "]" no fim da linha');
      const [lido, depois] = escalar(resto, linha, true);
      if (lido === null) throw erro(linha, 'item de lista vazio');
      saida.push(lido);
      resto = depois.trimStart();
      if (resto.startsWith(',')) resto = resto.slice(1).trimStart();
      else if (!resto.startsWith(']')) throw erro(linha, 'lista precisa de "," entre os itens e "]" no fim da linha');
    }
    if (!/^\](\s+#.*|\s*)$/.test(resto)) throw erro(linha, 'sobrou texto depois da lista');
    return saida;
  }

  // Devolve [valor, o que sobrou da linha].
  function escalar(bruto, linha, emLista) {
    const aspas = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)')/.exec(bruto);
    if (aspas) {
      const conteudo = aspas[1] === undefined
        ? aspas[2].replaceAll("''", "'")
        : aspas[1].replace(/\\(.)/g, (_, c) => {
          if (c === 'n') return '\n';
          if (c === '"' || c === '\\') return c;
          throw erro(linha, `"\\${c}" não é aceito entre aspas`);
        });
      return [conteudo, bruto.slice(aspas[0].length)];
    }
    if (/^["'{}&*!|>%@`]/.test(bruto)) throw erro(linha, `valor não aceito: ${bruto}. Se for texto, ponha entre aspas`);
    const fim = bruto.search(emLista ? /[,\]]|\s#/ : /\s#|^#/);
    const plano = (fim < 0 ? bruto : bruto.slice(0, fim)).trim();
    const resto = fim < 0 ? '' : bruto.slice(fim).replace(/^#/, ' #');
    if (/:(\s|$)/.test(plano)) throw erro(linha, 'texto com ":" precisa de aspas');
    if (plano === '' || plano === 'null' || plano === '~') return [null, resto];
    if (plano === 'true' || plano === 'false') return [plano === 'true', resto];
    return [/^-?\d+$/.test(plano) ? Number(plano) : plano, resto];
  }

  const tab = texto.split('\n').findIndex((l) => /^ *\t/.test(l));
  if (tab >= 0) throw new Error(`linha ${tab + 2}: use espaço no recuo, não tab`);
  if (!linhas.length) throw new Error('cabeçalho vazio');
  const saida = bloco(linhas[0].recuo);
  if (pos < linhas.length) throw erro(linhas[pos], 'recuo errado');
  return saida;
}

function ehItem(linha) {
  return /^-(\s|$)/.test(linha.texto);
}

function separar(texto) {
  const par = /^([a-z][a-z_]*):(?:\s+(.*))?$/.exec(texto);
  return par && [par[1], par[2] ?? ''];
}

// ---------- linha de comando ----------

function principal([comando, alvo]) {
  if (comando === 'ler' && alvo) {
    console.log(JSON.stringify(ler(alvo), null, 2));
    return 0;
  }
  if (comando === 'conferir') {
    const { fluxos, problemas } = conferir(resolve(alvo ?? '.'));
    for (const { arquivo, motivo } of problemas) console.error(`✗ ${arquivo}: ${motivo}`);
    if (!problemas.length) console.log(`✓ fluxos conferidos: ${fluxos.join(', ') || 'nenhum'}`);
    return problemas.length ? 1 : 0;
  }
  console.error('uso: flows.js ler <arquivo> | flows.js conferir [raiz]');
  return 2;
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = principal(process.argv.slice(2));
  } catch (erro) {
    console.error(`✗ ${erro.message}`);
    process.exitCode = 1;
  }
}
