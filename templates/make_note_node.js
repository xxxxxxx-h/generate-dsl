#!/usr/bin/env node
/**
 * make_note_node.js — 生成 / 写入 Dify「注释节点（custom-note）」
 *
 * 背景：
 *   工作流的功能说明原本写在 `app.description` 里，长度可达 2000+ 字符，
 *   导致 Dify 应用页面**无法保存**。正确做法：
 *     · `app.description` = **一句话摘要**（建议 ≤ 100 字符）；
 *     · 全部功能说明 / 字段口径 / 变更历史 → **注释节点 `custom-note`**（画布注释，不参与运行、无连接边）。
 *
 * 用法：
 *   # ① 生成节点 YAML 片段（自己粘进 workflow.graph.nodes 末尾）
 *   node make_note_node.js --text-file note.txt
 *   node make_note_node.js --text "第一行\n第二行" --theme yellow
 *
 *   # ② 直接写入 DSL（在 nodes 末尾追加注释节点，可选同步 app.description）
 *   node make_note_node.js --text-file note.txt --append-to ../../../dsl_output/xx/xxx.yml \
 *        --description "数据预处理，规范化"
 *
 *   # ③ 从 stdin 读文本
 *   type note.txt | node make_note_node.js --append-to xxx.yml
 *
 * 参数：
 *   --text "<文本>"        说明正文（\n 分行）；与 --text-file / stdin 三选一
 *   --text-file <路径>     从文件读取正文（UTF-8）
 *   --append-to <dsl.yml>  直接把注释节点写入该 DSL 文件（不传则仅打印片段）
 *   --description "<摘要>"  配合 --append-to：同步改写 app.description（一句话摘要）
 *   --id <13 位时间戳>      节点 ID，默认取当前毫秒时间戳
 *   --theme <blue|yellow|green|pink|purple>  注释主题色，默认 blue
 *   --author <名称>         作者标识，默认 admin；--show-author 显示作者
 *   --x <数字> --y <数字>    画布坐标（默认放在所有节点下方：x=0，y=现有节点最大 y + 200）
 *   --width <数字>          注释宽度，默认 560
 *   --height <数字>         注释高度，默认按段落数估算（48 + 段落数 × 18）
 *   --max-line <数字>       单段最大字数（默认 120，超出按标点折行）；传 0 表示不折行
 *   --dry-run              与 --append-to 联用时只打印将要写入的节点，不改文件
 *
 * 依赖：js-yaml（templates/package.json 已声明）
 */

'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const DEFAULT_THEME = 'blue';
const DEFAULT_WIDTH = 560;
const THEMES = new Set(['blue', 'yellow', 'green', 'pink', 'purple']);

