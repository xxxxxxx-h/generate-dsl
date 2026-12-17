#!/usr/bin/env node
/**
 * validate_dsl.js — Dify DSL 自检脚本（JavaScript 版，v0.7.0+ 兼容）
 *
 * 校验项：
 *  1. YAML 语法合法
 *  2. 顶层结构完整（app / dependencies / kind / version / workflow）
 *  3. version >= 0.7.0（早于 0.7.0 不可导入新版 Dify）
 *  4. app.icon_type / app.use_icon_as_answer_icon 存在
 *  5. workflow.rag_pipeline_variables / workflow.graph.viewport 存在
 *  6. 节点 ID 全局唯一
 *  7. 边 ID 全局唯一
 *  8. 所有 edge.source / edge.target 都对应 nodes[] 中的某个 id
 *  9. start 节点无入边；end 节点无出边
 * 10. 除 start / end 外，每个节点至少一条入边和一条出边
 * 11. 不存在孤立节点（从 start 不可达 = 孤立）
 * 12. value_selector / iterator_selector / output_selector / variable_selector / query_variable_selector
 *     引用的上游节点 + 变量都能溯源到 outputs
 * 13. prompt_template 中的 {{#node_id.var#}} 能溯源
 * 14. if-else / switch / question-classifier 的 sourceHandle
 *     与对应 case_id / category.name 严格一致
 * 15. 节点 ID 不与 JavaScript / Dify 保留字冲突
 * 16. 节点信封完整（height/width/positionAbsolute/sourcePosition/targetPosition/type:custom）
 * 17. 边信封完整（targetHandle: target / type: custom / zIndex / data.isInIteration / iteration_id / sourceType / targetType；
 *     对 isInLoop / loop_id 默认值给出警告，提示整字段删除）
 * 18. LLM 节点的 prompt_template 每条都有 id (UUID)
 * 19. trigger-schedule 字段必须平铺在 data 上（mode/cron_expression/timezone/frequency/visual_config），
 *     嵌套在 data.config 下会导致 Dify 1.16 前端渲染崩溃（TypeError: Cannot read properties of undefined (reading 'map')）
 * 20. trigger-webhook 字段平铺校验（method/content_type/headers/params/body/async_mode/status_code/response_body）
 * 21. iteration 结构：start_node_id 必须指向存在的节点；现代模式（Dify 1.x）必须包含
 *     专用 custom-iteration-start 子节点，start_node_id 指向它
 * 22. iteration 对外内置输出变量仅 output / item（子图内引用 item）；
 *     引用 <iteration>.results / <iteration>.result 一律报错（会导致运行时 VariableNotFoundError）
 * 23. iteration 子节点元数据（parentId / extent: parent / zIndex>=1002 / data.isInIteration /
 *     data.iteration_id）与容器字段（is_parallel / parallel_nums / error_handle_mode）校验
 * 24. 【HARD-GATE】禁止 iteration-in-iteration / loop-in-loop 嵌套：iteration 容器不能是另一个
 *     iteration 容器的子节点（无论直接子节点还是间接后代）；遇到此结构直接报错，提示业务上
 *     应使用「展平模式」（先在 code 节点把 (父项, 子项) 笛卡尔积展平成 flat_records[]，
 *     再走单一 iteration）。
 * 25. 【输入契约】code 节点 data.variables[*].variable 必须与 data.code 中 main() 的形参名
 *     **逐字一致**：Dify 把每个输入变量的**变量名**作为**关键字参数**注入（等价 main(**inputs)），
 *     形参无同名输入 → 运行时 TypeError: missing required positional argument；
 *     输入无同名形参 → 运行时 TypeError: got an unexpected keyword argument。
 *     该错误在画布上完全不可见，且节点内 try/except 兜不住（函数根本进不去），必须生成期拦截。
 *     同时校验：main 函数存在、variables 项含 variable、变量名不重复、*args/**kwargs 告警。
 * 26. code 节点 data.outputs 声明校验：必须是字典（v0.7.0）或数组（旧式），空声明告警。
 * 27. 【iteration 输入形态】iterator_selector 必须存在且指向「能产出确定性数组」的节点：
 *     禁止直接指向 variable-aggregator（聚合器汇聚互斥分支时输出形态不稳定，可能是
 *     [r1,r2,r3] 也可能是 [[r1,r2,r3]] / [[...], null]）——迭代次数 = 数组长度，
 *     拿到嵌套数组会导致「N 条输入只循环 1 次」。应改为 聚合器 → code 展平 → iteration。
 * 28. 【app.description 长度】超过 1000 字符报错、超过 200 字符告警：
 *     2026-10-15 实测 —— 把整篇功能说明写进 app.description（实测 2400+ 字符）会导致
 *     Dify 应用页面**无法保存**。正确做法：description 只写一句话摘要（建议 ≤ 100 字符），
 *     详细说明改写到注释节点 custom-note（用 templates/make_note_node.js 生成）。
 * 29. 【注释节点 custom-note】data.text 必须是合法 Lexical JSON（root.children 数组）、
 *     data.theme 合法、且注释节点**不参与连线**（无入边 / 出边）；
 *     注释节点本身不参与运行，校验器同时豁免其「孤立节点」判定。
 * 30. 【注释节点豁免】custom-note 不计入「每个节点至少一条入边和一条出边」与可达性判定。
 * *
 * 用法：
 *   node validate_dsl.js <workflow.yml>
 *
 * 依赖：
 *   npm install js-yaml
 */

'use strict';

const fs = require('fs');
const path = require('path');

let yaml;
try {
  yaml = require('js-yaml');
} catch (e) {
  console.error('缺少 js-yaml 依赖，请先运行：npm install js-yaml');
  process.exit(1);
}

// ---------- 常量 ----------

const REQUIRED_TOP_KEYS = ['app', 'dependencies', 'kind', 'version', 'workflow'];
const REQUIRED_APP_KEYS = ['icon_type', 'use_icon_as_answer_icon'];
const REQUIRED_WORKFLOW_KEYS = ['rag_pipeline_variables'];
const REQUIRED_GRAPH_KEYS = ['viewport'];
const REQUIRED_NODE_ENVELOPE_KEYS = [
  'height', 'width', 'positionAbsolute', 'sourcePosition', 'targetPosition', 'type',
];
const REQUIRED_EDGE_ENVELOPE_KEYS = ['targetHandle', 'type', 'zIndex'];
const REQUIRED_EDGE_DATA_KEYS = ['isInIteration', 'iteration_id'];
// ⚠️ 兼容性说明：Dify 1.16.1 的边 data 中不存在 isInLoop / loop_id，
// 早期模板误把这两个字段当作必填，保留默认值（false / null）会触发画布 React
// useMemo 崩溃（Cannot read properties of undefined (reading 'map')）。
// 因此 checkEdgeEnvelope 内对它们做「出现默认值则警告」的特殊检查，提示生成时直接省略。
const REQUIRED_EDGE_DATA_TYPE_KEYS = ['sourceType', 'targetType'];

// ---- app.description 长度约束（2026-10-15 实测：2400+ 字符会导致 Dify 应用页面无法保存）----
const DESCRIPTION_MAX_CHARS = 1000;      // 硬上限：超过即报错（详细说明应改写为 custom-note 注释节点）
const DESCRIPTION_WARN_CHARS = 200;      // 建议上限：超过即告警（推荐一句话摘要 ≤ 100 字符）

// ---- 注释节点（画布注释：不参与运行、不需要连接边）----
const NOTE_NODE_TYPE = 'custom-note';
const NOTE_THEMES = new Set(['blue', 'yellow', 'green', 'pink', 'purple']);

