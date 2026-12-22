# DSL 版本依赖（Version Deltas）

> 生成 DSL 前必读。本技能固定以 **Dify 1.16.1 / schema `0.7.0`** 为基线；字段结构以 [templates/node-templates.md](../templates/node-templates.md)、[templates/edge-templates.md](../templates/edge-templates.md) 与 [dify-dsl-compatibility.md](../dify-dsl-compatibility.md) 为准。

## 版本锚定

| 项 | 取值 |
| --- | --- |
| 目标 Dify | **1.16.1** |
| DSL schema version | **`0.7.0`** |
| 参考样例 | [templates/example-simple-workflow.yml](../templates/example-simple-workflow.yml)（可导入，校验 0 警告） |
| 格式基线 | [templates/README.md](../templates/README.md)、[dsl-generation/SKILL.md](../dsl-generation/SKILL.md) |

## 版本 ↔ Dify 对照表

| DSL schema version | Dify 版本 | 关键变化 |
| --- | --- | --- |
| 0.1.0 | v0.6.x ~ v0.12.x | 初始版本，无 `dependencies` 字段 |
| 0.1.1 ~ 0.1.5 | v0.13.x ~ v0.14.x | `dependencies` 从 `graph` 提取；新增会话/环境变量 |
| 0.2.0 ~ 0.3.x | v1.0.0 ~ v1.2.x | 新增 `iteration`、`agent` 节点；新增 `retry_config` |
| 0.4.0 ~ 0.5.x | v1.3.0 ~ v1.9.x | 新增 `loop` 节点；错误策略字段；`knowledge-index` / `datasource` |
| 0.6.0 | v1.10.0+ | 新增 `human-input`、`trigger-*` 节点；`iteration` 并行字段 |
| **0.7.0** | **1.16.x（当前已验证基线）** | 当前基线，见下方「0.7.0 约束」 |
| 0.7.0（预计） | 1.17 – 1.21（社区最新 **1.21.0**，2026-12-11） | ⚠️ 未验证：尚无该版本的导出样例与真实导入回归证据，字段可能变化；使用前先按下方流程校准 |

> **基线升级规则**：只有当某个 Dify 版本提供了真实导出样例，并在该版本实例上完成导入 + 端到端回归（含失败分支）后，才把它写入「已验证基线」。在此之前一律按「未验证」处理：由用户说明目标版本，调用 `skill-maintenance` 子技能以样例为证据更新模板 / 校验器 / 文档，禁止凭记忆臆造字段。

### 导入兼容性规则

| 条件 | 导入结果 |
| --- | --- |
| 导入版本 > 当前实例版本 | `pending`（需人工确认） |
| 导入主版本 < 当前主版本 | `pending` |
| 导入次版本 < 当前次版本 | `completed-with-warnings` |
| 相同或仅微版本差异 | `completed` |

结论：输出 `version: 0.7.0` 可被当前实例直接导入。

## 0.7.0 约束（Dify 1.16.1）

### 顶层与结构

- `version: '0.7.0'`（YAML 字符串）；`app.icon_type: emoji`、`app.use_icon_as_answer_icon: false` 必须存在
- `dependencies: []`（无插件时）或声明 marketplace 插件（`value.marketplace_plugin_unique_identifier` + `value.version: null`）
- `workflow.rag_pipeline_variables: []`、`workflow.graph.viewport: { x, y, zoom }` 必须存在
- `workflow.features` 需保留 `file_upload`、`retriever_resource`、`sensitive_word_avoidance`、`text_to_speech` 等完整键（缺块会导致画布 React 渲染失败）
- 节点信封必须完整：`height` / `width` / `positionAbsolute` / `sourcePosition: right` / `targetPosition: left` / `type: custom`（伪节点除外）

### 节点字段

- `start.variables[]` 可包含 `default` / `hint` / `placeholder`（可为空串）；必需字段 `label` / `type` / `variable` / `required` / `options` / `max_length`
- `llm` 节点：结构化输出为扁平布尔 `structured_output_enabled: true`；`reasoning_format: separated`；`prompt_template[i].id` 必须为 UUID
- `knowledge-retrieval` 节点携带 `query_attachment_selector: []`
- `http-request` 节点：`authorization.type: no-auth`（非 `none`）、`ssl_verify: true`、`body` 为对象、`retry_config` 按规范配置
- `code` 节点 `outputs` 为字典 `{var: {children: null, type: ...}}`；`children` 必须为 `null`，禁止 `{}`
- `custom-note` 注释节点支持（`data.text` 为 Lexical JSON，`theme` 取值 blue/yellow/green/pink/purple）

