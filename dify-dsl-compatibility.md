# Dify DSL 兼容性规范（强制约束）

> 适用版本：**Dify 1.16.1 / DSL schema `0.7.0`**。
> 本文件是字段级硬约束的**唯一事实来源**；阶段 8（dsl-generation）必须严格遵守。`templates/validate_dsl.js` 自动拦截其中大部分规则，其余需在生成后人工逐项核对。节点/边的完整 YAML 结构见 [templates/node-templates.md](./templates/node-templates.md) 与 [templates/edge-templates.md](./templates/edge-templates.md)。

---

## 1. 节点 ID 与边 ID

**节点 ID**：必须是 13 位毫秒时间戳**字符串**（带引号）。

```yaml
id: '1723619551968'
```

- 禁止 snake_case 语义 ID（`start`、`clean_list`）与非数字短字符串；Dify 仅接受数字格式 ID，且与 JS / Python / Dify 保留字冲突的 ID 会被校验器拦截
- 每个节点 ID 工作流内唯一；冲突时递增 1ms
- 迭代伪节点例外：`id: 1723619551968start`（`<iteration_id>start`，不带引号）

**边 ID**：推荐 `<src_ts>-<handle>-<tgt_ts>-target`，普通顺序边 handle 为 `source`，分支边 handle 为 `true` / `false` / `case_id` / `category.name`。

```yaml
id: 1787752000001-source-1787752000002-target   # 不带引号
source: '1787752000001'                         # source / target 必须带引号
target: '1787752000002'
```

---

## 2. 顶层结构与必填字段（v0.7.0+）

```yaml
app:
  description: <单行一句话摘要，≤ 100 字符>   # 详见 §16
  icon: 🤖
  icon_background: '#FFEAD5'
  icon_type: emoji                          # 必须
  mode: workflow                            # workflow / advanced-chat / chat / completion / agent
  name: <应用名>
  use_icon_as_answer_icon: false            # 必须

dependencies: []                            # 必须；使用 marketplace 插件时按 §3 声明

kind: app
version: 0.7.0                              # 必须 ≥ 0.7.0

workflow:
  conversation_variables: []
  environment_variables: []
  features:
    file_upload: {}
    opening_statement: ''
    retriever_resource:                     # 单数，不是 retriever_resources
      enabled: false
    sensitive_word_avoidance:
      enabled: false
    speech_to_text:
      enabled: false
    suggested_questions: []
    suggested_questions_after_answer:
      enabled: false
    text_to_speech:
      enabled: false
      language: ''
      voice: ''
  graph:
    edges: []
    nodes: []
    viewport:                               # 必须：{ x, y, zoom }
      x: 0
      y: 0
      zoom: 1
  rag_pipeline_variables: []                # 必须
```

- 旧版 0.1.x 格式（缺 `dependencies` / `viewport` / 节点信封 / `targetHandle`）**无法导入**
- `workflow.features` 缺少 `retriever_resource` / `sensitive_word_avoidance` / `text_to_speech` 整块会触发画布 React 渲染失败

---

## 3. dependencies 与 marketplace 插件

LLM 节点使用 marketplace 插件（如 `provider: langgenius/deepseek/deepseek`）时，必须在 `kind: app` 同级声明：

```yaml
dependencies:
- current_identifier: null
  type: marketplace
  value:
    marketplace_plugin_unique_identifier: langgenius/deepseek:0.0.20@<hash>
    version: null
```

`value.version` 在 0.7.0 中为新增字段，写 `null`。`marketplace_plugin_unique_identifier` 可从 Dify 已安装该插件的应用导出 YAML 获取；禁止硬编码 API Key。

---

## 4. 节点信封与通用字段

```yaml
- data:
    title: <节点标题>
    desc: ''
    type: <节点类型>                        # 具体类型在 data.type
  height: 90                                # 必须
  width: 244                                # 必须
  id: '1723619551968'                       # 必须（时间戳字符串）
  position: { x: 80, y: 280 }
  positionAbsolute: { x: 80, y: 280 }       # 必须；顶层节点与 position 一致
  selected: false
  sourcePosition: right                     # 必须
  targetPosition: left                      # 必须
  type: custom                              # 必须（专用伪节点例外：custom-iteration-start / custom-note）
  zIndex: 0
```