const RESERVED_NODE_IDS = new Set([
  // JavaScript / Python / Dify 解析相关的保留字
  'if', 'for', 'while', 'class', 'def', 'return', 'import', 'from', 'as',
  'function', 'var', 'let', 'const', 'do', 'switch', 'case', 'break',
  'continue', 'new', 'this', 'super', 'try', 'catch', 'finally', 'throw',
  'true', 'false', 'null', 'undefined',
]);

// ---------- Dify 1.x 真实导出结构常量（源码核对，见 node-templates.md） ----------

// iteration-start 伪节点（真实导出中顶层 type 为 custom-iteration-start，不是 custom）
const ITERATION_START_TOP_TYPE = 'custom-iteration-start';
// iteration 容器对外的内置输出变量（官方文档：output=聚合数组；item 仅子图内可用）
const ITERATION_BUILTIN_OUTPUTS = new Set(['output', 'item']);
// iteration 的 error_handle_mode 合法值
const ITERATION_ERROR_MODES = new Set(['terminated', 'continue-on-error', 'remove-abnormal-output']);
// trigger-schedule 支持的模式
const SCHEDULE_MODES = new Set(['cron', 'visual']);
const SCHEDULE_FREQUENCIES = new Set(['hourly', 'daily', 'weekly', 'monthly']);
const CRON_FIELD_COUNT = 5;

