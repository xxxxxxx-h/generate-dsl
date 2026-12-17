# Dify 边 YAML 模板（v0.7.0+ 精确版）

> 适用 Dify 1.16.1 / schema `0.7.0`；完整可导入样例见 [example-simple-workflow.yml](./example-simple-workflow.yml)，字段级约束见 [../dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。
> **关键**：`sourceHandle` 必须与源节点的 `case_id` / `category.name` 严格一致；边 `data` 只写四字段，**禁止写 `isInLoop` / `loop_id`**（保留默认值会触发 Dify 1.16.1 画布 `useMemo` 崩溃）。

---

## 通用结构（边信封）

```yaml
- data:
    isInIteration: false              # 必须：外部边=false；迭代内边=true
    iteration_id: null                # 必须：外部边=null；迭代内=<iteration_id>
    sourceType: <源节点data.type>      # 必须
    targetType: <目标节点data.type>    # 必须
  id: '1723619551968-source-1723619551969-target'
  source: '1723619551968'
  sourceHandle: source                # 普通节点 source；分支节点 'true'/'false'/<case_id>/<category.name>
  target: '1723619551969'
  targetHandle: target                # 必须
  type: custom                        # 必须
  zIndex: 0                           # 外部边 0；迭代内边 1002
```

- 边 ID 推荐 `<src_id>-<handle>-<tgt_id>-target`；`source` / `target` 带引号
- `data.sourceType` / `data.targetType` 必须与节点 `data.type` 一致（`iteration-start` 伪节点写 `sourceType: iteration-start`）
- 顶层 `id` 唯一；`targetHandle: target` 不可省略；`type: custom` 不可省略

---

## sourceHandle 语义速查

| 源节点 type | sourceHandle 取值 | 来源字段 |
| ----------- | ----------------- | -------- |
| 普通节点（start / llm / code / ...） | `source` | 默认顺序边 |
| `iteration-start` 伪节点（子图入口） | `source` | `sourceType: iteration-start` |
| `if-else` | `'true'` / `'false'` / 多分支 UUID | `cases[].case_id` |
| `switch` | 各 `case_id` 字符串 | `cases[].case_id` |
| `question-classifier` | 各 `categories[].name` | `categories[].name` |

> `if-else` 的 `'true'` / `'false'` 必须加引号且不能写成 `yes` / `no` / `case_true`；`switch` 不能给 `case_id` 加 `case_` 前缀；多分支 UUID handle 不加引号。

---

## 1. 顺序边（最简单）

```yaml
- data:
    isInIteration: false
    iteration_id: null
    sourceType: start
    targetType: document-extractor
  id: '1723619551968-source-1723619551969-target'
  source: '1723619551968'
  sourceHandle: source
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 0
```

---

## 2. if-else 条件分支

```yaml
- data:
    isInIteration: false
    iteration_id: null
    sourceType: if-else
    targetType: llm
  id: '1723619551969-true-1723619551970-target'
  source: '1723619551969'
  sourceHandle: 'true'                       # 字符串 'true'
  target: '1723619551970'
  targetHandle: target
  type: custom
  zIndex: 0

- data:
    isInIteration: false
    iteration_id: null
    sourceType: if-else
    targetType: template-transform
  id: '1723619551969-false-1723619551971-target'
  source: '1723619551969'
  sourceHandle: 'false'                      # 字符串 'false'
  target: '1723619551971'
  targetHandle: target
  type: custom
  zIndex: 0
```

多分支 if-else：第 2 个及以后 case 的 `case_id` 为 UUID，分支边 `sourceHandle` 等于该 UUID；兜底仍用 `'false'`。

---

## 3. switch 多分支

```yaml
# 源节点 data.cases[].case_id = chitchat / query / other
- data:
    isInIteration: false
    iteration_id: null
    sourceType: switch
    targetType: llm
  id: '1723619551968-chitchat-1723619551969-target'
  source: '1723619551968'
  sourceHandle: chitchat
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 0
```

---

## 4. question-classifier 多分支

```yaml
# 源节点 data.categories[].name = chitchat / query
- data:
    isInIteration: false
    iteration_id: null
    sourceType: question-classifier
    targetType: llm
  id: '1723619551968-chitchat-1723619551969-target'
  source: '1723619551968'
  sourceHandle: chitchat
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 0
```

---

## 5. 并行分支 + 汇聚

并行任务必须汇合到 `variable-aggregator`，再由 aggregator 流向 end；否则下游缺输入。

```yaml
# 上游 → 任务 A / 任务 B（sourceHandle 按源节点语义填写）
- data:
    isInIteration: false
    iteration_id: null
    sourceType: if-else
    targetType: llm
  id: '1723619551968-true-1723619551969-target'
  source: '1723619551968'
  sourceHandle: 'true'
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 0

# 任务 A → aggregator
- data:
    isInIteration: false
    iteration_id: null
    sourceType: llm
    targetType: variable-aggregator
  id: '1723619551969-source-1723619551971-target'
  source: '1723619551969'
  sourceHandle: source
  target: '1723619551971'
  targetHandle: target
  type: custom
  zIndex: 0

# aggregator → end
- data:
    isInIteration: false
    iteration_id: null
    sourceType: variable-aggregator
    targetType: end
  id: '1723619551971-source-1723619551972-target'
  source: '1723619551971'
  sourceHandle: source
  target: '1723619551972'
  targetHandle: target
  type: custom
  zIndex: 0
```

---

## 6. 迭代子图（Iteration，Dify 1.x 现代结构）

> 现代结构中不存在「迭代容器 → 子图节点」直连边；入口边从专用 `iteration-start` 伪节点出发。子图节点与伪节点的 envelope 见 [node-templates.md §14](./node-templates.md)。

```yaml
# 入口边：iteration-start 伪节点 → 子图第一个真实节点
- data:
    isInIteration: true
    iteration_id: '1723619551968'    # 所属迭代容器 ID
    sourceType: iteration-start      # 固定为 iteration-start
    targetType: code
  id: '1723619551968start-source-1723619551969-target'
  source: 1723619551968start         # 伪节点 ID：容器 ID + "start"
  sourceHandle: source
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 1002                       # 子图内边固定 1002

# 子图内节点之间
- data:
    isInIteration: true
    iteration_id: '1723619551968'
    sourceType: code
    targetType: code
  id: '1723619551969-source-1723619551970-target'
  source: '1723619551969'
  sourceHandle: source
  target: '1723619551970'
  targetHandle: target
  type: custom
  zIndex: 1002

# 出口边：iteration → 下一个外部节点
- data:
    isInIteration: false
    iteration_id: null
    sourceType: iteration
    targetType: end
  id: '1723619551968-source-1723619551971-target'
  source: '1723619551968'
  sourceHandle: source
  target: '1723619551971'
  targetHandle: target
  type: custom
  zIndex: 0
```

**规则**：

- 子图内边（含入口边）`zIndex` 固定 `1002`、`data.isInIteration: true`、`iteration_id` 为容器 ID
- **禁止**迭代容器 → 子图节点直连边（0.x 旧写法）
- **禁止**子图节点 → 迭代容器回边（iteration 通过 `output_selector` 捕获子图输出）
- 子图内不需要独立 start / end 节点；入口由 `iteration-start` 伪节点承担
- 边 `data` 禁止出现 `isInLoop` / `loop_id`

---

## 7. 循环边（Loop）

用 `if-else` 条件节点 + 回到上游的边实现：`'true'` 回到循环入口，`'false'` 走出口。

```yaml
# 条件节点判断后，true 回到循环入口；false 走出口
- data:
    isInIteration: false
    iteration_id: null
    sourceType: if-else
    targetType: llm
  id: '1723619551968-true-1723619551969-target'
  source: '1723619551968'
  sourceHandle: 'true'
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 0
```

> **必须有 `'false'` 退出分支**，否则死循环；禁止 loop-in-loop 嵌套。

---

## 8. 失败分支（HTTP 三段式）

```yaml
# 响应校验 / 路由节点 → 失败处理
- data:
    isInIteration: false
    iteration_id: null
    sourceType: if-else
    targetType: code
  id: '1723619551968-true-1723619551969-target'
  source: '1723619551968'
  sourceHandle: 'true'
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 0

# 成功路径
- data:
    isInIteration: false
    iteration_id: null
    sourceType: if-else
    targetType: llm
  id: '1723619551968-false-1723619551970-target'
  source: '1723619551968'
  sourceHandle: 'false'
  target: '1723619551970'
  targetHandle: target
  type: custom
  zIndex: 0
```

> 失败分支（`'false'`）必须连接到明确的下游节点（报错 / 跳过 / 重试链路 / 空 `end`），禁止悬空。

---

## 边 ID 生成规则

```javascript
function edgeId(srcId, sourceHandle, tgtId) {
  const handle = sourceHandle || 'source';
  return `${srcId}-${handle}-${tgtId}-target`;
}

// 示例：
edgeId('1723619551968', 'source', '1723619551969')   // '1723619551968-source-1723619551969-target'
edgeId('1723619551968', 'true', '1723619551969')      // '1723619551968-true-1723619551969-target'
edgeId('1723619551968', 'false', '1723619551970')     // '1723619551968-false-1723619551970-target'
```

---

## 端点闭合自检

```javascript
const nodes = new Set(workflow.graph.nodes.map(n => n.id));
const inEdges = {};
const outEdges = {};

for (const e of workflow.graph.edges) {
  if (!nodes.has(e.source)) throw new Error(`边源节点不存在: ${e.source}`);
  if (!nodes.has(e.target)) throw new Error(`边目标节点不存在: ${e.target}`);
  inEdges[e.target] = (inEdges[e.target] || 0) + 1;
  outEdges[e.source] = (outEdges[e.source] || 0) + 1;
}

// 入口节点（start / trigger-*）无入边；出口节点（end / answer）无出边
// 除入口 / 出口 / 迭代内节点 / custom-note 外，每个节点至少一条入边和一条出边
```

更完整的自动检查直接运行 [validate_dsl.js](./validate_dsl.js)。

---

## 常见错误

| 错误 | 后果 | 修复 |
| ---- | ---- | ---- |
| 引用未在 `03-nodes.md` 定义的节点 ID | 导入失败 | 检查节点 ID 拼写 |
| if-else sourceHandle 写成 `yes` / `no` | 分支不触发 | 必须 `'true'` / `'false'` |
| switch sourceHandle 写成 `case_xxx` | 分支不触发 | 必须等于 `case_id` |
| question-classifier sourceHandle 与 `category.name` 不一致 | 分支不触发 | 严格匹配 |
| 边缺顶层 `targetHandle: target` | v0.7.0+ 导入失败 | 补齐 |
| 边缺顶层 `type: custom` / `zIndex` | v0.7.0+ 导入失败 | 补齐 |
| 边缺 `data.isInIteration` / `iteration_id` / `sourceType` / `targetType` | v0.7.0+ 解析失败 | 按通用结构补齐 |
| 边保留 `data.isInLoop` / `loop_id` | Dify 1.16.1 画布 useMemo 崩溃 | 整字段删除 |
| 迭代容器 → 子图节点直连边 | 与 iteration-start 入口边冲突 | 入口边从伪节点出发（`sourceType: iteration-start`） |
| 子图内边 `zIndex` 写 0 | 渲染层级错位 | 子图内边固定 `zIndex: 1002` |
| 并行分支无 aggregator | 下游缺输入 | 加 `variable-aggregator` |
| 无限循环 / 失败分支悬空 | 工作流跑挂 / 断流 | 加退出条件与失败处理节点 |
| 边 ID 重复 | DSL 解析失败 | 用 `<src>-<handle>-<tgt>-target` 生成唯一 ID |
