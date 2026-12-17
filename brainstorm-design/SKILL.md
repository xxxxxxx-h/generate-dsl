---
name: brainstorm-design
description: Use after requirements are confirmed, before defining nodes. Brainstorms the business flow mapped to a Dify node graph, data dependencies, exception paths, and key technical decisions. Produces 02-brainstorm.md consumed by node-definition.
---

# 头脑风暴子技能（阶段 2）

`01-requirements.md` 确认后进行。把需求拆解为可落地的 Dify 节点图设计方案，产出 `02-brainstorm.md`。对关键决策给出 2-3 个方案对比 + 推荐，并让用户拍板。

## 何时使用

- 阶段 1（`requirements-clarification`）已通过 HI Gate
- 需要把业务流映射到 Dify 节点图
- 需要识别关键选型决策（检索策略 / LLM 选型 / 工具集成）

## 不使用场景

- `01-requirements.md` 还未确认
- 已直接进入节点定义阶段（说明此阶段被跳过，必须回到本阶段）

## Iron Gate（进入本阶段之前）

- ☐ `01-requirements.md` 已落盘且**用户明确确认**
- ☐ Dify App 类型已确定

**未通过 Iron Gate 不进入本阶段。**

## 必须梳理的内容

### 1. 业务流拆解 → Dify 节点映射

| 业务步骤 | 输入 | 处理逻辑 | 输出 | 候选节点类型 |
| -------- | ---- | -------- | ---- | ------------ |
| 用户输入解析 | 用户 query | 提取意图与实体 | 意图 + 槽位 | `parameter-extractor` |
| 知识检索 | 意图、槽位 | 向量库检索 top-K | 文档片段 | `knowledge-retrieval` |
| LLM 生成 | 检索结果、原始 query | 拼装 Prompt 调用 LLM | 最终回答 | `llm` |
| 格式化输出 | LLM 回答 | 包装为 API 响应 | JSON 输出 | `template-transform` |

### 2. 数据依赖图（变量级）

Dify 变量语法：`{{#node_id.variable#}}`

| 类别 | 命名 | 来源 | 示例 |
| ---- | ---- | ---- | ---- |
| 系统变量 | `sys.*` | start 节点 / 系统 | `sys.query`、`sys.conversation_id`、`sys.user_id`、`sys.files` |
| 节点输出 | `<node_id>.*` | 各节点 outputs | `llm_answer.text`、`retriever.result` |
| 对话变量 | `conversation.*` | conversation_variables | - |
| 环境变量 | `env.*` | environment_variables | - |

每个变量必须明确：名字（snake_case）、类型（string / number / array[object] / file）、来源节点 + outputs 字段、消费节点。

### 3. 异常路径（必须列出）

| 异常场景 | 处理策略 | 对应 Dify 节点 |
| -------- | -------- | --------------- |
| 输入校验失败 | 提示用户补充 | `if-else` + answer |
| LLM 调用超时 | 重试 + 降级为通用回答 | LLM `retry_config` + answer |
| 知识库无结果 | 通用回答 | `if-else` 检查 `retriever.result.length` |
| 外部 API 故障 | 默认值 + 错误标记 | `http-request` 三段式 + 失败分支兜底 |
| 参数提取失败 | 提示用户补充 | `if-else` 检查 parameter |

> 外部 HTTP 必须采用「原生请求 → 响应校验 → 后续动作」三段式（见 [dify-dsl-compatibility.md](../dify-dsl-compatibility.md)）。

### 4. 关键决策（必须用户拍板）

| 决策点 | 方案 A | 方案 B | 方案 C | 推荐 |
| ------ | ------ | ------ | ------ | ---- |
| 检索策略 | 向量检索 | 关键词检索 | 混合检索 | 混合 + Rerank |
| LLM 选型 | GPT-4 | Claude | 国产模型 | <按约束推荐> |
| 分类方式 | 规则 if-else | LLM 分类 | 问题分类器 | 问题分类器（语义更准） |
| 工具集成 | MCP | Function Calling | HTTP | <按场景推荐> |

## 执行步骤

### 步骤 1：业务流 → 节点映射

按主路径 → 分支路径 → 异常路径的顺序梳理，每个步骤标注候选节点类型。