const PROMPT_VAR_PATTERN = /\{\{#([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)#\}\}/g;
const TEMPLATE_VAR_PATTERN = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const errors = [];
const warnings = [];

function err(msg) { errors.push(msg); }
function warn(msg) { warnings.push(msg); }

// ---------- 工具函数 ----------

function loadYaml(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const data = yaml.load(text);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('YAML 顶层必须是字典');
  }
  return data;
}

function isPlainObject(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

function compareVersion(version, minVersion) {
  // 支持 "0.7.0" / "0.1.5" / "0.3.0" 等 semver-like 字符串
  const v1 = version.split('.').map(s => parseInt(s, 10) || 0);
  const v2 = minVersion.split('.').map(s => parseInt(s, 10) || 0);
  const len = Math.max(v1.length, v2.length);
  for (let i = 0; i < len; i++) {
    const a = v1[i] || 0;
    const b = v2[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

// ---------- 检查项 ----------

function checkTopStructure(data) {
  const missing = REQUIRED_TOP_KEYS.filter(k => !(k in data));
  if (missing.length > 0) {
    err(`顶层缺少必要键：${JSON.stringify(missing)}`);
  }
}

function checkVersion(data) {
  const version = data.version;
  if (typeof version !== 'string') {
    err(`version 字段必须是字符串：当前 ${JSON.stringify(version)}`);
    return;
  }
  if (compareVersion(version, '0.7.0') < 0) {
    err(`version 必须是 0.7.0+，当前为 ${version}。旧版本 Dify 无法导入`);
  }
}

function checkApp(data) {
  const app = data.app;
  if (!isPlainObject(app)) {
    err('app 不是字典');
    return;
  }
  for (const k of REQUIRED_APP_KEYS) {
    if (!(k in app)) {
      err(`app.${k} 缺失（v0.7.0+ 必需）`);
    }
  }
  if ('mode' in app && !['workflow', 'advanced-chat', 'chat', 'completion', 'agent'].includes(app.mode)) {
    warn(`app.mode 字段值异常：${app.mode}`);
  }
}

/**
 * app.description 长度校验。
 * 2026-10-15 实测：整篇功能说明（2400+ 字符）写进 description 会导致 Dify 应用页面**无法保存**。
 * 约定：description = 一句话摘要（建议 ≤ 100 字符）；详细说明 → 注释节点 custom-note。
 */
function checkAppDescription(data) {
  const app = data.app || {};
  const desc = app.description;
  if (desc === undefined || desc === null) return;
  if (typeof desc !== 'string') {
    err(`app.description 必须是字符串：当前 ${JSON.stringify(desc)}`);
    return;
  }
  const n = desc.length;
  if (n > DESCRIPTION_MAX_CHARS) {
    err(
      `app.description 过长：${n} 字符（上限 ${DESCRIPTION_MAX_CHARS}）——` +
      `过长的应用描述会导致 Dify 应用页面无法保存。` +
      `请改为一句话摘要（建议 ≤ 100 字符），把详细功能说明移到注释节点 custom-note` +
      `（生成方式：node templates/make_note_node.js --text-file <说明.txt> --append-to <dsl.yml> --description "一句话摘要"）`
    );
  } else if (n > DESCRIPTION_WARN_CHARS) {
    warn(
      `app.description 偏长：${n} 字符（建议 ≤ 100，告警阈值 ${DESCRIPTION_WARN_CHARS}）。` +
      `详细说明建议移到注释节点 custom-note，避免应用页面保存失败`
    );
  }
  if (/[\r\n]/.test(desc)) {
    warn('app.description 含换行：应用列表/详情页展示时会折叠为空格，建议写成单行摘要');
  }
}

/**
 * 注释节点（custom-note）校验：结构合法、不参与连线。
 * 注释节点是画布上的说明卡片，不参与运行，因此**不需要**连接边，也不参与可达性判定。
 */
function checkNoteNodes(graph, inEdges, outEdges) {
  if (!graph || !Array.isArray(graph.nodes)) return;
  let noteCount = 0;
  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    if (n.type !== NOTE_NODE_TYPE) continue;
    noteCount++;
    const nid = n.id || '(unknown)';
    const data = n.data;
    if (!isPlainObject(data)) {
      err(`注释节点 ${nid} 缺少 data 字典`);
      continue;
    }
    const text = data.text;
    if (typeof text !== 'string' || text.trim() === '') {
      err(`注释节点 ${nid} 的 data.text 缺失或为空（应为 Lexical JSON 字符串，见 node-templates.md §18）`);
    } else {
      try {
        const parsed = JSON.parse(text);
        const root = parsed && parsed.root;
        if (!isPlainObject(root) || !Array.isArray(root.children)) {
          err(`注释节点 ${nid} 的 data.text 不是合法 Lexical 结构（缺少 root.children 数组）`);
        } else if (root.children.length === 0) {
          warn(`注释节点 ${nid} 的 data.text 没有任何段落（root.children 为空）`);
        }
      } catch (e) {
        err(`注释节点 ${nid} 的 data.text 不是合法 JSON：${String(e.message).slice(0, 80)}`);
      }
    }
    if (data.theme !== undefined && !NOTE_THEMES.has(data.theme)) {
      warn(`注释节点 ${nid} 的 data.theme 取值不常见：${JSON.stringify(data.theme)}（常见：blue/yellow/green/pink/purple）`);
    }
    const ins = (inEdges && inEdges[nid]) || [];
    const outs = (outEdges && outEdges[nid]) || [];
    if (ins.length > 0 || outs.length > 0) {
      warn(
        `注释节点 ${nid} 被连线（入边 ${ins.length} / 出边 ${outs.length}）：注释节点不参与运行，` +
        `请删除相关边（Dify 画布上注释是独立卡片）`
      );
    }
  }
  return noteCount;
}

function checkWorkflowStructure(workflow) {
  if (!isPlainObject(workflow)) {
    err('workflow 不是字典');
    return null;
  }
  for (const k of REQUIRED_WORKFLOW_KEYS) {
    if (!(k in workflow)) {
      err(`workflow.${k} 缺失（v0.7.0+ 必需）`);
    }
  }
  if (!('graph' in workflow)) {
    err('workflow.graph 缺失');
    return null;
  }
  const graph = workflow.graph;
  if (!Array.isArray(graph.nodes)) {
    err('workflow.graph.nodes 缺失或不是数组');
  }
  if (!Array.isArray(graph.edges)) {
    err('workflow.graph.edges 缺失或不是数组');
  }
  for (const k of REQUIRED_GRAPH_KEYS) {
    if (!(k in graph)) {
      err(`workflow.graph.${k} 缺失（v0.7.0+ 必需）`);
    } else if (k === 'viewport' && !isPlainObject(graph.viewport)) {
      err(`workflow.graph.viewport 必须是字典`);
    }
  }
  return graph;
}

function collectNodes(graph) {
  const nodes = {};
  if (!graph || !Array.isArray(graph.nodes)) return nodes;
  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    const nid = n.id;
    if (!nid) continue;
    nodes[nid] = { type: n.data && n.data.type, raw: n };
  }
  return nodes;
}

function checkNodeEnvelope(graph) {
  if (!graph || !Array.isArray(graph.nodes)) return;
  const nodeById = {};
  for (const n of graph.nodes) {
    if (n && typeof n === 'object' && n.id) nodeById[n.id] = n;
  }
  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    const nid = n.id || '(unknown)';
    const isPseudo = typeof n.type === 'string' && n.type.startsWith('custom-');
    const missing = REQUIRED_NODE_ENVELOPE_KEYS.filter(k => !(k in n));
    if (missing.length > 0) {
      err(`节点 ${nid} 缺少信封字段：${JSON.stringify(missing)}（v0.7.0+ 必需）`);
    }
    // 普通节点顶层 type 必须是 'custom'；专用伪节点（如 custom-iteration-start）除外
    if (n.type !== 'custom' && !isPseudo) {
      err(`节点 ${nid} 顶层 type 必须是 'custom'（伪节点用 'custom-xxx'），当前为 ${JSON.stringify(n.type)}`);
    }
    // position / positionAbsolute 一致性：
    // - 顶层节点：position === positionAbsolute
    // - 子节点（有 parentId，如 iteration 内部节点）：positionAbsolute === 父节点 position + 相对 position
    if (isPlainObject(n.position) && isPlainObject(n.positionAbsolute)) {
      const parent = n.parentId ? nodeById[n.parentId] : null;
      if (parent && isPlainObject(parent.position)) {
        const expectX = parent.position.x + n.position.x;
        const expectY = parent.position.y + n.position.y;
        if (n.positionAbsolute.x !== expectX || n.positionAbsolute.y !== expectY) {
          warn(`节点 ${nid} positionAbsolute 应等于父节点(${n.parentId}) position + 该节点相对 position`);
        }
      } else if (n.position.x !== n.positionAbsolute.x || n.position.y !== n.positionAbsolute.y) {
        warn(`节点 ${nid} position 与 positionAbsolute 不一致`);
      }
    }
  }
}

function checkLLMPromptTemplateIds(graph) {
  if (!graph || !Array.isArray(graph.nodes)) return;
  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    const nid = n.id || '(unknown)';
    const data = n.data || {};
    if (data.type !== 'llm') continue;
    const promptTemplate = data.prompt_template;
    if (!Array.isArray(promptTemplate)) continue;
    for (let i = 0; i < promptTemplate.length; i++) {
      const msg = promptTemplate[i];
      if (!isPlainObject(msg)) continue;
      if (!msg.id) {
        err(`LLM 节点 ${nid} 的 prompt_template[${i}] 缺少 id 字段（v0.7.0+ 必需）`);
      } else if (typeof msg.id !== 'string' || !UUID_PATTERN.test(msg.id)) {
        warn(`LLM 节点 ${nid} 的 prompt_template[${i}].id 不是 UUID 格式：${msg.id}`);
      }
    }
  }
}

// ---------- code 节点输入契约（2026-09-29 案例：7 处变量名与形参不一致，运行期必报 TypeError） ----------

const CODE_LANGUAGES = new Set(['python', 'python3', 'javascript', 'nodejs']);
const PY_MAIN_RE = /(?:async\s+)?def\s+main\s*\(/;
const JS_MAIN_RES = [
  /(?:async\s+)?function\s+main\s*\(/,
  /(?:const|let|var)\s+main\s*=\s*(?:async\s*)?\(/,
  /(?:const|let|var)\s+main\s*=\s*(?:async\s*)?function\s*\(/,
];

/** 取出 source 中 openIdx 处 '(' 的配对括号内部文本（跳过字符串字面量与嵌套括号） */
function sliceParens(source, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      i++;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\') i++;
        i++;
      }
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') { depth += 1; continue; }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openIdx + 1, i);
    }
  }
  return null;
}

/** 按顶层分隔符切分（忽略括号 / 字符串内部的分隔符） */
function splitTopLevel(text, sep) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      cur += ch;
      i++;
      while (i < text.length && text[i] !== ch) {
        cur += text[i];
        if (text[i] === '\\') { i++; cur += text[i] || ''; }
        i++;
      }
      if (i < text.length) cur += text[i];
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
    if (ch === sep && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

/** 归一化单个形参 token → {name, kind}；kind: normal / args / kwargs / destructure */
function normalizeParam(token) {
  let t = String(token).trim()
    .replace(/#[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim();
  if (!t || t === '/' || t === '*') return null;
  let kind = 'normal';
  if (/^\*\*/.test(t)) { kind = 'kwargs'; t = t.replace(/^\*+/, ''); }
  else if (/^\*/.test(t)) { kind = 'args'; t = t.replace(/^\*+/, ''); }
  const eq = t.indexOf('=');
  if (eq >= 0) t = t.slice(0, eq);            // 去默认值
  const colon = t.indexOf(':');
  if (colon >= 0) t = t.slice(0, colon);      // 去类型注解（Python）/ TS 注解
  const name = t.trim().replace(/^[{[]+/, '').replace(/[}\]]+$/, '').trim();
  if (!name || name === 'self' || name === 'cls') return null;
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) return { name, kind: 'destructure' };
  return { name, kind };
}

/** 提取 code 中 main 的形参；返回 {found, broken, params} */
function extractMainParams(code, language) {
  const src = String(code || '');
  const lang = String(language || 'python3').toLowerCase();
  const patterns = (lang === 'javascript' || lang === 'nodejs') ? JS_MAIN_RES : [PY_MAIN_RE];
  for (const re of patterns) {
    const m = re.exec(src);
    if (!m) continue;
    const inner = sliceParens(src, m.index + m[0].length - 1);
    if (inner === null) return { found: true, broken: true, params: [] };
    const params = [];
    for (const tok of splitTopLevel(inner, ',')) {
      const p = normalizeParam(tok);
      if (p) params.push(p);
    }
    return { found: true, broken: false, params };
  }
  return { found: false, broken: false, params: [] };
}

function checkCodeNodeSignature(graph) {
  if (!graph || !Array.isArray(graph.nodes)) return;
  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    const data = n.data || {};
    if (data.type !== 'code') continue;
    const label = `${n.id || '(unknown)'} ${data.title || ''}`.trim();

    // ① code 本体
    if (typeof data.code !== 'string' || data.code.trim() === '') {
      err(`code 节点 ${label} 缺少可执行的 data.code（空代码节点无法运行）`);
      continue;
    }
    // ② 语言
    const lang = data.code_language;
    if (typeof lang !== 'string' || lang === '') {
      warn(`code 节点 ${label} 未声明 data.code_language（建议显式写 python3）`);
    } else if (!CODE_LANGUAGES.has(String(lang).toLowerCase())) {
      warn(`code 节点 ${label} data.code_language 值异常：${JSON.stringify(lang)}（常见：python3 / python / javascript）`);
    }
    // ③ main 函数
    const parsed = extractMainParams(data.code, lang);
    if (!parsed.found) {
      err(
        `code 节点 ${label} 未找到 main 函数（Python: def main(...)；JavaScript: function main(...)）。` +
        `Dify 只调用 main，缺失会导致节点运行失败`
      );
      continue;
    }
    if (parsed.broken) {
      err(`code 节点 ${label} 的 main 函数签名括号不闭合，无法解析形参`);
      continue;
    }
    // ④ 输入变量声明
    const rawVars = Array.isArray(data.variables) ? data.variables : [];
    const declared = [];
    for (let i = 0; i < rawVars.length; i++) {
      const v = rawVars[i];
      if (!isPlainObject(v) || typeof v.variable !== 'string' || v.variable === '') {
        err(`code 节点 ${label} 的 variables[${i}] 缺少 variable 字段（Dify 以该名为关键字参数注入）`);
        continue;
      }
      declared.push(v.variable);
    }
    const dup = [...new Set(declared.filter((v, i) => declared.indexOf(v) !== i))];
    if (dup.length > 0) {
      err(`code 节点 ${label} 的 variables 存在重复变量名：${JSON.stringify(dup)}（后者覆盖前者，注入值不确定）`);
    }
    // ⑤ 契约比对：variables[*].variable ≡ main() 形参名
    const paramNames = [];
    for (const p of parsed.params) {
      if (p.kind === 'args' || p.kind === 'kwargs') {
        warn(
          `code 节点 ${label} 的 main 使用了 ${p.kind === 'args' ? '*args' : '**kwargs'}（${p.name || ''}）：` +
          `Dify 按变量名注入关键字参数，可变参数收不到值，建议改为显式形参`
        );
        continue;
      }
      if (p.kind === 'destructure') {
        err(`code 节点 ${label} 的 main 形参「${p.name}」为解构 / 非法标识符形式，无法按名注入`);
        continue;
      }
      paramNames.push(p.name);
    }

    const missing = paramNames.filter((p) => !declared.includes(p));
    const extra = declared.filter((v) => !paramNames.includes(v));

    if (missing.length > 0) {
      err(
        `code 节点 ${label} 的 main() 形参 ${JSON.stringify(missing)} 在 data.variables 中缺少同名输入。` +
        `Dify 把 variables[*].variable 作为关键字参数注入（等价 main(**inputs)），` +
        `缺参在运行时抛 TypeError（missing required positional argument）。` +
        `请在 variables 中补同名项：variable 名必须与形参**逐字一致**，value_selector 可指向任意上游输出`
      );
    }
    if (extra.length > 0) {
      err(
        `code 节点 ${label} 的 data.variables 中 ${JSON.stringify(extra)} 在 main() 形参中不存在。` +
        `Dify 注入时抛 TypeError（got an unexpected keyword argument）。` +
        `请把该项 variable 改名为主函数中的形参名；若源输出名与形参名不同，` +
        `只需改 variable（注入名），value_selector 保持指向原输出即可`
      );
    }
  }
}

function checkCodeNodeOutputs(graph) {
  if (!graph || !Array.isArray(graph.nodes)) return;
  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    const data = n.data || {};
    if (data.type !== 'code') continue;
    const label = `${n.id || '(unknown)'} ${data.title || ''}`.trim();
    const outs = data.outputs;
    if (outs === undefined || outs === null) {
      warn(`code 节点 ${label} 未声明 data.outputs，下游无法按名取用其返回值`);
      continue;
    }
    if (isPlainObject(outs)) {
      if (Object.keys(outs).length === 0) {
        warn(`code 节点 ${label} 的 data.outputs 为空字典，不会向下游暴露任何变量`);
      }
    } else if (Array.isArray(outs)) {
      if (outs.length === 0) {
        warn(`code 节点 ${label} 的 data.outputs 为空数组，不会向下游暴露任何变量`);
      }
    } else {
      err(`code 节点 ${label} 的 data.outputs 必须是字典（v0.7.0：{var: {children, type}}）或数组，当前为 ${typeof outs}`);
    }
  }
}

function collectNodeOutputs(nodes) {
  // nodeId -> Set<string>
  const outputs = {};
  for (const nid of Object.keys(nodes)) {
    outputs[nid] = new Set();
  }

  for (const [nid, info] of Object.entries(nodes)) {
    const data = info.raw.data || {};
    const ntype = info.type;

    // 显式 outputs
    const outs = data.outputs;
    if (Array.isArray(outs)) {
      // end 节点数组形式 [{variable, value_selector, value_type}, ...]
      for (const o of outs) {
        if (isPlainObject(o) && typeof o.variable === 'string') {
          outputs[nid].add(o.variable);
        }
      }
    } else if (isPlainObject(outs)) {
      // code 节点字典形式 {var_name: {children, type}}
      for (const k of Object.keys(outs)) {
        outputs[nid].add(k);
      }
    }

    // parameter-extractor 节点的每个 parameter.name
    if (ntype === 'parameter-extractor') {
      const params = data.parameters || [];
      if (Array.isArray(params)) {
        for (const p of params) {
          if (isPlainObject(p) && typeof p.name === 'string') {
            outputs[nid].add(p.name);
          }
        }
      }
    }

    // 内置 outputs
    if (ntype === 'llm') {
      outputs[nid].add('text');
      outputs[nid].add('usage');
      outputs[nid].add('finish_reason');
    }
    if (ntype === 'knowledge-retrieval') {
      outputs[nid].add('result');
      outputs[nid].add('context');
    }
    if (ntype === 'question-classifier') {
      outputs[nid].add('class_name');
      outputs[nid].add('class_id');
    }
    if (ntype === 'agent') {
      outputs[nid].add('text');
      outputs[nid].add('usage');
      outputs[nid].add('finish_reason');
      outputs[nid].add('tool_calls');
    }
    if (ntype === 'http-request') {
      outputs[nid].add('body');
      outputs[nid].add('status_code');
      outputs[nid].add('headers');
    }
    if (ntype === 'code' || ntype === 'template-transform' || ntype === 'variable-aggregator') {
      outputs[nid].add('output');
      outputs[nid].add('result');
    }
    if (ntype === 'iteration') {
      // 官方文档：iteration 对外仅暴露 output（聚合输出数组）；
      // item 仅可在子图内以 {{#<iteration_id>.item#}} 引用。
      // 不存在 result / results 输出变量（旧版技能文档误写，会导致运行时 VariableNotFoundError）
      outputs[nid].add('output');
      outputs[nid].add('item');
    }
    if (ntype === 'document-extractor') {
      outputs[nid].add('text');
    }
    // 定时触发器不产生任何输出变量（官方文档：触发时仅更新系统变量 sys.timestamp）
    // webhook 触发器：data.variables 中声明的每个变量都是输出
    if (ntype === 'trigger-webhook') {
      const vars = data.variables || [];
      if (Array.isArray(vars)) {
        for (const v of vars) {
          if (isPlainObject(v) && typeof v.variable === 'string') {
            outputs[nid].add(v.variable);
          }
        }
      }
    }
    // start 节点：data.variables[].variable 即为本工作流的输入变量，
    // 下游用 value_selector: [<start_id>, <variable>] 引用。
    // （旧版未把 start 变量纳入 outputs，导致每个引用都误报 WARN）
    if (ntype === 'start') {
      const vars = data.variables || [];
      if (Array.isArray(vars)) {
        for (const v of vars) {
          if (isPlainObject(v) && typeof v.variable === 'string') {
            outputs[nid].add(v.variable);
          }
        }
      }
    }
  }

  return outputs;
}

function checkUniqueIds(nodes, edges) {
  const seenN = new Set();
  for (const nid of Object.keys(nodes)) {
    if (seenN.has(nid)) err(`节点 ID 重复：${nid}`);
    seenN.add(nid);
    if (RESERVED_NODE_IDS.has(nid)) err(`节点 ID 与保留字冲突：${nid}`);
  }

  const seenE = new Set();
  for (const e of edges) {
    const eid = e.id;
    if (!eid) {
      warn('某条边缺少 id 字段');
      continue;
    }
    if (seenE.has(eid)) err(`边 ID 重复：${eid}`);
    seenE.add(eid);
  }
}

function checkEdgeEndpoints(edges, nodes) {
  // nodeId -> string[]
  const inEdges = {};
  const outEdges = {};
  for (const nid of Object.keys(nodes)) {
    inEdges[nid] = [];
    outEdges[nid] = [];
  }

  for (const e of edges) {
    const src = e.source;
    const tgt = e.target;
    if (!(src in nodes)) {
      err(`边 ${e.id} 源节点不存在：${src}`);
      continue;
    }
    if (!(tgt in nodes)) {
      err(`边 ${e.id} 目标节点不存在：${tgt}`);
      continue;
    }
    inEdges[tgt].push(src);
    outEdges[src].push(tgt);
  }

  return { inEdges, outEdges };
}

function checkEdgeEnvelope(edges) {
  for (const e of edges) {
    const eid = e.id || '(unknown)';
    const missingTop = REQUIRED_EDGE_ENVELOPE_KEYS.filter(k => !(k in e));
    if (missingTop.length > 0) {
      err(`边 ${eid} 缺少顶层字段：${JSON.stringify(missingTop)}（v0.7.0+ 必需）`);
    }
    if (e.type !== undefined && e.type !== 'custom') {
      err(`边 ${eid} 顶层 type 必须是 'custom'，当前为 ${JSON.stringify(e.type)}`);
    }

    const data = e.data;
    if (!isPlainObject(data)) {
      err(`边 ${eid} 缺少 data 字典`);
      continue;
    }
    const missingData = REQUIRED_EDGE_DATA_KEYS.filter(k => !(k in data));
    if (missingData.length > 0) {
      err(`边 ${eid} data 缺少字段：${JSON.stringify(missingData)}（v0.7.0+ 必需）`);
    }
    const missingDataType = REQUIRED_EDGE_DATA_TYPE_KEYS.filter(k => !(k in data));
    if (missingDataType.length > 0) {
      err(`边 ${eid} data 缺少字段：${JSON.stringify(missingDataType)}`);
    }

    // ⚠️ 经验教训：isInLoop / loop_id 在 Dify 1.x 实际导出样例中完全缺省。
    // 如果以默认值形式出现（false / null），在某些 Dify 版本（特别是 1.16.1）
    // 会导致画布 React 组件 useMemo 渲染崩溃：
    //   TypeError: Cannot read properties of undefined (reading 'map') at Object.ol [as useMemo]
    // 因此校验器只警告、不报错，但明确提示生成时应当整字段删除。
    if ('isInLoop' in data && (data.isInLoop === false || data.isInLoop === null)) {
      warn(
        `边 ${eid} data.isInLoop 出现了默认值 ${JSON.stringify(data.isInLoop)}。` +
        `Dify 1.x 真实导出中此字段完全缺省；保留 false 会导致部分版本的画布渲染崩溃 ` +
        `（Cannot read properties of undefined (reading 'map')）。请直接整字段删除`
      );
    }
    if ('loop_id' in data && (data.loop_id === null || data.loop_id === '')) {
      warn(
        `边 ${eid} data.loop_id 出现了空值 ${JSON.stringify(data.loop_id)}。` +
        `Dify 1.x 真实导出中此字段完全缺省；保留 null 会导致部分版本的画布渲染崩溃。` +
        `请直接整字段删除`
      );
    }
  }
}

function checkEndpointClosure(nodes, inEdges, outEdges) {
  // 在 v0.7.0+ 格式中，节点 ID 是时间戳，需要通过 data.type 识别入口 / 出口节点
  const entryNodeTypes = new Set(['start', 'trigger-schedule', 'trigger-webhook']);
  const exitNodeTypes = new Set(['end', 'answer']);
  const entryNodes = [];
  const exitNodes = [];
  for (const [nid, info] of Object.entries(nodes)) {
    const t = info.type;
    if (entryNodeTypes.has(t)) entryNodes.push(nid);
    if (exitNodeTypes.has(t)) exitNodes.push(nid);
  }

  for (const nid of entryNodes) {
    if (inEdges[nid].length > 0) {
      err(`入口节点 ${nid} (${nodes[nid].type}) 存在入边：${JSON.stringify(inEdges[nid])}`);
    }
  }
  for (const nid of exitNodes) {
    if (outEdges[nid].length > 0) {
      err(`出口节点 ${nid} (${nodes[nid].type}) 存在出边：${JSON.stringify(outEdges[nid])}`);
    }
  }

  // 收集所有 iteration 内节点（extent: parent 或 data.isInIteration: true）
  const iterationInnerNodes = new Set();
  for (const [nid, info] of Object.entries(nodes)) {
    if (info.raw.extent === 'parent') {
      iterationInnerNodes.add(nid);
    } else {
      const data = info.raw.data || {};
      if (data.isInIteration === true) {
        iterationInnerNodes.add(nid);
      }
    }
  }

  // 注释节点（custom-note）：画布说明卡片，不参与运行 —— 无入边/出边属正常，豁免「孤立」判定
  const noteNodes = new Set(
    Object.entries(nodes)
      .filter(([, info]) => info.raw && info.raw.type === NOTE_NODE_TYPE)
      .map(([nid]) => nid)
  );

  const skipSet = new Set([...entryNodes, ...exitNodes, ...iterationInnerNodes, ...noteNodes]);
  for (const nid of Object.keys(nodes)) {
    if (skipSet.has(nid)) continue;
    if (inEdges[nid].length === 0) err(`节点 ${nid} 没有入边（孤立）`);
    if (outEdges[nid].length === 0) err(`节点 ${nid} 没有出边（终止于自己）`);
  }
}

function checkTriggerNodes(graph, nodes) {
  if (!graph || !Array.isArray(graph.nodes)) return;
  let scheduleCount = 0;

  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    const data = n.data || {};
    const nid = n.id || '(unknown)';

    if (data.type === 'trigger-schedule') {
      scheduleCount += 1;
      // 结构来源：dify 1.16.1 web/app/components/workflow/nodes/trigger-schedule/types.ts
      // 字段必须平铺在 data 上，任何嵌套（如 data.config.mode）都会导致前端渲染崩溃
      if (isPlainObject(data.config)) {
        err(
          `节点 ${nid} (trigger-schedule) 的调度配置被嵌套在 data.config 下。` +
          `Dify 1.16 要求 mode/cron_expression/timezone/frequency/visual_config 平铺在 data 上，` +
          `嵌套写法会导致画布渲染崩溃（TypeError: Cannot read properties of undefined (reading 'map')）`
        );
      }
      if (!SCHEDULE_MODES.has(data.mode)) {
        err(`节点 ${nid} (trigger-schedule) data.mode 必须是 'cron' 或 'visual'，当前为 ${JSON.stringify(data.mode)}`);
      } else if (data.mode === 'cron') {
        const cron = data.cron_expression;
        if (typeof cron !== 'string' || cron.trim() === '') {
          err(`节点 ${nid} (trigger-schedule) cron 模式必须提供 data.cron_expression`);
        } else {
          const fields = cron.trim().split(/\s+/);
          if (fields.length < CRON_FIELD_COUNT) {
            err(`节点 ${nid} (trigger-schedule) cron_expression 应为 5 字段标准格式（分 时 日 月 周），当前 "${cron}"`);
          }
        }
      } else {
        if (!SCHEDULE_FREQUENCIES.has(data.frequency)) {
          err(
            `节点 ${nid} (trigger-schedule) visual 模式必须提供 data.frequency ` +
            `(hourly/daily/weekly/monthly)，当前为 ${JSON.stringify(data.frequency)}`
          );
        }
        if (!isPlainObject(data.visual_config)) {
          err(`节点 ${nid} (trigger-schedule) visual 模式必须提供 data.visual_config`);
        } else {
          if (data.frequency === 'weekly' && !Array.isArray(data.visual_config.weekdays)) {
            err(`节点 ${nid} (trigger-schedule) weekly 频率必须提供 visual_config.weekdays 数组`);
          }
          if (data.frequency === 'monthly' && !Array.isArray(data.visual_config.monthly_days)) {
            err(`节点 ${nid} (trigger-schedule) monthly 频率必须提供 visual_config.monthly_days 数组`);
          }
          if (data.frequency === 'hourly' && typeof data.visual_config.on_minute !== 'number') {
            err(`节点 ${nid} (trigger-schedule) hourly 频率必须提供 visual_config.on_minute 数字`);
          }
          if ((data.frequency === 'daily' || data.frequency === 'weekly' || data.frequency === 'monthly')
              && typeof data.visual_config.time !== 'string') {
            err(`节点 ${nid} (trigger-schedule) ${data.frequency} 频率必须提供 visual_config.time（如 '8:00 AM'）`);
          }
        }
      }
      if (typeof data.timezone !== 'undefined' && typeof data.timezone !== 'string') {
        err(`节点 ${nid} (trigger-schedule) data.timezone 必须是字符串（IANA 时区，如 Asia/Shanghai）`);
      }
      // ⚠️ Dify 1.16 已知 bug（Issue #12580）：frequency / visual_config 必须显式声明，
      // 否则前端 React useMemo 渲染崩溃（Cannot read properties of undefined (reading 'map')）。
      // cron 模式下应写 frequency: null + visual_config: {}；visual 模式下要填具体值。
      if (!('frequency' in data)) {
        err(
          `节点 ${nid} (trigger-schedule) 缺少 data.frequency 字段。` +
          `Dify 1.16 已知 bug：缺此字段会导致画布 React useMemo 崩溃（Cannot read properties of undefined (reading 'map')）。` +
          `cron 模式下应显式写 frequency: null；visual 模式下应写 hourly/daily/weekly/monthly`
        );
      } else if (data.frequency !== null && !SCHEDULE_FREQUENCIES.has(data.frequency)) {
        err(
          `节点 ${nid} (trigger-schedule) data.frequency 值异常：${JSON.stringify(data.frequency)}` +
          `（合法值：null / hourly / daily / weekly / monthly）`
        );
      }
      if (!('visual_config' in data)) {
        err(
          `节点 ${nid} (trigger-schedule) 缺少 data.visual_config 字段。` +
          `Dify 1.16 已知 bug：缺此字段会导致画布 React useMemo 崩溃。` +
          `cron 模式下应显式写 visual_config: {}；visual 模式下应填写 time/weekdays/monthly_days/on_minute 等`
        );
      } else if (!isPlainObject(data.visual_config)) {
        err(`节点 ${nid} (trigger-schedule) data.visual_config 必须是字典`);
      }
    }

    if (data.type === 'trigger-webhook') {
      // 结构来源：dify 1.16.1 web/app/components/workflow/nodes/trigger-webhook/types.ts（字段平铺）
      if (isPlainObject(data.config)) {
        err(`节点 ${nid} (trigger-webhook) 的配置被嵌套在 data.config 下，必须平铺在 data 上（method/content_type/headers/params/body/async_mode/status_code/response_body）`);
      }
      if (!data.method) {
        warn(`节点 ${nid} (trigger-webhook) 未提供 data.method（GET/POST/...）`);
      }
    }
  }

  if (scheduleCount > 1) {
    err(`定时触发器（trigger-schedule）最多只能有 1 个，当前有 ${scheduleCount} 个`);
  }
}

