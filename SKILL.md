---
name: generate-dsl
description: Use when user asks to create, generate, or export a Dify workflow DSL / YAML file, build a Dify app from business requirements, convert an existing workflow back into an importable YAML, or regenerate the DSL of an existing workflow. Triggers on "生成 Dify DSL", "导出一份 dify yaml", "做一个 dify 工作流", "dify workflow DSL", "dify app 配置导出", "重新生成 DSL". Output is a directly importable YAML file. Do NOT use for Dify UI operations, plugin development, or Dify API integration code.
---

# Dify DSL 生成技能

把业务需求系统化地转换为符合 Dify 规范的 Workflow DSL（YAML）文件。**先设计，后生成**：每个阶段产出可审阅的设计文档，**用户确认后才进入下一阶段**。

## 版本锚定

| 项 | 取值 |
| --- | --- |
| 目标 Dify | **1.16.1** |
| DSL schema version | `0.7.0`（导入前置条件，校验器硬性要求 ≥ 0.7.0） |
| 节点/边字段真相 | [templates/node-templates.md](./templates/node-templates.md) / [templates/edge-templates.md](./templates/edge-templates.md) |
| 完整参考样例 | [templates/example-simple-workflow.yml](./templates/example-simple-workflow.yml)（v0.7.0，自检 0 警告） |
| 字段级硬约束 | [dify-dsl-compatibility.md](./dify-dsl-compatibility.md) — **生成前必读** |
| 版本差异 | [references/version-deltas.md](./references/version-deltas.md) |

**目标 Dify 版本必须由用户在阶段 0 明确说明**（未说明时先询问，不得默认假设）。如目标 Dify ≠ 1.16.1，或用户要求更新技能：调用 [skill-maintenance/](./skill-maintenance/SKILL.md) 子技能（可委派给子代理 / agent），基于目标实例导出样例更新技能内容（版本文档 / 模板 / 校验器 / 示例）并跑通 `npm test` 后再生成；未获取目标版本样例前不得凭记忆臆造字段。`validate_dsl.js` 通过仅代表满足已知的静态结构约束，**不代表导入一定成功或运行结果正确**；交付前须在目标实例做端到端回归。

## 何时使用

**使用本技能：**

- 用户说「帮我生成一个 Dify 工作流 DSL」「导出一份 Dify yaml」「做一个 dify 工作流」
- 把业务需求转换为可导入 Dify 的 DSL 文件
- 对已有 Dify 工作流重新生成 DSL
- 批量生成某业务场景下的 Dify 模板

**不使用本技能：** 仅在 Dify UI 上交互操作 / 开发 Dify 自定义插件 / 编写调用 Dify API 的应用代码。

## 核心原则

1. **Iron Law** —— 任何阶段未产出文档、未经过用户确认，禁止进入下一阶段。
2. **设计先于实现** —— 需求 → 头脑风暴 → 节点 → 提示词 → 边 → 变量 → 失败处理全部完成后才生成 DSL。
3. **YAGNI** —— 仅生成与用户需求直接相关的节点与边。
4. **Evidence Before Claims** —— 每个阶段「完成」必须有落盘文档、校验结果或用户确认作证据。
5. **Human-in-the-Loop** —— 标准模式阶段 1-5 与阶段 8、快速模式「合并设计」与阶段 8，必须等用户明确回复「确认 / OK」。
6. **规则单一来源** —— 字段级硬约束以 [dify-dsl-compatibility.md](./dify-dsl-compatibility.md) + 模板为准；DSL 生成后必须通过 `validate_dsl.js`。
7. **数据与版本证据** —— 需求依赖的字典 / 规范 / 术语等缺失资料按 [content-enrichment/](./content-enrichment/SKILL.md) 先落盘、校验并确认；Dify 版本以用户说明 + 目标实例导出样例为准，版本不一致时按 [skill-maintenance/](./skill-maintenance/SKILL.md) 更新技能。

## 流程概览（9 阶段 + 2 个按需子阶段）

```mermaid
flowchart TD
    P0[阶段 0: 触发与项目判型<br/>Iron Gate] --> P05[阶段 0.5: 版本适配（按需）<br/>skill-maintenance]
    P05 --> P1[阶段 1: 需求澄清<br/>HI Gate]
    P1 --> P15[阶段 1.5: 内容补充（按需）<br/>content-enrichment]
    P15 --> P2[阶段 2: 头脑风暴<br/>HI Gate]
    P2 --> P3[阶段 3: 节点架构<br/>HI Gate]
    P3 --> P4[阶段 4: 提示词设计<br/>HI Gate]
    P4 --> P5[阶段 5: 边梳理<br/>HI Gate]
    P5 --> P6[阶段 6: 变量流一致性<br/>Verification]
    P6 --> P6A[阶段 6.5: 循环/迭代（按需）<br/>Verification]
    P6A --> P7[阶段 7: 失败与重试<br/>Verification]
    P7 --> P8[阶段 8: 生成与自检<br/>Final HI Gate]
```