- 节点顶层 `type` 永远是 `custom`（`iteration-start` 用 `custom-iteration-start`，注释节点用 `custom-note`）
- 节点 ID 唯一、边 ID 唯一；`edge.source` / `edge.target` 必须存在于 nodes
- 顶层 `start` 无入边；`end` / `answer` 无出边；除入口 / 出口 / 迭代内节点 / 注释节点外，每个节点至少一条入边和一条出边
- 迭代内节点：顶层 `extent: parent`、`parentId: '<iteration_id>'`、`zIndex: 1002`，`position` 为相对容器坐标，`positionAbsolute = 父容器 position + 相对 position`（顶层容器 `position === positionAbsolute`，不存在多层嵌套）

---

## 5. LLM 节点完整字段

缺字段可能导致导入失败或运行异常：

```yaml
- data:
    context:
      enabled: false
      variable_selector: []
    desc: ''
    model:
      completion_params:
        temperature: 0
      mode: chat
      name: deepseek-v4-flash
      provider: langgenius/deepseek/deepseek
    prompt_template:
    - id: <UUID①>                           # 必须：每条消息 UUID
      role: system
      text: |
        ...
    - id: <UUID②>
      role: user
      text: |
        ...
    reasoning_format: separated             # 必须
    selected: false
    structured_output_enabled: true         # 必须（扁平布尔；0.7.0 不再使用嵌套 structured_output）
    title: ...
    type: llm
    variables: []                           # 变量直接写在 prompt_template 文本中
    vision:
      enabled: false
```

- `prompt_template[].id` 符合 UUID 格式 `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`
- `provider`：内置 OpenAI 为 `openai`；marketplace 插件为 `langgenius/<plugin>/<sub>`，并同步在 `dependencies` 声明
- Prompt 变量语法 `{{#node_id.var#}}`；内置输出 `text`、`usage`、`finish_reason`

---

## 6. 其他常用节点要点

### start

每个变量至少包含 `variable`、`type`、`label`、`required`、`options`、`max_length`；`default` / `hint` / `placeholder` 在 0.7.0 可选。文件类型补充 `allowed_file_types` / `allowed_file_extensions` / `allowed_file_upload_methods`。`type: select` 必须给 `options`。**start 的 `variables[].variable` 即输出变量**，下游可直接 `value_selector: ['<start_id>', '<var>']` 或 `{{#<start_id>.<var>#}}` / `{{#sys.query#}}` 引用。

### end

`data.outputs` 为**数组**，每项 `{ variable, value_selector: [node_id, var], value_type }`。

### answer（Chatflow）

`id` 同样使用 13 位时间戳字符串（不要写 `'answer'`）；`data.answer` 支持 `{{#node_id.var#}}`。

### variable-aggregator

`data.output_type`（string / array[string] / object）；`data.variables` 支持简化形式 `[[node_id, var], ...]` 或带别名的 `[{ value_selector: [node_id, var], type, name }]`。并行分支汇聚后如接 iteration，必须再经过 code 展平（见 §9）。

### template-transform

Jinja2 语法 `{{ var }}`（**不加 `#`**）；`variables[].variable` 与模板占位符一致。

### if-else

`case_id` 为 `'true'` / `'false'` 字符串（带引号）；支持多分支时第 2 个及以后 case 的 `case_id` 为 UUID，兜底分支用 `sourceHandle: 'false'`（见 §13）。边 `sourceHandle` 必须与 `case_id` 严格一致。

### question-classifier / parameter-extractor

内置输出分别为 `class_name` / `class_id` 与每个 `parameter.name`；classifier 的 `sourceHandle` 必须等于 `categories[].name`。

---

## 7. http-request 字段规范与 HTTP 三段式

### 7.1 字段规范

| 字段 | 错误写法 | 正确写法 |
| --- | --- | --- |
| SSL 开关 | `ssl_certificate_verify: false` | `ssl_verify: true` |
| 鉴权类型 | `authorization.type: none` | `authorization.type: no-auth`（或 `bearer` / `api-key`，密钥在控制台配置） |
| Body 结构 | `body: "{}"`（字符串） | 对象 `body: { data: [], type: none }`（JSON 请求按 `{ data: [...], type: json }` 填写） |
| Headers | `headers: '{"User-Agent":"..."}'` | 字符串（空串 `''` 或多行 key: value） |
| 重试配置 | 缺省 | `retry_config: { retry_enabled: true, max_retries: 3, retry_interval: 100 }` |