function checkNoNestedIterations(graph, nodes) {
  // 🚫 HARD-GATE：Dify 1.16.1 DSL 禁止 iteration-in-iteration / loop-in-loop 嵌套。
  // 业务上需要嵌套时必须先展平父项的子项数组，再走单一 iteration。
  if (!graph || !Array.isArray(graph.nodes)) return;
  const nodeById = {};
  for (const n of graph.nodes) {
    if (n && typeof n === 'object' && n.id) nodeById[n.id] = n;
  }

  const iterationIds = new Set();
  for (const n of graph.nodes) {
    if (!n || !n.data) continue;
    if (n.data.type === 'iteration' || n.data.type === 'loop') {
      iterationIds.add(n.id);
    }
  }

  // 构造 parent 映射：nodeId -> parentId（直接父）
  const directParent = {};
  for (const n of graph.nodes) {
    if (n && typeof n === 'object' && n.id && n.parentId) {
      directParent[n.id] = n.parentId;
    }
  }

  // 对每个 iteration / loop 节点，沿 parentId 上溯至根；
  // 任何祖先也是 iteration / loop 即视为嵌套 → 硬报错。
  for (const iid of iterationIds) {
    const chain = [];
    let cur = directParent[iid] || null;
    let depth = 0;
    const seen = new Set([iid]); // 防止 parent 链成环
    while (cur && !seen.has(cur) && depth < 50) {
      seen.add(cur);
      chain.push(cur);
      if (iterationIds.has(cur)) {
        // 找到祖先 iteration / loop → 嵌套
        const ancestorType = (nodeById[cur] && nodeById[cur].data && nodeById[cur].data.type) || 'iteration';
        const selfType = (nodeById[iid] && nodeById[iid].data && nodeById[iid].data.type) || 'iteration';
        err(
          `【HARD-GATE】检测到 ${selfType} 节点 ${iid} 是 ${ancestorType} 节点 ${cur} 的后代节点，` +
          `违反「禁止 iteration / loop 嵌套」硬约束（嵌套链路：${iid} ← ... ← ${cur}）。` +
          `Dify 1.16.1 DSL 不支持这种多层结构。请改为「展平模式（flatten-then-iterate）」：` +
          `在 iteration 上游加一个 code 节点，把 (父项, 子项) 笛卡尔积展平成 flat_records[]，` +
          `工作流中只保留单一 iteration 遍历该数组；详见 loop-iteration/SKILL.md 的 HARD-GATE 章节`
        );
        break;
      }
      cur = directParent[cur] || null;
      depth += 1;
    }
  }
}

