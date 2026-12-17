---
name: loop-iteration
description: Use when the workflow contains iteration or loop logic — for example batch processing of an array, ReAct-style reflection loops, or any "return to upstream" edge. Produces loop-iteration design notes that are merged into 03-nodes.md and 05-edges.md.
---

# 循环 / 迭代处理（阶段 6.5）

`06-variables.md` 校验通过后、`07-failure-retry.md` 之前进行。仅当工作流包含循环 / 迭代节点时执行；产出并入 `03-nodes.md` 与 `05-edges.md`。

**适用版本**：Dify 1.16.1 现代结构（`custom-iteration-start` 伪节点 + 子节点 envelope），不使用旧版 `startNodeType` / `isIterationStart`。精确 YAML 见 [templates/node-templates.md §14](../templates/node-templates.md) 与 [templates/edge-templates.md §6](../templates/edge-templates.md)，字段级约束见 [dify-dsl-compatibility.md §9](../dify-dsl-compatibility.md)。

## 何时使用

- 需要对数组的每一项执行相同处理（批量翻译、批量调用 API）
- 需要在满足某条件前重复执行某段逻辑（ReAct 循环、反思循环）
- 需要累积汇总（累计计费、累计投票）

**不使用**：工作流无循环 / 迭代节点（直接跳过）；边只是简单线性 / 分支 / 并行。

## Iron Gate

- ☐ 阶段 6 变量流校验通过
- ☐ 已识别工作流中包含 iteration / loop 节点

## Iteration vs Loop 选型

| 维度 | Iteration | Loop（条件循环） |
| ---- | --------- | ---------------- |
| 驱动 | 遍历数组 | 条件 / 计数驱动 |
| 退出 | 数组遍历完自动退出 | 条件节点显式判断（`false` 分支退出） |
| Dify 实现 | `iteration` 节点 + 子图 | `if-else` 条件节点 + 回到上游的边 |
| 风险 | 数组过大耗时长 | 无退出条件时死循环 |

**优先选 Iteration**（更可控，Dify 原生支持）。Loop 必须有 `false` 退出分支。

## HARD-GATE：禁止迭代 / 循环嵌套

**Dify 1.16.1 DSL 禁止 `iteration-in-iteration` 与 `loop-in-loop` 嵌套**（校验器 `checkNoNestedIterations` 硬报错）。任意时刻整张工作流只允许出现**一层** iteration / loop。

业务上需要「对父数组中每项的子数组批量处理」时，使用**展平模式（flatten-then-iterate）**：

1. 在 iteration 上游放一个 `code` 节点，把 `(父项, 子项)` 笛卡尔积展平为 `flat_records[]`，每条记录同时携带父项上下文与子项
2. 只保留一层 iteration 遍历 `flat_records[]`
3. 子图内通过 `{{#<iteration_id>.item.xxx#}}` 同时访问父项与子项字段

```python
def main(notices: list) -> dict:
    flat = []
    for notice in notices:
        notice_id = notice.get("notice_id")
        notice_title = notice.get("notice_title")
        for std in notice.get("standards", []):
            flat.append({
                "notice_id": notice_id,
                "notice_title": notice_title,
                "standard": std,
            })
    return {"flat_records": flat}
```

> 若业务语义上需要「先收集再处理」的两段串行 iteration，第二个 iteration 必须是第一个的兄弟下游节点（经 code 聚合展平），不得成为第一个的子节点。

## 现代结构要点（必须逐项满足）

### Iteration 容器（`data.type: iteration`）

- 必需字段：`start_node_id`（指向专用 iteration-start 伪节点 `<id>start`）、`is_parallel`、`parallel_nums`、`error_handle_mode`、`iterator_selector`、`output_selector`、`output_type`、`height` / `width`（顶层与 data 一致）、`zIndex: 1`
- **不需要** `startNodeType`（0.x 旧字段）
- `output_selector` 必须指向子图末节点的真实输出字段
- **Dify 没有 `max_iteration` 配置**：迭代次数 = 输入数组长度，控制规模须在上游截断（如 `.slice(0, 100)`，建议默认上限 100）

### iteration-start 伪节点（每个迭代必须且只能 1 个）

- 顶层 `type: custom-iteration-start`、`id: <iteration_id>start`、`parentId: '<iteration_id>'`、相对坐标 `{x: 24, y: 68}`、`positionAbsolute = 容器 position + 相对 position`、`draggable: false`、`selectable: false`、`zIndex: 1002`
- `data.type: iteration-start`、`data.title: ''`（空字符串）、`data.isInIteration: true`、`data.desc: ''`、`data.selected: false`

