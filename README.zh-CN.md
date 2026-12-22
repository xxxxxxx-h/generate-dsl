# generate-dsl — Dify DSL 生成技能

[![validate-dsl](https://github.com/xxxxxxx-h/generate-dsl/actions/workflows/ci.yml/badge.svg)](https://github.com/xxxxxxx-h/generate-dsl/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Dify baseline](https://img.shields.io/badge/Dify-1.16.1%20verified-blue)](./references/version-deltas.md)
[![skills.sh](https://img.shields.io/badge/skills.sh-generate--dsl-8A2BE2)](https://skills.sh/xxxxxxx-h/generate-dsl)

**语言 / Languages：** [English](./README.md) | 简体中文

把业务需求系统化地转换为**可直接导入 Dify 的 Workflow DSL（YAML）**。
核心思路：**先设计，后生成** —— 先落盘设计文档，用户确认后再生成最终 DSL；同时把 Dify 的字段级硬约束固化成可执行的自检校验器。

> 主入口：[SKILL.md](./SKILL.md)
> 目录名 = 技能名：`generate-dsl`（frontmatter `name` 必须与目录名一致）

## 版本锚定与支持矩阵

| 目标 Dify | DSL schema | 状态 | 说明 |
| --- | --- | --- | --- |
| **1.16.1** | `0.7.0` | ✅ **已验证基线** | 字段结构来自 Dify 1.16.1 源码与导出样例；内置示例 `validate_dsl.js` 0 error / 0 warning |
| 1.17 – 1.21（社区最新 **1.21.0**，2026-12-11） | 预计仍为 `0.7.0` | ⚠️ **未验证 / 待跟进** | 字段可能变化：使用前先从目标实例导出一份工作流，对照 `references/version-deltas.md` 校准，再跑 `validate_dsl.js`；只有在该版本完成真实导入回归后才会升级为已验证基线 |
| ≤ 1.15.x | < 0.7.0 | ⚠️ 需降级 | 先导出目标实例样例对齐字段，不应直接使用本技能默认模板 |

字段级硬约束见 [dify-dsl-compatibility.md](./dify-dsl-compatibility.md)。

### 版本确认与技能更新

**目标 Dify 版本必须在阶段 0 由用户说明**（未说明时先询问）。若目标版本 ≠ 技能基线，或用户要求适配某个 Dify 版本：调用 [skill-maintenance](./skill-maintenance/SKILL.md) 子技能（**可委派给 agent 执行**），以目标实例导出的一份工作流 YAML 为证据，更新版本文档 / 模板 / 校验器 / 示例并跑通 `npm test`，变更记录写入 `references/version-deltas.md`；完成后回到主流程继续生成 DSL。未拿到目标版本样例前不得凭记忆臆造字段。

## 何时使用

**使用：** 「帮我生成一个 Dify 工作流 DSL」「导出一份 Dify yaml」「做一个 dify 工作流」；把业务需求转换为可导入 Dify 的 DSL 文件；对已有 Dify 工作流重新生成 DSL；批量生成某业务场景的 Dify 模板。

**不使用：** 仅在 Dify UI 上交互操作 / 开发 Dify 自定义插件 / 编写调用 Dify API 的应用代码。

## 安装（跨 Agent）

方式一：通过 [skills.sh](https://skills.sh) 注册表一行命令安装（自动放入对应 Agent 的 skills 目录）：

```bash
npx skills add xxxxxxx-h/generate-dsl
```

方式二：手动安装。本技能是纯文件型 skill（Markdown + Node.js 脚本），不依赖特定 Agent 平台。把技能目录复制到对应 Agent 的 skills 目录即可，目录名保持 `generate-dsl`：

| Agent | 安装位置（项目级 / 用户级） |
| --- | --- |
| CodeBuddy | `<项目>/.codebuddy/skills/generate-dsl/` 或 `~/.codebuddy/skills/generate-dsl/` |
| Claude Code | `<项目>/.claude/skills/generate-dsl/` 或 `~/.claude/skills/generate-dsl/` |
| Cursor | `<项目>/.cursor/skills/generate-dsl/` 或 `~/.cursor/skills/generate-dsl/` |
| Codex / 其他 | 放入 Agent 约定的 skills 目录（保持目录内相对路径不变） |

> 下文命令中的 `<skill_dir>` 指 `generate-dsl` 技能目录（即本 README 所在目录）。

## 目录结构

```
generate-dsl/
├── SKILL.md                              # 主入口（9 阶段流程 + Iron Gate + 快速模式 + 目录约定）
├── README.md                             # 英文 README
├── README.zh-CN.md                       # 中文 README（本文件）
├── LICENSE                               # MIT
├── dify-dsl-compatibility.md             # 字段级兼容性硬约束（唯一事实来源）
├── references/version-deltas.md          # DSL 版本依赖与升级流程
├── skill-maintenance/SKILL.md            # 阶段 0.5（按需）：按目标 Dify 版本更新技能（可委派 agent）
├── requirements-clarification/SKILL.md   # 阶段 1（HI Gate）
├── content-enrichment/SKILL.md           # 阶段 1.5（按需）：按项目需求补充字典/规范等数据资产
├── brainstorm-design/SKILL.md            # 阶段 2（HI Gate）
├── node-definition/SKILL.md              # 阶段 3（HI Gate）
├── prompt-generation/SKILL.md            # 阶段 4（HI Gate）
├── edge-definition/SKILL.md              # 阶段 5（HI Gate）
├── variable-flow/SKILL.md                # 阶段 6（Verification）
├── loop-iteration/SKILL.md               # 阶段 6.5（按需）
├── failure-retry/SKILL.md                # 阶段 7（Verification）
├── dsl-generation/SKILL.md               # 阶段 8（Final HI Gate）
├── templates/
│   ├── README.md                         # 模板与 30 项自检说明
│   ├── node-templates.md                 # 18 种节点 YAML 模板（v0.7.0+）
│   ├── edge-templates.md                 # 边 YAML 模板（v0.7.0+）
│   ├── example-simple-workflow.yml       # 完整 Chatflow 示例（可导入）
│   ├── validate_dsl.js                   # 自检脚本（30 项，可独立作为 CLI 使用）
│   ├── make_note_node.js                 # custom-note 注释节点生成器
│   └── package.json / package-lock.json  # Node 依赖（js-yaml）
└── examples/
    └── 全流程示例-售后工单智能标注.md       # 脱敏虚构项目的全流程实录（学习用）
```

## 流程模式

| 模式 | 适用场景 | 确认点 | 说明 |
| --- | --- | --- | --- |
| **标准模式（默认）** | 复杂需求 / 多分支 / 迭代 / 外部 HTTP / 需要完整可审阅设计文档 | 阶段 1-5、阶段 8 共 6 轮 HI Gate | 9 阶段逐步确认 |
| **快速模式（Lite）** | 需求清晰、单工作流、无嵌套迭代与外部 HTTP 的简单流程 | 合并设计确认 1 轮 + 最终确认 1 轮 | 阶段 1-5 合并为 `design.md` 一次确认；阶段 6/7 验证与 0 error/0 warning 仍强制执行 |

## 9 阶段流程（标准模式）

```
0. 触发与项目判型（Iron Gate；用户说明目标 Dify 版本）
0.5 版本适配（按需；目标版本 ≠ 基线时调用 skill-maintenance 更新技能）
1. 需求澄清 → 01-requirements.md        [HI Gate]
1.5 内容补充（按需；按项目需求补充字典 / 规范等资产，落盘 assets/）[HI Gate]
2. 头脑风暴 → 02-brainstorm.md          [HI Gate]
3. 节点架构 → 03-nodes.md               [HI Gate]
4. 提示词设计 → 04-prompts.md           [HI Gate]
5. 边梳理   → 05-edges.md               [HI Gate]
6. 变量流一致性 → 06-variables.md       [Verification]
6.5 循环/迭代（按需）→ 并入 03 / 05      [Verification]
7. 失败重试 → 07-failure-retry.md       [Verification]
8. DSL 生成与自检 → <workflow-name>.yml  [Final HI Gate] → 直接导入目标环境
```

产物统一写入会话目录：`<用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/`（阶段 0 通过 Iron Gate 后立即创建，禁止覆盖历史目录）。

## 内容补充（按项目需要）

**阶段 1.5（按需）**：当实际项目需求依赖工作区中缺失的字典、标签体系、术语表、规则表、枚举或样例数据时，先调用 [content-enrichment](./content-enrichment/SKILL.md) 子技能：

1. 盘点缺口并确认来源口径（用户提供 > 工作区已有 > 授权的内部/公开资料 > 样例归纳，外部来源须记录出处与日期）
2. 结构化落盘到会话目录 `assets/`，生成脚本与校验命令一并保留
3. 自动校验（语法 / 字段 / 主键 / 层级引用）+ 抽样核对
4. 输出 `01.5-content-enrichment.md` 并经用户确认后，才进入阶段 2

无数据缺口时跳过本阶段，并在 `01-requirements.md` 或 `trigger.md` 记录「无外部数据缺口」。禁止编造业务数据或来源；样例数据须脱敏。

## 调用示例

```text
Using generate-dsl to 生成"采集数据预处理"工作流 DSL。

需求：定时每天 08:00 拉取上游接口的增量数据，按行业分类后逐条做字段校验，
校验失败的记录走人工复核分支，全部成功则写回数据库。
```

更多对话节奏与完整实录见 [examples/全流程示例-售后工单智能标注.md](./examples/全流程示例-售后工单智能标注.md)（场景、字典、数据与编号均为虚构）。

## 阶段 8 自检

```bash
# 首次使用：安装 js-yaml 依赖（Node.js ≥ 14）
cd <skill_dir>/templates && npm install

# 校验本次会话产出的最终 DSL
node <skill_dir>/templates/validate_dsl.js \
  <用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/<workflow-name>.yml

# 或使用 npm script
cd <skill_dir>/templates
npm run validate -- <用户工作区>/dsl_output/<项目名称>_<YYYYMMDD_HHmm>/<workflow-name>.yml

# 快速自测：校验内置示例（期望 0 error / 0 warning）
npm run test
```

校验器也可作为独立 npm 包使用：`templates/` 目录声明了 `dify-dsl-validator` 包与 `dify-dsl-validate` CLI（`npm pack` 后可本地安装或发布）。仓库自带 GitHub Actions（`.github/workflows/ci.yml`），在 Node 18 / 20 上执行 `npm ci && npm test`。

## 硬约束速查

| 约束 | 说明 |
| --- | --- |
| Iron Law | 未产出文档 / 未获用户确认，禁止进入下一阶段（快速模式按合并确认规则执行） |
| HI Gate | 标准模式阶段 1-5 与阶段 8、快速模式设计确认与阶段 8，必须等用户明确回复「确认 / OK」 |
| HTTP 三段式 | 外部 HTTP 必须用原生 `http-request` → `code` 响应校验（输出 `is_valid`）→ `if-else` 路由；禁止 `code` 节点 `import requests`；失败分支禁止悬空 |
| 禁止嵌套 | `iteration-in-iteration` / `loop-in-loop` 为硬约束，校验器强制报错；嵌套需求用展平模式 |
| 边字段 | `data` 写 `isInIteration` / `iteration_id` / `sourceType` / `targetType`；**不写** `isInLoop` / `loop_id` |
| 描述与注释 | `app.description` 写一句话摘要；长说明用 `custom-note` 注释节点 |
| 敏感信息 | API Key / 密码 / Token 一律留空，由用户在 Dify 控制台配置 |
| 数据与版本证据 | 目标 Dify 版本须由用户说明；版本不一致时用 `skill-maintenance` 更新技能；缺失数据按 `content-enrichment` 先落盘校验并确认 |
| 交付形态 | 阶段 8 的 `<workflow-name>.yml` 即最终交付物，直接导入 Dify |

## 局限与边界

- **静态校验 ≠ 运行正确**：`validate_dsl.js` 检查的是 DSL 结构、信封、变量溯源、分支闭合、code 节点签名等已知硬约束，**不能**证明导入一定成功或运行结果正确。必须导入目标 Dify 实例并用真实输入做端到端回归（含失败分支）。
- **`0 error / 0 warning` 仅代表通过已知规则集**：规则来自 1.16.1 实测与源码核对，新版本字段变化可能尚未覆盖。
- **版本跟随需要维护**：Dify 升级后，先由用户说明目标版本并从目标实例导出工作流样例，调用 `skill-maintenance` 子技能（可委派 agent）按 `references/version-deltas.md` 的「版本升级流程」更新模板、校验器与文档。
- **示例数据均为虚构**：`examples/`、`templates/` 中的业务场景、字典、地名与编号均为脱敏改写/虚构，仅用于演示技能流程。

## 交流与反馈

欢迎提 Issue、PR，或者直接把你的想法发给我：**2064640013@qq.com**。不管是 bug 反馈、新 Dify 版本适配、想加的新阶段 / 数据补全思路，还是用这个技能跑出来的真实工作流，都欢迎一起交流，把技能打磨得更好用。

## 许可证

[MIT](./LICENSE)

许可证的唯一要求是保留 `LICENSE` 与版权声明（标准 MIT）。除此之外，注明出处属于社区倡议而非许可附加条件：商用、再分发或二次发布时，欢迎附上出处链接 https://github.com/xxxxxxx-h/generate-dsl 。详见 [NOTICE](./NOTICE)。