function checkIterationStructure(graph, nodes, edges) {
  if (!graph || !Array.isArray(graph.nodes)) return;
  const nodeById = {};
  for (const n of graph.nodes) {
    if (n && typeof n === 'object' && n.id) nodeById[n.id] = n;
  }

  const iterationNodes = graph.nodes.filter(n => n && n.data && n.data.type === 'iteration');

  for (const it of iterationNodes) {
    const iid = it.id;
    const data = it.data || {};

    if (typeof data.start_node_id !== 'string' || !data.start_node_id) {
      err(`迭代节点 ${iid} 缺少 data.start_node_id`);
      continue;
    }
    const startNode = nodeById[data.start_node_id];
    if (!startNode) {
      err(`迭代节点 ${iid} 的 start_node_id 指向不存在的节点：${data.start_node_id}`);
      continue;
    }

    // 收集该迭代的全部子节点
    const children = graph.nodes.filter(n => n && n.parentId === iid);
    const startChildren = children.filter(
      n => n.type === ITERATION_START_TOP_TYPE && n.data && n.data.type === 'iteration-start'
    );

    if (startChildren.length === 0) {
      // 旧版（Dify 0.x 导出）模式：首个真实子节点带 data.isIterationStart: true，且存在 容器→子节点 边
      const legacyStart = startNode.data && startNode.data.isIterationStart === true;
      if (legacyStart) {
        warn(
          `迭代节点 ${iid} 使用旧版结构（首个真实节点 isIterationStart）。` +
          `建议迁移到 Dify 1.x 现代结构：添加专用 custom-iteration-start 子节点并将 start_node_id 指向它`
        );
      } else {
        err(
          `迭代节点 ${iid} 缺少专用 iteration-start 子节点（顶层 type: custom-iteration-start，` +
          `parentId 指向迭代容器，start_node_id 指向该伪节点）。Dify 1.x 画布依赖该节点渲染迭代入口`
        );
      }
    } else {
      if (startChildren.length > 1) {
        err(`迭代节点 ${iid} 有 ${startChildren.length} 个 iteration-start 子节点，只能有 1 个`);
      }
      const startChild = startChildren[0];
      if (startChild.id !== data.start_node_id) {
        err(
          `迭代节点 ${iid} 的 start_node_id(${data.start_node_id}) 应指向 iteration-start 子节点(${startChild.id})`
        );
      }
      // 现代模式下，不允许再出现 容器→子节点 直连边
      for (const e of edges) {
        if (e.source === iid && children.some(c => c.id === e.target)) {
          err(
            `边 ${e.id} 从迭代容器 ${iid} 直连子节点 ${e.target}。` +
            `现代结构中子图入口边应从 iteration-start 节点出发，请删除容器直连边`
          );
        }
      }
    }

    // 容器字段
    if (!ITERATION_ERROR_MODES.has(data.error_handle_mode)) {
      if (typeof data.error_handle_mode === 'undefined') {
        warn(`迭代节点 ${iid} 未设置 error_handle_mode（默认 terminated，采集类场景建议 remove-abnormal-output）`);
      } else {
        warn(`迭代节点 ${iid} error_handle_mode 值异常：${JSON.stringify(data.error_handle_mode)}（合法值：terminated / continue-on-error / remove-abnormal-output）`);
      }
    }
    if (typeof data.is_parallel !== 'boolean') {
      warn(`迭代节点 ${iid} 建议显式设置 data.is_parallel: false`);
    }
    // iterator_input_type 字段为可选（不是必需）：
    // Dify 1.16.1 中缺省也能正常渲染；建议按上游迭代数组的元素类型显式声明以增强兼容性。
    if (!data.iterator_input_type) {
      warn(
        `迭代节点 ${iid} 未声明 data.iterator_input_type。` +
        `该字段可选（array[object] / array[string] / array[number] / array[file]），` +
        `建议按上游迭代数组的元素类型显式声明`
      );
    }

    // 子节点元数据
    for (const c of children) {
      const cid = c.id;
      if (c.type !== ITERATION_START_TOP_TYPE) {
        const cd = c.data || {};
        if (cd.isInIteration !== true) {
          err(`迭代子节点 ${cid} 缺少 data.isInIteration: true`);
        }
        if (cd.iteration_id !== iid) {
          err(`迭代子节点 ${cid} 的 data.iteration_id 应为 '${iid}'，当前为 ${JSON.stringify(cd.iteration_id)}`);
        }
        if (c.extent !== 'parent') {
          warn(`迭代子节点 ${cid} 建议携带顶层 extent: parent`);
        }
        if (typeof c.zIndex === 'number' && c.zIndex < 1002) {
          warn(`迭代子节点 ${cid} zIndex 应为 1002（低于迭代容器层级会导致渲染错位），当前为 ${c.zIndex}`);
        }
      } else {
        // iteration-start 伪节点
        const cd = c.data || {};
        if (cd.isInIteration !== true) {
          err(`iteration-start 节点 ${cid} 缺少 data.isInIteration: true`);
        }
        if (cd.title !== '') {
          warn(`iteration-start 节点 ${cid} data.title 应为空字符串`);
        }
        if (typeof c.zIndex === 'number' && c.zIndex < 1002) {
          warn(`iteration-start 节点 ${cid} zIndex 应为 1002，当前为 ${c.zIndex}`);
        }
      }
    }
  }
}