```yaml
- data:
    authorization:
      config: null
      type: no-auth
    body:
      data: []
      type: none
    headers: ''
    method: get
    params: ''
    retry_config:
      max_retries: 3
      retry_enabled: true
      retry_interval: 100
    ssl_verify: true
    timeout:
      max_connect_timeout: 10
      max_read_timeout: 30
      max_write_timeout: 10
    type: http-request
    url: https://example.com/api
    variables: []
```

`http-request` 的输出 `body` / `status_code` / `headers` 由运行时注入，下游 code 节点可直接通过 `value_selector` 引用。

### 7.2 三段式节点链（强制）

```
[上游] → http-request（原生请求） → code（响应校验，输出 is_valid） → if-else（后续动作路由）
                                                                      ├─ 'true'  → 成功分支
                                                                      └─ 'false' → 失败处理节点（禁止悬空）
```

| 阶段 | 节点类型 | 职责 |
| --- | --- | --- |
| ① 原生请求 | `http-request` | method / url / headers / body / timeout / retry |
| ② 响应校验 | `code`（推荐 python3） | 解析 `body` 与 `status_code`，校验 HTTP 状态码 + 业务返回码，输出 `is_valid` / `error` / `data` |
| ③ 后续动作 | `if-else` | 按 `is_valid` 路由到成功 / 失败分支 |

**禁止：**

- `code` 节点 `import requests` / `urllib` 发起 HTTP（沙箱不保证可用、绕过 Dify 鉴权与可观测性）
- `http-request` 后直接连业务节点（4xx/5xx / 业务错误码未被拦截，脏数据流入）
- 仅依赖 `retry_config` 覆盖业务失败（它只处理网络层失败）
- 失败分支 `sourceHandle: 'false'` 悬空（必须接到明确失败处理节点：报错 / 跳过 / 重试链路 / 空 `end`）
- `url` / `headers` / `body` 中硬编码 API Key / 密码 / Token（模板变量必须来自上游节点输出）

### 7.3 响应校验节点最小实现

```python
def main(body: str, status_code: int) -> dict:
    import json

    if status_code != 200:
        return {"is_valid": False, "error": f"HTTP {status_code}", "data": None}

    try:
        payload = json.loads(body) if isinstance(body, str) else body
    except Exception as e:
        return {"is_valid": False, "error": f"JSON 解析失败: {e}", "data": None}

    if payload.get("code") not in (0, 200, "0", "200"):
        return {"is_valid": False, "error": payload.get("msg") or "业务错误", "data": None}

    return {"is_valid": True, "error": "", "data": payload.get("data")}
```

- 校验节点必须覆盖至少 4 种响应：HTTP 200 + 业务成功 / HTTP 200 + 业务错误 / HTTP 4xx-5xx / 非 JSON 响应体
- `outputs` 必须声明 `is_valid`（boolean）、`error`（string）、`data`（object），且 `children: null`（见 §10）
- 路由节点 `if-else` 条件：`variable_selector: [<校验节点ID>, is_valid]`，`comparison_operator: is`，`value: true`，`varType: boolean`
- 生成后自检：每个 `http-request` 下游第一个节点是 `code` 或 `if-else`；`retry_config.max_retries ≥ 1`；用模拟输入跑过 4 种响应样例

---

## 8. 边结构与字段

```yaml
- data:
    isInIteration: false          # 必须：外部边=false；迭代内边=true
    iteration_id: null            # 必须：外部边=null；迭代内=<iteration_id>
    sourceType: <源节点 data.type>  # 必须
    targetType: <目标节点 data.type> # 必须
    # 禁止写 isInLoop / loop_id（整字段省略，保留默认值会导致 Dify 1.16.1 画布 useMemo 崩溃）
  id: '1723619551968-source-1723619551969-target'
  source: '1723619551968'
  sourceHandle: source            # 普通节点 source；分支节点 'true'/'false'/<case_id>/<category.name>
  target: '1723619551969'
  targetHandle: target            # 必须
  type: custom                    # 必须
  zIndex: 0                       # 外部边 0；迭代内边 1002
```

**sourceHandle 语义**：

| 源节点 type | sourceHandle |
| --- | --- |
| 普通节点（start / llm / code / ...）与 `iteration-start` | `source` |
| `if-else` | `'true'` / `'false'` / 多分支 `case_id`（UUID） |
| `switch` | 各 `cases[].case_id` |
| `question-classifier` | 各 `categories[].name` |

