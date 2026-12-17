---
name: node-definition
description: Use after brainstorming is confirmed. Defines every Dify node's id, type, title, position, and data structure (model config, prompt template, variables, outputs). Produces 03-nodes.md as the authoritative reference for edge definition, variable flow check, and DSL generation.
---

# 节点定义子技能（阶段 3）

`02-brainstorm.md` 确认后进行。为工作流中**每个 Dify 节点**写出可被阶段 8 直接消费的定义，产出 `03-nodes.md`。

**YAML 字段真相**：本阶段只定义「设计级」信息；每种节点的精确 YAML 字段结构以 [templates/node-templates.md](../templates/node-templates.md)（v0.7.0+）为准，禁止凭记忆手写旧版字段。字段级硬约束见 [dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。

## 何时使用

- 阶段 2（`brainstorm-design`）已通过 HI Gate
- 需要把业务流落到具体 Dify 节点类型与配置

## 不使用场景

- `02-brainstorm.md` 还未确认
- 用户直接要求生成 DSL（必须回到主流程）

## Iron Gate（进入本阶段之前）

- ☐ `02-brainstorm.md` 已落盘且**用户明确确认**
- ☐ 节点候选清单已列出（来自阶段 2）
- ☐ 关键决策（LLM 选型、检索策略等）已确定

**未通过 Iron Gate 不进入本阶段。**

## Dify 节点目录

| 类别 | type | 用途 |
| ---- | ---- | ---- |
| 流程控制 | `start` / `end` / `answer` | 入口 / 出口 / Chatflow 直接回复 |
| AI | `llm` / `agent` / `knowledge-retrieval` / `question-classifier` / `parameter-extractor` | 调用大模型 / Agent / 知识检索 / 意图分类 / 参数提取 |
| 逻辑 | `if-else` / `switch` / `assigner` | 条件分支 / 多路分支 / 变量赋值 |
| 代码与转换 | `code` / `template-transform` / `variable-aggregator` | 脚本 / Jinja2 模板 / 汇聚多分支 |
| 数据 | `http-request` / `tool` / `document-extractor` | 外部 API / 工具 / 文档解析 |
| 迭代 | `iteration` / `loop` | 遍历数组 / 条件循环（注意禁止嵌套） |
| 触发 | `trigger-schedule` / `trigger-webhook` | 定时 / Webhook 入口（与 `start` 互斥） |
| 注释 | `custom-note` | 画布说明卡片（不参与运行、不连线） |

## 每个节点必须明确的要素

| 要素 | 含义 | 必填 |
| ---- | ---- | ---- |
| `id` | 节点标识：设计文档可用语义化 `snake_case` 便于引用；阶段 8 写入 DSL 时转换为唯一 13 位时间戳字符串并维护映射 | ✅ |
| `type` | Dify 节点类型（`data.type`） | ✅ |
| `position` | 画布坐标 `{x, y}`（从左到右递增 x，y 区分并行分支） | ✅ |
| `title` | 用户可见名（中文友好） | ✅ |
| `desc` | 一句话功能描述 | 推荐 |
| `inputs` | 入参 / 变量引用（`[node_id, var]` 或 `{{#node_id.var#}}`） | 按节点类型 |
| `outputs` | 输出变量清单（内置输出或声明的 outputs） | ✅ |
| 节点类型特定字段 | 模型 / Prompt / 模板 / 代码 / 分支条件 / 超时重试等 | 按节点类型 |

## 关键节点约束摘要

> 精确 YAML 模板见 [templates/node-templates.md](../templates/node-templates.md)；此处只列设计阶段必须拍板的内容。

### start / end

- `mode` 为 `workflow` / `advanced-chat` 时必须有 `start`；使用 `trigger-*` 时不再放 `start`
- `start.variables` 每个变量明确 `variable` / `type` / `label` / `required` / `options` / `max_length`；start 变量即输出
- `end.outputs` 为数组，每项指定 `variable`、`value_selector: [node_id, var]`、`value_type`；Chatflow 用 `answer` 节点回复

### llm（最常用）

- 明确 `provider` + `name` + `mode: chat` + `completion_params`（temperature 等），**不写 API Key**
- `prompt_template` 每条消息必须有 `id`（UUID）；Prompt 正文在阶段 4 产出
- 内置输出：`text`、`usage`、`finish_reason`；需要结构化输出时明确 JSON Schema 与 `structured_output_enabled`
- 避免把所有逻辑塞进一个 LLM；单一职责、每个 LLM 独立提示词

### knowledge-retrieval / question-classifier / parameter-extractor

- 知识检索：明确 `dataset_ids`、`retrieval_mode`、`top_k` / `score_threshold` / rerank 配置；内置输出 `result`、`context`
- 问题分类：`categories[].name` 即分支 handle；内置输出 `class_name`、`class_id`
- 参数提取：每个 `parameters[].name` 即输出字段

### code

- 明确 `code_language`（`python3` 推荐 / `javascript`）、`variables`（输入）、`outputs`（输出字典）与代码逻辑
- **输入契约**：`variables[*].variable` 必须与 `main()` 形参名逐字一致；所有 inputs 必须在函数体内被引用
- **输出契约**：`outputs` 为字典（`{var: {children: null, type}}`）；`main` 返回字典顶层 key 与 outputs 声明一致
- 设计文档阶段必须写出 `main()` 签名与 returns 结构，供阶段 4 / 6 校验

### if-else / switch

- 每个 `case_id` 明确对应条件；`sourceHandle` 必须严格等于 `case_id`（`if-else` 的 `'true'` / `'false'` 带引号；多分支第 2 个起用 UUID，兜底为 `'false'`）
- 分支条件互斥、穷尽；条件变量引用必须能溯源

### http-request（强制 HTTP 三段式）

工作流调用外部 HTTP 接口时，**禁止**用单个 `http-request` 或 `code` 节点 `import requests` 绕过，必须按「**原生请求 → 响应校验 → 后续动作**」设计三个（组）节点：

```
[上游] → http_request（原生请求） → response_validate（code 响应校验，输出 is_valid / error / data） → branch_router（if-else）→ 成功 / 失败分支
```

1. `http_request`：明确 `method` / `url` / `authorization`（无鉴权写 `no-auth`，密钥留空由控制台配置）/ `headers` / `params` / `body`（对象）/ `timeout` / `retry_config` / `ssl_verify: true`
2. `response_validate`：`code`（推荐 python3），入参 `body`（`value_selector: [http_request, body]`）与 `status_code`；覆盖 4 种响应（200+业务成功 / 200+业务错误 / 4xx-5xx / 非 JSON），输出 `is_valid`（boolean）/ `error` / `data`
3. `branch_router`：`if-else` 判断 `is_valid is true`；`'true'` → 成功后续处理，`'false'` → 明确失败处理节点（**禁止悬空**）

字段规范与校验代码见 [dify-dsl-compatibility.md §7](../dify-dsl-compatibility.md)。

### iteration / loop

- 只要业务涉及「对数组每项批量处理」或「条件循环」，阶段 3 必须标明，触发阶段 6.5 执行 [loop-iteration/SKILL.md](../loop-iteration/SKILL.md)
- **禁止 iteration-in-iteration / loop-in-loop 嵌套**；父子数组场景必须设计上游 `code` 节点做展平（`(父项, 子项)` → `flat_records[]`），只保留一层 iteration
- iteration 必须包含唯一 `custom-iteration-start` 伪节点，`start_node_id` 指向它；子节点带 `extent: parent` / `parentId` / `zIndex: 1002` / `data.isInIteration` / `data.iteration_id`；`output_selector` 指向子图末节点输出
- `iterator_selector` 指向能产出确定性一维数组的 `code` 节点，**禁止直连 `variable-aggregator`**

### agent / assigner / 其他

- `agent`：明确 `agent_strategy`、`model`、`tools`、`allowed_tools`（禁止 `type: variable, value: ''`，无工具写 `type: constant, value: []`）、`output_schema`（禁止 `{}`，写 `null` 或明确 schema）
- `variable-aggregator`：并行分支汇聚点，明确 `output_type` 与各分支 `value_selector`
- `template-transform`：Jinja2 模板中 `{{ var }}` 不加 `#`，变量名与 `variables[].variable` 一致
- 敏感信息一律不写入 DSL；占位 ID / dataset_ids / tool 名必须向用户确认实际值

## 节点设计模板

每个节点在 `03-nodes.md` 中用以下结构书写：

```markdown
### 节点 <id>

- **type**: `<type>`
- **title**: <用户可见名>
- **position**: { x: <x>, y: <y> }
- **desc**: <一句话功能>

#### inputs（入参 / 变量引用）
| 变量名 | 来源 | 必填 | 说明 |
| ------ | ---- | ---- | ---- |

#### outputs（出参）
| 变量名 | 类型 | 说明 |
| ------ | ---- | ---- |

#### data（节点配置）
```yaml
<按 templates/node-templates.md 的对应类型填写完整 data>
```

#### 失败处理（占位，阶段 7 填充）
- 行为：<待 failure-retry 阶段确定>
```

## 设计原则

1. **单一职责**：一个节点只做一件事。
2. **命名一致**：`id` 用 `snake_case`（设计文档）/ 时间戳（DSL）；`title` 用中文。
3. **输入最小化**：只接收真正用到的入参。
4. **输出显式化**：列出所有 outputs。
5. **避免巨型 LLM 节点**：能拆「参数提取 + LLM」就拆。
6. **避免硬编码敏感信息**：API Key 在 Dify 控制台配置。
7. **画布坐标规划**：从左到右递增 x，y 区分并行分支，避免重叠。
8. **禁止嵌套**：整张工作流只允许一层 iteration / loop；嵌套需求先展平。

## 输出 `03-nodes.md` 结构

```markdown
# 03-nodes.md — 节点定义

> 本文档定义工作流中所有节点的 id、type、position、data。
> 后续边梳理（05-edges.md）将引用本文的节点 ID。

## 1. 总览
| 节点 ID | type | position | 功能 |
| ------- | ---- | -------- | ---- |

## 2. 节点详情

### 2.1 节点 start
...
### 2.2 节点 retriever
...
### 2.3 节点 llm_answer
...

## 3. 节点依赖关系（数据级）
> 不含控制流；控制流见 05-edges.md

- start → retriever, llm_answer
- retriever → llm_answer
- llm_answer → end

## 4. 失败处理占位（阶段 7 填充）
| 节点 ID | 重试配置 | 降级策略 | 错误变量 |
| ------- | -------- | -------- | -------- |
```

路径：`<output_dir>/03-nodes.md`

## Verification

- ☐ 每个节点的 id、type、position、data 都已定义
- ☐ 所有节点 id 工作流内**唯一**，不与 Dify 保留字冲突
- ☐ 节点依赖闭环：每个 inputs 都能溯源到上游 outputs 或系统变量
- ☐ 包含正确入口 / 出口（start+end、start+answer 或 trigger+end，按 App 类型与触发方式）
- ☐ 画布坐标合理（避免重叠）
- ☐ 所有 `http-request` 已设计响应校验节点 + 路由节点（HTTP 三段式）
- ☐ code 节点已写明 `main()` 签名与 outputs 结构
- ☐ 工作流内不存在 iteration / loop 嵌套

## Human-in-the-Loop Gate

> 「节点定义文档已生成：`03-nodes.md`。**共 N 个节点**。**请逐项确认：① 每个节点的 id 是否与你的预期命名一致；② LLM 节点的 model 配置是否符合选型决策；③ 关键节点的 data 结构是否完整；④ 外部 HTTP 是否采用三段式。** 如确认无问题请回复"确认"或"OK"。**节点 ID 是后续所有阶段的引用锚点，未经您确认我不会进入下一阶段。**」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「节点 ID 先随便起」 | 后续阶段都引用 ID，改动成本高 |
| 「LLM 节点都用一样的 prompt 吧」 | 每个 LLM 节点职责不同 |
| 「画布坐标随便画」 | 重叠导致 Dify UI 不可读 |
| 「dataset_ids 写个占位符吧」 | 用户导入后才知道缺配置 |
| 「HTTP 直接请求再解析就行」 | 必须原生请求 + 响应校验 + 路由三段式 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 节点 ID 重复 / 与保留字冲突 | DSL 导入或解析失败 |
| 所有逻辑塞进一个 LLM 节点 | 难以调试、效果不稳 |
| outputs 不写全 | 下游引用关系混乱 |
| 硬编码 API Key | 安全事故 |
| 忘记入口 / 出口节点 | 工作流无法启动 / 无输出 |
| dataset_ids / tool_name 写占位符 | 用户导入后才发现 |
| iteration 容器里嵌 iteration | Dify DSL 硬约束，校验器拒绝放行 |
| `code` 节点 `import requests` 绕过 `http-request` | 违反 HTTP 三段式；沙箱不支持 / 不可观测 |
| `http-request` 后直接连业务节点 | 4xx/5xx 与业务错误码未被拦截 |

## 检查清单

- ☐ 每个节点的 id、type、position、data 都已定义
- ☐ 所有节点 id 唯一
- ☐ 节点依赖闭环
- ☐ 包含正确的入口 / 出口节点
- ☐ 工作流内不存在 iteration-in-iteration / loop-in-loop 嵌套
- ☐ 每个 `http-request` 节点下游紧跟「响应校验 + 后续动作路由」节点链
- ☐ 文档已落盘到 `03-nodes.md`
- ☐ 用户已确认

## 下一步

用户确认后进入 [`prompt-generation`](../prompt-generation/SKILL.md) 阶段 4（为所有 LLM 节点设计提示词）。