| 阶段 | 子技能 | 输出文件 | 检查点 |
| ---- | ------ | -------- | ------ |
| 0 | 主 SKILL 内嵌 | `trigger.md` | Iron Gate |
| 0.5 | [skill-maintenance/](./skill-maintenance/SKILL.md)（目标版本 ≠ 基线或用户要求更新技能时） | 更新技能文件 + `references/version-deltas.md` 变更记录 | Verification |
| 1 | [requirements-clarification/](./requirements-clarification/SKILL.md) | `01-requirements.md` | **HI** |
| 1.5 | [content-enrichment/](./content-enrichment/SKILL.md)（需求依赖外部/缺失数据时） | `01.5-content-enrichment.md` + `assets/*` | **HI** |
| 2 | [brainstorm-design/](./brainstorm-design/SKILL.md) | `02-brainstorm.md` | **HI** |
| 3 | [node-definition/](./node-definition/SKILL.md) | `03-nodes.md` | **HI** |
| 4 | [prompt-generation/](./prompt-generation/SKILL.md) | `04-prompts.md` | **HI** |
| 5 | [edge-definition/](./edge-definition/SKILL.md) | `05-edges.md` | **HI** |
| 6 | [variable-flow/](./variable-flow/SKILL.md) | `06-variables.md` | Verification |
| 6.5 | [loop-iteration/](./loop-iteration/SKILL.md)（仅含迭代/循环时） | 并入 `03-nodes.md` / `05-edges.md` | Verification |
| 7 | [failure-retry/](./failure-retry/SKILL.md) | `07-failure-retry.md` | Verification |
| 8 | [dsl-generation/](./dsl-generation/SKILL.md) | `<workflow-name>.yml` + `README-使用说明.md` | **Final HI** |

## 流程模式（标准 / 快速）

阶段 0 判型时选择模式，并在 `trigger.md` 记录：

- **标准模式（默认）**：按上表 9 阶段逐阶段执行，阶段 1-5 与阶段 8 每阶段一次 HI Gate。
- **快速模式（Lite，仅当全部满足时可用）**：
  - 需求清晰、无歧义，或仅需 ≤ 3 个澄清问题
  - 单工作流，节点数 ≤ 8
  - 不含 `iteration` / `loop` 嵌套、不含外部 `http-request`
  - 用户明确同意简化流程

快速模式执行方式：
1. 阶段 0 照常通过 Iron Gate 并落盘 `trigger.md`（注明 `mode: lite`）
2. 阶段 1-5 合并为一份 `design.md`（含需求要点、节点清单、提示词、边、失败策略），**一次 HI Gate 确认**
3. 阶段 6 变量流校验与阶段 7 失败重试策略**仍必须执行**并落盘（可并入 `design.md`）
4. 阶段 8 自检 **0 error / 0 warning** 与最终 HI Gate **不可省略**
5. 任一条件不满足（例如新增分支/迭代/HTTP）→ 立即切回标准模式补齐设计文档
6. 若触发版本适配（阶段 0.5）或内容补充（阶段 1.5）：仍须按对应子技能执行并确认，产物并入 `design.md` 附录（资产保留在 `assets/`）或 `references/version-deltas.md` 变更记录

## Iron Gate（阶段 0）

**进入阶段 1 之前**必须确认：

- ☐ 用户明确表达了 Dify DSL 生成意图
- ☐ **用户已明确说明目标 Dify 版本**（未说明则主动询问；与技能基线不一致时记录并按 [skill-maintenance/](./skill-maintenance/SKILL.md) 处理）
- ☐ 已识别 Dify App 类型（chat / workflow / completion / agent / chatflow）
- ☐ 已评估项目规模（单工作流 / 多工作流拆分）
- ☐ 已评估是否需要**内容补充**（需求依赖字典 / 规范 / 术语 / 枚举 / 样例等缺失资料时，纳入阶段 1.5）

未通过 Iron Gate 不得进入阶段 1。

## Human-in-the-Loop 协议

每个 HI Gate 必须执行：

```
1. 完成本阶段设计文档 → 落盘到 <output_dir>/<编号>-<阶段名>.md
2. 输出文档路径 + 核心要点摘要
3. 询问：「请审阅。是否需要调整？确认无问题请回复『确认』或『OK』」
4. 等待用户答复
5. 用户回复「确认 / OK」 → 进入下一阶段
6. 用户提出修改 → 修订文档 → 回到第 1 步
```

**禁止假设用户已确认。禁止以「小修改」为由跳过确认。**

## Verification 协议