function parseArgs(argv) {
  const out = { flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._ = (out._ || []).concat(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      out.flags.add(key);
      continue;
    }
    if (out[key] !== undefined && key === 'text') {
      out[key] = out[key] + '\n' + next;       // 多次 --text 逐行追加
    } else {
      out[key] = next;
    }
    i++;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

function readText() {
  if (args.text !== undefined) return String(args.text).replace(/\\n/g, '\n');
  if (args['text-file']) return fs.readFileSync(args['text-file'], 'utf8');
  if (!process.stdin.isTTY) {
    try {
      return fs.readFileSync(0, 'utf8');
    } catch (e) { /* 无 stdin */ }
  }
  return '';
}

/** 长句按标点折行，保证注释里每段都是可读的一行（Dify 注释按段落渲染） */
function wrapLine(line, maxLen) {
  let rest = line.trim();
  const out = [];
  while (rest.length > maxLen) {
    let cut = -1;
    for (const sep of ['。', '；', '！', '？', ';', '，', ',', '：', ' ']) {
      const i = rest.lastIndexOf(sep, maxLen);
      if (i > maxLen * 0.4) { cut = i + sep.length; break; }
    }
    if (cut < 0) cut = maxLen;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** 纯文本 → Lexical 富文本 JSON（Dify 注释节点 data.text 的真实格式） */
function textToLexical(text, maxLine) {
  const limit = Number(maxLine) > 20 ? Number(maxLine) : 120;
  const paragraphs = String(text)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter(line => line.trim() !== '')
    .flatMap(line => (Number(maxLine) === 0 ? [line.trim()] : wrapLine(line, limit)))
    .map(line => ({
      children: [{
        detail: 0,
        format: 0,
        mode: 'normal',
        style: '',
        text: line,
        type: 'text',
        version: 1,
      }],
      direction: 'ltr',
      format: '',
      indent: 0,
      type: 'paragraph',
      version: 1,
      textFormat: 0,
    }));
  if (paragraphs.length === 0) {
    paragraphs.push({
      children: [{ detail: 0, format: 0, mode: 'normal', style: '', text: '', type: 'text', version: 1 }],
      direction: 'ltr',
      format: '',
      indent: 0,
      type: 'paragraph',
      version: 1,
      textFormat: 0,
    });
  }
  return JSON.stringify({
    root: { children: paragraphs, direction: 'ltr', format: '', indent: 0, type: 'root', version: 1 },
  });
}

function buildNoteNode(text, opts) {
  const textJson = textToLexical(text, opts['max-line'] !== undefined ? Number(opts['max-line']) : undefined);
  const paragraphCount = JSON.parse(textJson).root.children.length;
  const width = Number(opts.width) || DEFAULT_WIDTH;
  const height = Number(opts.height) || Math.min(4000, 48 + paragraphCount * 18);
  const id = opts.id || String(Date.now());
  const x = opts.x !== undefined ? Number(opts.x) : 0;
  const y = opts.y !== undefined ? Number(opts.y) : 0;
  return {
    id,
    type: 'custom-note',
    position: { x, y },
    positionAbsolute: { x, y },
    width,
    height,
    sourcePosition: 'right',
    targetPosition: 'left',
    selected: false,
    zIndex: 0,
    data: {
      author: opts.author || 'admin',
      desc: '',
      height,
      selected: false,
      showAuthor: Boolean(opts.flags && opts.flags.has('show-author')),
      text: textJson,
      theme: THEMES.has(opts.theme) ? opts.theme : DEFAULT_THEME,
      title: '',
      type: '',
      width,
    },
    _paragraphs: paragraphCount,
  };
}

/** 节点对象 → YAML（去掉内部统计字段）
 *  lineWidth: -1 —— `data.text` 是一整行 Lexical JSON，不折行可避免 YAML 折行把空格注入 JSON 字符串；
 *  并去掉 js-yaml 对键 `y` 的多余引号（写成 `'y':` 虽合法，但与 Dify 导出风格不一致）。
 */
function dumpNode(node) {
  const clean = { ...node };
  delete clean._paragraphs;
  return yaml.dump([clean], { lineWidth: -1, noRefs: true, quotingType: "'" })
    .replace(/^(\s*)'y':/gm, '$1y:');
}

/** 按 nodes[] 条目缩进（nodes 缩进 + 2）逐行缩进一个 YAML 片段 */
function indentBlock(body, indent) {
  const pad = ' '.repeat(indent);
  return body.replace(/\n+$/, '').split('\n').map(l => (l ? pad + l : l)).join('\n');
}

function findNodesListRange(src) {
  const lines = src.split('\n');
  let nodesLine = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s{2,}nodes:\s*(\[\])?\s*$/.test(lines[i])) { nodesLine = i; break; }
  }
  if (nodesLine < 0) return null;
  const nodesIndent = lines[nodesLine].match(/^\s*/)[0].length;
  // 条目缩进以 nodes 列表中第一个既有条目为准（不同导出里条目可能与 nodes: 同级或再缩进）
  let entryIndent = nodesIndent + 2;
  for (let i = nodesLine + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.trim() === '') continue;
    const ind = l.match(/^\s*/)[0].length;
    if (ind === nodesIndent && /^\s*-\s/.test(l)) { entryIndent = ind; break; }
    if (ind <= nodesIndent) break;
  }
  let end = lines.length;
  for (let i = nodesLine + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const ind = line.match(/^\s*/)[0].length;
    const isEntry = ind === nodesIndent && /^\s*-\s/.test(line);
    if (ind > nodesIndent || isEntry) continue;   // 节点条目及其子键都属列表内部
    end = i;
    break;
  }
  return { nodesLine, nodesIndent, entryIndent, end, lines };
}

function maxNodeY(src) {
  let maxY = 0;
  const patterns = [
    /^\s*position:\s*\{?\s*x:\s*[-0-9.]+,\s*y:\s*([-0-9.]+)/gm,   // { x: 80, y: 280 }
    /^\s*x:\s*[-0-9.]+\s*\n\s*y:\s*([-0-9.]+)/gm,                  // position:\n  x: 80\n  y: 280
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(src)) !== null) {
      const y = Number(m[1]);
      if (!Number.isNaN(y) && y > maxY) maxY = y;
    }
  }
  return maxY;
}