- `if-else` 不能用 `yes` / `no` / `case_true` 等自定义 handle；`switch` 不能带 `case_` 前缀；handle 拼写必须逐字一致
- 并行分支必须经 `variable-aggregator` 汇聚到下游；循环 / if-else 回边必须同时有退出分支（`false`），否则死循环

---

## 9. Iteration 节点现代结构与硬约束

完整 YAML 见 [templates/node-templates.md §14](./templates/node-templates.md)；边模板见 [templates/edge-templates.md §6](./templates/edge-templates.md)。

### 9.1 容器节点（`data.type: iteration`）

必须字段：

```yaml
- data:
    type: iteration
    title: 批量处理
    desc: ''
    selected: false
    iterator_selector: [<上游节点ID>, <数组变量>]
    # iterator_input_type: array[object]   # 可选：array[object] / array[string] / array[number] / array[file]
    output_selector: [<子图末节点ID>, <输出变量>]
    output_type: array[object]
    is_parallel: false
    parallel_nums: 10
    error_handle_mode: remove-abnormal-output   # terminated / continue-on-error / remove-abnormal-output
    start_node_id: 1723619551968start           # 必须：指向专用 iteration-start 伪节点
    height: 300
    width: 900
  height: 300
  width: 900
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  sourcePosition: right
  targetPosition: left
  type: custom
  zIndex: 1
```

**不需要** 0.x 旧字段 `startNodeType`；`output_selector` 必须指向子图末节点的真实输出字段。

### 9.2 专用 iteration-start 伪节点（每个迭代必须且只能 1 个）

```yaml
- data:
    desc: ''
    isInIteration: true
    selected: false
    title: ''                                 # 必须空字符串
    type: iteration-start
  draggable: false
  height: 48
  id: 1723619551968start                      # 容器 ID + "start"
  parentId: '1723619551968'
  position: { x: 24, y: 68 }                   # 相对容器坐标
  positionAbsolute: { x: 424, y: 268 }         # = 容器 position + 相对 position
  selectable: false
  sourcePosition: right
  targetPosition: left
  type: custom-iteration-start                # 顶层 type，不是 custom
  width: 44
  zIndex: 1002
```

### 9.3 子图内真实节点

顶层必须带 `extent: parent`、`parentId: '<iteration_id>'`、`zIndex: 1002`；`data` 内必须带 `isInIteration: true` 与 `iteration_id: '<iteration_id>'`；`position` 用相对容器坐标，`positionAbsolute = 容器 position + 相对 position`。**禁止**写 `isInLoop` / `loop_id`。

### 9.4 子图边规则

- ✅ `iteration-start 伪节点 → 子图第一个真实节点`：`data.sourceType: iteration-start`、`data.isInIteration: true`、`data.iteration_id: '<iteration_id>'`、`zIndex: 1002`
- ✅ 子图内节点之间的边：`isInIteration: true`、`zIndex: 1002`
- ✅ `iteration → 下一个外部节点`：`isInIteration: false`、`iteration_id: null`、`zIndex: 0`
- ❌ 禁止迭代容器 → 子图节点直连边
- ❌ 禁止子图节点 → iteration 回边（聚合由 `output_selector` 完成）

### 9.5 输出变量

| 字段 | 含义 | 引用方式 |
| --- | --- | --- |
| `output` | 子图捕获的聚合输出数组 | 迭代外部：`value_selector: [<iteration_id>, output]` 或 `{{#<iteration_id>.output#}}` |
| `item` | 当前迭代项（仅子图内可见） | 子图内：`value_selector: [<iteration_id>, item]` 或 `{{#<iteration_id>.item#}}` |

不存在 `result` / `results` 输出变量，引用会抛 `VariableNotFoundError`。

### 9.6 HARD-GATE：禁止 iteration / loop 嵌套

Dify 1.16.1 禁止 `iteration-in-iteration` 与 `loop-in-loop`（校验器 `checkNoNestedIterations` 硬报错）。业务上需要「对父项的子项批量处理」时，使用**展平模式（flatten-then-iterate）**：

1. 在 iteration 上游放一个 `code` 节点，把 `(父项, 子项)` 笛卡尔积展平为 `flat_records[]`，每条记录同时携带父项上下文与子项
2. 只保留一层 iteration 遍历 `flat_records[]`
3. 子图内通过 `{{#<iteration_id>.item.xxx#}}` 访问父项与子项字段