每个阶段声明「完成」前必须回答：必填字段是否齐全？自动化校验是否已运行？设计文档能否让另一个 agent 无歧义复现？

**没有验证证据，不得宣称「阶段完成」。**

## 强约束（HARD-GATE）

**以下条件全部满足前，禁止生成最终 DSL YAML：**

- ☐ 阶段 0 Iron Gate 通过（含用户已说明目标 Dify 版本）
- ☐ 目标 Dify 版本与技能基线不一致时：已通过 `skill-maintenance` 完成技能更新（或用户明确知情并接受按当前基线生成的风险）
- ☐ 标准模式下阶段 1-5 每个 HI Gate 用户已明确确认；快速模式下 `design.md` 已获用户确认且模式条件持续满足
- ☐ （如有）阶段 1.5 内容补充已落盘 `01.5-content-enrichment.md` + `assets/*`，校验通过并经用户确认
- ☐ 阶段 6 变量流一致性校验通过（无失败项）
- ☐ 阶段 7 失败处理策略已写入节点设计
- ☐ **工作流内不存在 iteration-in-iteration / loop-in-loop 嵌套（Dify DSL 硬约束）**
- ☐ 每个 `http-request` 节点均采用「原生请求 → 响应校验 → 后续动作」三段式，失败分支无悬空
- ☐ `app.description` 为单行一句话摘要（建议 ≤ 100 字符，硬上限 1000 字符）；长说明已迁入 `custom-note` 注释节点
- ☐ DSL 中无硬编码 API Key / 密码 / Token
- ☐ 阶段 8 `validate_dsl.js` 自检通过（0 error / 0 warning）
- ☐ 用户对整体设计最终确认

任一未满足 → 回到对应阶段补齐后再生成。

## 输出目录约定

每次生成任务在用户工作区下创建**独立会话目录**：

```
<用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/
├── trigger.md                  # 阶段 0
├── 01-requirements.md          # 阶段 1
├── 01.5-content-enrichment.md  # 阶段 1.5（按需：缺口/来源/校验/确认）
├── assets/                     # 阶段 1.5 按需落盘的结构化数据资产（如字典/规范表）
├── 02-brainstorm.md            # 阶段 2
├── 03-nodes.md                 # 阶段 3
├── 04-prompts.md               # 阶段 4
├── 05-edges.md                 # 阶段 5
├── 06-variables.md             # 阶段 6
├── 07-failure-retry.md         # 阶段 7
├── <workflow-name>.yml         # 阶段 8（最终 DSL，直接导入）
└── README-使用说明.md           # 阶段 8（导入步骤 + 验证用例 + 已知边界）
```

命名规则：

- 根目录固定 `dsl_output/`；子目录 `<project_name>_<YYYYMMDD_HHmm>`
- 快速模式（Lite）可只落盘 `trigger.md`、`design.md`、`<workflow-name>.yml`、`README-使用说明.md`（`design.md` 内需含变量流校验与失败重试章节；如触发阶段 1.5 则额外保留 `assets/` 并在 `design.md` 附录记录缺口与校验）
- **版本适配（阶段 0.5）不新增会话文件**：更新技能目录内文件，并在 `references/version-deltas.md` 的「版本升级变更记录」留痕；`trigger.md` 记录用户说明的目标 Dify 版本与是否完成适配
- `project_name` 用英文 `snake_case`，与 `<workflow-name>` 一致
- 时间取阶段 0 时刻；同一需求重新生成时新建目录，禁止覆盖历史目录
- 阶段 0 通过 Iron Gate 后**立即创建**目录并落盘 `trigger.md`；所有子技能中的 `<output_dir>` 均指该目录

## 交付（产出即导入）

阶段 8 产出的 `<workflow-name>.yml` **就是最终交付物**，可直接导入目标 Dify 环境（开发 / 测试 / 生产同一份）：

- 导入路径：Dify 控制台 → 应用 → 导入 DSL 文件 → 选择该 YAML
- 导入失败且有报错文案 → 按报错回阶段 8 修 DSL，重新生成并自检后再导入
- 导入成功后，在目标环境用真实输入做一次端到端回归（含失败分支兜底）
- 大 `code` 节点建议单节点 ≤ 8,000 字符、函数 ≤ 3 个，节点间用变量传递中间态（可维护性建议）

## 核心硬约束速查