function checkIterationInput(graph, nodes) {
  // 迭代次数 = iterator_selector 指向的数组长度。聚合器汇聚互斥分支时输出形态不稳定
  // （[r1,r2,r3] / [[r1,r2,r3]] / [[...], null]），直连 iteration 会导致「N 条只循环 1 次」。
  if (!graph || !Array.isArray(graph.nodes)) return;
  for (const n of graph.nodes) {
    if (!n || typeof n !== 'object') continue;
    const data = n.data || {};
    if (data.type !== 'iteration') continue;
    const nid = n.id || '(unknown)';
    const sel = data.iterator_selector;
    if (!Array.isArray(sel) || sel.length < 2 || typeof sel[0] !== 'string') {
      err(`迭代节点 ${nid} 的 iterator_selector 缺失或非法（应为 [节点id, 变量名]）`);
      continue;
    }
    const src = nodes[sel[0]];
    if (!src) {
      err(`迭代节点 ${nid} 的 iterator_selector 指向不存在的节点：${sel[0]}`);
      continue;
    }
    if (src.type === 'variable-aggregator') {
      err(
        `迭代节点 ${nid} 的 iterator_selector 直接指向 variable-aggregator（${sel[0]}）。` +
        `聚合器汇聚 if-else 互斥分支时输出形态不稳定（可能是 [r1,r2,r3]，也可能是 [[r1,r2,r3]] 或 [[...], null]），` +
        `而迭代次数 = 数组长度 ⇒ 会表现为「N 条输入只循环 1 次」且子图内 item.xxx 取空。` +
        `请改为「聚合器 → code 展平节点 → iteration」：新增 code 节点递归展平并过滤，` +
        `iterator_selector 指向该 code 节点的数组输出`
      );
    }
  }
}