```python
def main(notices: list) -> dict:
    flat = []
    for notice in notices:
        for std in notice.get("standards", []):
            flat.append({
                "notice_id": notice.get("notice_id"),
                "notice_title": notice.get("notice_title"),
                "standard": std,
            })
    return {"flat_records": flat}
```

### 9.7 迭代输入形态与规模

- **迭代次数 = 输入数组长度**；`iterator_selector` 必须指向能产出确定性一维数组的 `code` 节点（或 template-transform）
- **禁止** `iterator_selector` 直连 `variable-aggregator`：聚合器汇聚互斥分支时输出可能是 `[r1,r2,r3]`、`[[r1,r2,r3]]` 或 `[[...], null]`，直连会导致「N 条输入只循环 1 次」；正确链路：`聚合器 → code 展平 → iteration`
- Dify iteration 没有 `max_iteration` 配置；控制规模须在上游截断数组（如 `.slice(0, 100)`，默认上限建议 100）
- `error_handle_mode`：`terminated`（单条失败终止，强一致场景）/ `continue-on-error`（继续并输出错误占位）/ `remove-abnormal-output`（丢弃失败项，采集类推荐）

---

## 10. code 节点契约

### 10.1 语言与块标量

- `code_language: python3`（推荐）或 `javascript`（均可用）；Python 代码必须用 YAML literal block scalar `|`，**严禁** JSON 字符串折行（会导致 `IndentationError`）
- `LLM prompt_template[].text` 同理使用 `|` 块标量

### 10.2 输入契约（双向）

Dify 以 **`main(**inputs)`** 方式把 `data.variables[*].variable` 作为关键字参数注入：

- `variables[*].variable` 必须与 `main()` 形参名**逐字一致**：缺同名输入 → `TypeError: missing required positional argument`；多余输入 → `TypeError: got an unexpected keyword argument`
- 注入名（`variable`）与源输出名（`value_selector[1]`）是两件事，可不同（如 aggregator 输出 `output` 注入为 `record`）
- `main` 函数必须存在；禁止用 `*args` / `**kwargs` 接收注入；`variables` 中变量名不可重复
- 所有声明的 inputs 必须在函数体内至少被引用一次（否则报 `Not all output parameters are validated`；确实预留的参数可显式 `_ = param` 占位）
- 该错误在画布上不可见、节点内 `try/except` 兜不住，必须由 `validate_dsl.js` 在生成期拦截

### 10.3 输出契约

- `data.outputs` 必须是**字典**形式（不是数组）；每个键是变量名，值 `{ children: null, type: <type> }`
- **`children` 必须为 `null`**，禁止 `{}`（空 dict 会被 Dify sanitize 为 None，运行时 `Not all output parameters are validated`）
- 子键缩进必须比 `outputs:` 深 2 格，`children` / `type` 再深 2 格（避免解析成 `data` 的其他字段导致 `outputs` 丢失）
- `main` 返回字典的**顶层 key 必须覆盖 `outputs` 声明的所有 key**，缺失会报 `Output <name> is missing.`

```yaml
    outputs:
      result:
        children: null
        type: object
```

### 10.4 参数增删的同步清理

删除/新增 code 节点的一个输入参数时，必须同步更新 6 处：

1. `start.variables` 对应项
2. 上游节点对 `{{#<start>.<var>#}}` 的引用
3. `code.data.variables` 中对应 `value_selector`
4. `code` 函数的 `def main(...)` 签名
5. 函数体内该参数的使用
6. `code.data.desc` 中的相关描述

整段代码结构变更时一次性重写 `code` 字段，避免零散替换导致缩进错乱。

---

## 11. Agent 节点字段

- `agent_parameters.allowed_tools` 禁止写 `type: variable, value: ''`（会被解析为「引用名为空的变量」→ `Variable '' does not exist`）；无工具时写 `type: constant, value: []`，或 `type: variable` + 非空变量名
- `output_schema` 不得为 `{}`（与 `children: {}` 同坑，会被 sanitize 为 None）；应为 `null` 或明确 schema
- Agent 输出同样遵循「输出必须匹配声明的输出字段」

---

## 12. Trigger 节点（trigger-schedule / trigger-webhook）

