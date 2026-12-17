---
name: edge-definition
description: Use after node definition and prompt generation are confirmed. Defines all Dify workflow edges including sequential, branch (if-else/switch), parallel, iteration subgraph, loop-back, and failure paths. Produces 05-edges.md with correct sourceHandle semantics for each branch type.
---

# 边梳理子技能（阶段 5）

`03-nodes.md` 与 `04-prompts.md` 都确认后进行。定义节点之间的**控制流**（连接关系、分支、并行、迭代、失败路径），产出 `05-edges.md`。

完整 YAML 边模板见 [templates/edge-templates.md](../templates/edge-templates.md)，字段级约束见 [dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。

## 何时使用

- 阶段 3（`node-definition`）与阶段 4（`prompt-generation`）都已通过 HI Gate

## 不使用场景

- `03-nodes.md` 或 `04-prompts.md` 还未确认（必须先回到对应阶段）

## Iron Gate（进入本阶段之前）

- ☐ `03-nodes.md` 已落盘且**用户明确确认**
- ☐ `04-prompts.md` 已落盘且**用户明确确认**
- ☐ 节点 ID 命名稳定（不会大改）

**未通过 Iron Gate 不进入本阶段。**

## Dify Edge 结构（v0.7.0+）

```yaml
- data:
    isInIteration: false              # 必须：外部边=false；迭代内边=true
    iteration_id: null                # 必须：外部边=null；迭代内=<iteration_id>
    sourceType: <源节点 data.type>     # 必须
    targetType: <目标节点 data.type>   # 必须
    # 禁止写 isInLoop / loop_id（保留默认值会触发 Dify 1.16.1 画布 useMemo 崩溃）
  id: '1723619551968-source-1723619551969-target'
  source: '1723619551968'
  sourceHandle: source                # 普通节点 source；分支节点 'true'/'false'/<case_id>/<category.name>
  target: '1723619551969'
  targetHandle: target                # 必须
  type: custom                        # 必须
  zIndex: 0                           # 外部边 0；迭代内边 1002
```

- **边 ID**：`<src_id>-<handle>-<tgt_id>-target`（普通边 handle 为 `source`，分支边为 `true` / `false` / `case_id` / `category.name`）
- **`sourceHandle` 必须与源节点的 `case_id` / `category.name` 逐字一致**（Dify 通过 sourceHandle 路由）

## sourceHandle 语义（按节点类型）

| 源节点 type | sourceHandle 取值 | 说明 |
| ----------- | ----------------- | ---- |
| `start` / `end` / `answer` / `llm` / `knowledge-retrieval` / `code` / `template-transform` / `variable-aggregator` / `http-request` / `iteration` / `agent` / `assigner` / `document-extractor` | `source` | 顺序边（`end` / `answer` 通常无出边） |
| `iteration-start` 伪节点（子图入口） | `source` | 边 data `sourceType: iteration-start` |
| `if-else` | `'true'` / `'false'` / 多分支 `case_id`（UUID） | **必须严格匹配 `cases[].case_id`** |
| `switch` | 各 `case_id` 字符串 | **必须严格匹配 `cases[].case_id`** |
| `question-classifier` | 各 `categories[].name` | 必须与分类名一致 |

> ⚠️ 常见错误：`if-else` 的 sourceHandle 写成 `case_true` / `yes`，或 `switch` 写成 `case_xxx`（带前缀），都会导致分支不触发。

## 基本连接结构

> 以下为结构示意，完整 YAML 见 [templates/edge-templates.md](../templates/edge-templates.md)。

### 1. 顺序边

`start → document-extractor → llm → end`，每条边 `sourceHandle: source`，`data.isInIteration: false`、`iteration_id: null`、`zIndex: 0`。

### 2. if-else 条件分支

```yaml
# 节点 cases[0].case_id = 'true' → 分支边 sourceHandle: 'true'
- data:
    isInIteration: false
    iteration_id: null
    sourceType: if-else
    targetType: llm
  id: '1723619551969-true-1723619551970-target'
  source: '1723619551969'
  sourceHandle: 'true'                # 字符串，必须带引号
  target: '1723619551970'
  targetHandle: target
  type: custom
  zIndex: 0
```

`'false'` 分支同理（YAML 中必须带引号）。多分支时第 2 个及以后 case 使用 UUID `case_id`，兜底分支用 `'false'`（见 [dify-dsl-compatibility.md §13](../dify-dsl-compatibility.md)）。

### 3. switch 多分支

每条边 `sourceHandle` 严格等于对应 `cases[].case_id`。

### 4. question-classifier 多分支

每条边 `sourceHandle` 严格等于对应 `categories[].name`。

### 5. 并行分支 + 汇聚

上游节点同时连到多个并行任务，各并行任务必须汇合到 `variable-aggregator`，再由 aggregator 流向 `end`（否则下游缺输入）。

### 6. 迭代子图（Dify 1.16.1 现代结构）

```yaml
# 入口边：iteration-start 伪节点 → 子图第一个真实节点
- data:
    isInIteration: true
    iteration_id: '1723619551968'
    sourceType: iteration-start       # 固定为 iteration-start
    targetType: code
  id: 1723619551968start-source-1723619551969-target
  source: 1723619551968start          # 伪节点 ID：容器 ID + "start"
  sourceHandle: source
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 1002                        # 子图内边固定 1002

# 出口边：iteration → 下一个外部节点
- data:
    isInIteration: false
    iteration_id: null
    sourceType: iteration
    targetType: end
  id: 1723619551968-source-1723619551971-target
  source: '1723619551968'
  sourceHandle: source
  target: '1723619551971'
  targetHandle: target
  type: custom
  zIndex: 0
```

- 子图内节点之间的边同样 `isInIteration: true`、`iteration_id: '<iteration_id>'`、`zIndex: 1002`
- **禁止**迭代容器 → 子图节点直连边（0.x 旧写法，与 iteration-start 冲突）
- **禁止**子图节点 → iteration 容器回边（iteration 通过 `output_selector` 捕获子图输出）
- 子图内不需要独立 start / end 节点；子图入口由 `iteration-start` 伪节点承担
- 子图内节点本身需带 `extent: parent` / `parentId` / `zIndex: 1002` 与 `data.isInIteration` / `data.iteration_id`（见 [templates/node-templates.md §14](../templates/node-templates.md)）

### 7. 循环回边

用 `if-else` 条件节点实现：`sourceHandle: 'true'` 回到上游循环入口，`sourceHandle: 'false'` 走退出分支。**必须有 `false` 分支**，否则死循环。

### 8. 失败分支（HTTP 三段式）

`if-else` 路由节点：`'true'` → 成功后续处理节点；`'false'` → 明确失败处理节点（报错 / 跳过 / 重试链路 / 空 `end`）。**失败分支禁止悬空。**

## 执行步骤

### 步骤 1：主路径

从入口节点（start 或 trigger）沿主路径连到出口（end / answer）。

### 步骤 2：分支

加入 if-else / switch / question-classifier 分支，逐条核对 `sourceHandle` 与 `case_id` / `category.name`。

### 步骤 3：并行

识别可并行节点，加入并行边 + `variable-aggregator` 汇聚。

### 步骤 4：循环 / 迭代（按需触发阶段 6.5）

按现代结构画迭代子图边；如需嵌套迭代，先在阶段 3/6.5 改为展平模式。

### 步骤 5：失败分支

为每个 `http-request` 的三段式节点链补齐成功 / 失败边（阶段 7 细化策略，本阶段先占位到明确处理节点）。

### 步骤 6：端点闭合检查

- 每个非入口节点至少一条入边；每个非出口节点至少一条出边（注释节点 / 迭代内节点除外）
- 所有 `edge.source` / `edge.target` 在 `03-nodes.md` 中存在
- 从入口可达所有节点，最终能到达出口节点
- 无孤立节点、无悬空失败分支

### 步骤 7：生成 `05-edges.md`

```markdown
# 05-edges.md — 边梳理

> 本文档定义工作流的控制流：节点之间的连接关系、分支、并行、迭代、失败路径。
> 所有 sourceHandle 值必须与对应节点的 case_id / category.name 严格一致。

## 1. 边总览
| 序号 | 源节点 | sourceHandle | 目标节点 | 类型 | 触发条件 | 说明 |
| ---- | ------ | ------------ | -------- | ---- | -------- | ---- |

## 2. 控制流图（文本版）
```
start
  └─ retriever
       └─ llm_answer
            ├─ [if true] answer
            └─ [if false] error_answer
```

## 3. 分支与并行说明

### 3.1 条件分支（if-else）
| 节点 ID | sourceHandle | 目的节点 | 条件 |
| ------- | ------------ | -------- | ---- |
| if_intent | "true" | handle_query | <条件> |
| if_intent | "false" | handle_unknown | - |

### 3.2 switch / classifier 多分支
| 节点 ID | sourceHandle | 目的节点 |
| ------- | ------------ | -------- |

### 3.3 并行分支
- 起点：<节点>
- 并行任务：<任务 A>、<任务 B>
- 汇聚点：<aggregator>

## 4. 循环与迭代（占位）
> 详见 loop-iteration 阶段输出

## 5. 失败分支（占位）
> 详见 failure-retry 阶段输出

## 6. 端点闭合检查
- [ ] 所有节点至少一条入边（入口节点除外）
- [ ] 所有节点至少一条出边（出口节点除外）
- [ ] 所有 sourceHandle 与源节点 case_id / category.name 一致
- [ ] 所有 edge.source / edge.target 在 03-nodes.md 中存在
- [ ] 不存在孤立节点，最终能到达出口节点
```

路径：`<output_dir>/05-edges.md`

## Verification（Iron Law）

- ☐ 主路径能从入口走到出口
- ☐ 每个 if-else / switch / classifier 分支 sourceHandle 与节点 case_id / category.name 严格一致
- ☐ 并行分支有 aggregator 汇聚
- ☐ 迭代子图使用现代结构（`iteration-start` 入口边、无容器直连边、无回边）
- ☐ 循环 / 迭代有显式退出条件
- ☐ 所有 `http-request` 路由的 `'true'` / `'false'` 分支均有下游节点
- ☐ 端点闭合检查全部通过

## Human-in-the-Loop Gate

> 「边梳理文档已生成：`05-edges.md`。**共 N 条边**。**请逐项确认：① 边的方向是否符合预期；② sourceHandle 是否与节点 case_id 一致（关键）；③ 分支归属是否正确；④ 并行任务的合并点是否合适；⑤ 失败分支是否都有去向。** 如确认无问题请回复"确认"或"OK"。**未经您确认，我不会进入变量流校验。**」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「sourceHandle 随便写」 | Dify 严格匹配，写错分支不触发 |
| 「分支条件差不多」 | 必须与 case_id 逐字一致 |
| 「并行任务不汇聚也行」 | 下游缺输入 |
| 「死循环无所谓」 | 工作流跑挂 |
| 「失败分支后做」 | 本阶段就要先落到明确节点 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 引用未在 `03-nodes.md` 定义的节点 ID | DSL 导入失败 |
| if-else sourceHandle 写成 `yes` / `case_true` | 分支不触发 |
| switch sourceHandle 写成 `case_xxx`（带前缀） | 分支不触发 |
| sourceHandle 与 case_id 拼写不一致 | 分支不触发 |
| if-else 两分支条件重叠 | 同一输入命中两分支 |
| 无汇聚的并行分支 | 下游节点缺输入 |
| 无限循环（无 false 退出分支） | 工作流跑挂 |
| 孤儿节点 / 失败无去向 | 异常直接 500 |
| 边 data 保留 `isInLoop` / `loop_id` | Dify 1.16.1 画布 useMemo 崩溃 |
| 迭代容器直连子节点 / 子节点回边 | 与现代结构冲突、渲染失败 |

## 检查清单

- ☐ 所有边的 source / target 在 `03-nodes.md` 中存在
- ☐ 所有 sourceHandle 与节点 case_id / category.name 严格一致
- ☐ 主路径、分支、并行、循环、失败分支都已梳理
- ☐ 边信封完整（`targetHandle` / `type: custom` / `zIndex` / data 四字段）
- ☐ 端点闭合检查全部通过
- ☐ 文档已落盘到 `05-edges.md`
- ☐ 用户已确认

## 下一步

用户确认后进入 [`variable-flow`](../variable-flow/SKILL.md) 阶段 6（变量流一致性校验）。