function checkValueSelectorReferences(graph, nodeOutputs, nodes) {
  const SELECTOR_KEYS = [
    'value_selector',
    'iterator_selector',
    'output_selector',
    'variable_selector',
    'query_variable_selector',
  ];

  function checkRef(refNid, refVar, loc) {
    if (refNid === 'sys') return; // 系统变量，跳过
    if (!(refNid in nodeOutputs)) {
      err(`${loc} 引用了不存在的上游节点：${refNid}`);
      return;
    }
    // iteration 对外仅 output / item；.results / .result 是历史误写，运行时会抛 VariableNotFoundError
    if (nodes[refNid] && nodes[refNid].type === 'iteration' && !ITERATION_BUILTIN_OUTPUTS.has(refVar)) {
      err(
        `${loc} 引用了迭代节点 ${refNid}.${refVar}：iteration 对外输出变量只有 ` +
        `output（聚合数组）；item 仅可在子图内引用。请改为 ${refNid}.output`
      );
      return;
    }
    if (!nodeOutputs[refNid].has(refVar)) {
      warn(`${loc} 引用 ${refNid}.${refVar} 未在 outputs 显式声明（可能是内置）`);
    }
  }

  function walk(obj, nid, path) {
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        walk(obj[i], nid, `${path}[${i}]`);
      }
      return;
    }
    if (!isPlainObject(obj)) return;

    for (const key of SELECTOR_KEYS) {
      const v = obj[key];
      if (Array.isArray(v) && v.length >= 2 &&
          typeof v[0] === 'string' && typeof v[1] === 'string') {
        checkRef(v[0], v[1], `节点 ${nid}.${path}.${key}`);
      }
    }

    for (const [k, v] of Object.entries(obj)) {
      walk(v, nid, path ? `${path}.${k}` : k);
    }
  }

  for (const n of graph.nodes || []) {
    const nid = n.id;
    const data = n.data || {};
    walk(data, nid, 'data');

    // prompt_template 中的 {{#node_id.var#}}
    const promptTemplate = data.prompt_template || [];
    if (Array.isArray(promptTemplate)) {
      for (const msg of promptTemplate) {
        if (isPlainObject(msg) && typeof msg.text === 'string') {
          PROMPT_VAR_PATTERN.lastIndex = 0;
          let m;
          while ((m = PROMPT_VAR_PATTERN.exec(msg.text)) !== null) {
            checkRef(m[1], m[2], `节点 ${nid}.prompt_template`);
          }
        }
      }
    }

    // template-transform 的 template（{{ var }}）
    if (typeof data.template === 'string') {
      const tmplVars = new Set();
      TEMPLATE_VAR_PATTERN.lastIndex = 0;
      let m;
      while ((m = TEMPLATE_VAR_PATTERN.exec(data.template)) !== null) {
        tmplVars.add(m[1]);
      }
      const declared = new Set();
      const variables = data.variables || [];
      if (Array.isArray(variables)) {
        for (const v of variables) {
          if (isPlainObject(v) && typeof v.variable === 'string') {
            declared.add(v.variable);
          }
        }
      }
      for (const v of tmplVars) {
        if (!declared.has(v)) {
          warn(`节点 ${nid}.template 引用了未声明的变量 ${v}`);
        }
      }
    }
  }
}

