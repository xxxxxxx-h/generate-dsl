---
name: requirements-clarification
description: Use when starting a new Dify DSL generation task to clarify user intent, Dify app type, trigger mode, input/output schema, constraints, and success criteria. Produces 01-requirements.md as the foundation for all downstream stages.
---

# 需求澄清子技能（阶段 1）

Dify DSL 生成流程的**第一阶段**。把用户模糊的业务描述转化为结构化、可执行的 `01-requirements.md`。

## 何时使用

- 用户提出 Dify DSL 生成需求，但描述模糊
- 需要确认 Dify App 类型（chat / workflow / completion / agent / chatflow）
- 需要明确输入、输出、约束、成功标准

## 不使用场景

- 用户已提供清晰的结构化需求文档
- 仅做 DSL 微调（直接进入 `node-definition` 或 `edge-definition`）

## Iron Gate（进入本阶段之前）

必须确认阶段 0 已完成：

- 用户**明确表达**了 Dify DSL 生成意图
- 已识别 Dify App 类型候选
- 已评估项目规模

**未通过 Iron Gate 不进入本阶段。**

## 必须回答的核心问题

### 问题 1：业务场景

客服问答（基于知识库回答）/ 文档摘要 / 数据抽取（文本 → 结构化字段）/ 智能路由 / 内容生成 / 多步骤工作流自动化。

### 问题 2：Dify App 类型（关键决策）

| App 类型 | mode 字段 | 适用场景 | 入口节点 |
| -------- | --------- | -------- | -------- |
| **Chatflow** | `advanced-chat` | 多轮对话 + 流程编排 | start |
| **Workflow** | `workflow` | 单次自动化（无对话） | start 或 trigger-* |
| **Chat** | `chat` | 简单对话（仅 LLM） | 无 start 节点 |
| **Completion** | `completion` | 文本补全 | 无 start 节点 |
| **Agent** | `agent` | LLM + 工具调用 | agent_strategy 节点 |

> Chatflow 有对话记忆与 Answer 节点；Workflow 是单次自动化。

### 问题 3：触发方式

聊天界面输入 / Dify API（`POST /v1/workflows/run`）/ 定时调度（Schedule Trigger）/ Webhook / Chatflow 多轮触发。

### 问题 4：输入 / 输出

输入至少明确：字段名、类型（string / number / paragraph / file / select）、必填、默认值、示例。
输出至少明确：字段名、类型、含义、示例结构。

### 问题 5：约束与成功标准

- **约束**：性能（响应时间）、合规（数据脱敏）、成本（Token 预算）、技术栈（指定 LLM 厂商 / API 限制）
- **成功标准**：示例数据端到端跑通、通过 Dify 导入校验、关键变量引用一致、失败行为符合预期

## 执行步骤

### 步骤 1：场景初判（必须先做）

判断项目是否需要**拆分**为多个工作流：

- 包含多个独立子系统（聊天 + 文件存储 + 计费）？
- 可拆分为「先后依赖」的多个 Workflow？

**需要拆分则立即向用户提出**，不要继续细化单个工作流。

### 步骤 2：逐项澄清（一次只问一个问题，优先用选择题）

按以下顺序提问：

1. **业务场景**：要做什么？（一句话）
2. **Dify App 类型**：见上表，**给出推荐**
3. **触发方式**：用户怎么启动？
4. **输入**：用户传什么数据？字段名、类型、必填？
5. **处理逻辑**：拿到输入后整体做什么？分步骤说。
6. **最终输出**：用户看到 / 拿到什么？
7. **错误场景**：哪些算失败？失败后期望行为？
8. **成功标准**：如何判定做对了？

### 步骤 3：生成 `01-requirements.md`

```markdown
# 01-requirements.md — 需求文档

## 1. 业务场景
<一段话说明>

## 2. Dify App 类型
- **类型**：<chatflow / workflow / chat / completion / agent>
- **mode 字段**：<advanced-chat / workflow / chat / completion / agent>
- **选择理由**：<...>

## 3. 触发方式
- **触发器**：<Chatflow 对话 / API / Schedule / Webhook>
- **启动条件**：<...>

## 4. 输入定义
| 字段名 | 类型 | 必填 | 默认值 | 说明 | 示例 |
| ------ | ---- | ---- | ------ | ---- | ---- |
| query  | string | 是 | - | 用户问题 | "什么是 RAG？" |

## 5. 输出定义
| 字段名 | 类型 | 说明 |
| ------ | ---- | ---- |
| answer | string | 最终回答 |

## 6. 处理流程概览
1. <步骤 1>
2. <步骤 2>
3. <步骤 3>

## 7. 约束条件
- **性能**：<...>
- **合规**：<...>
- **成本**：<...>
- **技术栈**：<指定 LLM 厂商、API 限制等>

## 8. 失败场景与期望行为
| 失败场景 | 期望行为 |
| -------- | -------- |
| <...>    | <...>    |

## 9. 成功标准
- [ ] 示例数据端到端跑通
- [ ] 通过 Dify 导入校验
- [ ] 关键变量与节点引用一致
- [ ] 失败场景行为符合预期

## 10. 项目规模评估
- [ ] 单工作流（继续）
- [ ] 多工作流（先拆分）
```

路径：`<output_dir>/01-requirements.md`

### 步骤 4：Verification

- ☐ 五个核心问题全部回答
- ☐ Dify App 类型已选定，理由充分
- ☐ 失败场景已列出（即使答案是「无」也要显式写）
- ☐ 项目规模评估已勾选

### 步骤 5：Human-in-the-Loop Gate

通过 Verification 后**必须暂停**，按主 SKILL.md 的 HI 协议请求用户确认：

> 「需求文档已生成：`01-requirements.md`。**关键决策**：Dify App 类型为 X，触发方式为 Y。**请审阅文档并确认。** 如确认无问题请回复"确认"或"OK"。**未经您确认，我不会进入下一阶段。**」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「用户已经描述了 App 类型吧」 | 没说 = 没确认 |
| 「失败场景没有，用户也没说」 | 显式询问「失败场景有哪些？」 |
| 「约束条件不重要」 | 约束 = 选型依据 |
| 「成功标准是显然的」 | 显然 ≠ 写下来 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 一口气问多个问题 | 用户回答质量下降 |
| 不澄清 App 类型直接做 | 后续节点设计错位 |
| 把「约束条件」当可选项 | 最终交付时暴雷 |
| 跳过「失败场景」 | 工作流没有降级 |
| 不等用户确认就进入下一阶段 | 后续阶段建立在错误假设上 |

## 检查清单

- ☐ 五个核心问题全部回答
- ☐ Dify App 类型已选定 + 理由
- ☐ 失败场景已列出
- ☐ 文档已落盘到 `01-requirements.md`
- ☐ 文档满足 Verification 标准
- ☐ 用户已明确确认

## 下一步

用户确认后进入 [`brainstorm-design`](../brainstorm-design/SKILL.md) 阶段 2。