| 约束 | 说明 |
| --- | --- |
| HTTP 三段式 | 外部 HTTP 必须用原生 `http-request` → `code` 响应校验（输出 `is_valid`）→ `if-else` 路由；禁止 `code` 节点 `import requests`；失败分支禁止悬空 |
| 禁止嵌套 | `iteration-in-iteration` / `loop-in-loop` 为 Dify DSL 硬约束，需要嵌套时用展平模式（flatten-then-iterate） |
| iteration 输入 | `iterator_selector` 必须指向能产出确定性一维数组的 `code` 节点，禁止直连 `variable-aggregator` |
| 边字段 | `data` 仅写 `isInIteration` / `iteration_id` / `sourceType` / `targetType`；**不写** `isInLoop` / `loop_id` |
| 节点/边信封 | 节点 ID 为 13 位时间戳字符串、顶层 `type: custom`、完整 envelope；边必带 `targetHandle` / `type: custom` / `zIndex` |
| code 节点契约 | `variables[*].variable` 与 `main()` 形参名逐字一致；inputs 全部被引用；`outputs` 为字典且 `children: null`；返回 key 与 outputs 一致 |
| 描述与注释 | `app.description` 只写一句话摘要；长说明迁入 `custom-note` 注释节点（用 `templates/make_note_node.js` 生成） |
| 敏感信息 | API Key / 密码 / Token 一律留空，由用户在 Dify 控制台配置 |

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「这个工作流很简单，跳过头脑风暴 / 澄清吧」 | 简单需求也有隐藏假设；不澄清就是默认推断 |
| 「用户应该已经确认了」 | 用户没说「确认 / OK」= 没确认；小修改也要走同一协议 |
| 「提示词模板差不多就行」 | 提示词决定大部分效果 |
| 「变量引用 / sourceHandle 后面再改」 | 运行时才暴雷，必须在生成前校验 |
| 「失败处理可以不做」 | 没有兜底的工作流不能上线 |
| 「把说明写详细点，全塞进 app.description」 | 超长会导致 Dify 应用页面无法保存；应迁入 `custom-note` |
| 「iteration 里再嵌一层也能跑」 | Dify DSL 硬约束，必须展平 |
| 「自检有几条警告无所谓」 | 警告通常对应运行时 / 渲染风险，0 warning 才算通过 |

## 检查清单（执行顺序）

- ☐ 阶段 0 Iron Gate 通过（含用户已说明目标 Dify 版本），会话目录已创建，`trigger.md` 已落盘
- ☐ （目标版本 ≠ 基线时）阶段 0.5 版本适配已完成：技能文件已更新、`npm test` 0 error / 0 warning、`references/version-deltas.md` 已记录变更
- ☐ 阶段 1 需求澄清 — `01-requirements.md` 用户确认
- ☐ （如需内容补充）阶段 1.5 内容补充 — `01.5-content-enrichment.md` + `assets/*` 落盘、校验通过且用户确认
- ☐ 阶段 2 头脑风暴 — `02-brainstorm.md` 用户确认（含是否需展平模式判定）
- ☐ 阶段 3 节点架构 — `03-nodes.md` 用户确认（无嵌套；所有 `http-request` 均有三段式节点链）
- ☐ 阶段 4 提示词设计 — `04-prompts.md` 用户确认
- ☐ 阶段 5 边梳理 — `05-edges.md` 用户确认（`http-request` → 校验 → 路由边齐全，失败分支无悬空）
- ☐ 阶段 6 变量流校验 — `06-variables.md` 通过；阶段 6.5 循环迭代（如有）已并入
- ☐ 阶段 7 失败重试 — `07-failure-retry.md` 写入节点（含 HTTP 业务层失败策略）
- ☐ 阶段 8 自检脚本通过（`checkNoNestedIterations` / `checkCodeNodeSignature` / 0 warning）+ 用户最终确认
- ☐ 最终 DSL 交付（`<workflow-name>.yml`，直接导入）+ `README-使用说明.md`
- ☐ （快速模式）`trigger.md` 已记录 `mode: lite`；`design.md` 含节点/提示词/边/变量流/失败策略并已确认；无迭代嵌套与 HTTP 节点

## 相关文档

- 兼容性硬约束：[dify-dsl-compatibility.md](./dify-dsl-compatibility.md)
- 节点 / 边模板：[templates/node-templates.md](./templates/node-templates.md) / [templates/edge-templates.md](./templates/edge-templates.md)
- 模板目录说明与校验命令：[templates/README.md](./templates/README.md)
- 版本依赖：[references/version-deltas.md](./references/version-deltas.md)
- 版本适配 / 技能更新子技能：[skill-maintenance/SKILL.md](./skill-maintenance/SKILL.md)
- 内容补充子技能：[content-enrichment/SKILL.md](./content-enrichment/SKILL.md)
- 全流程实录（虚构脱敏示例）：[examples/全流程示例-售后工单智能标注.md](./examples/全流程示例-售后工单智能标注.md)

> 许可证：[MIT](./LICENSE)（保留 LICENSE 与版权声明即可）；商用或二次发布时欢迎注明出处：https://github.com/xxxxxxx-h/generate-dsl （社区倡议，非许可附加条件，详见 [NOTICE](./NOTICE)）