### 边字段

- `edges[].data` 只写 4 个字段：`isInIteration`、`iteration_id`、`sourceType`、`targetType`
- **不写** `isInLoop` / `loop_id`（Dify 1.16.1 画布 `useMemo` 崩溃风险）
- 边顶层必须有 `targetHandle: target`、`type: custom`、`zIndex`（外部边 0，迭代内边 1002）
- 边 `id` 推荐 `<src>-<handle>-<tgt>-target`（普通边 handle 为 `source`）

## 支持矩阵与局限

| 目标 Dify | DSL schema | 状态 |
| --- | --- | --- |
| **1.16.1** | `0.7.0` | ✅ 已验证基线（模板 / 校验器 / 示例均基于此） |
| 1.17.x | `0.7.0`（待确认字段） | ⚠️ 未验证：先导出目标实例样例校准后再使用 |
| ≤ 1.15.x | < 0.7.0 | ⚠️ 需按目标实例字段降级 |

> **边界**：`validate_dsl.js` 0 error / 0 warning 只代表通过本文件记录的已知静态规则，**不代表导入一定成功或运行结果正确**；交付前必须导入目标 Dify 实例并用真实输入做端到端回归（含失败分支）。

## 版本升级流程（可委派 agent 执行，详见 [skill-maintenance/SKILL.md](../skill-maintenance/SKILL.md)）

> 触发：阶段 0 用户说明的目标 Dify 版本 ≠ 基线（1.16.1 / `0.7.0`），或用户要求更新技能。**没有目标版本导出样例时禁止凭记忆改字段**，先请用户从目标实例导出样例。

1. 从目标实例导出一份包含常见节点（start / llm / code / if-else / iteration / trigger 等）的工作流 YAML
2. 比对其 `version`、顶层键、节点/边字段与本文件的差异，记录到「版本 ↔ Dify 对照表」
3. 同步更新 `templates/node-templates.md`、`templates/edge-templates.md`、`dify-dsl-compatibility.md`、`templates/example-simple-workflow.yml`
4. 如出现新校验规则，更新 `templates/validate_dsl.js`（并在 `templates/README.md` 同步编号说明）
5. 运行 `cd templates && npm install && npm run test`，确保内置示例 0 error / 0 warning
6. 在真实目标实例导入内置示例并跑端到端回归，把验证日期/版本记录到本文件与 README
7. 同步更新 `SKILL.md` 版本锚定、README（中英文）支持矩阵，并在下方「版本升级变更记录」追加记录

## 版本升级变更记录

| 日期 | 目标 Dify | DSL schema | 依据样例 | 改动文件 | 测试结果 | 未验证项 |
| --- | --- | --- | --- | --- | --- | --- |
| — | 1.16.1（基线） | `0.7.0` | 1.16.1 实例导出样例（已脱敏） | 技能初始版本 | `npm test` 0 error / 0 warning | 目标实例实跑回归由使用者执行 |

> 每次由 `skill-maintenance` 完成版本适配后，在此表追加一行，并写清未能覆盖的节点 / 字段。

## 生成时的版本约束（执行清单）

1. 输出 YAML 的 `version` 固定 `0.7.0`
2. 仅使用本技能模板记录的节点与字段结构；以 `validate_dsl.js` 30 项校验作为生成期门禁
3. **目标 Dify 版本必须由用户在阶段 0 说明**；若目标实例 ≠ 当前技能基线：先调用 `skill-maintenance`（可委派 agent）基于目标版本导出样例更新技能内容，再生成；未完成适配前不得冒充已适配
4. 禁止凭记忆套用 0.x 旧版写法（缺 `dependencies` / `viewport` / 节点信封 / `startNodeType` 等）
5. 导入成功 ≠ 运行正确：交付前在目标实例用真实输入做端到端回归（含失败分支）
