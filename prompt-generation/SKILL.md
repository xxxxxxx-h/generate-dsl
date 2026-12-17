---
name: prompt-generation
description: Use after node definition is confirmed, before edge definition. Designs high-quality system prompts and user prompts for every LLM-type node (llm, agent, question-classifier, parameter-extractor). Produces 04-prompts.md as a single source of truth for prompt content with test cases.
---

# 提示词生成子技能（阶段 4）

`03-nodes.md` 确认后进行。**专门**为工作流中所有 LLM 类型节点（`llm` / `agent` / `question-classifier` / `parameter-extractor`）设计 System Prompt 与 User Prompt，产出 `04-prompts.md`。

## 何时使用

- 阶段 3（`node-definition`）已通过 HI Gate
- 工作流包含 LLM 类型节点（`llm` / `agent` / `question-classifier` / `parameter-extractor`）

## 不使用场景

- `03-nodes.md` 还未确认
- 工作流中**没有** LLM 类型节点（跳过本阶段，直接进入 `edge-definition`，在 `04-prompts.md` 中写「无 LLM 节点，跳过」）

## Iron Gate（进入本阶段之前）

- ☐ `03-nodes.md` 已落盘且**用户明确确认**
- ☐ 节点依赖关系已确认（用于确定每个 LLM 节点能引用哪些上游变量）
- ☐ 关键决策（LLM 选型等）已确定

**未通过 Iron Gate 不进入本阶段。**

## 核心原则

1. **每个 LLM 节点一份独立提示词** —— 禁止多个 LLM 节点共用同一份。
2. **System Prompt 定义角色与边界** —— User Prompt 只放动态数据与任务。
3. **Few-shot 优于抽象规则** —— 复杂任务给 1-3 个示例。
4. **变量引用** —— `{{#node_id.var#}}` 必须在 `03-nodes.md` 中能找到来源。
5. **可测试** —— 每份提示词配套测试用例。

## Dify Prompt 模板语法

### System / User 消息列表

Dify LLM 节点的 `prompt_template` 是**消息列表**，每个消息有 `role`：

```yaml
prompt_template:
  - id: <UUID>                    # 每条消息必须带唯一 UUID（v0.7.0+ 硬性要求）
    role: system
    text: |
      <System Prompt 内容>
  - id: <UUID>
    role: user
    text: |
      <User Prompt 模板，含 {{#node_id.var#}} 变量引用>
```

**变量引用语法**：`{{#node_id.variable_name#}}`

| 引用 | 含义 |
| ---- | ---- |
| `{{#sys.query#}}` | start 节点的 `query` 变量 |
| `{{#sys.conversation_id#}}` | 系统对话 ID |
| `{{#sys.user_id#}}` | 用户 ID |
| `{{#sys.files#}}` | 上传的文件列表 |
| `{{#retriever.result#}}` | knowledge-retrieval 节点的 `result` 输出 |
| `{{#llm_answer.text#}}` | llm 节点的 `text` 输出 |
| `{{#classifier.class_name#}}` | question-classifier 的分类结果 |

### Jinja2 模板（template-transform 节点）

template-transform 节点用 Jinja2 语法，**不加 #**：

```yaml
template: |
  上下文：{{ context }}
  问题：{{ query }}
```

变量名来自 `variables[].variable` 字段。

### 反例与边界（必须显式写）

每个 System Prompt 应包含：

- **不知道时怎么办**（避免编造）
- **绝不做什么**（敏感信息、违规操作）
- **输出格式**（Markdown / JSON / 纯文本 / 长度）

## 提示词结构（四段）

每份提示词分四段：

| 段 | 内容 | 作用 |
| -- | ---- | ---- |
| **System** | 角色定义 / 任务目标 / 输出要求 / 约束与边界 | 锁定模型行为 |
| **User** | 动态数据（变量引用） / 具体任务 | 提供本轮输入 |
| **Few-shot 示例** | 1-3 个输入-输出示例（可选） | 校准格式 |
| **测试用例** | 至少 2 正向 + 1 边界 | 验证可用性 |

## 执行步骤

### 步骤 1：识别需要提示词的节点

遍历 `03-nodes.md`，筛选 `type` 为以下类型的节点：

- `llm`
- `agent`
- `question-classifier`
- `parameter-extractor`

如果没有任何 LLM 节点：

- 在 `04-prompts.md` 写明「无 LLM 节点，跳过」
- 直接进入 `edge-definition`

### 步骤 2：逐节点设计提示词

按节点 ID 顺序，逐个填写四段内容。

**System Prompt 模板**：