### 子图内真实节点

- 顶层必须带 `extent: parent`、`parentId: '<iteration_id>'`、`zIndex: 1002`
- `data` 内必须带 `isInIteration: true`、`iteration_id: '<iteration_id>'`
- `position` 为**相对容器坐标**；`positionAbsolute = 容器 position + 相对 position`
- 子图内可引用 `{{#<iteration_id>.item#}}` / `value_selector: [<iteration_id>, item]`

### 子图边规则

- ✅ 入口边：`iteration-start 伪节点 → 子图第一个真实节点`（`sourceType: iteration-start`、`isInIteration: true`、`iteration_id: '<iteration_id>'`、`zIndex: 1002`）
- ✅ 子图内节点之间：`isInIteration: true`、`zIndex: 1002`
- ✅ 出口边：`iteration → 下一个外部节点`（`isInIteration: false`、`iteration_id: null`、`zIndex: 0`）
- ❌ 禁止迭代容器 → 子图节点直连边
- ❌ 禁止子图节点 → iteration 回边（iteration 通过 `output_selector` 捕获子图输出）
- ❌ 禁止边 data 出现 `isInLoop` / `loop_id`（即使是默认值也会触发 Dify 1.16.1 画布 useMemo 崩溃）

## 输出变量（仅两个）

| 字段 | 含义 | 引用方式 |
| ---- | ---- | -------- |
| `output` | 子图 `output_selector` 捕获的聚合输出数组 | 迭代外部：`value_selector: [<iteration_id>, output]` 或 `{{#<iteration_id>.output#}}` |
| `item` | 当前迭代项（仅子图内可见） | 子图内：`value_selector: [<iteration_id>, item]` 或 `{{#<iteration_id>.item#}}` |

> 不存在 `result` / `results` 输出变量；引用它们会在运行时抛 `VariableNotFoundError`。

## 迭代输入必须是干净的一维数组

**迭代次数 = `iterator_selector` 指向的数组长度**；多一层嵌套，迭代次数就少一个数量级（`[[r1,r2,r3]]` → 只循环 1 次，且子图内 `item.xxx` 全部取空）。

**禁止 `iterator_selector` 直接指向 `variable-aggregator`**：聚合器汇聚互斥分支时输出可能是 `[r1,r2,r3]`、`[[r1,r2,r3]]` 或 `[[...], null]`。

正确链路：

```text
① 聚合器 → code「展平/汇总」 → iteration   ← 多条互斥分支需要汇聚时
② code「解析列表」        → iteration   ← 上游只有一条路径时
```

配套展平 code 节点示例：

```python
def main(aggregated) -> dict:
    flat = []
    def walk(v, depth=0):
        if depth > 4:
            return
        if isinstance(v, (list, tuple)):
            for x in v:
                walk(x, depth + 1)
        elif isinstance(v, dict):
            flat.append(v)
    walk(aggregated)
    records = [r for r in flat if str(r.get("guid") or "").strip()]
    return {"records": records, "record_count": len(records)}
```

## 失败处理

`error_handle_mode` 合法值：

| 值 | 行为 | 适用场景 |
| ---- | ---- | -------- |
| `terminated` | 单条失败即终止整个迭代 | 强一致性流程 |
| `continue-on-error` | 失败继续，输出错误信息占位 | 允许脏数据的流程 |
| `remove-abnormal-output` | 丢弃失败项的输出，其余正常 | 采集 / 爬虫类（推荐） |

整个 iteration 失败时降级到 end 的兜底输出。

## 子图位置布局建议

- 第一个节点相对坐标建议 `x: 24, y: 68`（左上角留白），后续节点 x 递增约 300px、y 保持
- 容器 `width` / `height` 需容纳全部子节点；子节点 `positionAbsolute` 必须等于容器 `position` + 相对 `position`

## 输出（并入既有文档）

本阶段产出**不是独立文件**，而是对 `03-nodes.md` 与 `05-edges.md` 的补充：

1. 在 `03-nodes.md` 中补全 iteration 节点、`custom-iteration-start` 伪节点与子图节点的完整 `data` 字段
2. 在 `05-edges.md` 中补全 iteration 子图边（入口边、内部边、出口边）
3. 在 `02-brainstorm.md` 的异常路径表中记录单条失败处理策略

## Verification

