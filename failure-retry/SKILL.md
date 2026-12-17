---
name: failure-retry
description: Use after variable flow check passes. Defines retry strategy, fallback path, error variable, and global safety net for every node that can fail. Produces 07-failure-retry.md with node-level retry configs that are merged into 03-nodes.md.
---

# 失败重试机制（阶段 7）

阶段 6 变量流校验通过后进行（含 iteration 时应在阶段 6.5 之后）。**所有工作流都必须**经过本阶段，产出 `07-failure-retry.md`。字段规范见 [dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。

## 何时使用

- 所有 Dify DSL 生成场景
- 每个可能失败的节点都需要明确失败处理策略

## Iron Gate

- ☐ 阶段 6 变量流校验通过（含阶段 6.5 迭代校验，如适用）
- ☐ `03-nodes.md` / `04-prompts.md` / `05-edges.md` 都已用户确认

## 失败来源分类

| 来源 | 典型失败 | 推荐处理 |
| ---- | -------- | -------- |
| LLM | 超时 / rate limit / 内容安全 | 重试 + 降级为通用回答 |
| Agent | 工具调用失败 / 解析失败 | 重试 + 降级 |
| HTTP 请求 | 网络错误 / 5xx / 超时 / 业务错误码 | 网络层重试 + 业务层响应校验路由 + 降级 |
| 知识检索 | 无结果 / 向量库异常 | 重试 + 降级为无引用回答 |
| 代码执行 | 异常 / 字段缺失 | 走失败分支或返回带 error 的兜底结构 |
| 参数提取 | 提取不到参数 | 重试 + 提示用户补充 |
| 问题分类 | 分类不置信 | 走 default 分支 |
| Iteration | 单条失败 | `error_handle_mode: remove-abnormal-output` / `continue-on-error` / `terminated` |

## 五种失败处理策略

| 策略 | 含义 | 适用场景 |
| ---- | ---- | -------- |
| **fail-fast** | 失败立即抛出 | 代码节点、不可恢复错误 |
| **retry + fail** | 重试 N 次后失败抛出 | 临时性错误（5xx、超时） |
| **retry + fallback** | 重试 N 次后降级 | LLM、HTTP 请求 |
| **skip + fallback** | 单条失败跳过，继续主流程 | Iteration 中非关键步骤 |
| **silent default** | 不抛错，给保守默认 | 分类不置信、参数提取不到 |

## LLM 节点重试配置（Dify 1.x）

写在节点 `data` 内：

```yaml
data:
  retry_config:
    retry_enabled: true
    max_retries: 3
    retry_interval: 1000   # ms
    retry_on_status_codes: [429, 500, 502, 503, 504]
```

## HTTP 节点重试与 HTTP 三段式

```yaml
data:
  retry_config:
    max_retries: 3
    retry_enabled: true
    retry_interval: 100    # ms
  timeout:
    max_connect_timeout: 10
    max_read_timeout: 30
    max_write_timeout: 10
  ssl_verify: true
```

> ⚠️ **HTTP 三段式原则（必须遵守）**：`retry_config` 仅负责**网络层**重试（连接失败 / 5xx / 超时）；**业务层失败**（HTTP 200 + 业务错误码 / 响应体非 JSON / 关键字段缺失）无法靠 `retry_config` 覆盖，必须经独立的 `code` 响应校验节点 + `if-else` 路由节点处理。详见 [dify-dsl-compatibility.md §7](../dify-dsl-compatibility.md)。

生成 `07-failure-retry.md` 时，对每个 `http-request` 节点必须明确写出：

1. **网络层**：`retry_config`（`max_retries` / `retry_interval` / `retry_on_status_codes`）
2. **业务层**：响应校验节点的判定逻辑（覆盖 4 种响应：HTTP 200 + 业务成功 / HTTP 200 + 业务错误 / HTTP 4xx-5xx / 非 JSON 响应）
3. **后续动作**：`if-else` 路由节点的 `'true'`（成功）/ `'false'`（失败）分支各自连接到哪个下游节点
4. **失败分支禁止悬空**：必须接到明确失败处理节点（报错 / 跳过 / 重试链路 / 空 `end`）

## 设计要点

### 1. 错误信息收集

每个可能失败的 code 节点返回结构化结果，把错误信息放入 outputs 声明的字段（如 `error`），供下游判断与兜底展示：

```python
def main(data) -> dict:
    try:
        return {"result": process(data), "error": ""}
    except Exception as e:
        return {"result": None, "error": str(e)}
```

> 输出 key 必须与 `data.outputs` 声明一致；写法和缩进遵循 [dify-dsl-compatibility.md §10](../dify-dsl-compatibility.md)。

### 2. 全局兜底（end / answer 节点）

- Workflow：`end` 节点的兜底输出引用失败处理节点 / 降级节点输出的 `error` 或默认文案
- Chatflow：`answer` 节点兜底模板引用失败处理节点输出（如 `{{#<error_node>.error#}}`），不要引用未声明变量

```yaml
# end 节点 data.outputs 片段
data:
  outputs:
  - variable: answer
    value_selector: [<llm_node_id>, text]
    value_type: string
  - variable: error
    value_selector: [<fallback_node_id>, error]
    value_type: string
```

### 3. 降级路径

降级路径必须**不依赖同一失败节点**：

| 失败节点 | 降级方案 |
| -------- | -------- |
| LLM | 返回预设「抱歉，暂无法回答」 |
| HTTP | 走失败处理节点，返回默认值 / 缓存 + 错误标记 |
| 知识检索 | LLM 无引用回答 |
| 代码执行 | 输出 error 字段并路由到 end 兜底 |

### 4. 超时控制

| 节点类型 | 建议超时 |
| -------- | -------- |
| LLM | 30~60s |
| HTTP | 10~30s |
| 知识检索 | 10s |
| 代码 | 5~10s |

## 输出 `07-failure-retry.md`

```markdown
# 07-failure-retry.md — 失败处理与重试

## 1. 总体策略
| 策略 | 是否采用 | 说明 |
| ---- | -------- | ---- |
| 全局 fail-fast | 是 | 不可恢复错误 |
| LLM retry + fallback | 是 | max_retries=3 |
| HTTP 网络层 retry + 业务层校验路由 | 是 | retry_config + 响应校验 + if-else（HTTP 三段式） |
| Iteration skip | 是 | 单条失败跳过 |

## 2. 节点级失败配置

### 2.1 <节点 ID>
- 节点类型 / 失败判定 / 重试配置 / 降级路径 / 降级说明

### 2.X <http-request 节点 ID>（HTTP 三段式）
- **网络层重试**：retry_config.max_retries=N，retry_interval=100ms，retry_on_status_codes=[429, 500, 502, 503, 504]
- **业务层校验**：下游 `<响应校验节点>` 覆盖 4 种响应
  - HTTP 200 + 业务成功（code ∈ success_codes）→ is_valid=True
  - HTTP 200 + 业务错误（code ∉ success_codes）→ is_valid=False
  - HTTP 4xx / 5xx → is_valid=False
  - 响应体非 JSON → is_valid=False
- **后续动作路由**：下游 `<if-else 路由节点>`
  - `sourceHandle: 'true'` → `<成功处理节点>`
  - `sourceHandle: 'false'` → `<失败处理节点>`（禁止悬空）

## 3. 错误变量
- 变量名：<error / 自定义错误字段>
- 来源：<哪个节点哪个 outputs 字段>
- 用途：<end / answer 展示 / 日志 / 监控>

## 4. 全局兜底
- 节点 ID：<end / answer / 兜底节点>
- 兜底输出模板
- 兜底触发条件

## 5. 监控建议
- 日志字段 / 告警阈值 / 排查路径
```

路径：`<output_dir>/07-failure-retry.md`

## Verification

- ☐ 每个「可能失败」的节点都有失败策略
- ☐ 重试次数、间隔、错误码范围已明确
- ☐ 降级路径不依赖同一失败节点
- ☐ 全局兜底输出已设计
- ☐ 错误变量已定义
- ☐ 每个 `http-request` 节点都设计了「原生请求 → 响应校验 → 后续动作路由」节点链
- ☐ 每个 `http-request` 的失败分支都有明确下游节点（无悬空）

## Human-in-the-Loop Gate

> 「失败重试设计文档已生成：`07-failure-retry.md`。**请确认每个失败节点的策略、降级路径、全局兜底。** 特别注意：兜底输出模板是否符合预期？如确认无问题请回复"确认"或"OK"。」

## Red Flags — STOP

| 想法 | 现实 |
| ---- | ---- |
| 「重试无限次」 | 资源耗尽 |
| 「4xx 也重试」 | 永远失败 |
| 「降级路径跳过」 | 用户看到原始报错 |
| 「不需要兜底」 | 异常直接 500 |
| 「只靠 retry_config 就行」 | 业务层错误码不会被拦截 |

## 反模式（红牌）

| 红牌 | 后果 |
| ---- | ---- |
| 重试无次数限制 | 资源耗尽 |
| 对 4xx 错误也重试 | 永远失败 |
| 降级路径仍依赖失败节点 | 又失败一次 |
| 无错误变量收集 | 线上问题无法定位 |
| end / answer 没有兜底 | 用户看到原始报错 |
| 重试间隔过短 | 触发 rate limit |
| 多个节点错误信息互相覆盖 | 排查困难 |
| `http-request` 仅靠 `retry_config`，无业务层响应校验节点 | 违反 HTTP 三段式；业务错误码无法被拦截 |
| `http-request` 失败分支悬空 | 违反 HTTP 三段式；业务失败时工作流断流 |

## 检查清单

- ☐ 每个「可能失败」的节点都有失败策略
- ☐ 重试次数、间隔、错误码范围已明确
- ☐ 降级路径不依赖同一失败节点
- ☐ 全局兜底输出已设计，错误变量已定义
- ☐ 每个 `http-request` 节点都设计了 HTTP 三段式节点链
- ☐ `http-request` 失败分支有明确下游节点
- ☐ 文档已落盘到 `07-failure-retry.md`
- ☐ 用户已确认

## 下一步

进入 [`dsl-generation`](../dsl-generation/SKILL.md) 阶段 8 生成最终 DSL。