```
你是<角色>，专注于<职责>。

# 任务
<明确告诉模型做什么>

# 输出要求
<格式、长度、风格>

# 约束与边界
- 不知道时：<...>
- 绝不：<...>
```

**User Prompt 模板**：

```
<动态数据占位>{{#node_id.var#}}<更多占位>
```

### 步骤 3：测试用例设计

每个节点的提示词必须配套：

| 用例类型 | 数量 | 目的 |
| -------- | ---- | ---- |
| 正向 1 | 1 | 最典型输入 |
| 正向 2 | 1 | 另一种典型输入，验证泛化 |
| 边界 | 1+ | 可能让模型出错的情况，验证鲁棒性 |

### 步骤 4：输出 `04-prompts.md`

```markdown
# 04-prompts.md — 提示词设计

> 本文档定义所有 LLM 类型节点的提示词。
> 所有 {{#node_id.var#}} 必须对应 03-nodes.md 中已定义的 outputs。

## 1. 总览
| 节点 ID | 节点类型 | System 角色 | 变量引用数 | 测试用例数 |
| ------- | -------- | ----------- | ---------- | ---------- |

---

## 2. 节点 <node_id>

### 2.1 节点信息
- **type**: <llm / agent / question-classifier / parameter-extractor>
- **title**: <节点展示名>
- **输入变量**: [<上游节点>.var1, sys.var2, ...]
- **输出变量**: [text, usage, ...]

### 2.2 System Prompt
\`\`\`
<完整 System Prompt>
\`\`\`

### 2.3 User Prompt 模板
\`\`\`
<完整 User Prompt，含 {{#...#}} 引用>
\`\`\`

### 2.4 Few-shot 示例（可选）
| 输入 | 输出 |
| ---- | ---- |
| ...  | ...  |

### 2.5 测试用例
| 编号 | 类型 | 输入 | 预期输出 | 验证点 |
| ---- | ---- | ---- | -------- | ------ |
| T1 | 正向 | ... | ... | ... |
| T2 | 正向 | ... | ... | ... |
| T3 | 边界 | ... | ... | ... |

### 2.6 反例与边界
- 不知道时：<...>
- 绝不：<...>

---

## 3. 变量引用清单
| 提示词中的占位 | 来源节点.outputs | 是否在 03-nodes.md 找到 |
| -------------- | ---------------- | ---------------------- |
| {{#sys.query#}} | start.query | ✅ |
| {{#retriever.result#}} | retriever.result | ✅ |
```

路径：`<output_dir>/04-prompts.md`

## Verification（Iron Law）

- ☐ 所有 LLM 类型节点都已设计提示词
- ☐ 每个提示词含 System + User + 测试用例
- ☐ 所有 `{{#...#}}` 引用都能在 `03-nodes.md` 找到来源
- ☐ 测试用例至少 2 正向 + 1 边界
- ☐ 约束与边界（不知道时、绝不）已显式写出

## Human-in-the-Loop Gate

> 「提示词设计文档已生成：`04-prompts.md`。**共 N 个 LLM 节点的提示词**。**请逐项审阅：① System Prompt 的角色定义是否符合预期；② User Prompt 的变量引用是否准确；③ 测试用例是否覆盖关键场景；④ 边界条件（不知道时、绝不）是否完整。** 如确认无问题请回复"确认"或"OK"。**提示词未经您审阅，我不会进入边梳理阶段。**」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「提示词差不多就行」 | 提示词决定 80% 效果 |
| 「测试用例之后再说」 | 上线才发现效果差 |
| 「边界条件不重要」 | 边界 = 鲁棒性 |
| 「User Prompt 直接写中文吧」 | 数据要从变量引用 |
| 「Few-shot 太长」 | 复杂任务必须有示例 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 多个 LLM 节点共用同一提示词 | 失去针对性 |
| System Prompt 只写「你是助手」 | 行为不可控 |
| User Prompt 写死数据 | 无法复用 |
| `{{#var#}}` 引用变量不存在 | 节点配置报错 |
| 没有测试用例 | 上线才发现效果差 |
| 没有「不知道时」「绝不」 | 模型自由发挥，失控 |
| 不等用户审阅就跳到边梳理 | 提示词改一次，节点全部重做 |

## 检查清单

- ☐ 所有 LLM 类型节点都已设计提示词
- ☐ 每个提示词含 System + User + 测试用例
- ☐ 变量引用清单完整且溯源成功
- ☐ 文档已落盘到 `04-prompts.md`
- ☐ 用户已确认

## 下一步

用户确认后进入 [`edge-definition`](../edge-definition/SKILL.md) 阶段 5。