### 步骤 2：数据依赖梳理

从 start 节点开始，向后追踪每个变量。每个变量都要溯源到具体节点。

> **HARD-GATE**：识别到「对父项的子项做批量处理」时，**必须**采用**展平模式（flatten-then-iterate）**：
>
> - 在 iteration 上游放一个 `code` 节点，把 `(父项, 子项)` 笛卡尔积展平成 `flat_records[]`，每条 record 同时携带父项上下文与子项；
> - 工作流中**只允许出现一层 iteration / loop**；
> - 严禁 iteration-in-iteration / loop-in-loop 嵌套结构。
>
> 详见 [loop-iteration/SKILL.md](../loop-iteration/SKILL.md)。

### 步骤 3：异常路径梳理

对每个候选节点问「最坏情况是什么」，列出异常路径。

### 步骤 4：关键决策汇总

列出需要用户拍板的点，每项给出推荐。

### 步骤 5：生成 `02-brainstorm.md`

```markdown
# 02-brainstorm.md — 头脑风暴设计

## 1. 业务流 → Dify 节点映射
| 步骤 | 输入 | 处理逻辑 | 输出 | 候选节点类型 |
| ---- | ---- | -------- | ---- | ------------ |

## 2. 数据依赖图（变量级）

### 2.1 变量清单
| 变量名 | 类型 | 来源 | 消费者 | 说明 |
| ------ | ---- | ---- | ------ | ---- |

### 2.2 血缘关系
```
sys.query → parameter_extractor.parameters
sys.query → knowledge_retrieval.query
parameter_extractor → llm_query
knowledge_retrieval.result → llm.context
llm.text → end.outputs.answer
```

## 3. 异常路径
| 异常场景 | 处理策略 | 对应节点 |
| -------- | -------- | -------- |

## 4. 关键决策（需用户选择）
| 决策点 | 推荐方案 | 备选 | 决策结果 |
| ------ | -------- | ---- | -------- |

## 5. 节点候选清单
| 节点 ID（建议） | 节点类型 | 简要功能 |
| -------------- | -------- | -------- |

## 6. 待用户确认事项
- [ ] 决策 1
- [ ] 决策 2
```

路径：`<output_dir>/02-brainstorm.md`

### 步骤 6：Verification

- ☐ 业务流覆盖：主路径 + 分支 + 异常
- ☐ 数据依赖图无遗漏
- ☐ 关键决策已列出且每项给出推荐
- ☐ 节点候选清单已列出

### 步骤 7：Human-in-the-Loop Gate

按主 SKILL.md 的 HI 协议：

> 「头脑风暴文档已生成：`02-brainstorm.md`。**关键决策点 N 个**（详见第 4 节）。**请审阅并对每个决策给出选择**。如确认无问题请回复"确认"或"OK"。**关键决策未经您拍板，我不会进入下一阶段。**」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「决策我替用户选了吧」 | 决策必须用户拍板 |
| 「异常路径太多，先写正常的」 | 异常路径 = 线上稳定 |
| 「节点 ID 我先随便起」 | 节点 ID 是后续所有阶段的引用锚点 |
| 「变量依赖看起来都齐了」 | 没列清单 = 没检查 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 替用户做关键决策 | 后期修改成本极高 |
| 不梳理异常路径 | 失败处理缺失 |
| 跳过决策环节 | 后续返工 |
| 业务流写得抽象（「调用 AI 处理」） | 无法落地为节点 |
| 节点 ID 与 Dify 保留字冲突（`if`、`for`） | DSL 解析报错 |
| iteration-in-iteration 嵌套 | Dify DSL 硬约束，必须展平 |

## 检查清单

- ☐ 业务流覆盖：主路径 + 分支 + 异常
- ☐ 数据依赖图（变量级）已写
- ☐ 关键决策已列出且每项有推荐
- ☐ 节点候选清单已列出
- ☐ 业务上无 iteration-in-iteration / loop-in-loop 嵌套需求（若有，已转为展平模式）
- ☐ 文档已落盘到 `02-brainstorm.md`
- ☐ 用户已确认所有关键决策

## 下一步

用户确认后进入 [`node-definition`](../node-definition/SKILL.md) 阶段 3。