- 触发节点是工作流入口：无入边、有出边，`nodes` 中建议放在首位；与 `start` **互斥**（用 trigger 则不再放 start）
- **所有调度/配置字段必须平铺在 `data` 上，禁止嵌套在 `data.config` 下**（嵌套会导致画布渲染崩溃 `Cannot read properties of undefined (reading 'map')`）
- 定时触发器最多 1 个；`trigger-schedule` 无输出变量，触发时更新 `sys.timestamp`（不存在 `trigger_time` / `trigger_metadata`）

### trigger-schedule

```yaml
- data:
    type: trigger-schedule
    title: 定时触发
    desc: ''
    cron_expression: '0 9 * * *'      # 平铺；标准 5 段 cron
    timezone: Asia/Shanghai           # 平铺；IANA 时区
    mode: cron                        # cron / visual
    frequency: null                   # 必须显式写（Dify 1.16 已知 bug：缺字段会画布崩溃）
    visual_config: {}                 # 必须显式写（cron 模式置空对象）
```

- `mode: visual` 时：`frequency` 取 `hourly` / `daily` / `weekly` / `monthly`，`visual_config` 按频率给出 `time` / `weekdays` / `monthly_days` / `on_minute`

### trigger-webhook

```yaml
- data:
    type: trigger-webhook
    title: Webhook 触发
    desc: ''
    method: post                      # GET/POST/PUT/DELETE/PATCH/HEAD
    content_type: application/json
    headers: []                       # [{name, required}]
    params: []                        # [{name, type, required}]
    body: []                          # [{name, type, required}]
    async_mode: false
    status_code: 200
    response_body: ''
    variables: []                     # 输出变量声明（每个都是本节点输出）
```

---

## 13. if-else 多分支与 start 输出

- `if-else` 支持 else-if 链：第 1 个 case 的 `case_id` 固定为字符串 `'true'`；第 2 个及以后为 UUID；兜底（else）不在 `cases` 中，边 `sourceHandle: 'false'`
- 每个 case 的 `id` 与 `case_id` 一致；`'true'` / `'false'` 在 YAML 中必须加引号，UUID handle 不加引号
- 分支边 `sourceHandle` 必须严格等于 `case_id`；条件使用 `comparison_operator: is` 判断布尔 / 枚举值
- start 节点变量即输出变量，不是「未声明」；多分支节点数不会翻倍，推荐用多分支 if-else 替代串联多层 if-else

---

## 14. HTML 解析型 code 节点

适用于用 `code` 解析 HTML 响应（列表页、详情页、翻页）的节点：

1. **先剥标签、再解码实体**：剥标签后调用 `html.unescape()`（必须在剥标签之后，避免 `&lt;script&gt;` 被当标签）；删除零宽字符（`\u200b-\u200d\ufeff`）与软连字符（`\xad`）；把 `&nbsp;` 解码出的 U+00A0 折叠为普通空格
2. **归一化用白名单拼接**：只保留合法字符（如标准号 `[A-Z0-9./-]`），其余删除；不要过度放松（`GB` 与 `GB/T` 必须区分）
3. **记录单元 = 一条记录容器**：先切出单条记录容器再取字段（标签开/闭计数配对，不用非贪婪 `.*?</div>`）；class 判定按独立单词（`split()`），不用 `\bpost\b` 子串；容器内字段用显式标注取值
4. **识别与取值同源**：判定「是不是记录」的判据必须与取记录 ID 的字段一致（权威属性缺失才回退），并做回退扫描去重，避免同一元素收成两条记录或全量 0 条
5. **候选标识按优先级**：同一元素多个候选标识时先取权威字段（如 `pid` 优先于 `href` 的 `id=`），缺失才回退
6. **保留回退路径**：容器结构改版时退回通用解析并在 note 中说明；标题类字段只 `strip()` 首尾、不折叠内部空白
7. **用真实响应做夹具**：构造逐字复刻的容器（含干扰文本）断言「容器数 = 记录数」、干扰字段未混入；带实体的输入（`GB/T&nbsp;3810.20-2025`）应与普通空格输入得到同一结果

---

## 15. 枚举 / 动作扩项同步

当提示词/业务动作枚举新增取值（如三态 → 四态）时，必须**四处同步**，缺一处即静默失效：

