# Templates — Dify DSL 模板与示例

本目录提供生成 Dify DSL 时使用的节点 / 边模板、完整示例与校验脚本。

## 版本锚定：Dify 1.16.1

| 项 | 取值 |
| --- | --- |
| 目标 Dify 版本 | **1.16.1** |
| DSL schema version | `0.7.0` |
| 节点/边字段来源 | Dify 1.16.1 源码 + 实测导出 |
| 子图（iteration / loop） | 支持现代结构（`custom-iteration-start` 伪节点） |
| 触发器（schedule / webhook） | 支持（字段平铺在 `data` 上） |

字段级硬约束见 [../dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。

## 文件清单

| 文件 | 用途 | 何时使用 |
| ---- | ---- | -------- |
| `node-templates.md` | 18 种 Dify 节点的精确 YAML 模板（含 v0.7.0 信封） | [node-definition/](../node-definition/SKILL.md) 阶段 3 |
| `edge-templates.md` | 各类边的精确 YAML 模板（含 v0.7.0 信封 + sourceHandle 语义） | [edge-definition/](../edge-definition/SKILL.md) 阶段 5 |
| `example-simple-workflow.yml` | 完整 Chatflow 示例（v0.7.0 可导入，自检 0 warning） | [dsl-generation/](../dsl-generation/SKILL.md) 阶段 8 参考 |
| `validate_dsl.js` | DSL 自检脚本（30 项校验，JavaScript 版） | 阶段 8 运行 |
| `make_note_node.js` | 注释节点（`custom-note`）生成器：长说明 → Lexical JSON，可直写 DSL 并同步 `app.description` | 说明内容多、`app.description` 需要精简时 |
| `package.json` | Node 依赖声明（`js-yaml`） | 首次运行校验脚本前 `npm install` |

## v0.7.0+ 与早期格式的关键差异

| 字段 | 早期 v0.1.x | v0.7.0+ |
| ---- | ----------- | ------- |
| `version` | `0.1.5` | **`0.7.0`**（必需） |
| `app.icon_type` / `app.use_icon_as_answer_icon` | 缺 | **`emoji` / `false`**（必需） |
| `dependencies` / `workflow.rag_pipeline_variables` | 缺 | **必须存在**（无插件写 `[]`） |
| `workflow.graph.viewport` | 缺 | **`{x, y, zoom}`**（必需） |
| `features.retriever_resource` | 复数 `retriever_resources` | **单数** `retriever_resource` |
| 节点顶层 `height` / `width` / `positionAbsolute` | 缺 | **必需** |
| 节点顶层 `sourcePosition` / `targetPosition` / `type` | 缺 | **`right` / `left` / `custom`**（必需） |
| 节点 ID | snake_case | **13 位时间戳字符串**（如 `'1723619551968'`） |
| 边顶层 `targetHandle` / `type` / `zIndex` | 缺 | **`target` / `custom` / `0`（迭代内 1002）** |
| 边 `data.isInIteration` / `iteration_id` | 缺 | 外部边 `false` / `null`；迭代内 `true` / `<iteration_id>` |
| 边 `data.isInLoop` / `loop_id` | 旧模板有 | **整字段删除**（保留默认值会触发画布 useMemo 崩溃） |
| 边 ID | 语义 ID | **`<src>-<handle>-<tgt>-target`** |
| LLM `prompt_template[i].id` | 缺 | **UUID**（必需） |

## 校验脚本支持的检查项（30 项）

`validate_dsl.js` 提供以下自动校验：

### 通用结构
1. YAML 语法合法
2. 顶层结构完整（`app` / `dependencies` / `kind` / `version` / `workflow`）
3. `version >= 0.7.0`
4. `app.icon_type` / `app.use_icon_as_answer_icon` 存在
5. `workflow.rag_pipeline_variables` / `workflow.graph.viewport` 存在

### 节点
6. 节点 ID 全局唯一
7. 边 ID 全局唯一
8. 所有 `edge.source` / `edge.target` 对应 nodes
9. 入口节点（start / trigger）无入边；出口节点（end / answer）无出边
10. 除入口 / 出口 / 迭代内节点 / 注释节点外，每个节点有入边和出边
11. 不存在孤立节点（从入口不可达 = 孤立）
12. `value_selector` / `iterator_selector` / `output_selector` / `variable_selector` / `query_variable_selector` 引用可溯源
13. `prompt_template` 中 `{{#node_id.var#}}` 可溯源
14. if-else / switch / question-classifier 的 `sourceHandle` 与 `case_id` / `category.name` 严格一致
15. 节点 ID 不与 JavaScript / Python / Dify 保留字冲突
16. 节点信封完整（`height` / `width` / `positionAbsolute` / `sourcePosition` / `targetPosition` / `type: custom`；伪节点按规则）
17. 边信封完整（`targetHandle` / `type: custom` / `zIndex` / `data.isInIteration` / `data.iteration_id` / `data.sourceType` / `data.targetType`；对 `isInLoop` / `loop_id` 默认值给警告）
18. LLM 节点 `prompt_template` 每条都有 `id`（UUID）

### 触发器与迭代
19. `trigger-schedule` 字段平铺校验（`mode` / `cron_expression` / `timezone` / `frequency` / `visual_config` 直接在 `data`；cron 模式必须显式 `frequency: null` + `visual_config: {}`；`data.config` 嵌套报错）；定时触发器最多 1 个
20. `trigger-webhook` 字段平铺校验（`method` / `content_type` / `headers` / `params` / `body` / `async_mode` / `status_code` / `response_body` 等）
21. `iteration` 结构：`start_node_id` 指向专用 `custom-iteration-start` 伪节点；容器字段 `is_parallel` / `parallel_nums` / `error_handle_mode` 校验
22. 迭代输出变量：对外仅 `output`（`item` 仅子图内）；引用 `.results` / `.result` 报错
23. 子节点元数据校验（`parentId` / `extent: parent` / `zIndex: 1002` / `data.isInIteration` / `data.iteration_id` / 相对坐标）；禁止容器→子节点直连边与回边
24. **【HARD-GATE】禁止 iteration / loop 嵌套**：容器不可作为另一个 iteration / loop 的后代（直接或间接），否则硬报错并提示改用展平模式

### code 节点契约
25. **输入契约**：`data.variables[*].variable` 必须与 `data.code` 中 `main()` 的形参名逐字一致（Dify 以关键字参数注入）；`main` 必须存在；变量名不可重复；`*args` / `**kwargs` 告警
26. **输出声明**：`data.outputs` 必须是字典（v0.7.0，`{var: {children: null, type}}`）或旧式数组；空声明告警
27. **iteration 输入形态**：`iterator_selector` 必须存在且指向能产出确定性数组的节点；禁止直连 `variable-aggregator`（正确链路：聚合器 → code 展平 → iteration）

### 描述与注释节点
28. `app.description` 长度：> 1000 字符报错、> 200 字符 / 含换行告警（建议 ≤ 100 字符单行摘要）
29. `custom-note` 结构：`data.text` 必须是合法 Lexical JSON（含 `root.children` 数组）、`data.theme` 合法；注释节点被连线告警
30. `custom-note` 豁免「至少一条入边 / 出边」与可达性判定

## 使用方式

```bash
# 1. 进入技能目录的 templates 目录并安装依赖（仅首次需要）
cd <skill_dir>/templates
npm install

# 2. 在阶段 3 按 node-templates.md 填充节点，在阶段 5 按 edge-templates.md 填充边
#    完成 DSL 后运行自检：

node validate_dsl.js <用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/<workflow-name>.yml

# 或者使用 npm script：
npm run test    # 校验 example-simple-workflow.yml（期望 0 error / 0 warning）
npm run validate -- <用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/<workflow-name>.yml
```

> 脚本使用 Node.js + `js-yaml`，需要 Node.js ≥ 14。
> 校验器也可独立作为 CLI 使用（本目录 `package.json` 声明了 `dify-dsl-validator` 包与 `dify-dsl-validate` bin）。
> **重要边界**：`validate_dsl.js` 通过（0 error / 0 warning）只代表满足已知静态规则，**不代表导入一定成功或运行结果正确**；交付前必须导入目标 Dify 实例并用真实输入做端到端回归（含失败分支）。规则基线为 Dify 1.16.1 / schema 0.7.0，其他版本先导出样例对齐。

## 相关子技能

- [requirements-clarification/](../requirements-clarification/SKILL.md) — 阶段 1
- [brainstorm-design/](../brainstorm-design/SKILL.md) — 阶段 2
- [node-definition/](../node-definition/SKILL.md) — 阶段 3（主要使用 `node-templates.md`）
- [prompt-generation/](../prompt-generation/SKILL.md) — 阶段 4
- [edge-definition/](../edge-definition/SKILL.md) — 阶段 5（主要使用 `edge-templates.md`）
- [variable-flow/](../variable-flow/SKILL.md) — 阶段 6
- [loop-iteration/](../loop-iteration/SKILL.md) — 阶段 6.5
- [failure-retry/](../failure-retry/SKILL.md) — 阶段 7
- [dsl-generation/](../dsl-generation/SKILL.md) — 阶段 8（主要使用 `validate_dsl.js` / `make_note_node.js`）