function checkSourceHandleConsistency(graph, nodes) {
  const validHandles = {};
  for (const [nid, info] of Object.entries(nodes)) {
    const ntype = info.type;
    const data = info.raw.data || {};

    if (ntype === 'if-else') {
      // Dify if-else 支持 else-if 多分支（不是只有 true/false 两分支）：
      //   第 1 个 case_id 固定为字符串 'true'，其余 case_id 为 UUID，兜底分支固定为 'false'。
      //   因此合法 handle = {true, false} ∪ {cases[].case_id}。
      const cases = data.cases || [];
      const set = new Set(['true', 'false']);
      if (Array.isArray(cases)) {
        for (const c of cases) {
          if (isPlainObject(c) && typeof c.case_id !== 'undefined') {
            set.add(String(c.case_id));
          }
        }
      }
      validHandles[nid] = set;
    } else if (ntype === 'switch') {
      const cases = data.cases || [];
      const set = new Set();
      if (Array.isArray(cases)) {
        for (const c of cases) {
          if (isPlainObject(c) && typeof c.case_id !== 'undefined') {
            set.add(String(c.case_id));
          }
        }
      }
      validHandles[nid] = set;
    } else if (ntype === 'question-classifier') {
      const cats = data.categories || [];
      const set = new Set();
      if (Array.isArray(cats)) {
        for (const c of cats) {
          if (isPlainObject(c) && typeof c.name === 'string') {
            set.add(c.name);
          }
        }
      }
      validHandles[nid] = set;
    }
  }

  for (const e of graph.edges || []) {
    const src = e.source;
    if (!(src in validHandles)) continue;
    const sh = e.sourceHandle;
    if (sh === null || sh === undefined) {
      warn(`边 ${e.id} 源 ${src} 是分支节点但未指定 sourceHandle`);
      continue;
    }
    if (!validHandles[src].has(String(sh))) {
      err(
        `边 ${e.id} sourceHandle=${JSON.stringify(sh)} 与源节点 ${src} 的合法 case_id ` +
        `${JSON.stringify([...validHandles[src]])} 不一致`
      );
    }
  }
}

function checkReachability(nodes, outEdges) {
  // 在 v0.7.0+ 格式中，节点 ID 是时间戳，需要通过 data.type 识别入口 / 出口
  const entryNodeTypes = new Set(['start', 'trigger-schedule', 'trigger-webhook']);
  const exitNodeTypes = new Set(['end', 'answer']);
  let entryNode = null;
  let exitNode = null;
  for (const [nid, info] of Object.entries(nodes)) {
    if (entryNodeTypes.has(info.type) && !entryNode) entryNode = nid;
    if (exitNodeTypes.has(info.type) && !exitNode) exitNode = nid;
  }
  if (!entryNode || !exitNode) return;

  const visited = new Set();
  const stack = [entryNode];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const nxt of outEdges[cur] || []) {
      stack.push(nxt);
    }
  }
  if (!visited.has(exitNode)) {
    err(`从入口 (${entryNode}) 出发不可达出口 (${exitNode}) 节点`);
  }
}

// ---------- 主流程 ----------

function main() {
  const argv = process.argv.slice(2);
  if (argv.length !== 1) {
    console.error('用法：node validate_dsl.js <workflow.yml>');
    process.exit(2);
  }
  const filePath = path.resolve(argv[0]);
  if (!fs.existsSync(filePath)) {
    console.error(`文件不存在：${filePath}`);
    process.exit(2);
  }

  let data;
  try {
    data = loadYaml(filePath);
  } catch (e) {
    if (e.name === 'YAMLException') {
      console.error(`[FAIL] YAML 语法错误：${e.message}`);
    } else {
      console.error(`[FAIL] 加载失败：${e.message}`);
    }
    process.exit(1);
  }
  console.log(`[OK] YAML 语法合法：${filePath}`);

  checkTopStructure(data);
  if (errors.length > 0) {
    for (const e of errors) console.error(`[FAIL] ${e}`);
    process.exit(1);
  }
  console.log('[OK] 顶层结构完整');

  checkVersion(data);
  checkApp(data);
  checkAppDescription(data);
  if (errors.length > 0) {
    for (const e of errors) console.error(`[FAIL] ${e}`);
    process.exit(1);
  }
  console.log(`[OK] version ${data.version} 合规`);
  console.log(`[OK] app 元数据完整（icon_type/use_icon_as_answer_icon）`);
  console.log(`[OK] app.description 长度 ${(data.app.description || '').length} 字符（≤ ${DESCRIPTION_WARN_CHARS} 建议 / ≤ ${DESCRIPTION_MAX_CHARS} 上限）`);

  const workflow = data.workflow || {};
  const graph = checkWorkflowStructure(workflow);
  if (!graph || errors.length > 0) {
    for (const e of errors) console.error(`[FAIL] ${e}`);
    process.exit(1);
  }
  console.log('[OK] workflow 结构完整（graph.viewport/rag_pipeline_variables）');

  const nodes = collectNodes(graph);
  const edges = graph.edges || [];
  const nodeOutputs = collectNodeOutputs(nodes);
  const noteTotal = graph.nodes.filter(n => n && n.type === NOTE_NODE_TYPE).length;
  console.log(`[INFO] 节点数：${Object.keys(nodes).length}，边数：${edges.length}` +
    (noteTotal ? `（其中注释节点 ${noteTotal} 个，不参与连线/运行）` : ''));

  checkNodeEnvelope(graph);
  checkLLMPromptTemplateIds(graph);
  checkCodeNodeSignature(graph);
  checkCodeNodeOutputs(graph);
  checkEdgeEnvelope(edges);
  checkUniqueIds(nodes, edges);
  const { inEdges, outEdges } = checkEdgeEndpoints(edges, nodes);
  checkEndpointClosure(nodes, inEdges, outEdges);
  checkNoteNodes(graph, inEdges, outEdges);
  checkTriggerNodes(graph, nodes);
  checkIterationStructure(graph, nodes, edges);
  checkNoNestedIterations(graph, nodes);
  checkIterationInput(graph, nodes);
  checkValueSelectorReferences(graph, nodeOutputs, nodes);
  checkSourceHandleConsistency(graph, nodes);
  checkReachability(nodes, outEdges);

  if (warnings.length > 0) {
    console.log(`\n[WARN] 发现 ${warnings.length} 个警告：`);
    for (const w of warnings) console.log(`  - ${w}`);
  }

  if (errors.length > 0) {
    console.error(`\n[FAIL] 发现 ${errors.length} 个错误：`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  console.log(`\n[OK] 所有检查通过 ✅（${warnings.length} 个警告）`);
}

main();