function main() {
  const text = readText();
  if (!text.trim()) {
    console.error('用法：node make_note_node.js --text "..." | --text-file note.txt [--append-to <dsl.yml>] [--description "一句话摘要"]');
    process.exit(2);
  }
  const target = args['append-to'];
  let opts = args;
  if (target) {
    const src = fs.readFileSync(target, 'utf8');
    if (args.y === undefined) opts = { ...args, y: String(maxNodeY(src) + 200) };
    const node = buildNoteNode(text, opts);
    const dump = dumpNode(node, 0);
    console.log(`[INFO] 注释节点：id=${node.id} 段落=${node._paragraphs} 字符=${text.length} ` +
      `theme=${node.data.theme} position=(${node.position.x}, ${node.position.y}) width=${node.width} height=${node.height}`);
    if (args.flags.has('dry-run')) {
      console.log('---- 将写入的节点 YAML ----');
      console.log(dump.trimEnd());
      return;
    }
    const range = findNodesListRange(src);
    if (!range) { console.error('[FAIL] 未在目标文件中定位 workflow.graph.nodes 列表'); process.exit(1); }
    const { end, lines, entryIndent } = range;
    lines.splice(end, 0, indentBlock(dump, entryIndent));
    let out = lines.join('\n');

    let descNote = '';
    if (args.description !== undefined) {
      const re = /^(\s{2}description:)[\s\S]*?(?=\n\s{2}[a-zA-Z_]+:)/m;
      if (re.test(out)) {
        out = out.replace(re, `$1 ${String(args.description).replace(/\n/g, ' ')}`);
        descNote = `；app.description 已改写为 ${JSON.stringify(args.description)}（${String(args.description).length} 字符）`;
      } else {
        console.warn('[WARN] 未定位 app.description 块，未改写（请手动确认）');
      }
    }
    fs.writeFileSync(target, out, 'utf8');

    const check = yaml.load(out);
    const nodes = ((check.workflow || {}).graph || {}).nodes || [];
    const hit = nodes.filter(n => n && n.type === 'custom-note');
    console.log(`[OK] 已写入 ${target}：节点数 ${nodes.length}，其中注释节点 ${hit.length} 个${descNote}`);
    console.log(`[OK] description 长度：${String((check.app || {}).description || '').length} 字符`);
    console.log('提示：运行 node validate_dsl.js <该文件> 复检（校验器会拦截过长的 app.description）。');
    return;
  }

  const node = buildNoteNode(text, opts);
  console.log(`# 注释节点片段（粘贴到 workflow.graph.nodes 末尾；段落 ${node._paragraphs}，字符 ${text.length}）`);
  console.log(dumpNode(node, 0).trimEnd());
}

main();
