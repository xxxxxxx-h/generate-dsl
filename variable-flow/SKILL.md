---
name: variable-flow
description: Use after edge definition is confirmed. Verifies that every variable reference {{#node_id.var#}} can be traced back to a defined upstream output, that naming is consistent, and types are compatible. Produces 06-variables.md with a complete variable reference table.
---

# 变量流一致性校验（阶段 6）

`05-edges.md` 确认后进行。**纯校验阶段**，不引入新设计决策，只验证现有设计的一致性。字段级契约见 [dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。

## 何时使用

- 阶段 5（`edge-definition`）已通过 HI Gate
- 在生成最终 DSL 前**必须**进行

## 不使用场景

- `05-edges.md` 还未确认

## Iron Gate（进入本阶段之前）

- ☐ `03-nodes.md`、`04-prompts.md`、`05-edges.md` 都已用户确认

## 校验目标

1. **存在性**：每个 `{{#node_id.var#}}` 引用的上游节点 + outputs 真实存在
2. **命名一致性**：节点 ID / 变量名遵循命名规范、无重复、无保留字冲突
3. **类型兼容性**：上下游变量类型匹配（string→string, array→array）
4. **覆盖完整性**：每个节点 outputs 都有消费者（除 exit 节点），每个 inputs 都能溯源

## 必须扫描的引用来源

| 文件 | 扫描内容 | 变量引用语法 |
| ---- | -------- | ------------ |
| `03-nodes.md` | 各节点的 `value_selector` / `variable_selector` / `iterator_selector` / `output_selector` | `[node_id, var_name]` |
| `03-nodes.md` | LLM `prompt_template` 中 `{{#...#}}` | `{{#node_id.var#}}` |
| `03-nodes.md` | template-transform `template` 中 `{{ var }}` | `{{ var }}`（无 #） |
| `04-prompts.md` | System / User Prompt 中所有 `{{#...#}}` | `{{#node_id.var#}}` |
| `05-edges.md` | 各边 `sourceHandle`（间接引用 case_id / category.name） | 字符串匹配 |

## 执行步骤

### 步骤 1：提取所有变量引用

扫描 `03-nodes.md` 与 `04-prompts.md`，提取所有 `{{#node_id.var#}}` 引用，得到清单：`{ ref, node, var, consumer }`。同时收集 `value_selector` 等数组形式的引用。

### 步骤 2：构建 outputs 字典

从 `03-nodes.md` 中提取每个节点的 outputs（包括：start 的 `variables[].variable`；LLM 的 `text` / `usage` / `finish_reason`；knowledge-retrieval 的 `result` / `context`；question-classifier 的 `class_name` / `class_id`；parameter-extractor 的每个 `parameter.name`；code 的 `outputs` 字典键；iteration 的 `output` 与子图内 `item` 等）。

### 步骤 3：逐引用验证

对每个引用逐项检查：节点是否存在？变量是否在该节点 outputs 中？类型是否兼容？无法溯源的标记为失败项。

### 步骤 4：覆盖完整性

- 每个节点的 outputs 是否都有消费者？（出口节点除外）
- 每个节点的 inputs 是否都能溯源？（允许系统变量 `sys.*`、环境变量 `env.*`、对话变量 `conversation.*`）

### 步骤 5：扫 `sourceHandle` 一致性

对 `05-edges.md` 中每条边的 `sourceHandle`：

- 源节点是 `if-else`？→ 必须为 `'true'` / `'false'` 或该节点 `cases[].case_id`
- 源节点是 `switch`？→ 必须等于某 `case_id`
- 源节点是 `question-classifier`？→ 必须等于某 `category.name`
- 源节点是普通节点？→ 应为 `source`

### 步骤 6：生成 `06-variables.md`

```markdown
# 06-variables.md — 变量流一致性校验

## 1. 校验结果总览
- 总引用数：N
- 验证通过：N1
- 验证失败：N2
- 警告：N3

## 2. 变量引用校验
| 引用 | 引用位置 | 上游节点 | 上游 outputs | 类型 | 状态 |
| ---- | -------- | -------- | ------------ | ---- | ---- |
| {{#sys.query#}} | llm_answer.prompt_template | sys (start) | query | string | ✅ |
| {{#retriever.result#}} | llm_answer.context | retriever | result | array[object] | ✅ |

## 3. sourceHandle 一致性校验
| 边 ID | source | sourceHandle | 节点 case_id / category.name | 状态 |
| ----- | ------ | ------------ | --------------------------- | ---- |
| e2 | if_intent | "true" | cases[0].case_id="true" | ✅ |
| e3 | if_intent | "false" | (兜底 false 分支) | ✅ |

## 4. 输出覆盖完整性
| 节点 ID | outputs | 消费者 | 状态 |
| ------- | ------- | ------ | ---- |
| retriever | result | llm_answer.context | ✅ |
| llm_answer | text | end.outputs.answer | ✅ |

## 5. 命名一致性
- 节点 ID 唯一且无保留字冲突：✅
- 变量名符合规范：✅
- 无重复输入变量：✅

## 5.1 code 节点输入契约（`variables[*].variable` ≡ `main()` 形参名）
| code 节点 | `main()` 形参 | `variables[*].variable` | 源输出（`value_selector[1]`） | 一致 | 备注 |
| --------- | ------------- | ----------------------- | ----------------------------- | ---- | ---- |
| post_proc | query, raw_answer | query, raw_answer | sys.query / llm.text | ✅ | 注入名 = 源输出名 |
| mark_body | record, enable_enrich | record, enable_enrich | agg.output / start.enable_enrich | ✅ | 注入名 ≠ 源输出名（aggregator 输出固定叫 output） |

- 缺参（形参无同名输入）→ 运行期 `TypeError: missing required positional argument`
- 多参（输入无同名形参）→ 运行期 `TypeError: got an unexpected keyword argument`
- 重复变量名 → 注入值不确定，必须消除
- 自动校验：`validate_dsl.js` 第 25/26 项（`checkCodeNodeSignature` / `checkCodeNodeOutputs`）
- 详见 [dify-dsl-compatibility.md §10](../dify-dsl-compatibility.md)

## 6. 失败项明细（如有）
| 项 | 引用 | 期望 | 实际 | 修复建议 |
| -- | ---- | ---- | ---- | -------- |

## 7. 警告项（如有）
| 项 | 引用 | 描述 | 是否阻塞 |
| -- | ---- | ---- | -------- |
```

路径：`<output_dir>/06-variables.md`

## Verification（Iron Law）

**校验脚本可通过 `templates/validate_dsl.js` 辅助，但本阶段必须由 agent 人工逐项确认。**

- ☐ 所有引用都已校验（无「未验证」项）
- ☐ 所有失败项已修复或标记为「故意保留」
- ☐ sourceHandle 与 case_id / category.name 严格一致
- ☐ 命名一致性通过
- ☐ 每个 code 节点的 `variables[*].variable` 与 `main()` 形参名逐字一致

## Human-in-the-Loop（Verification Gate）

本阶段是 Verification Gate 而非 HI Gate。但**如果有失败项，必须回到对应阶段修复**：

- 节点 outputs 缺字段 → 回到 `03-nodes.md`
- 边 sourceHandle 不一致 → 回到 `05-edges.md`
- 提示词变量引用错 → 回到 `04-prompts.md`

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「变量名差不多就行」 | 运行时变量未定义 = 工作流挂 |
| 「sourceHandle 后期改」 | 导入运行前必须对 |
| 「失败项先放着」 | 不能生成最终 DSL |
| 「类型不匹配无所谓」 | Dify 强类型校验 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| `{{#node.var#}}` 引用变量不存在 | 运行时 VariableNotFoundError |
| `value_selector: [node, var]` 拼写错 | 节点执行失败 |
| sourceHandle 与 case_id 不一致 | 分支不触发 |
| 上下游类型不兼容（string → array） | 类型转换失败 |
| code 节点变量名与形参名不一致 | 运行期 TypeError |

## 检查清单

- ☐ 所有 `{{#...#}}` 引用已校验
- ☐ 所有 `value_selector` 已校验
- ☐ 所有 sourceHandle 已校验
- ☐ code 节点输入契约通过
- ☐ 命名一致性通过
- ☐ 文档已落盘到 `06-variables.md`
- ☐ 无失败项或失败项已修复

## 下一步

校验通过后：如工作流含 iteration / loop，先执行 [`loop-iteration`](../loop-iteration/SKILL.md)（阶段 6.5），再进入 [`failure-retry`](../failure-retry/SKILL.md)（阶段 7）。