- ☐ 工作流内无 iteration-in-iteration / loop-in-loop 嵌套
- ☐ 业务需要嵌套时已在 code 节点展平，只保留单一 iteration
- ☐ 每个 iteration 有且仅有一个 `custom-iteration-start` 伪节点，`start_node_id` 指向它
- ☐ 无 `startNodeType` 等 0.x 旧字段
- ☐ 子图节点顶层有 `extent: parent`、`parentId`、`zIndex: 1002`，`data` 有 `isInIteration: true`、`iteration_id`
- ☐ 子图节点坐标相对容器、`positionAbsolute` 一致
- ☐ 入口边从 `iteration-start` 出发（`sourceType: iteration-start`）；无容器直连边、无回边
- ☐ 无 `isInLoop` / `loop_id` 字段
- ☐ 迭代外部只引用 `.output`，子图内引用 `.item`；`iterator_selector` 指向 code 产出的一维数组（不直连 aggregator）
- ☐ iteration 含 `is_parallel` / `parallel_nums` / `error_handle_mode`
- ☐ 失败处理策略已确定；数据规模上限已定

## Human-in-the-Loop Gate

> 「循环/迭代设计已更新到 `03-nodes.md` 与 `05-edges.md`。**数据规模上限 N**（上游截断，默认 100）。**请确认：① 选型（iteration 还是 loop）；② 失败处理策略（error_handle_mode）；③ 数据规模上限；④ 子图结构完整（custom-iteration-start / start_node_id / extent / parentId / zIndex: 1002 / isInIteration / iteration_id / 相对坐标）。**」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「不控制输入数组长度」 | 数组过大耗尽资源 |
| 「循环里再嵌循环」 | Dify DSL 不支持，校验器硬报错 |
| 「失败忽略就好」 | 累计错误用户不知 |
| 「loop 出口不重要」 | 死循环 |
| 「迭代不需要专用 start 节点」 | 0.x 旧结构，1.x 画布渲染异常 |
| 「迭代输出有 results 变量」 | 不存在，运行时 VariableNotFoundError |
| 「聚合器输出直接接迭代」 | 可能只循环 1 次 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 不控制输入数组长度 | 资源耗尽 |
| 循环里嵌循环 / loop-in-loop | 校验器硬报错 / 死循环 |
| 循环里调用慢接口无超时 | 单次耗时长 |
| Loop 忘写 false 分支 | 死循环 |
| 缺 `custom-iteration-start` 或 `start_node_id` 未指向它 | 1.x 画布渲染异常 |
| 子图节点缺 `extent: parent` / `parentId` / `zIndex: 1002` / `isInIteration` / `iteration_id` | 渲染错位 / 失败 |
| 子图节点用画布绝对坐标当 position | 子图节点漂移到容器外 |
| 迭代容器直连子节点 / 子节点回边 | 渲染失败 |
| `iterator_selector` 直连 `variable-aggregator` | 迭代次数错误（N 条只循环 1 次） |
| 引用 `<iteration_id>.results` / `.result` | 运行时 VariableNotFoundError |
| iteration-in-iteration | Dify DSL 硬约束，校验器硬报错 |

## 检查清单

- ☐ 工作流内只有一层 iteration，没有嵌套（`checkNoNestedIterations` 通过）
- ☐ 业务需要嵌套时已在 code 节点展平
- ☐ iteration 节点 data 完整（`is_parallel` / `parallel_nums` / `error_handle_mode` / `start_node_id` 指向伪节点 / `iterator_selector` / `output_selector`）
- ☐ 每个迭代包含唯一 `custom-iteration-start` 伪节点（`data.title` 为空字符串）
- ☐ 子图节点 envelope 完整（`extent: parent` / `parentId` / `zIndex: 1002` / `data.isInIteration` / `data.iteration_id`）
- ☐ 子图节点使用相对坐标，`positionAbsolute = 容器 position + 相对 position`
- ☐ 入口边 `sourceType: iteration-start`，从伪节点出发；无回边、无容器直连边
- ☐ 迭代外部只引用 `.output`，子图内引用 `.item`
- ☐ 边 data 无 `isInLoop` / `loop_id`
- ☐ `iterator_selector` 指向 code 产出的数组，不直连 aggregator
- ☐ 子图节点 ID 在 `03-nodes.md` 中
- ☐ 失败处理策略已确定；用户已确认

## 下一步

进入 [`failure-retry`](../failure-retry/SKILL.md) 阶段 7。