| # | 位置 | 要同步的内容 |
| --- | --- | --- |
| 1 | `llm` 节点 `prompt_template` | 取值清单 + 输出格式字符串 + 新值判定细则与优先级 |
| 2 | 解析该输出的 `code` 节点 | 白名单常量（最易漏，漏了就是模型答对也被丢弃） |
| 3 | 兜底 / 默认分支 | 兜底默认值与兜底路径对新值的承接 |
| 4 | 对外描述 | `app.description`、相关节点 `desc`、`end` 输出说明 |

- 判定优先级必须体现在确定性代码的 `if/elif` 分支顺序上：新增高优先级动作时重排分支，并补一条「本该命中旧分支」的反例断言
- 方向性说明信息写入既有文本字段（如 `action_reason`），不要为此新增 `outputs` 键（会破坏对外键集合契约）
- 回归至少覆盖：新值被采纳、兜底也能产出新值、分支优先级正确、新值贯通到对外结论

---

## 16. app.description 与注释节点 custom-note

- **`app.description` 只写单行一句话摘要**：建议 ≤ 100 字符，> 200 字符校验器告警，> 1000 字符报错（实测 2400+ 字符会导致 Dify 应用页面无法保存）
- 长篇说明（功能口径、字段矩阵、取值优先级、变更历史）一律写入注释节点 `custom-note` 的 `data.text`；单节点口径写入该节点 `data.desc`
- 注释节点顶层 `type: custom-note`，`data.type` 为空字符串；`data.text` 必须是合法 Lexical JSON（`root.children` 为段落数组），**不要手写**，使用脚本生成：

```bash
# 在技能目录的 templates/ 下执行（<skill_dir> 指 generate_dsl 技能目录）
cd <skill_dir>/templates

# 生成片段（自行粘贴）
node make_note_node.js --text-file note.txt --theme blue

# 直接写入 DSL：追加注释节点 + 同步改写 app.description（推荐）
node make_note_node.js --text-file note.txt --append-to ../../../dsl_output/<项目>/<workflow>.yml \
     --description "一句话摘要"
```

- 注释节点不参与运行、**不需要任何连接边**（校验器豁免孤立节点 / 可达性判定）
- 结构见 [templates/node-templates.md §18](./templates/node-templates.md)；自动校验：`validate_dsl.js` 第 28-30 项

---

## 17. 生成后核对清单

- [ ] 所有节点 ID 为 13 位时间戳字符串；`iteration-start` 为 `<id>start`
- [ ] 所有边 ID 为 `<src>-<handle>-<tgt>-target`；`source` / `target` 带引号
- [ ] 顶层含 `app.icon_type` / `app.use_icon_as_answer_icon` / `dependencies` / `version: 0.7.0` / `workflow.rag_pipeline_variables` / `graph.viewport`
- [ ] 使用 marketplace LLM 时 `dependencies` 已声明对应插件
- [ ] 节点信封完整（`height` / `width` / `positionAbsolute` / `sourcePosition` / `targetPosition` / `type: custom`）
- [ ] LLM 节点字段完整，`prompt_template[].id` 均为 UUID
- [ ] `http-request`：`ssl_verify` / `no-auth` 或显式鉴权 / `body` 对象 / `retry_config`；每处均接响应校验 + if-else 路由，失败分支无悬空
- [ ] `code` 节点：`code_language` 为 `python3` / `javascript`；块标量 `|`；`variables` 名 ≡ `main()` 形参名；inputs 全部被引用；`outputs` 字典且 `children: null`；返回 key 与 outputs 一致
- [ ] 边 `data` 仅含 `isInIteration` / `iteration_id` / `sourceType` / `targetType`，无 `isInLoop` / `loop_id`
- [ ] 无 iteration / loop 嵌套；iteration 使用 `custom-iteration-start` + 相对坐标 + `zIndex: 1002`；子图边 `zIndex: 1002`；`iterator_selector` 不直连 aggregator
- [ ] `trigger-schedule` / `trigger-webhook` 字段平铺；cron 模式显式 `frequency: null` + `visual_config: {}`；与 `start` 互斥
- [ ] `if-else` sourceHandle 与 `case_id` / category.name 严格一致（`'true'` / `'false'` 带引号）
- [ ] `app.description` ≤ 100 字符单行；长说明在 `custom-note` 中且未被连线
- [ ] DSL 中无硬编码 API Key / 密码 / Token
- [ ] 运行 `validate_dsl.js`：0 error / 0 warning
