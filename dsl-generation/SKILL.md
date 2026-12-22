---
name: dsl-generation
description: Use when all upstream design stages (01-requirements through 07-failure-retry) are confirmed by the user. Translates design documents into a Dify-compatible YAML DSL file, runs validation, and emits a usage guide.
---

# DSL 生成与最终输出（阶段 8）

整个流程的**终点**。在所有前置设计文档经过用户确认后，把它们忠实转换为 Dify DSL（YAML），输出 `<workflow-name>.yml`。

**字段真相**：节点/边的精确 YAML 结构见 [templates/node-templates.md](../templates/node-templates.md) 与 [templates/edge-templates.md](../templates/edge-templates.md)；字段级硬约束见 [dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。

## 版本锚定：Dify 1.16.1

- DSL schema version 固定 `version: 0.7.0`
- 节点/边字段以 Dify 1.16.1 源码与实测导出为准：
  - `trigger-schedule` / `trigger-webhook` 字段全部平铺在 `data` 上（不嵌套 `data.config`）
  - `iteration` 使用现代结构：`custom-iteration-start` 伪节点 + 子节点 `extent: parent` / `parentId` / `zIndex: 1002`
  - `code` 节点支持 `python3`（推荐）/ `javascript`
- 如目标 Dify ≠ 1.16.1，从目标实例导出一份工作流核对字段后再生成（见 [references/version-deltas.md](../references/version-deltas.md)）

## 何时使用

- 所有上游设计文档都已用户确认
- 用户已对整体设计最终拍板

**不使用场景**：任一前置文档未确认。

## Iron Gate（HARD-GATE）

**以下条件全部满足前，禁止生成最终 DSL：**

- ☐ 阶段 0 Iron Gate 通过
- ☐ 阶段 1-5 每个 HI Gate 用户已明确确认
- ☐ 阶段 6 变量流一致性校验通过（无失败项）；阶段 6.5 迭代校验（如有）通过
- ☐ 阶段 7 失败处理策略已写入节点设计
- ☐ 工作流内不存在 iteration-in-iteration / loop-in-loop 嵌套
- ☐ `app.description` 为单行一句话摘要（≤ 100 字符）
- ☐ 用户对整体设计最终确认

任一未满足 → 回到对应阶段补齐，再回来生成。

## 关键结构约束（必须遵守）

### 1. Iteration 与 Trigger

- **禁止 iteration / loop 嵌套**：需要嵌套时先用上游 `code` 节点展平 `(父项, 子项)` 为 `flat_records[]`，再用单一 iteration 遍历（展平代码见 [loop-iteration/SKILL.md](../loop-iteration/SKILL.md)）。校验器 `checkNoNestedIterations` 硬报错
- **Iteration 现代结构**：容器含 `start_node_id: <iteration_id>start`、`is_parallel`、`parallel_nums`、`error_handle_mode`、`iterator_selector`、`output_selector`、`output_type`；唯一 `custom-iteration-start` 伪节点（顶层 `type: custom-iteration-start`）；子节点带 `extent: parent` / `parentId` / `zIndex: 1002` / `data.isInIteration` / `data.iteration_id`；子图入口边从伪节点出发（`sourceType: iteration-start`）；禁止容器→子节点直连边与回边；对外输出只引用 `output`，子图内只引用 `item`；`iterator_selector` 不直连 `variable-aggregator`（完整结构见 [dify-dsl-compatibility.md §9](../dify-dsl-compatibility.md)）
- **Trigger 字段平铺**：`trigger-schedule` 的 `mode` / `cron_expression` / `timezone` / `frequency` / `visual_config` 直接在 `data` 上；**cron 模式必须显式写 `frequency: null` 与 `visual_config: {}`**（Dify 1.16 已知 bug：缺字段会导致画布 React useMemo 崩溃）；`trigger-webhook` 的字段同样平铺。trigger 是入口节点（无入边），与 `start` 互斥

### 2. HTTP 三段式与 code 契约

- **HTTP 三段式**：外部 HTTP 必须 `http-request`（原生请求）→ `code`（响应校验，输出 `is_valid` / `error` / `data`）→ `if-else`（`'true'` 成功 / `'false'` 失败）；禁止 `code` 节点 `import requests`；失败分支禁止悬空（完整规范见 [dify-dsl-compatibility.md §7](../dify-dsl-compatibility.md)）
- **code 节点契约**：`variables[*].variable` 与 `main()` 形参名逐字一致；inputs 全部被引用；`outputs` 为字典 `{var: {children: null, type}}`（`children` 必须 `null`，禁止 `{}`）；`main` 返回字典顶层 key 与 outputs 一致；code 字段用 YAML 块标量 `|`（完整规范见 [dify-dsl-compatibility.md §10](../dify-dsl-compatibility.md)）

## Dify DSL 顶层结构（Dify 1.16.1 / schema 0.7.0）

```yaml
app:
  description: <单行一句话摘要，≤ 100 字符>   # 长说明迁入 custom-note（见下文）
  icon: 🤖
  icon_background: '#FFEAD5'
  icon_type: emoji                  # 必须
  mode: workflow                    # workflow / advanced-chat / chat / completion / agent
  name: <工作流名>
  use_icon_as_answer_icon: false    # 必须

dependencies: []                    # 必须（marketplace 插件列表；无插件为空数组）

kind: app
version: 0.7.0                      # 必须 ≥ 0.7.0

workflow:
  conversation_variables: []
  environment_variables: []
  features:
    file_upload: {}
    opening_statement: ''
    retriever_resource:             # 注意单数（不是 retriever_resources）
      enabled: false
    sensitive_word_avoidance:
      enabled: false
    speech_to_text:
      enabled: false
    suggested_questions: []
    suggested_questions_after_answer:
      enabled: false
    text_to_speech:
      enabled: false
      language: ''
      voice: ''
  graph:
    edges: []
    nodes: []
    viewport:                       # 必须
      x: 0
      y: 0
      zoom: 1
  rag_pipeline_variables: []         # 必须
```

> 旧版 0.1.x 格式（缺 `dependencies` / `viewport` / 节点信封 / 边 `targetHandle`）无法导入当前 Dify。

## 节点与边结构概要

完整模板：节点见 [templates/node-templates.md](../templates/node-templates.md)，边见 [templates/edge-templates.md](../templates/edge-templates.md)，可运行样例见 [templates/example-simple-workflow.yml](../templates/example-simple-workflow.yml)。

**节点信封**：

```yaml
- data:
    title: <节点标题>
    desc: ''
    type: <节点类型>                # start / llm / code / http-request / if-else / iteration / end / ...
  height: 90
  width: 244
  id: '1723619551968'               # 13 位毫秒时间戳字符串
  position: { x: 80, y: 280 }
  positionAbsolute: { x: 80, y: 280 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom                      # 伪节点例外：custom-iteration-start / custom-note
  zIndex: 0
```

**边**：

```yaml
- data:
    isInIteration: false            # 必须；迭代内边=true
    iteration_id: null              # 必须；迭代内边=<iteration_id>
    sourceType: <源节点 data.type>   # 必须
    targetType: <目标节点 data.type> # 必须
    # 禁止写 isInLoop / loop_id
  id: '1723619551968-source-1723619551969-target'
  source: '1723619551968'
  sourceHandle: source              # 分支节点 'true'/'false'/<case_id>/<category.name>
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 0                         # 迭代内边 1002
```

## 描述与注释节点

- **`app.description` 只写一句话摘要**（建议 ≤ 100 字符，硬上限 1000 字符）：超长会导致 Dify 应用页面无法保存
- 长篇说明（功能口径、字段矩阵、取值优先级、变更历史）写入 `custom-note` 注释节点；单节点口径写 `data.desc`
- 注释节点不参与运行、**不需要任何连接边**（校验器豁免孤立 / 可达性判定）
- 生成方式（不要手写 Lexical JSON）：

```bash
# 在技能目录的 templates/ 下执行（<skill_dir> 指 generate-dsl 技能目录）
cd <skill_dir>/templates

# 从文本文件生成注释节点，追加到 DSL 并同步改写 app.description
node make_note_node.js --text-file note.txt --append-to ../../../dsl_output/<项目>/<workflow>.yml \
     --description "一句话摘要"

# 仅查看片段（不改文件）
node make_note_node.js --text-file note.txt --dry-run
```

节点结构见 [templates/node-templates.md §18](../templates/node-templates.md)。

## 生成步骤

### 步骤 1：节点 ID 生成

- DSL 中节点 ID 必须是 13 位毫秒时间戳字符串（如 `'1723619551968'`），每个唯一，冲突时加 1ms
- 将设计文档中的语义 ID 映射为时间戳 ID，并维护映射表，供变量引用、Prompt、边、outputs 统一替换
- 迭代伪节点 ID 为 `<iteration_id>start`

### 步骤 2：节点 YAML 化

按 `03-nodes.md` 与 [templates/node-templates.md](../templates/node-templates.md) 生成每个节点；关键检查：

- 节点信封完整（`height` / `width` / `positionAbsolute` / `sourcePosition: right` / `targetPosition: left` / `type: custom`）
- `position.x/y` 为数字；顶层节点 `positionAbsolute === position`
- LLM 节点 `provider` 与 `dependencies` 已配置；每条 `prompt_template` 有 UUID `id`
- `code` 节点 `outputs` 字典 + `children: null`，`main` 签名与 `variables` 一致
- 迭代子节点相对坐标 + `positionAbsolute = 容器 position + 相对 position`、`zIndex: 1002`

### 步骤 3：边 YAML 化

按 `05-edges.md` 翻译；关键检查：

- `sourceHandle` 与源节点 `case_id` / `category.name` 严格一致
- `data.sourceType` / `data.targetType` 与节点 `data.type` 一致
- `data.isInIteration` / `iteration_id` 正确；**不写** `isInLoop` / `loop_id`
- 迭代入口边 `sourceType: iteration-start`、`zIndex: 1002`；外部边 `zIndex: 0`
- 顶层 `targetHandle: target`、`type: custom`、`zIndex`
- 边 ID：`<src>-<handle>-<tgt>-target`

### 步骤 4：变量引用一致性检查

以 `06-variables.md` 为依据：每个 `{{#node_id.var#}}` 与 `value_selector` 都已校验并可溯源；语义 ID 到时间戳 ID 的替换无遗漏。

### 步骤 5：提示词填充

把 `04-prompts.md` 的 System / User Prompt 填入对应 LLM 节点 `prompt_template`：

- 每条消息生成唯一 UUID 作为 `id`
- `text` 用 `|` 块标量保留换行；变量语法 `{{#<timestamp_id>.<var>#}}`

### 步骤 6：失败重试字段填充

把 `07-failure-retry.md` 的 `retry_config` 等配置写入对应节点（`http-request` 需同时确认三段式节点链与失败分支完整）。

### 步骤 7：写入文件

输出到阶段 0 创建的会话目录：

```
<用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/<workflow-name>.yml
```

- 文件名使用英文 `snake_case`，如 `pdf_standard_extractor.yml`
- 写完立即处理描述长度：`app.description` 只保留一句话摘要；大段说明用 `make_note_node.js` 追加 `custom-note`

### 步骤 8：运行自检

```bash
# 首次使用：在技能目录的 templates 目录安装 js-yaml
cd <skill_dir>/templates && npm install

# 校验本次会话产出的最终 DSL（在 templates 目录执行 npm script）
npm run validate -- <用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/<workflow-name>.yml

# 或在任意目录直接调用脚本
node <skill_dir>/templates/validate_dsl.js \
  <用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/<workflow-name>.yml
```

> 必须达到 **0 error / 0 warning**；警告也需消除（参见 `templates/README.md` 的 30 项校验说明）。
> 注意：自检通过仅代表满足已知静态规则，不代表导入一定成功或运行正确；交付后需在目标 Dify 实例用真实输入做端到端回归（含失败分支）。

### 步骤 9：人工最终校验（Iron Law）

**没有跑通自检 = 不得宣称「DSL 已生成」。** 并补齐 `README-使用说明.md`（导入步骤 + 验证用例 + 已知边界）。

## 自检清单

### 结构自检（自动化）

- ☐ YAML 语法合法；`version: 0.7.0+`
- ☐ 顶层结构完整：`app` / `dependencies` / `kind` / `version` / `workflow`；`workflow.graph.viewport` 与 `workflow.rag_pipeline_variables` 存在
- ☐ `app.icon_type` / `app.use_icon_as_answer_icon` 存在；`app.description` ≤ 100 字符且为单行
- ☐ 节点 ID、边 ID 全局唯一；`edge.source` / `edge.target` 均存在于 nodes
- ☐ 入口（start / trigger）无入边；出口（end / answer）无出边；除入口 / 出口 / 迭代内节点 / custom-note 外，每个节点有入边和出边
- ☐ `custom-note` 的 `data.text` 是合法 Lexical JSON（`root.children` 数组）且没有被连线

### 节点与边信封自检

- ☐ 每个节点顶层 `height` / `width` / `positionAbsolute` / `sourcePosition` / `targetPosition` / `type: custom` 齐全（伪节点按模板）
- ☐ 每个 LLM 节点的 `prompt_template` 每条都有 `id`（UUID）
- ☐ 每条边顶层 `targetHandle: target` / `type: custom` / `zIndex` 齐全
- ☐ 每条边 `data` 有 `isInIteration` / `iteration_id` / `sourceType` / `targetType`；**没有** `isInLoop` / `loop_id`

### 引用与业务自检

- ☐ 所有 `value_selector` / `{{#...#}}` 都能溯源；无孤立节点
- ☐ 主路径能从入口走到出口；if-else / switch 分支条件互斥；sourceHandle 与 case_id 严格一致
- ☐ 循环 / 迭代有显式退出条件；`iterator_selector` 不直连 aggregator；无 iteration 嵌套
- ☐ 每个外部调用节点（HTTP / LLM）都有重试配置；end / answer 有全局兜底
- ☐ 每个 `http-request` 下游紧跟响应校验 + 路由，`'false'` 分支有明确端点
- ☐ trigger-schedule / webhook 字段平铺；cron 模式含 `frequency: null` + `visual_config: {}`

### code 节点契约自检

- ☐ 每个 code 节点的 `variables[*].variable` 与 `main()` 形参名逐字一致
- ☐ `main` 函数存在；未使用 `*args` / `**kwargs`；inputs 全部被引用
- ☐ `data.outputs` 为字典且每个 `children: null`；返回 key 与 outputs 声明一致

### DSL 可导入校验（Iron Law 关键步骤）

- ☐ 通过 Dify 控制台「导入应用 → 从 DSL 文件导入」成功创建应用
- ☐ 在 Dify 中用示例输入端到端跑通；失败分支（4xx/5xx / 解析失败）也得到兜底
- 如无法现场导入验证，至少人工通读 YAML 一遍并在交付说明中注明

## 输出使用说明（`README-使用说明.md`）

生成 DSL 后必须附交付说明，至少包含：

1. 文件清单与导入步骤（控制台 → 应用 → 导入 DSL 文件）
2. 输入 / 输出契约与示例输入
3. 验证用例与验证结果（含失败分支用例）
4. 已知边界、模型供应商 / 知识库 / 密钥等需在控制台完成的配置项

## Human-in-the-Loop（Final Gate）

DSL 生成并通过自检后**必须再次**让用户确认：

> 「最终 DSL 已生成：`<workflow-name>.yml`。**自检通过项数：N/M**。**请审阅整体设计与最终 YAML，特别检查：① YAML 结构是否清晰；② 节点配置是否完整；③ 提示词是否正确填充；④ 错误处理是否到位。** 确认无误请回复"确认"开始交付。如需调整请直接指出。**未经最终确认前我不会交付。**」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「YAML 看起来对就生成」 | 必须跑自检并达到 0 warning |
| 「导入之后再验证」 | 自检阶段就该排除 |
| 「自检有几条警告无所谓」 | 警告通常对应运行时 / 渲染风险 |
| 「用户应该很满意」 | 没确认 = 没确认 |
| 「沿用 0.1.x 格式就行」 | 旧格式在新版 Dify 导入失败 |
| 「说明全塞进 app.description」 | 超长会导致应用页面无法保存；应迁入 `custom-note` |
| 「iteration 里再嵌一层」 | 硬约束，必须展平 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 用户未确认设计时强行生成 | 返工成本高 |
| 跳过自检 | 导入失败难排查 |
| 硬编码 API Key / 密码 | 安全事故 |
| 字段名拼写错误 | 节点配置不生效 |
| 边 ID 重复 | DSL 解析失败 |
| 测试用脏数据写进 DSL | 上线后出问题 |
| 不等用户最终确认就交付 | 设计偏差责任在生成方 |
| 沿用 v0.1.x 格式（缺 viewport / deps / 节点信封） | 导入失败 |
| iteration 容器内再嵌 iteration / loop 内嵌 loop | 校验器硬报错 |
| code 节点 `variable` 名与 `main()` 形参名不一致 | 运行期 TypeError |
| 把功能说明整篇写进 `app.description` | 应用页面保存失败 |
| `code` 节点 `import requests` 绕过 `http-request` | 违反 HTTP 三段式 |
| `http-request` 失败分支悬空 | 业务失败时工作流断流 |

## 检查清单

- ☐ 所有前置设计文档已确认
- ☐ DSL 文件已生成
- ☐ 自检脚本通过（0 error / 0 warning）
- ☐ 引用一致性、端点闭合、code 契约、HTTP 三段式、trigger/iteration 均已校验
- ☐ 使用说明 `README-使用说明.md` 已生成
- ☐ 用户已最终确认

## 完成

至此 Dify DSL 生成流程结束。把以下交付物汇总给用户：

1. `trigger.md`
2. `01-requirements.md`
3. `02-brainstorm.md`
4. `03-nodes.md`
5. `04-prompts.md`
6. `05-edges.md`
7. `06-variables.md`
8. `07-failure-retry.md`
9. `<workflow-name>.yml`（直接导入目标 Dify 环境）
10. `README-使用说明.md`（导入步骤 + 验证用例 + 已知边界）

> `<workflow-name>.yml` 就是最终交付物，开发 / 测试 / 生产使用同一份。导入有报错 → 按报错回本阶段修 DSL，重新自检后再导入；导入成功 → 在目标环境跑一次真实输入验证。
